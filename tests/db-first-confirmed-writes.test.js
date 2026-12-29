import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ARG_TZ, emptyRules, validateRulesForSave, toUtc, addDays, parts } from '../src/domain.js';
import {
  createMockFirebaseEngine,
  loadFirebaseModule,
  loadAppModule,
  createDeferred
} from './helpers/runtime-harness.js';
import { makeTestRules } from './helpers/test-fixtures.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function futureIso(daysAhead, hour = '10:00', durationMin = 50) {
  const todayArg = parts(new Date(), ARG_TZ).date;
  const dateStr = addDays(todayArg, daysAhead, ARG_TZ);
  const s = toUtc(dateStr, hour, ARG_TZ);
  const e = new Date(s.getTime() + durationMin * 60000);
  return { dateStr, start: s.toISOString(), end: e.toISOString() };
}

test('Sin datos preestablecidos: el código fuente e index.html no contienen números, horarios ni países por defecto', () => {
  const domainSrc = fs.readFileSync(path.join(rootDir, 'src', 'domain.js'), 'utf8');
  const fbSrc = fs.readFileSync(path.join(rootDir, 'src', 'firebase.js'), 'utf8');
  const appSrc = fs.readFileSync(path.join(rootDir, 'src', 'app.js'), 'utf8');
  const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');

  for (const [name, src] of [
    ['domain.js', domainSrc],
    ['firebase.js', fbSrc],
    ['app.js', appSrc],
    ['index.html', html]
  ]) {
    assert.doesNotMatch(src, /5491100000000/, `${name} no debe contener número de WhatsApp preestablecido`);
    assert.doesNotMatch(src, /\bDEFAULT_WHATSAPP\b/, `${name} no debe definir DEFAULT_WHATSAPP`);
    assert.doesNotMatch(src, /\bdefaultRules\b/, `${name} no debe definir defaultRules`);
  }

  assert.doesNotMatch(domainSrc, /export const COUNTRIES\s*=/, 'domain.js no debe exportar una lista preestablecida COUNTRIES');
  assert.doesNotMatch(appSrc, /maybeSeedDefaultRules/, 'app.js no debe autosembrarse reglas preestablecidas');
  assert.doesNotMatch(appSrc, /RULES_CACHE_KEY/, 'app.js no debe cachear reglas de BD en localStorage');
});

test('Prioridad de base de datos: una BD vacía arranca sin datos preestablecidos, oculta WhatsApp e ignora caché local', async () => {
  const engine = createMockFirebaseEngine({
    initialData: {
      // Sin config/rules en la BD
      admins: { adm_1: { active: true } }
    }
  });
  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({
    backend: fb,
    manualRaf: true,
    initialStorage: {
      // Caché antigua en localStorage que debe ignorarse y limpiarse
      flavia_rules_v1: JSON.stringify(makeTestRules({ duration: 99, whatsappNumber: '5491199998888' }))
    }
  });

  try {
    await h.flushMicrotasks();

    // La caché vieja fue eliminada y NO se usó
    assert.equal(h.localStorage.getItem('flavia_rules_v1'), null);
    assert.equal(h.app.state.rulesLoadedFromDb, false);
    assert.deepEqual(h.app.state.rules, emptyRules());
    assert.equal(h.waFloatEl.hidden, true, 'El botón flotante de WhatsApp debe ocultarse sin número en la BD');
    assert.equal(h.waFloatEl.href, '#');
    assert.doesNotMatch(h.appEl.innerHTML, /50 minutos/, 'La portada no debe mostrar duración preestablecida');
    assert.doesNotMatch(h.appEl.innerHTML, /12 hs antes/, 'La portada no debe mostrar anticipación preestablecida');

    // Al entrar como admin con BD vacía, nunca siembra datos ni muestra valores preestablecidos
    await h.app.hydrateSessionForUser({ uid: 'adm_1', email: 'admin@mail.com' });
    assert.equal(engine.metrics.writes.setDoc, 0);
    h.app.setAdminTab('settings');
    assert.match(h.appEl.innerHTML, /Configuración inicial sin datos guardados/);
    assert.match(h.appEl.innerHTML, /Todavía no hay países agregados/);
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('Prioridad de base de datos: ignora snapshots fromCache y hasPendingWrites hasta recibir confirmación del servidor', async () => {
  const serverRules = makeTestRules({ duration: 60, whatsappNumber: '5491144443333' });
  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: serverRules },
      admins: { adm_1: { active: true } }
    }
  });

  // Diferir la entrega inicial para probar explícitamente fromCache y hasPendingWrites
  engine.hooks.onSnapshotSubscribe = (listener) => {
    if (listener.targetKey === 'config/rules') {
      return { deferInitial: true };
    }
    return null;
  };

  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks();
    const rulesListener = engine.activeListeners().find((l) => l.targetKey === 'config/rules');
    assert.ok(rulesListener);

    // 1) Snapshot desde caché local -> debe ignorarse
    engine.emitSnapshotForListener(rulesListener, { fromCache: true, hasPendingWrites: false });
    assert.equal(h.app.state.rulesLoadedFromDb, false);
    assert.equal(h.app.state.rules.duration, null);

    // 2) Snapshot con escrituras pendientes no confirmadas -> debe ignorarse
    engine.emitSnapshotForListener(rulesListener, { fromCache: false, hasPendingWrites: true });
    assert.equal(h.app.state.rulesLoadedFromDb, false);
    assert.equal(h.app.state.rules.duration, null);

    // 3) Snapshot confirmado desde servidor -> se aplica inmediatamente
    engine.emitSnapshotForListener(rulesListener, { fromCache: false, hasPendingWrites: false });
    assert.equal(h.app.state.rulesLoadedFromDb, true);
    assert.equal(h.app.state.rules.duration, 60);
    assert.equal(h.app.state.rules.whatsappNumber, '5491144443333');
    assert.equal(h.waFloatEl.hidden, false);
    assert.match(h.waFloatEl.href, /wa\.me\/5491144443333/);
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('Guardado confirmado en BD: ninguna escritura muta el estado ni muestra confirmación hasta que Firestore responde OK', async () => {
  const f1 = futureIso(4, '10:00');
  const f2 = futureIso(6, '15:00');
  const initialRules = makeTestRules();
  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: initialRules },
      admins: { adm_1: { active: true } },
      students: {
        stu_1: {
          uid: 'stu_1',
          dni: '33111222',
          firstName: 'Lucía',
          lastName: 'Gómez',
          email: 'lucia@mail.com',
          birthDate: '1990-01-01',
          residenceTz: ARG_TZ,
          processStatus: 'Activo'
        }
      },
      studentNotes: { stu_1: { notes: 'Nota original' } },
      appointments: {
        a1: {
          studentId: 'stu_1',
          start: f1.start,
          end: f1.end,
          tz: ARG_TZ,
          status: 'Confirmado',
          modality: 'suelta',
          recurrence: null,
          seriesId: null,
          isLastSession: false,
          note: ''
        }
      },
      bookedSlots: {
        a1: { start: f1.start, end: f1.end, status: 'Confirmado', ownerUid: 'stu_1' }
      }
    }
  });

  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks();
    await h.app.hydrateSessionForUser({ uid: 'adm_1', email: 'admin@mail.com' });

    // A) persistCandidateRules: mientras setDoc está en vuelo, state.rules NO cambia y no hay toast
    const rulesGate = createDeferred();
    engine.hooks.beforeSetDoc = async ({ ref }) => {
      if (ref.col === 'config') await rulesGate.promise;
    };
    h.toasts.length = 0;
    const pRules = h.app.persistCandidateRules({ ...initialRules, duration: 75 }, 'Duración guardada y confirmada');
    await h.flushMicrotasks();
    assert.equal(h.app.state.rules.duration, 50, 'No debe actualizar state.rules antes de que confirme la BD');
    assert.equal(h.toasts.length, 0, 'No debe mostrar toast de guardado antes de que confirme la BD');

    rulesGate.resolve();
    const okRules = await pRules;
    assert.equal(okRules, true);
    assert.equal(h.app.state.rules.duration, 75, 'Debe actualizar state.rules al confirmar la BD');
    assert.ok(h.toasts.some((t) => /guardada y confirmada/i.test(t.msg)));
    delete engine.hooks.beforeSetDoc;

    // B) saveAdminNotes: no muta notas ni confirma hasta que setDoc resuelva
    const notesGate = createDeferred();
    engine.hooks.beforeSetDoc = async ({ ref }) => {
      if (ref.col === 'studentNotes') await notesGate.promise;
    };
    h.registerEl('ficha-notes', 'TEXTAREA', h.modalBoxEl).value = 'Nota confirmada en BD';
    h.toasts.length = 0;
    const pNotes = h.app.saveAdminNotes('stu_1');
    await h.flushMicrotasks();
    assert.equal(h.app.state.students[0].notes, 'Nota original', 'No debe mutar notas antes de confirmar BD');
    assert.equal(h.toasts.length, 0);

    notesGate.resolve();
    await pNotes;
    assert.equal(h.app.state.students[0].notes, 'Nota confirmada en BD');
    assert.ok(h.toasts.some((t) => /guardadas y confirmadas/i.test(t.msg)));
    delete engine.hooks.beforeSetDoc;

    // C) applyCambiarTurno: no cambia horario ni cierra modal antes de que batch.commit resuelva
    const reschedGate = createDeferred();
    engine.hooks.beforeBatchCommit = async () => {
      await reschedGate.promise;
    };
    h.app.openCambiarTurno('a1', 'admin');
    h.toasts.length = 0;
    const pResched = h.app.applyCambiarTurno(f2.start, f2.end, ARG_TZ);
    await h.flushMicrotasks();
    assert.equal(h.app.state.appts[0].start, f1.start, 'No debe cambiar el horario antes de confirmar BD');
    assert.equal(h.app.getActiveModal().type, 'cambiarTurno', 'No debe cerrar el modal antes de confirmar BD');
    assert.equal(h.toasts.length, 0);

    reschedGate.resolve();
    await pResched;
    assert.equal(h.app.state.appts[0].start, f2.start);
    assert.equal(h.app.getActiveModal().type, null);
    assert.ok(h.toasts.some((t) => /guardado y confirmado/i.test(t.msg)));
    delete engine.hooks.beforeBatchCommit;

    // D) applyCancelFlow: no cancela ni cierra modal antes de confirmar BD
    const cancelGate = createDeferred();
    engine.hooks.beforeBatchCommit = async () => {
      await cancelGate.promise;
    };
    h.app.openCancelFlow('a1', 'admin');
    h.registerEl('c-last', 'INPUT', h.modalBoxEl).checked = false;
    h.registerEl('c-note', 'INPUT', h.modalBoxEl).value = '';
    h.toasts.length = 0;
    const pCancel = h.app.applyCancelFlow({ preventDefault() { } }, 'a1', 'admin');
    await h.flushMicrotasks();
    assert.equal(h.app.state.appts[0].status, 'Confirmado', 'No debe marcar Cancelado antes de confirmar BD');
    assert.equal(h.app.getActiveModal().type, 'cancelFlow', 'No debe cerrar modal antes de confirmar BD');
    assert.equal(h.toasts.length, 0);

    cancelGate.resolve();
    await pCancel;
    assert.equal(engine.getStoredDoc('appointments', 'a1')?.status, 'Cancelado');
    assert.equal(h.app.state.busySlots.length, 0);
    assert.equal(h.app.getActiveModal().type, null);
    assert.ok(h.toasts.some((t) => /guardada y confirmada/i.test(t.msg)));
    delete engine.hooks.beforeBatchCommit;
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('Configuración inicial desde cero: valida campos obligatorios, agrega bloque explícito y confirma guardado en BD', async () => {
  const engine = createMockFirebaseEngine({
    initialData: { admins: { adm_1: { active: true } } }
  });
  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks();
    await h.app.hydrateSessionForUser({ uid: 'adm_1', email: 'admin@mail.com' });

    // Guardar borrador vacío debe fallar validación sin escribir en BD
    await h.app.saveInitialRulesConfig();
    assert.equal(engine.metrics.writes.setDoc, 0);
    assert.equal(h.app.state.rulesLoadedFromDb, false);
    assert.ok(h.toasts.some((t) => /Completa antes de guardar/i.test(t.msg)));

    // Completar borrador paso a paso (sin valores preestablecidos)
    await h.app.updateRule('duration', '50', 15, 180, 'Duración');
    await h.app.updateRule('buffer', '10', 0, 60, 'Descanso');
    await h.app.updateRule('minHours', '12', 0, 168, 'Anticipación mínima');
    await h.app.updateRule('maxDays', '30', 1, 365, 'Días habilitados a futuro');
    await h.app.updateRule('defaultFixedCount', '4', 2, 24, 'Cantidad de sesiones fijas');
    await h.app.saveWhatsAppNumber('5491166667777');
    h.registerEl('admin-country-select', 'SELECT', h.appEl).value = ARG_TZ;
    await h.app.addAdminCountry();

    // Agregar bloque sin horas explícitas debe rechazarse (sin bloque 15:00-18:00 preestablecido)
    await h.app.addWeeklyBlock(1);
    assert.equal(h.app.getEditableRules().weekly[1].blocks.length, 0);

    // Agregar bloque con horas elegidas por el usuario
    await h.app.addWeeklyBlock(1, '09:00', '12:00');
    h.app.getEditableRules().weekly[1].on = true;

    // Todavía no escribió en BD hasta confirmar guardado inicial
    assert.equal(engine.metrics.writes.setDoc, 0);
    assert.equal(validateRulesForSave(h.app.getEditableRules()).ok, true);

    h.toasts.length = 0;
    await h.app.saveInitialRulesConfig();
    assert.equal(engine.metrics.writes.setDoc, 1);
    assert.equal(h.app.state.rulesLoadedFromDb, true);
    assert.equal(h.app.state.rules.duration, 50);
    assert.equal(h.app.state.rules.whatsappNumber, '5491166667777');
    assert.deepEqual(h.app.state.rules.weekly[1].blocks, [{ start: '09:00', end: '12:00' }]);
    assert.ok(h.toasts.some((t) => /guardada y confirmada/i.test(t.msg)));
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('Edición con BD existente sin países: permite editar horarios y reglas aunque countries esté vacío', async () => {
  const existingWithoutCountries = makeTestRules({ countries: [] });
  delete existingWithoutCountries.countries;

  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: existingWithoutCountries },
      admins: { adm_1: { active: true } }
    }
  });
  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks();
    await h.app.hydrateSessionForUser({ uid: 'adm_1', email: 'admin@mail.com' });
    assert.equal(h.app.state.rulesLoadedFromDb, true);
    assert.deepEqual(h.app.state.rules.countries, []);

    h.toasts.length = 0;
    await h.app.updateRule('duration', '60', 15, 180, 'Duración');
    assert.equal(engine.metrics.writes.setDoc, 1);
    assert.equal(h.app.state.rules.duration, 60);
    assert.equal('countries' in engine.getStoredDoc('config', 'rules'), false, 'Debe omitir countries cuando está vacío para cumplir firestore.rules');
    assert.ok(h.toasts.some((t) => /guardado y confirmado/i.test(t.msg)));
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('Reingreso con DNI ya creado: recibe confirmación metadata-only del servidor tras caché local y rehidrata aunque Auth no re-emita', async () => {
  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules() }
    }
  });
  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks();

    // 1) Crear sesión nueva por DNI
    h.registerEl('reg-name', 'INPUT', h.appEl).value = 'Carla';
    h.registerEl('reg-last', 'INPUT', h.appEl).value = 'Méndez';
    h.registerEl('reg-dni', 'INPUT', h.appEl).value = '35.222.111';
    h.registerEl('reg-email', 'INPUT', h.appEl).value = 'carla@mail.com';
    h.registerEl('reg-birth', 'INPUT', h.appEl).value = '1992-04-10';
    h.registerEl('reg-tz', 'SELECT', h.appEl).value = ARG_TZ;
    await h.app.handleRegister({ preventDefault() { } });
    assert.equal(h.app.state.session?.role, 'student');
    const createdUid = h.app.state.session.uid;

    // 2) Cerrar sesión
    await fb.signOutAccount();
    await h.flushMicrotasks(10);
    assert.equal(h.app.state.session, null);

    // 3) Simular memoryLocalCache caliente al reingresar con el mismo DNI:
    //    primero emite fromCache:true y luego solo cambia metadata (fromCache:false, metadataOnly:true)
    const deferredStudentListeners = [];
    engine.hooks.onSnapshotSubscribe = (listener) => {
      if (listener.targetKey !== 'config/rules') {
        deferredStudentListeners.push(listener);
        return { deferInitial: true };
      }
      return null;
    };

    h.registerEl('log-dni', 'INPUT', h.appEl).value = '35222111';
    const loginPromise = h.app.handleLogin({ preventDefault() { } });
    await h.flushMicrotasks(10);

    // Todos los listeners deben usar includeMetadataChanges: true
    assert.equal(deferredStudentListeners.length, 3);
    assert.ok(
      deferredStudentListeners.every((l) => l.options?.includeMetadataChanges === true),
      'Todos los onSnapshot del espacio alumno deben usar { includeMetadataChanges: true }'
    );

    // Primero llega snapshot de caché local (se ignora)
    for (const l of deferredStudentListeners) {
      engine.emitSnapshotForListener(l, { fromCache: true, hasPendingWrites: false });
    }
    assert.equal(h.app.state.session, null);

    // Luego llega confirmación metadata-only del servidor (sin cambios de datos)
    for (const l of deferredStudentListeners) {
      engine.emitSnapshotForListener(l, { fromCache: false, hasPendingWrites: false }, { metadataOnly: true });
    }
    await loginPromise;
    await h.flushMicrotasks(10);

    assert.equal(h.app.state.session?.role, 'student');
    assert.equal(h.app.state.session?.uid, createdUid);
    assert.equal(h.app.state.loading, false);

    // 4) Incluso si Auth ya tenía al usuario autenticado (no vuelve a disparar onAuthStateChanged),
    //    handleLogin debe hidratar la sesión si state.session estaba vacío
    delete engine.hooks.onSnapshotSubscribe;
    h.app.state.session = null;
    engine.clearAuthListeners();
    h.registerEl('log-dni', 'INPUT', h.appEl).value = '35222111';
    await h.app.handleLogin({ preventDefault() { } });
    await h.flushMicrotasks(10);

    assert.equal(h.app.state.session?.role, 'student');
    assert.equal(h.app.state.session?.uid, createdUid);
    assert.equal(h.app.state.loading, false);
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

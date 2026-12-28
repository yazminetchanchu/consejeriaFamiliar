import test from 'node:test';
import assert from 'node:assert/strict';
import { ARG_TZ, toUtc, addDays, parts } from '../src/domain.js';
import { makeTestRules } from './helpers/test-fixtures.js';
import {
  createMockFirebaseEngine,
  loadFirebaseModule,
  loadAppModule
} from './helpers/runtime-harness.js';

function futureIso(daysAhead, hour = '10:00', durationMin = 50) {
  const todayArg = parts(new Date(), ARG_TZ).date;
  const dateStr = addDays(todayArg, daysAhead, ARG_TZ);
  const s = toUtc(dateStr, hour, ARG_TZ);
  const e = new Date(s.getTime() + durationMin * 60000);
  return { dateStr, start: s.toISOString(), end: e.toISOString() };
}

test('Lecturas 1: ensureRulesSubscription es idempotente y nunca duplica el listener de config/rules', async () => {
  const engine = createMockFirebaseEngine({
    initialData: { config: { rules: makeTestRules() } }
  });
  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks();
    // Llamar repetidamente ensureRulesSubscription no debe abrir nuevos listeners
    h.app.ensureRulesSubscription(fb);
    h.app.ensureRulesSubscription(fb);
    h.app.ensureRulesSubscription(fb);

    const rulesListeners = engine.activeListeners().filter((l) => l.targetKey === 'config/rules');
    assert.equal(rulesListeners.length, 1, 'Debe existir exactamente 1 listener activo sobre config/rules');
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('Lecturas 2: Espacio alumno abre exactamente 3 listeners acotados, sin leer studentNotes ni otros alumnos', async () => {
  const oldSlot = {
    start: '2024-01-10T13:00:00.000Z',
    end: '2024-01-10T13:50:00.000Z',
    status: 'Confirmado',
    ownerUid: 'stu_other'
  };
  const future = futureIso(4, '10:00');
  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules() },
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
        },
        stu_other: {
          uid: 'stu_other',
          dni: '99888777',
          firstName: 'Privado',
          lastName: 'Otro',
          email: 'otro@mail.com',
          birthDate: '1988-02-02',
          residenceTz: ARG_TZ,
          processStatus: 'Activo'
        }
      },
      studentNotes: {
        stu_1: { notes: 'Nota clínica privada' }
      },
      appointments: {
        a_mine: { studentId: 'stu_1', start: future.start, end: future.end, tz: ARG_TZ, status: 'Confirmado', modality: 'suelta', recurrence: null, seriesId: null, isLastSession: false, note: '' },
        a_other: { studentId: 'stu_other', start: future.start, end: future.end, tz: ARG_TZ, status: 'Confirmado', modality: 'suelta', recurrence: null, seriesId: null, isLastSession: false, note: '' }
      },
      bookedSlots: {
        slot_old: oldSlot,
        slot_cancelled: { start: future.start, end: future.end, status: 'Cancelado', ownerUid: 'stu_other' },
        slot_active: { start: future.start, end: future.end, status: 'Confirmado', ownerUid: 'stu_1' }
      }
    }
  });

  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks();
    engine.resetMetrics();

    await h.app.hydrateSessionForUser({ uid: 'stu_1', email: 'dni.33111222@alumnos.licflavia.app' });

    // 1 lectura de servidor de admins/stu_1 para detectar rol + 3 listeners de workspace (rules ya estaba suscripto)
    assert.equal(engine.metrics.reads.getDocFromServer, 1);
    assert.equal(engine.metrics.reads.onSnapshotSubscriptions, 3);

    const active = engine.activeListeners();
    const targets = active.map((l) => l.targetKey).sort();
    assert.deepEqual(targets, ['appointments', 'bookedSlots', 'config/rules', 'students/stu_1']);

    // Verificar que las consultas están estrictamente filtradas
    const apptSub = engine.metrics.queries.find((q) => q.op === 'onSnapshot' && q.target === 'appointments');
    assert.ok(apptSub.filters.some((f) => f.field === 'studentId' && f.op === '==' && f.value === 'stu_1'));

    const slotsSub = engine.metrics.queries.find((q) => q.op === 'onSnapshot' && q.target === 'bookedSlots');
    assert.ok(slotsSub.filters.some((f) => f.field === 'status' && f.op === '==' && f.value === 'Confirmado'));
    assert.ok(slotsSub.filters.some((f) => f.field === 'end' && f.op === '>'));

    // Nunca consulta studentNotes ni la colección completa de students
    assert.ok(!engine.metrics.queries.some((q) => q.target === 'studentNotes'));
    assert.ok(!engine.metrics.queries.some((q) => q.target === 'students'));

    // Solo recibe su perfil, sus turnos y los bookedSlots futuros confirmados (no históricos ni cancelados)
    assert.equal(h.app.state.students.length, 1);
    assert.equal(h.app.state.appts.length, 1);
    assert.equal(h.app.state.busySlots.length, 1);
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('Lecturas 3: Espacio admin abre 3 listeners y deriva busySlots en memoria sin abrir 4to listener a bookedSlots', async () => {
  const future = futureIso(3, '11:00');
  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules() },
      admins: { adm_1: { active: true } },
      students: {
        stu_1: { uid: 'stu_1', dni: '30111222', firstName: 'Ana', lastName: 'Pérez', email: 'ana@mail.com', birthDate: '1990-01-01', residenceTz: ARG_TZ, processStatus: 'Activo' }
      },
      studentNotes: { stu_1: { notes: 'Privada' } },
      appointments: {
        a1: { studentId: 'stu_1', start: future.start, end: future.end, tz: ARG_TZ, status: 'Confirmado', modality: 'suelta', recurrence: null, seriesId: null, isLastSession: false, note: '' },
        a2: { studentId: 'stu_1', start: future.start, end: future.end, tz: ARG_TZ, status: 'Cancelado', modality: 'suelta', recurrence: null, seriesId: null, isLastSession: false, note: '' }
      }
    }
  });

  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks();
    engine.resetMetrics();

    await h.app.hydrateSessionForUser({ uid: 'adm_1', email: 'admin@mail.com' });

    assert.equal(engine.metrics.reads.onSnapshotSubscriptions, 3);
    const targets = engine.activeListeners().map((l) => l.targetKey).sort();
    assert.deepEqual(targets, ['appointments', 'config/rules', 'studentNotes', 'students']);
    assert.ok(!targets.includes('bookedSlots'), 'Admin no debe abrir un 4to listener redundante sobre bookedSlots');

    // busySlots se deriva de appointments Confirmado en memoria
    assert.equal(h.app.state.busySlots.length, 1);
    assert.equal(h.app.state.busySlots[0].id, 'a1');

    // loadAdminWorkspace también hace exactamente 3 getDocsFromServer (nunca lee bookedSlots)
    engine.resetMetrics();
    const manual = await fb.loadAdminWorkspace();
    assert.equal(engine.metrics.reads.getDocsFromServer, 3);
    assert.equal(manual.busySlots.length, 1);
    assert.ok(!engine.metrics.queries.some((q) => q.target === 'bookedSlots'));
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('Lecturas 4: Cambiar de sesión, cerrar sesión y cuentas orphan cierran listeners previos sin fugas', async () => {
  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules() },
      admins: { adm_1: { active: true } },
      students: {
        stu_1: { uid: 'stu_1', dni: '33111222', firstName: 'Lucía', lastName: 'Gómez', email: 'lucia@mail.com', birthDate: '1990-01-01', residenceTz: ARG_TZ, processStatus: 'Activo' }
      }
    }
  });
  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks();
    // 1) Ingresa alumno -> 4 listeners activos (rules + 3 student)
    await h.app.hydrateSessionForUser({ uid: 'stu_1', email: 'dni.33111222@alumnos.licflavia.app' });
    assert.equal(engine.activeListeners().length, 4);

    // 2) Cambia a admin -> los 3 de alumno se desuscriben y quedan exactamente 4 (rules + 3 admin)
    await h.app.hydrateSessionForUser({ uid: 'adm_1', email: 'admin@mail.com' });
    assert.equal(engine.activeListeners().length, 4);

    // 3) Cierra sesión -> solo queda el listener compartido de config/rules (1)
    await h.app.hydrateSessionForUser(null);
    assert.equal(engine.activeListeners().length, 1);
    assert.equal(engine.activeListeners()[0].targetKey, 'config/rules');

    // 4) Cuenta huérfana (sin doc en students) detiene sus listeners inmediatamente
    await h.app.hydrateSessionForUser({ uid: 'orphan_uid', email: 'orphan@mail.com' });
    assert.equal(h.app.state.session?.role, 'orphan');
    assert.equal(engine.activeListeners().length, 1, 'Cuenta orphan debe cancelar listeners de workspace para no consumir lecturas');
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('Lecturas 5: Navegación UI, búsqueda, cambio de país y cambio de día consumen 0 lecturas de Firestore', async () => {
  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules() },
      admins: { adm_1: { active: true } },
      students: {
        stu_1: { uid: 'stu_1', dni: '30111222', firstName: 'Ana', lastName: 'Pérez', email: 'ana@mail.com', birthDate: '1990-01-01', residenceTz: ARG_TZ, processStatus: 'Activo' }
      }
    }
  });
  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks();
    await h.app.hydrateSessionForUser({ uid: 'adm_1', email: 'admin@mail.com' });
    engine.resetMetrics();

    h.app.setAdminTab('patients');
    h.app.setPatientSearch('Ana');
    h.app.setAdminTab('settings');
    h.app.setAdminTab('agenda');
    h.app.shiftAdminDay(1);
    h.app.shiftAdminDay(-1);
    h.app.changeAgendaCountry('Europe/Madrid');

    const totalReads =
      engine.metrics.reads.getDoc +
      engine.metrics.reads.getDocFromServer +
      engine.metrics.reads.getDocs +
      engine.metrics.reads.getDocsFromServer +
      engine.metrics.reads.onSnapshotSubscriptions;
    assert.equal(totalReads, 0, 'Las interacciones de UI local no deben disparar ninguna lectura a Firestore');
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('Lecturas 6: loadClinicRules cache vs server, checkIsAdmin vacío, devQuickAdmin sin lectura extra y consultas acotadas por fecha', async () => {
  const future = futureIso(5, '10:00');
  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules() },
      bookedSlots: {
        old: { start: '2023-01-01T10:00:00.000Z', end: '2023-01-01T10:50:00.000Z', status: 'Confirmado', ownerUid: 'u1' },
        cancelled: { start: future.start, end: future.end, status: 'Cancelado', ownerUid: 'u1' },
        live: { start: future.start, end: future.end, status: 'Confirmado', ownerUid: 'u1' }
      },
      appointments: {
        old: { studentId: 'u1', start: '2023-01-01T10:00:00.000Z', end: '2023-01-01T10:50:00.000Z', tz: ARG_TZ, status: 'Confirmado' },
        attended: { studentId: 'u1', start: future.start, end: future.end, tz: ARG_TZ, status: 'Asistió' },
        cancelled: { studentId: 'u1', start: future.start, end: future.end, tz: ARG_TZ, status: 'Cancelado' },
        active: { studentId: 'u1', start: future.start, end: future.end, tz: ARG_TZ, status: 'Confirmado' }
      }
    }
  });

  const { mod: fb, cleanup } = await loadFirebaseModule({
    engine,
    env: {
      VITE_APP_ENV: 'development',
      VITE_DEV_ADMIN_EMAIL: 'dev@flavia.test',
      VITE_DEV_ADMIN_PASSWORD: 'secret-dev-password'
    }
  });

  try {
    // 1) checkIsAdmin('') hace 0 lecturas
    assert.equal(await fb.checkIsAdmin(''), false);
    assert.equal(await fb.checkIsAdmin(null), false);
    assert.equal(engine.metrics.reads.getDocFromServer, 0);
    assert.equal(engine.metrics.reads.getDoc, 0);

    // 2) isDevQuickAdminUser detecta al admin dev sin leer /admins/{uid}
    assert.equal(fb.isDevQuickAdminUser({ email: 'DEV@flavia.test' }), true);
    assert.equal(engine.metrics.reads.getDocFromServer, 0);

    // 3) loadClinicRules() prioriza servidor por defecto (getDocFromServer); forceServer=false usa getDoc
    await fb.loadClinicRules();
    assert.equal(engine.metrics.reads.getDocFromServer, 1);
    assert.equal(engine.metrics.reads.getDoc, 0);

    await fb.loadClinicRules(false);
    assert.equal(engine.metrics.reads.getDoc, 1);

    // 4) fetchActiveBusySlots y fetchFutureActiveAppointments filtran por end > ...
    const slots = await fb.fetchActiveBusySlots();
    assert.deepEqual(slots.map((s) => s.id), ['live']);

    const futureAppts = await fb.fetchFutureActiveAppointments();
    assert.deepEqual(futureAppts.map((a) => a.id), ['active']);

    const queries = engine.metrics.queries.filter((q) => q.op === 'getDocsFromServer');
    assert.ok(queries.every((q) => q.filters.some((f) => f.field === 'end' && f.op === '>')));
  } finally {
    cleanup();
  }
});

test('Lecturas 7: Sin datos en BD nunca siembra reglas preestablecidas y batch atómico agrupa escrituras de series', async () => {
  const engine = createMockFirebaseEngine({
    initialData: {
      // config/rules ausente en store para verificar que no se siembran datos preestablecidos
      admins: { adm_1: { active: true } },
      students: {
        stu_1: { uid: 'stu_1', dni: '33111222', firstName: 'Lucía', lastName: 'Gómez', email: 'l@m.com', birthDate: '1990-01-01', residenceTz: ARG_TZ, processStatus: 'Activo' }
      }
    }
  });

  // Simular primera entrega de config/rules desde caché local vacía (fromCache: true)
  engine.hooks.onSnapshotSubscribe = (listener) => {
    if (listener.targetKey === 'config/rules') {
      return { meta: { fromCache: true, hasPendingWrites: false } };
    }
    return null;
  };

  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks();
    await h.app.hydrateSessionForUser({ uid: 'adm_1', email: 'admin@mail.com' });
    await h.flushMicrotasks();

    // Con fromCache=true NO escribe reglas por defecto
    assert.equal(engine.metrics.writes.setDoc, 0, 'Nunca debe sembrar reglas preestablecidas');

    // Al llegar confirmación del servidor (fromCache: false) sin reglas, tampoco siembra datos preestablecidos
    const rulesListener = engine.activeListeners().find((l) => l.targetKey === 'config/rules');
    engine.emitSnapshotForListener(rulesListener, { fromCache: false, hasPendingWrites: false });
    await h.flushMicrotasks(10);
    assert.equal(engine.metrics.writes.setDoc, 0, 'Nunca debe autogenerar ni sembrar reglas preestablecidas en la BD');
    assert.equal(h.app.state.rulesLoadedFromDb, false);
    assert.equal(h.app.state.rules.duration, null);
    assert.equal(h.app.state.rules.whatsappNumber, '');
    assert.deepEqual(h.app.state.rules.countries, []);

    // Serie de 4 turnos escribe 4 appointments + 4 bookedSlots + 1 student update en 1 único batch.commit()
    engine.resetMetrics();
    const appts = [1, 2, 3, 4].map((n) => {
      const f = futureIso(n * 7, '10:00');
      return {
        id: `t_batch_${n}`,
        studentId: 'stu_1',
        start: f.start,
        end: f.end,
        tz: ARG_TZ,
        modality: 'fija',
        recurrence: 'semanal',
        seriesId: 'ser_1',
        isLastSession: false,
        note: 'Serie'
      };
    });
    await fb.createAppointmentsBatch(appts, 'stu_1', 'Activo');
    assert.equal(engine.metrics.writes.batchCommits, 1);
    assert.equal(engine.metrics.writes.batchOps, 9);
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

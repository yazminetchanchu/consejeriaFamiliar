import test from 'node:test';
import assert from 'node:assert/strict';
import { ARG_TZ, toUtc, addDays, parts, getDowInTz } from '../src/domain.js';
import { makeTestRules } from './helpers/test-fixtures.js';
import {
  createMockFirebaseEngine,
  loadFirebaseModule,
  loadAppModule
} from './helpers/runtime-harness.js';

function nextFutureDowDate(targetDow, minDaysAhead = 3) {
  const todayArg = parts(new Date(), ARG_TZ).date;
  for (let offset = minDaysAhead; offset <= minDaysAhead + 10; offset++) {
    const d = addDays(todayArg, offset, ARG_TZ);
    if (getDowInTz(d, ARG_TZ) === targetDow) return d;
  }
  throw new Error(`No future date found for dow=${targetDow}`);
}

test('M3.1: Acceso Admin oculta botón flotante de WhatsApp y navega por las 3 secciones (desktop y mobile)', async () => {
  const engine = createMockFirebaseEngine({
    initialUsers: [
      { uid: 'adm_1', email: 'admin@consejeriafamiliar.online', password: 'AdminPassword1!' }
    ],
    initialData: {
      config: { rules: makeTestRules({ whatsappNumber: '5491155554444' }) },
      admins: { adm_1: { active: true } }
    }
  });
  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks(8);
    assert.equal(h.waFloatEl.hidden, false, 'En portada sin sesión el WhatsApp debe estar visible');

    h.app.toggleAdminLogin(true);
    h.registerEl('adm-email', 'INPUT', h.appEl).value = 'admin@consejeriafamiliar.online';
    h.registerEl('adm-pass', 'INPUT', h.appEl).value = 'AdminPassword1!';
    await h.app.handleAdminLogin({ preventDefault() { } });
    await h.flushMicrotasks(8);

    assert.equal(h.app.state.session?.role, 'admin');
    assert.equal(h.waFloatEl.hidden, true, 'El botón flotante de WhatsApp debe ocultarse en el panel Admin');

    for (const tab of ['agenda', 'patients', 'settings']) {
      h.app.setAdminTab(tab);
      assert.equal(h.app.state.adminTab, tab);
      assert.match(h.appEl.innerHTML, /id="mobile-bottom-nav"/);
      assert.match(h.appEl.innerHTML, /setAdminTab\('agenda'\)/);
      assert.match(h.appEl.innerHTML, /setAdminTab\('patients'\)/);
      assert.match(h.appEl.innerHTML, /setAdminTab\('settings'\)/);
    }
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('M3.2: Configuración rechaza validaciones inválidas/duplicados, guarda cambios válidos y persiste tras recarga (F5)', async () => {
  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules() },
      admins: { adm_1: { active: true } }
    }
  });
  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks(8);
    await h.app.hydrateSessionForUser({ uid: 'adm_1', email: 'admin@mail.com' });
    await h.flushMicrotasks(8);
    h.app.setAdminTab('settings');
    engine.resetMetrics();

    // 1) Validaciones inválidas -> toasts de error y 0 escrituras en BD
    h.toasts.length = 0;
    await h.app.updateRule('duration', '5', 15, 180, 'Duración');
    assert.ok(h.toasts.some((t) => /debe estar entre 15 y 180/i.test(t.msg)));

    h.toasts.length = 0;
    await h.app.addWeeklyBlock(1, '14:00', '12:00');
    assert.ok(h.toasts.some((t) => /anterior a la hora de fin/i.test(t.msg)));

    h.toasts.length = 0;
    await h.app.addWeeklyBlock(1, '10:00', '12:00'); // Superpuesto con 09:00-13:00
    assert.ok(h.toasts.some((t) => /se superpone/i.test(t.msg)));

    h.toasts.length = 0;
    await h.app.saveWhatsAppNumber('12345');
    assert.ok(h.toasts.some((t) => /WhatsApp válido/i.test(t.msg)));

    // País duplicado (Argentina ya existe)
    const countrySelect = h.registerEl('admin-country-select', 'SELECT', h.appEl);
    countrySelect.value = ARG_TZ;
    h.toasts.length = 0;
    await h.app.addAdminCountry();
    assert.ok(h.toasts.some((t) => /ya está/i.test(t.msg)));

    assert.equal(engine.metrics.writes.setDoc, 0, 'Ninguna validación fallida debe escribir en BD');

    // 2) Cambios válidos: nuevo bloque el sábado, país nuevo (Italia) y nuevo WhatsApp
    await h.app.addWeeklyBlock(6, '14:00', '17:00');
    countrySelect.value = 'Europe/Rome';
    await h.app.addAdminCountry();
    await h.app.saveWhatsAppNumber('5491177778888');
    await h.flushMicrotasks(8);

    assert.equal(engine.metrics.writes.setDoc, 3);
  } finally {
    h.cleanup();
  }

  // 3) Simular recarga F5 -> todos los cambios persisten
  const hReload = await loadAppModule({ backend: fb, manualRaf: true });
  try {
    await hReload.flushMicrotasks(8);
    await hReload.app.hydrateSessionForUser({ uid: 'adm_1', email: 'admin@mail.com' });
    await hReload.flushMicrotasks(8);

    assert.equal(hReload.app.state.rules.whatsappNumber, '5491177778888');
    assert.ok(hReload.app.state.rules.countries.some((c) => c.tz === 'Europe/Rome'));
    assert.ok(hReload.app.state.rules.weekly[6].blocks.some((b) => b.start === '14:00' && b.end === '17:00'));
  } finally {
    hReload.cleanup();
    cleanupFb();
  }
});

test('M3.3: Agenda diaria, comparador horario, Copiar día (portapapeles + fallback) y agendar serie fija y sesión de Alta', async () => {
  const monDate = nextFutureDowDate(1, 3);
  const wedDate = nextFutureDowDate(3, 3);

  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules() },
      admins: { adm_1: { active: true } },
      students: {
        stu_1: {
          uid: 'stu_1',
          dni: '91111222',
          firstName: 'Camila',
          lastName: 'Duarte',
          email: 'camila@mail.com',
          birthDate: '1991-03-12',
          residenceTz: 'Europe/Madrid',
          processStatus: 'Alta'
        },
        stu_2: {
          uid: 'stu_2',
          dni: '91222333',
          firstName: 'Diego',
          lastName: 'Sosa',
          email: 'diego@mail.com',
          birthDate: '1988-09-25',
          residenceTz: ARG_TZ,
          processStatus: 'Activo'
        }
      }
    }
  });
  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks(8);
    await h.app.hydrateSessionForUser({ uid: 'adm_1', email: 'admin@mail.com' });
    await h.flushMicrotasks(8);

    // Navegación de días y comparador horario España
    h.app.setAdminDay(monDate);
    h.app.setCompareTz('Europe/Madrid');
    assert.match(h.appEl.innerHTML, /En España:/);
    h.app.shiftAdminDay(1);
    assert.equal(h.app.state.adminDay, addDays(monDate, 1, ARG_TZ));
    h.app.goToTodayAdmin();
    assert.equal(h.app.state.adminDay, parts(new Date(), ARG_TZ).date);
    h.app.setAdminDay(monDate);

    // Agendar serie fija quincenal para Camila (estaba en Alta -> se reactiva a Activo)
    const monStart = toUtc(monDate, '10:00', ARG_TZ).toISOString();
    const monEnd = new Date(new Date(monStart).getTime() + 50 * 60000).toISOString();
    h.app.openAdminAgendar(monStart, monEnd);
    h.app.setAdmAgField('studentId', 'stu_1');
    h.app.setAdmAgField('modality', 'quincenal');
    h.app.setAdmAgField('count', 2);
    h.registerEl('ag-note', 'INPUT', h.modalBoxEl).value = 'Seguimiento quincenal';
    await h.app.saveAdminAgendar({ preventDefault() { } });
    await h.flushMicrotasks(8);

    assert.equal(engine.getStoredDoc('students', 'stu_1').processStatus, 'Activo');
    assert.equal(h.app.state.appts.filter((a) => a.studentId === 'stu_1').length, 2);

    // Copiar resumen del día al portapapeles
    h.toasts.length = 0;
    await h.app.copyAdminDaySummary();
    assert.equal(h.copiedTexts.length, 1);
    assert.match(h.copiedTexts[0], /Camila Duarte/);
    assert.match(h.copiedTexts[0], /10:00/);
    assert.ok(h.toasts.some((t) => /copiado al portapapeles/i.test(t.msg)));

    // Agendar sesión suelta con isLast=true para Diego -> pasa a Alta
    const wedStart = toUtc(wedDate, '16:00', ARG_TZ).toISOString();
    const wedEnd = new Date(new Date(wedStart).getTime() + 50 * 60000).toISOString();
    h.app.openAdminAgendar(wedStart, wedEnd);
    h.app.setAdmAgField('studentId', 'stu_2');
    h.app.setAdmAgField('modality', 'suelta');
    h.app.setAdmAgField('isLast', true);
    h.registerEl('ag-note', 'INPUT', h.modalBoxEl).value = 'Último encuentro';
    await h.app.saveAdminAgendar({ preventDefault() { } });
    await h.flushMicrotasks(8);

    assert.equal(engine.getStoredDoc('students', 'stu_2').processStatus, 'Alta');
  } finally {
    h.cleanup();
  }

  // Verificar fallback de Copiar día cuando el portapapeles falla -> abre modal copySummary
  const hNoClip = await loadAppModule({ backend: fb, manualRaf: true, clipboardFails: true });
  try {
    await hNoClip.flushMicrotasks(8);
    await hNoClip.app.hydrateSessionForUser({ uid: 'adm_1', email: 'admin@mail.com' });
    await hNoClip.flushMicrotasks(8);
    hNoClip.app.setAdminDay(monDate);
    await hNoClip.app.copyAdminDaySummary();
    assert.equal(hNoClip.app.getActiveModal().type, 'copySummary');
    assert.match(hNoClip.modalBoxEl.innerHTML, /Camila Duarte/);
  } finally {
    hNoClip.cleanup();
    cleanupFb();
  }
});

test('M3.4: Búsqueda por nombre/DNI/correo/país, ficha, notas privadas aisladas y Alta/Reactivar con persistencia', async () => {
  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules() },
      admins: { adm_1: { active: true } },
      students: {
        stu_1: {
          uid: 'stu_1',
          dni: '92333444',
          firstName: 'Elena',
          lastName: 'Morales',
          email: 'elena.morales@mail.com',
          birthDate: '1990-06-15',
          residenceTz: ARG_TZ,
          processStatus: 'Activo'
        },
        stu_2: {
          uid: 'stu_2',
          dni: '92555666',
          firstName: 'Lucas',
          lastName: 'Fernández',
          email: 'lucas@mail.com',
          birthDate: '1992-01-10',
          residenceTz: 'Europe/Madrid',
          processStatus: 'Activo'
        }
      },
      studentNotes: {}
    }
  });
  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks(8);
    await h.app.hydrateSessionForUser({ uid: 'adm_1', email: 'admin@mail.com' });
    await h.flushMicrotasks(8);

    // Búsqueda por nombre, DNI, correo y país sin perder foco (patch in-place en #admin-patients-grid)
    h.app.setAdminTab('patients');
    const gridEl = h.registerEl('admin-patients-grid', 'DIV', h.appEl);
    const countEl = h.registerEl('admin-patients-count', 'SPAN', h.appEl);
    h.resetRenderCount();

    for (const q of ['Elena', '92333444', 'elena.morales', 'Argentina']) {
      h.app.setPatientSearch(q);
      assert.match(gridEl.innerHTML, /Elena Morales/);
      assert.doesNotMatch(gridEl.innerHTML, /Lucas Fernández/);
      assert.equal(countEl.textContent, '1 de 2');
    }
    assert.equal(h.getRenderCount(), 0, 'Filtrar consultantes en vivo no debe re-renderizar #app ni quitar foco');

    // Abrir ficha, editar datos y guardar nota privada
    h.app.openFicha('stu_1');
    h.registerEl('ficha-email', 'INPUT', h.modalBoxEl).value = 'elena.editada@mail.com';
    h.registerEl('ficha-tz', 'SELECT', h.modalBoxEl).value = 'America/New_York';
    await h.app.saveAdminStudentData({ preventDefault() { } }, 'stu_1');

    h.registerEl('ficha-notes', 'TEXTAREA', h.modalBoxEl).value = 'Nota clínica estrictamente privada';
    await h.app.saveAdminNotes('stu_1');

    // Finalizar proceso (Alta) y Reactivar
    h.app.toggleAltaAlumno('stu_1');
    await h.app.runConfirmedAction();
    assert.equal(engine.getStoredDoc('students', 'stu_1').processStatus, 'Alta');

    h.app.toggleAltaAlumno('stu_1');
    await h.app.runConfirmedAction();
    assert.equal(engine.getStoredDoc('students', 'stu_1').processStatus, 'Activo');

    // Verificar aislamiento en BD: students/{uid} no contiene notas privadas
    const studentDoc = engine.getStoredDoc('students', 'stu_1');
    assert.equal(studentDoc.email, 'elena.editada@mail.com');
    assert.equal(studentDoc.residenceTz, 'America/New_York');
    assert.equal('notes' in studentDoc, false);
    assert.equal(engine.getStoredDoc('studentNotes', 'stu_1').notes, 'Nota clínica estrictamente privada');
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('M3.5: Impacto de reglas en UI (Día bloqueado, Fuera de horario actual, barra de alertas y quitar país en uso)', async () => {
  const monDate = nextFutureDowDate(1, 4);
  const monStart = toUtc(monDate, '18:00', ARG_TZ).toISOString();
  const monEnd = new Date(new Date(monStart).getTime() + 50 * 60000).toISOString();

  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules() },
      admins: { adm_1: { active: true } },
      students: {
        stu_1: {
          uid: 'stu_1',
          dni: '93111222',
          firstName: 'Nadia',
          lastName: 'Vega',
          email: 'nadia@mail.com',
          birthDate: '1993-05-05',
          residenceTz: 'Europe/Madrid',
          processStatus: 'Activo'
        }
      },
      appointments: {
        a_mon: {
          studentId: 'stu_1',
          start: monStart,
          end: monEnd,
          tz: 'Europe/Madrid',
          status: 'Confirmado',
          modality: 'suelta',
          recurrence: null,
          seriesId: null,
          isLastSession: false,
          note: ''
        }
      },
      bookedSlots: {
        a_mon: { start: monStart, end: monEnd, status: 'Confirmado', ownerUid: 'stu_1' }
      }
    }
  });
  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks(8);
    await h.app.hydrateSessionForUser({ uid: 'adm_1', email: 'admin@mail.com' });
    await h.flushMicrotasks(8);

    // 1) Bloquear fecha afectada -> modal de impacto con "Día bloqueado" -> cancelar no guarda
    h.app.setAdminTab('settings');
    h.registerEl('b-d', 'INPUT', h.appEl).value = monDate;
    await h.app.blockDate();
    assert.equal(h.app.getActiveModal().type, 'rulesImpact');
    assert.match(h.modalBoxEl.innerHTML, /Día bloqueado/);
    assert.match(h.modalBoxEl.innerHTML, /Nadia Vega/);

    h.app.cancelRulesImpactModal();
    assert.deepEqual(engine.getStoredDoc('config', 'rules').blocked, []);

    // 2) Volver a bloquear y confirmar "Guardar y revisar turnos" -> redirige a Agenda marcada sin cancelar turno
    h.registerEl('b-d', 'INPUT', h.appEl).value = monDate;
    await h.app.blockDate();
    await h.app.confirmRulesImpactSave(true);
    await h.flushMicrotasks(8);

    assert.equal(h.app.state.adminTab, 'agenda');
    assert.equal(h.app.state.adminDay, monDate);
    assert.match(h.appEl.innerHTML, /Día bloqueado/);
    assert.match(h.appEl.innerHTML, /está bloqueado para nuevas reservas/);
    assert.equal(engine.getStoredDoc('appointments', 'a_mon').status, 'Confirmado');

    // 3) Desbloquear fecha y recortar franja 15:00-19:00 a 15:00-17:00 -> "Solo guardar" -> alerta en Agenda
    h.app.setAdminTab('settings');
    h.app.unblockDate(monDate);
    await h.app.runConfirmedAction();
    await h.flushMicrotasks(8);

    await h.app.updateWeeklyBlockTime(1, 1, 'end', '17:00');
    assert.equal(h.app.getActiveModal().type, 'rulesImpact');
    assert.match(h.modalBoxEl.innerHTML, /Fuera de horario actual/);
    await h.app.confirmRulesImpactSave(false);
    await h.flushMicrotasks(8);
    assert.equal(h.app.state.adminTab, 'settings');

    // Ir a Agenda en otro día (hoy) -> debe mostrarse la barra superior de turnos fuera de horario
    h.app.setAdminTab('agenda');
    h.app.goToTodayAdmin();
    assert.match(h.appEl.innerHTML, /Turnos fuera de tu horario actual/);

    // 4) Quitar país en uso (España) activo en comparador -> modal advierte cantidad de consultantes y limpia compareTz
    h.app.setCompareTz('Europe/Madrid');
    h.app.setAdminTab('settings');
    h.app.removeAdminCountry('Europe/Madrid');
    assert.equal(h.app.getActiveModal().type, 'confirm');
    assert.match(h.modalBoxEl.innerHTML, /1 consultante registrado/i);
    await h.app.runConfirmedAction();
    await h.flushMicrotasks(8);

    assert.equal(h.app.state.compareTz, '');
    assert.equal(engine.getStoredDoc('config', 'rules').countries.some((c) => c.tz === 'Europe/Madrid'), false);
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('M3.7: Agregar un día u horario desde Horarios habilita turnos desde ese momento sin esperar minHours', async () => {
  // Tomamos el día siguiente (mañana en Arg) con minHours=48 para que quede 100% dentro de la ventana de anticipación mínima
  const now = new Date();
  const todayArg = parts(now, ARG_TZ).date;
  const tomorrowArg = addDays(todayArg, 1, ARG_TZ);
  const tomorrowDow = getDowInTz(tomorrowArg, ARG_TZ);

  const initialRules = makeTestRules({ minHours: 48, maxDays: 30 });
  initialRules.weekly[tomorrowDow] = { on: false, blocks: [] };

  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: initialRules },
      admins: { adm_1: { active: true } }
    }
  });
  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks(8);
    await h.app.hydrateSessionForUser({ uid: 'adm_1', email: 'admin@mail.com' });
    await h.flushMicrotasks(8);

    // Antes de agregar el día: mañana no tiene turnos libres para consultantes (ni admin)
    assert.equal(
      h.app.getFreeSlots(ARG_TZ, null, true).filter((s) => s.argDate === tomorrowArg).length,
      0
    );

    // Admin activa el día de mañana y agrega franja 10:00-12:00
    h.app.setAdminTab('settings');
    await h.app.toggleWeeklyDay(tomorrowDow, true);
    await h.app.addWeeklyBlock(tomorrowDow, '10:00', '12:00');
    await h.flushMicrotasks(8);

    // Se persisten immediateWindows en Firestore y el consultante (checkMinHours=true) ya ve los turnos de mañana
    const saved = engine.getStoredDoc('config', 'rules');
    assert.ok(Array.isArray(saved.immediateWindows) && saved.immediateWindows.length >= 1);
    const tomorrowSlotsForStudent = h.app
      .getFreeSlots(ARG_TZ, null, true)
      .filter((s) => s.argDate === tomorrowArg);
    assert.deepEqual(
      tomorrowSlotsForStudent.map((s) => s.argTime),
      ['10:00', '11:00']
    );
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

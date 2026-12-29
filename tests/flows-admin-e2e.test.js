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
  throw new Error(`Could not find future date for dow=${targetDow}`);
}

test('Flujo E2E Admin 1: Arranque con BD vacía -> login admin -> configuración inicial -> agendar serie fija y sesión de Alta', async () => {
  const engine = createMockFirebaseEngine({
    initialUsers: [
      { uid: 'adm_1', email: 'admin@consejeriafamiliar.online', password: 'PasswordSegura123!' }
    ],
    initialData: {
      admins: { adm_1: { active: true } },
      students: {
        stu_1: {
          uid: 'stu_1',
          dni: '31111222',
          firstName: 'Camila',
          lastName: 'Duarte',
          email: 'camila@mail.com',
          birthDate: '1991-03-12',
          residenceTz: 'Europe/Madrid',
          processStatus: 'Alta'
        },
        stu_2: {
          uid: 'stu_2',
          dni: '32222333',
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
    assert.equal(h.app.state.rulesLoadedFromDb, false);
    assert.equal(h.waFloatEl.hidden, true);

    // 1) Login admin con email y contraseña
    h.app.toggleAdminLogin(true);
    h.registerEl('adm-email', 'INPUT', h.appEl).value = 'admin@consejeriafamiliar.online';
    h.registerEl('adm-pass', 'INPUT', h.appEl).value = 'PasswordSegura123!';
    await h.app.handleAdminLogin({ preventDefault() { } });
    await h.flushMicrotasks(8);

    assert.equal(h.app.state.session?.role, 'admin');
    assert.equal(h.app.state.students.length, 2);

    // 2) Configuración inicial desde cero en pestaña settings
    h.app.setAdminTab('settings');
    await h.app.updateRule('duration', '50', 15, 180, 'Duración');
    await h.app.updateRule('buffer', '10', 0, 60, 'Descanso');
    await h.app.updateRule('minHours', '12', 0, 168, 'Anticipación mínima');
    await h.app.updateRule('maxDays', '45', 1, 365, 'Días habilitados a futuro');
    await h.app.updateRule('defaultFixedCount', '4', 2, 24, 'Cantidad de sesiones fijas');
    await h.app.toggleAllowStudentFixed(true);
    await h.app.saveWhatsAppNumber('5491155554444');

    const countrySelect = h.registerEl('admin-country-select', 'SELECT', h.appEl);
    countrySelect.value = ARG_TZ;
    await h.app.addAdminCountry();
    countrySelect.value = 'Europe/Madrid';
    await h.app.addAdminCountry();

    await h.app.addWeeklyBlock(1, '09:00', '13:00');
    await h.app.toggleWeeklyDay(1, true);
    await h.app.addWeeklyBlock(3, '15:00', '19:00');
    await h.app.toggleWeeklyDay(3, true);

    await h.app.saveInitialRulesConfig();
    await h.flushMicrotasks(8);

    assert.equal(h.app.state.rulesLoadedFromDb, true);
    const savedRules = engine.getStoredDoc('config', 'rules');
    assert.equal(savedRules.duration, 50);
    assert.equal(savedRules.whatsappNumber, '5491155554444');
    assert.equal(savedRules.countries.length, 2);
    assert.equal(savedRules.weekly['1'].on, true);

    // 3) Admin agenda serie fija quincenal (2 encuentros) para Camila (en España, estaba en Alta -> reactiva a Activo)
    const monDate = nextFutureDowDate(1, 3);
    const monStart = toUtc(monDate, '10:00', ARG_TZ).toISOString();
    const monEnd = new Date(new Date(monStart).getTime() + 50 * 60000).toISOString();

    h.app.openAdminAgendar(monStart, monEnd);
    assert.equal(h.app.getActiveModal().type, 'adminAgendar');
    h.app.setAdmAgField('studentId', 'stu_1');
    h.app.setAdmAgField('modality', 'quincenal');
    h.app.setAdmAgField('count', 2);
    h.registerEl('ag-note', 'INPUT', h.modalBoxEl).value = 'Seguimiento quincenal';

    await h.app.saveAdminAgendar({ preventDefault() { } });
    await h.flushMicrotasks(8);

    assert.equal(h.app.getActiveModal().type, null);
    const camilaAppts = h.app.state.appts.filter((a) => a.studentId === 'stu_1');
    assert.equal(camilaAppts.length, 2);
    assert.equal(camilaAppts[0].modality, 'fija');
    assert.equal(camilaAppts[0].recurrence, 'quincenal');
    assert.equal(camilaAppts[0].tz, 'Europe/Madrid');
    assert.equal(engine.getStoredDoc('students', 'stu_1').processStatus, 'Activo');

    // 4) Admin agenda sesión suelta marcada como última sesión (Alta) para Diego
    const wedDate = nextFutureDowDate(3, 3);
    const wedStart = toUtc(wedDate, '16:00', ARG_TZ).toISOString();
    const wedEnd = new Date(new Date(wedStart).getTime() + 50 * 60000).toISOString();

    h.app.openAdminAgendar(wedStart, wedEnd);
    h.app.setAdmAgField('studentId', 'stu_2');
    h.app.setAdmAgField('modality', 'suelta');
    h.app.setAdmAgField('isLast', true);
    h.registerEl('ag-note', 'INPUT', h.modalBoxEl).value = 'Encuentro de cierre';

    await h.app.saveAdminAgendar({ preventDefault() { } });
    await h.flushMicrotasks(8);

    const diegoAppts = h.app.state.appts.filter((a) => a.studentId === 'stu_2');
    assert.equal(diegoAppts.length, 1);
    assert.equal(diegoAppts[0].isLastSession, true);
    assert.equal(engine.getStoredDoc('students', 'stu_2').processStatus, 'Alta');
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('Flujo E2E Admin 2: Búsqueda de consultantes -> ficha -> edición de datos y notas privadas -> Alta/Reactivar -> comparador horario', async () => {
  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules() },
      admins: { adm_1: { active: true } },
      students: {
        stu_1: {
          uid: 'stu_1',
          dni: '33444555',
          firstName: 'Elena',
          lastName: 'Morales',
          email: 'elena@mail.com',
          birthDate: '1990-06-15',
          residenceTz: ARG_TZ,
          processStatus: 'Activo'
        },
        stu_2: {
          uid: 'stu_2',
          dni: '36777888',
          firstName: 'Lucas',
          lastName: 'Fernández',
          email: 'lucas@mail.com',
          birthDate: '1992-01-10',
          residenceTz: 'Europe/Madrid',
          processStatus: 'Activo'
        }
      },
      studentNotes: {
        stu_1: { notes: 'Primera nota clínica' }
      }
    }
  });

  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks(8);
    await h.app.hydrateSessionForUser({ uid: 'adm_1', email: 'admin@mail.com' });
    await h.flushMicrotasks(8);

    // 1) Ir a consultantes, buscar a Elena y abrir su ficha
    h.app.setAdminTab('patients');
    h.app.setPatientSearch('33444555');
    assert.match(h.appEl.innerHTML, /Elena Morales/);
    assert.doesNotMatch(h.appEl.innerHTML, /Lucas Fernández/);

    h.app.openFicha('stu_1');
    assert.equal(h.app.getActiveModal().type, 'ficha');
    assert.equal(h.app.getActiveModal().id, 'stu_1');
    assert.match(h.modalBoxEl.innerHTML, /Primera nota clínica/);

    // 2) Editar email y residencia desde ficha -> confirmar persistencia
    h.registerEl('ficha-email', 'INPUT', h.modalBoxEl).value = 'elena.nueva@mail.com';
    h.registerEl('ficha-tz', 'SELECT', h.modalBoxEl).value = 'America/New_York';
    await h.app.saveAdminStudentData({ preventDefault() { } }, 'stu_1');
    await h.flushMicrotasks(8);

    const storedStu = engine.getStoredDoc('students', 'stu_1');
    assert.equal(storedStu.email, 'elena.nueva@mail.com');
    assert.equal(storedStu.residenceTz, 'America/New_York');
    assert.equal('notes' in storedStu, false, 'Las notas privadas no deben guardarse en el documento público students');

    // 3) Guardar nota privada en studentNotes/{uid}
    h.registerEl('ficha-notes', 'TEXTAREA', h.modalBoxEl).value = 'Prefiere turnos por la tarde (NY).';
    await h.app.saveAdminNotes('stu_1');
    await h.flushMicrotasks(8);

    assert.equal(engine.getStoredDoc('studentNotes', 'stu_1').notes, 'Prefiere turnos por la tarde (NY).');
    assert.equal(h.app.state.students.find((s) => s.id === 'stu_1').notes, 'Prefiere turnos por la tarde (NY).');

    // 4) Finalizar proceso (Alta) y luego reactivar
    h.app.toggleAltaAlumno('stu_1');
    assert.equal(h.app.getActiveModal().type, 'confirm');
    await h.app.runConfirmedAction();
    await h.flushMicrotasks(8);
    assert.equal(engine.getStoredDoc('students', 'stu_1').processStatus, 'Alta');

    h.app.toggleAltaAlumno('stu_1');
    await h.app.runConfirmedAction();
    await h.flushMicrotasks(8);
    assert.equal(engine.getStoredDoc('students', 'stu_1').processStatus, 'Activo');

    // 5) Comparador horario y navegación de días en Agenda
    h.app.closeModal();
    h.app.setAdminTab('agenda');
    const targetMon = nextFutureDowDate(1, 3);
    h.app.setAdminDay(targetMon);
    h.app.setCompareTz('Europe/Madrid');
    assert.equal(h.app.state.compareTz, 'Europe/Madrid');
    assert.match(h.appEl.innerHTML, /España/);

    const dayBefore = h.app.state.adminDay;
    h.app.shiftAdminDay(1);
    assert.equal(h.app.state.adminDay, addDays(dayBefore, 1, ARG_TZ));
    h.app.goToTodayAdmin();
    assert.equal(h.app.state.adminDay, parts(new Date(), ARG_TZ).date);
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('Flujo E2E Admin 3: Impacto de reglas (cancelar modal vs guardar y revisar) + desbloqueo + recorte de franja + quitar país', async () => {
  const monDate = nextFutureDowDate(1, 4);
  const monLateStart = toUtc(monDate, '18:00', ARG_TZ);
  const monLateEnd = new Date(monLateStart.getTime() + 50 * 60000);

  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules() },
      admins: { adm_1: { active: true } },
      students: {
        stu_1: {
          uid: 'stu_1',
          dni: '35111222',
          firstName: 'Nadia',
          lastName: 'Vega',
          email: 'nadia@mail.com',
          birthDate: '1993-05-05',
          residenceTz: 'Europe/Madrid',
          processStatus: 'Activo'
        }
      },
      appointments: {
        a_mon_late: {
          studentId: 'stu_1',
          start: monLateStart.toISOString(),
          end: monLateEnd.toISOString(),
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
        a_mon_late: {
          start: monLateStart.toISOString(),
          end: monLateEnd.toISOString(),
          status: 'Confirmado',
          ownerUid: 'stu_1'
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

    // 1) Intentar bloquear lunes con turno activo -> abre modal de impacto sin escribir aún
    h.app.setAdminTab('settings');
    h.registerEl('b-d', 'INPUT', h.appEl).value = monDate;
    engine.resetMetrics();

    await h.app.blockDate();
    assert.equal(engine.metrics.writes.setDoc, 0, 'No debe guardar antes de confirmar impacto');
    assert.equal(h.app.getActiveModal().type, 'rulesImpact');
    assert.equal(h.app.getPendingRulesImpact().impact.count, 1);

    // 2) Cancelar el modal -> las reglas no cambian
    h.app.cancelRulesImpactModal();
    assert.equal(h.app.getActiveModal().type, null);
    assert.equal(h.app.getPendingRulesImpact(), null);
    assert.deepEqual(engine.getStoredDoc('config', 'rules').blocked, []);

    // 3) Reintentar bloqueo y confirmar "Guardar y revisar turnos" -> guarda regla, redirige a agenda en fecha afectada y conserva turno
    h.registerEl('b-d', 'INPUT', h.appEl).value = monDate;
    await h.app.blockDate();
    assert.equal(h.app.getActiveModal().type, 'rulesImpact');

    await h.app.confirmRulesImpactSave(true);
    await h.flushMicrotasks(8);

    assert.equal(h.app.getActiveModal().type, null);
    assert.deepEqual(engine.getStoredDoc('config', 'rules').blocked, [monDate]);
    assert.equal(h.app.state.adminTab, 'agenda');
    assert.equal(h.app.state.adminDay, monDate);
    assert.equal(
      engine.getStoredDoc('appointments', 'a_mon_late').status,
      'Confirmado',
      'Guardar una regla nunca cancela automáticamente un turno ya agendado'
    );

    // 4) Desbloquear fecha mediante confirmación
    h.app.setAdminTab('settings');
    h.app.unblockDate(monDate);
    assert.equal(h.app.getActiveModal().type, 'confirm');
    await h.app.runConfirmedAction();
    await h.flushMicrotasks(8);
    assert.deepEqual(engine.getStoredDoc('config', 'rules').blocked, []);

    // 5) Recortar franja de lunes 15:00-19:00 a 15:00-17:00 -> impacta turno de las 18:00 -> "Solo guardar"
    await h.app.updateWeeklyBlockTime(1, 1, 'end', '17:00');
    assert.equal(h.app.getActiveModal().type, 'rulesImpact');
    assert.equal(h.app.getPendingRulesImpact().impact.affected[0].reason, 'outside_hours');

    await h.app.confirmRulesImpactSave(false);
    await h.flushMicrotasks(8);
    assert.equal(engine.getStoredDoc('config', 'rules').weekly['1'].blocks[1].end, '17:00');
    assert.equal(h.app.state.adminTab, 'settings');

    // 6) Quitar país (España) que está siendo comparado en agenda -> confirma, actualiza reglas y limpia compareTz
    h.app.setCompareTz('Europe/Madrid');
    h.app.removeAdminCountry('Europe/Madrid');
    assert.equal(h.app.getActiveModal().type, 'confirm');
    await h.app.runConfirmedAction();
    await h.flushMicrotasks(8);

    const countriesAfter = engine.getStoredDoc('config', 'rules').countries;
    assert.equal(countriesAfter.some((c) => c.tz === 'Europe/Madrid'), false);
    assert.equal(h.app.state.compareTz, '');
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

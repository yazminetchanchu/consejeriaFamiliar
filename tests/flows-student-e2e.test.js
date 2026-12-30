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

test('Flujo E2E Consultante 1: Registro por DNI -> reserva suelta desde España -> recibo y WhatsApp -> logout -> reingreso', async () => {
  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules() }
    }
  });
  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks(8);
    assert.equal(h.app.state.session, null);
    assert.equal(h.app.state.rulesLoadedFromDb, true);

    // 1) Registro de nuevo consultante residente en España (DNI con puntos y ceros iniciales)
    h.registerEl('reg-name', 'INPUT', h.appEl).value = 'Valentina';
    h.registerEl('reg-last', 'INPUT', h.appEl).value = 'Ríos';
    h.registerEl('reg-dni', 'INPUT', h.appEl).value = '038.456.789';
    h.registerEl('reg-email', 'INPUT', h.appEl).value = 'Valentina.Rios@Mail.com';
    h.registerEl('reg-birth', 'INPUT', h.appEl).value = '1993-08-14';
    h.registerEl('reg-tz', 'SELECT', h.appEl).value = 'Europe/Madrid';

    await h.app.handleRegister({ preventDefault() {} });
    await h.flushMicrotasks(8);

    const uid = h.app.state.session?.uid;
    assert.equal(h.app.state.session?.role, 'student');
    assert.ok(uid);
    assert.equal(h.app.state.viewTz, 'Europe/Madrid');

    // Verificar persistencia atómica en dniIndex y students
    assert.deepEqual(engine.getStoredDoc('dniIndex', '38456789'), { uid });
    const storedStudent = engine.getStoredDoc('students', uid);
    assert.equal(storedStudent.dni, '38456789');
    assert.equal(storedStudent.email, 'valentina.rios@mail.com');
    assert.equal(storedStudent.residenceTz, 'Europe/Madrid');
    assert.equal(storedStudent.processStatus, 'Activo');

    // 2) Elegir primer horario libre en zona horaria de España y confirmar sesión suelta
    const slotsMadrid = h.app.getFreeSlots('Europe/Madrid');
    assert.ok(slotsMadrid.length > 0, 'Debe haber turnos disponibles para España');
    const chosen = slotsMadrid[0];

    h.app.selectBookingSlot(chosen.start, chosen.end);
    assert.deepEqual(h.app.state.bookingSlot, { start: chosen.start, end: chosen.end });
    h.registerEl('f-note', 'INPUT', h.appEl).value = 'Primera entrevista online';

    await h.app.confirmStudentBooking({ preventDefault() {} });
    await h.flushMicrotasks(8);

    // Verificar recibo, BD (appointments + bookedSlots) y apertura automática de WhatsApp
    assert.ok(h.app.state.receipt, 'Debe mostrarse el comprobante de reserva');
    const apptId = h.app.state.receipt.id;
    assert.equal(h.app.state.bookingSlot, null);

    const storedAppt = engine.getStoredDoc('appointments', apptId);
    const storedSlot = engine.getStoredDoc('bookedSlots', apptId);
    assert.ok(storedAppt);
    assert.equal(storedAppt.studentId, uid);
    assert.equal(storedAppt.tz, 'Europe/Madrid');
    assert.equal(storedAppt.modality, 'suelta');
    assert.equal(storedAppt.status, 'Confirmado');
    assert.equal(storedAppt.note, 'Primera entrevista online');
    assert.deepEqual(storedSlot, {
      start: chosen.start,
      end: chosen.end,
      status: 'Confirmado',
      ownerUid: uid
    });

    // Verificar apertura de WhatsApp con referencia Argentina y link en recibo HTML
    assert.equal(h.openedWindows.length, 1);
    assert.equal(h.openedWindows[0].closed, false);
    assert.match(h.openedWindows[0].url, /https:\/\/wa\.me\/5491155554444\?text=/);
    const decodedWa = decodeURIComponent(h.openedWindows[0].url);
    assert.match(decodedWa, /Valentina Ríos/);
    assert.match(decodedWa, /hs Argentina/);
    assert.match(h.appEl.innerHTML, /calendar\.google\.com\/calendar\/render/);

    // Verificar que el horario reservado ya no figura como disponible
    const remainingSlots = h.app.getFreeSlots('Europe/Madrid');
    assert.equal(
      remainingSlots.some((s) => s.start === chosen.start),
      false,
      'El horario confirmado no debe volver a ofrecerse'
    );

    // 3) Logout confirmado por modal -> limpia sesión y cierra listeners de workspace
    h.app.logout();
    assert.equal(h.app.getActiveModal().type, 'confirm');
    await h.app.runConfirmedAction();
    await h.flushMicrotasks(8);

    assert.equal(h.app.state.session, null);
    assert.equal(h.app.state.appts.length, 0);
    // Solo debe quedar activo el listener global de config/rules
    assert.deepEqual(
      engine.activeListeners().map((l) => l.targetKey),
      ['config/rules']
    );

    // 4) Reingreso solo con DNI -> recupera perfil y turno confirmado en pestaña Mis turnos
    h.registerEl('log-dni', 'INPUT', h.appEl).value = '38456789';
    await h.app.handleLogin({ preventDefault() {} });
    await h.flushMicrotasks(8);

    assert.equal(h.app.state.session?.role, 'student');
    assert.equal(h.app.state.session?.uid, uid);
    assert.equal(h.app.state.appts.length, 1);
    assert.equal(h.app.state.appts[0].id, apptId);

    h.app.setStudentTab('my');
    assert.match(h.appEl.innerHTML, new RegExp(`openCambiarTurno\\('${apptId}'`));
    assert.match(h.appEl.innerHTML, new RegExp(`openCancelFlow\\('${apptId}'`));
    assert.match(h.appEl.innerHTML, /Enviar por WhatsApp/);
    assert.match(h.appEl.innerHTML, /Google Calendar/);
    assert.match(h.appEl.innerHTML, /Primera\+entrevista\+online/);
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('Flujo E2E Consultante 2: Serie fija semanal (saltando feriado y choque) -> reprogramar 1 encuentro -> cancelar serie con Alta', async () => {
  const week1Date = nextFutureDowDate(1, 3); // Próximo lunes (>=3 días adelante)
  const week2Date = addDays(week1Date, 7, ARG_TZ); // Feriado bloqueado
  const week3Date = addDays(week1Date, 14, ARG_TZ); // Ocupado por otro alumno
  const week4Date = addDays(week1Date, 21, ARG_TZ); // Libre

  const w1Start = toUtc(week1Date, '10:00', ARG_TZ);
  const w1End = new Date(w1Start.getTime() + 50 * 60000);
  const w3Start = toUtc(week3Date, '10:00', ARG_TZ);
  const w3End = new Date(w3Start.getTime() + 50 * 60000);

  const engine = createMockFirebaseEngine({
    initialData: {
      config: {
        rules: makeTestRules({
          defaultFixedCount: 4,
          allowStudentFixed: true,
          blocked: [week2Date]
        })
      },
      students: {
        stu_1: {
          uid: 'stu_1',
          dni: '32111222',
          firstName: 'Martín',
          lastName: 'Paz',
          email: 'martin@mail.com',
          birthDate: '1989-02-20',
          residenceTz: ARG_TZ,
          processStatus: 'Activo'
        }
      },
      bookedSlots: {
        other_w3: {
          start: w3Start.toISOString(),
          end: w3End.toISOString(),
          status: 'Confirmado',
          ownerUid: 'stu_other'
        }
      }
    }
  });

  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks(8);
    await h.app.hydrateSessionForUser({ uid: 'stu_1', email: 'dni.32111222@alumnos.licflavia.app' });
    await h.flushMicrotasks(8);

    // 1) Seleccionar horario y modalidad semanal -> debe generar 2 encuentros (sem 1 y sem 4; salta feriado sem 2 y choque sem 3)
    h.app.selectBookingSlot(w1Start.toISOString(), w1End.toISOString());
    h.registerEl('f-note', 'INPUT', h.appEl).value = 'Proceso semanal';
    h.app.selectBookingMod('semanal');
    assert.equal(h.app.state.bookingMod, 'semanal');

    engine.resetMetrics();
    await h.app.confirmStudentBooking({ preventDefault() {} });
    await h.flushMicrotasks(8);

    assert.equal(engine.metrics.writes.batchCommits, 1, 'Toda la serie debe confirmarse en un solo batch atómico');
    assert.equal(h.app.state.appts.length, 2);
    const [firstAppt, secondAppt] = h.app.state.appts;
    assert.equal(firstAppt.modality, 'fija');
    assert.equal(firstAppt.recurrence, 'semanal');
    assert.ok(firstAppt.seriesId);
    assert.equal(firstAppt.seriesId, secondAppt.seriesId);
    assert.equal(parts(firstAppt.start, ARG_TZ).date, week1Date);
    assert.equal(parts(secondAppt.start, ARG_TZ).date, week4Date);

    // 2) Reprogramar únicamente el 1er encuentro al mismo día 15:00 Arg -> el 2do encuentro mantiene su horario habitual
    h.app.openCambiarTurno(firstAppt.id, 'student');
    assert.equal(h.app.getActiveModal().type, 'cambiarTurno');

    const newStart = toUtc(week1Date, '15:00', ARG_TZ).toISOString();
    const newEnd = new Date(new Date(newStart).getTime() + 50 * 60000).toISOString();
    h.app.confirmCambiarTurno(newStart, newEnd, ARG_TZ);
    assert.equal(h.app.getActiveModal().type, 'confirm');

    await h.app.runConfirmedAction();
    await h.flushMicrotasks(8);

    assert.equal(engine.getStoredDoc('appointments', firstAppt.id).start, newStart);
    assert.equal(engine.getStoredDoc('bookedSlots', firstAppt.id).start, newStart);
    assert.equal(
      engine.getStoredDoc('appointments', secondAppt.id).start,
      toUtc(week4Date, '10:00', ARG_TZ).toISOString(),
      'El segundo encuentro de la serie debe conservar su horario original'
    );

    // 3) Cancelar desde el 2do encuentro con scope='series' e isLast=true:
    //    todavía queda el 1er encuentro activo -> processStatus sigue 'Activo'
    h.app.openCancelFlow(secondAppt.id, 'student');
    assert.equal(h.app.getActiveModal().type, 'cancelFlow');
    h.registerEl('__cscope_checked__', 'INPUT', h.modalBoxEl).value = 'series';
    h.registerEl('c-last', 'INPUT', h.modalBoxEl).checked = true;
    h.registerEl('c-note', 'INPUT', h.modalBoxEl).value = 'Cierre parcial';
    h.registerEl('c-alta-hint', 'DIV', h.modalBoxEl);
    h.app.updateCancelAltaHint();
    assert.match(h.elements.get('c-alta-hint').textContent, /1 turno/);

    await h.app.applyCancelFlow({ preventDefault() {} }, secondAppt.id, 'student');
    await h.flushMicrotasks(8);

    assert.equal(engine.getStoredDoc('appointments', secondAppt.id).status, 'Cancelado');
    assert.equal(engine.getStoredDoc('bookedSlots', secondAppt.id).status, 'Cancelado');
    assert.equal(engine.getStoredDoc('students', 'stu_1').processStatus, 'Activo');

    // 4) Cancelar el último encuentro restante marcando última sesión -> pasa a Alta y libera todos los bookedSlots
    h.app.openCancelFlow(firstAppt.id, 'student');
    h.registerEl('__cscope_checked__', 'INPUT', h.modalBoxEl).value = 'one';
    h.registerEl('c-last', 'INPUT', h.modalBoxEl).checked = true;
    h.registerEl('c-note', 'INPUT', h.modalBoxEl).value = 'Finalizo proceso por el momento';

    await h.app.applyCancelFlow({ preventDefault() {} }, firstAppt.id, 'student');
    await h.flushMicrotasks(8);

    assert.equal(engine.getStoredDoc('appointments', firstAppt.id).status, 'Cancelado');
    assert.equal(engine.getStoredDoc('appointments', firstAppt.id).isLastSession, true);
    assert.equal(engine.getStoredDoc('bookedSlots', firstAppt.id).status, 'Cancelado');
    assert.equal(engine.getStoredDoc('students', 'stu_1').processStatus, 'Alta');
    assert.equal(h.app.state.students[0].processStatus, 'Alta');
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('Flujo E2E Consultante 3: Cambio de país en agenda, edición de perfil y bloqueo por minHours en cambios tardíos', async () => {
  // Turno en 4 horas (menor a minHours=12)
  const soonStart = new Date(Date.now() + 4 * 3600000);
  const soonEnd = new Date(soonStart.getTime() + 50 * 60000);

  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules({ minHours: 12 }) },
      students: {
        stu_1: {
          uid: 'stu_1',
          dni: '34555666',
          firstName: 'Sofía',
          lastName: 'Luna',
          email: 'sofia@mail.com',
          birthDate: '1994-11-05',
          residenceTz: ARG_TZ,
          processStatus: 'Activo'
        }
      },
      appointments: {
        appt_soon: {
          studentId: 'stu_1',
          start: soonStart.toISOString(),
          end: soonEnd.toISOString(),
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
        appt_soon: {
          start: soonStart.toISOString(),
          end: soonEnd.toISOString(),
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
    await h.app.hydrateSessionForUser({ uid: 'stu_1', email: 'dni.34555666@alumnos.licflavia.app' });
    await h.flushMicrotasks(8);

    // 1) Cambio de país temporal en agenda sin tocar BD
    engine.resetMetrics();
    h.app.changeAgendaCountry('Europe/Madrid');
    assert.equal(h.app.state.viewTz, 'Europe/Madrid');
    assert.equal(engine.metrics.writes.updateDoc, 0);

    // 2) Actualización permanente de perfil (email + residencia México)
    h.app.setStudentTab('profile');
    h.registerEl('prof-email', 'INPUT', h.appEl).value = 'sofia.mexico@mail.com';
    h.registerEl('prof-tz', 'SELECT', h.appEl).value = 'America/Mexico_City';

    await h.app.saveStudentProfile({ preventDefault() {} });
    await h.flushMicrotasks(8);

    const updatedStudent = engine.getStoredDoc('students', 'stu_1');
    assert.equal(updatedStudent.email, 'sofia.mexico@mail.com');
    assert.equal(updatedStudent.residenceTz, 'America/Mexico_City');
    assert.equal(h.app.state.viewTz, 'America/Mexico_City');

    // 3) Intentar cancelar o reprogramar turno dentro de minHours (< 12 hs) debe bloquearse antes de abrir modal
    h.toasts.length = 0;
    h.app.openCancelFlow('appt_soon', 'student');
    assert.equal(h.app.getActiveModal().type, null);
    assert.ok(h.toasts.some((t) => /menos de 12 hs.*cancelar/i.test(t.msg)));

    h.toasts.length = 0;
    h.app.openCambiarTurno('appt_soon', 'student');
    assert.equal(h.app.getActiveModal().type, null);
    assert.ok(h.toasts.some((t) => /menos de 12 hs.*cambiar/i.test(t.msg)));

    // 4) También bloquea el envío directo (applyCancelFlow) sin tocar Firestore si faltan menos de minHours
    engine.resetMetrics();
    h.toasts.length = 0;
    await h.app.applyCancelFlow({ preventDefault() {} }, 'appt_soon', 'student');
    await h.flushMicrotasks(4);
    assert.equal(engine.metrics.writes.batchCommits, 0);
    assert.ok(h.toasts.some((t) => /menos de 12 hs.*cancelar/i.test(t.msg)));
    assert.equal(engine.getStoredDoc('appointments', 'appt_soon').status, 'Confirmado');
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('Flujo E2E Consultante 4: Aumento en vivo de minHours cierra modal de cancelación abierto y bloquea confirmación tardía', async () => {
  // Turno en 18 horas: inicialmente permitido con minHours=12, luego bloqueado al subir minHours a 24
  const apptStart = new Date(Date.now() + 18 * 3600000);
  const apptEnd = new Date(apptStart.getTime() + 50 * 60000);

  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules({ minHours: 12 }) },
      students: {
        stu_1: {
          uid: 'stu_1',
          dni: '34999000',
          firstName: 'Camila',
          lastName: 'Vera',
          email: 'camila@mail.com',
          birthDate: '1992-05-15',
          residenceTz: ARG_TZ,
          processStatus: 'Activo'
        }
      },
      appointments: {
        appt_18h: {
          studentId: 'stu_1',
          start: apptStart.toISOString(),
          end: apptEnd.toISOString(),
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
        appt_18h: {
          start: apptStart.toISOString(),
          end: apptEnd.toISOString(),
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
    h.flushRaf();
    // En portada menciona tanto cambios como cancelaciones
    assert.match(h.appEl.innerHTML, /cambios y cancelaciones hasta 12 hs antes/i);

    await h.app.hydrateSessionForUser({ uid: 'stu_1', email: 'dni.34999000@alumnos.licflavia.app' });
    await h.flushMicrotasks(8);

    // Con minHours=12 el alumno puede abrir el modal de cancelación
    h.app.openCancelFlow('appt_18h', 'student');
    assert.equal(h.app.getActiveModal().type, 'cancelFlow');

    // Admin sube minHours a 24 en tiempo real -> el modal abierto se cierra automáticamente con aviso
    h.toasts.length = 0;
    engine.setStoredDoc('config', 'rules', makeTestRules({ minHours: 24 }));
    engine.emitCollectionChange('config', 'rules');
    await h.flushMicrotasks(8);
    h.flushRaf();

    assert.equal(h.app.getActiveModal().type, null);
    assert.ok(h.toasts.some((t) => /menos de 24 hs.*cancelar/i.test(t.msg)));

    // Incluso si se intenta confirmar manualmente, no escribe en Firestore
    engine.resetMetrics();
    await h.app.applyCancelFlow({ preventDefault() {} }, 'appt_18h', 'student');
    await h.flushMicrotasks(4);
    assert.equal(engine.metrics.writes.batchCommits, 0);
    assert.equal(engine.getStoredDoc('appointments', 'appt_18h').status, 'Confirmado');

    // Igual para cambiarTurno: vuelve a 12 hs, abre modal, sube a 24 hs en vivo -> cierra modal automáticamente
    engine.setStoredDoc('config', 'rules', makeTestRules({ minHours: 12 }));
    engine.emitCollectionChange('config', 'rules');
    await h.flushMicrotasks(4);
    h.flushRaf();

    h.app.openCambiarTurno('appt_18h', 'student');
    assert.equal(h.app.getActiveModal().type, 'cambiarTurno');

    h.toasts.length = 0;
    engine.setStoredDoc('config', 'rules', makeTestRules({ minHours: 24 }));
    engine.emitCollectionChange('config', 'rules');
    await h.flushMicrotasks(4);
    h.flushRaf();

    assert.equal(h.app.getActiveModal().type, null);
    assert.ok(h.toasts.some((t) => /menos de 24 hs.*cambiar/i.test(t.msg)));
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { ARG_TZ, toUtc, addDays, parts } from '../src/domain.js';
import { makeTestRules } from './helpers/test-fixtures.js';
import {
  createMockFirebaseEngine,
  loadFirebaseModule,
  loadAppModule,
  createDeferred
} from './helpers/runtime-harness.js';

function futureIsoSlot(daysAhead = 5, hour = '10:00', durationMin = 50) {
  const todayArg = parts(new Date(), ARG_TZ).date;
  const dateStr = addDays(todayArg, daysAhead, ARG_TZ);
  const s = toUtc(dateStr, hour, ARG_TZ);
  const e = new Date(s.getTime() + durationMin * 60000);
  return { dateStr, start: s.toISOString(), end: e.toISOString() };
}

test('Carrera 1: Cambio rápido de sesión (_sessionEpoch) descarta callbacks tardíos del usuario anterior', async () => {
  const slowAdminCheck = createDeferred();
  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules() },
      admins: { uid_admin: { active: true } },
      students: {
        uid_stu: {
          uid: 'uid_stu',
          dni: '30111222',
          firstName: 'Sofía',
          lastName: 'Paz',
          email: 'sofia@mail.com',
          birthDate: '1995-05-05',
          residenceTz: ARG_TZ,
          processStatus: 'Activo'
        }
      }
    }
  });

  engine.hooks.beforeGetDocFromServer = async ({ ref }) => {
    if (ref.col === 'admins' && ref.id === 'uid_admin') {
      await slowAdminCheck.promise;
    }
  };

  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks();

    // Arranca hidratación de admin (queda bloqueada en checkIsAdmin)
    const adminHydrate = h.app.hydrateSessionForUser({ uid: 'uid_admin', email: 'admin@mail.com' });
    await h.flushMicrotasks();

    // Antes de que admin resuelva, cambia rápido a alumno
    const studentHydrate = h.app.hydrateSessionForUser({ uid: 'uid_stu', email: 'dni.30111222@alumnos.licflavia.app' });
    await studentHydrate;

    assert.equal(h.app.state.session?.role, 'student');
    assert.equal(h.app.state.session?.uid, 'uid_stu');

    // Ahora resuelve tardíamente checkIsAdmin del admin obsoleto -> NO debe pisar la sesión del alumno
    slowAdminCheck.resolve();
    await adminHydrate;
    await h.flushMicrotasks();

    assert.equal(h.app.state.session?.role, 'student');
    assert.equal(h.app.state.session?.uid, 'uid_stu');
    assert.equal(h.app.state.loading, false);
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('Carrera 2: Doble reserva concurrente entre dos alumnos se detiene con lectura fresca al servidor y cierra ventana WhatsApp', async () => {
  const slot = futureIsoSlot(7, '11:00');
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
          residenceTz: 'Europe/Madrid',
          processStatus: 'Activo'
        }
      }
    }
  });

  // Simular que otro alumno ocupa el turno justo antes de que fetchActiveBusySlots consulte al servidor
  engine.hooks.beforeGetDocsFromServer = ({ target }) => {
    if (target.col === 'bookedSlots') {
      engine.setStoredDoc('bookedSlots', 'taken_by_other', {
        start: slot.start,
        end: slot.end,
        status: 'Confirmado',
        ownerUid: 'stu_other'
      });
    }
  };

  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks();
    await h.app.hydrateSessionForUser({ uid: 'stu_1', email: 'dni.33111222@alumnos.licflavia.app' });

    const noteEl = h.registerEl('f-note', 'INPUT', h.appEl);
    noteEl.value = 'Primera consulta';
    h.app.state.bookingSlot = { start: slot.start, end: slot.end };
    h.app.state.bookingMod = 'suelta';
    engine.resetMetrics();

    await h.app.confirmStudentBooking({ preventDefault() {} });

    // 0 escrituras de batch: el choque concurrente evitó doble reserva
    assert.equal(engine.metrics.writes.batchCommits, 0);
    assert.equal(h.app.state.bookingSlot, null);
    assert.equal(h.app.state.receipt, null);
    assert.equal(h.app.state.busy, false);
    assert.equal(h.openedWindows.length, 1);
    assert.equal(h.openedWindows[0].closed, true, 'La pestaña pre-abierta de WhatsApp debe cerrarse al abortar por choque');
    assert.ok(h.toasts.some((t) => /ya fue ocupado/i.test(t.msg)));
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('Carrera 3: Doble clic simultáneo en confirmar turno (student y admin) ejecuta solo una escritura', async () => {
  const slot = futureIsoSlot(8, '10:00');
  const gate = createDeferred();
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
        }
      }
    }
  });

  engine.hooks.beforeBatchCommit = async () => {
    await gate.promise;
  };

  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks();
    await h.app.hydrateSessionForUser({ uid: 'stu_1', email: 'dni.33111222@alumnos.licflavia.app' });
    const noteEl = h.registerEl('f-note', 'INPUT', h.appEl);
    noteEl.value = 'Sesión';
    h.app.state.bookingSlot = { start: slot.start, end: slot.end };
    h.app.state.bookingMod = 'suelta';
    engine.resetMetrics();

    // Dos envíos concurrentes (doble clic)
    const p1 = h.app.confirmStudentBooking({ preventDefault() {} });
    const p2 = h.app.confirmStudentBooking({ preventDefault() {} });
    await h.flushMicrotasks();
    gate.resolve();
    await Promise.all([p1, p2]);

    assert.equal(engine.metrics.writes.batchCommits, 1, 'Doble clic en alumno solo debe disparar 1 batch.commit');
    assert.equal(h.openedWindows.length, 1, 'Solo debe abrirse una ventana de WhatsApp');
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('Carrera 4: Doble clic simultáneo en saveAdminAgendar respeta candado _savingAdminAgendar y no cierra modal por snapshot propio', async () => {
  const slot = futureIsoSlot(9, '15:00');
  const gate = createDeferred();
  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules() },
      admins: { adm_1: { active: true } },
      students: {
        stu_1: {
          uid: 'stu_1',
          dni: '34555666',
          firstName: 'Mateo',
          lastName: 'Silva',
          email: 'mateo@mail.com',
          birthDate: '1992-03-03',
          residenceTz: ARG_TZ,
          processStatus: 'Activo'
        }
      }
    }
  });

  engine.hooks.beforeBatchCommit = async () => {
    // Mientras se guarda, llega un snapshot que contiene el slot recién ocupado
    engine.setStoredDoc('appointments', 'race_other', {
      studentId: 'stu_1',
      start: slot.start,
      end: slot.end,
      tz: ARG_TZ,
      status: 'Confirmado',
      modality: 'suelta',
      recurrence: null,
      seriesId: null,
      isLastSession: false,
      note: ''
    });
    engine.emitCollectionChange('appointments');
    await gate.promise;
  };

  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks();
    await h.app.hydrateSessionForUser({ uid: 'adm_1', email: 'admin@mail.com' });
    const noteEl = h.registerEl('ag-note', 'INPUT', h.modalBoxEl);
    noteEl.value = 'Desde admin';
    h.app.openAdminAgendar(slot.start, slot.end);
    engine.resetMetrics();

    const p1 = h.app.saveAdminAgendar({ preventDefault() {} });
    const p2 = h.app.saveAdminAgendar({ preventDefault() {} });
    await h.flushMicrotasks();
    // Al emitir el snapshot durante _savingAdminAgendar=true no debe emitir toast de conflicto ajeno
    h.flushRaf();
    assert.ok(!h.toasts.some((t) => /acaba de ser reservado/i.test(t.msg)));

    gate.resolve();
    await Promise.all([p1, p2]);
    assert.equal(engine.metrics.writes.batchCommits, 1);
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('Carrera 5: Serie fija con ocupación concurrente parcial reserva solo libres; ocupación total aborta sin escribir', async () => {
  const slot1 = futureIsoSlot(10, '10:00');
  const slot2 = futureIsoSlot(17, '10:00');
  const slot3 = futureIsoSlot(24, '10:00');
  const slot4 = futureIsoSlot(31, '10:00');

  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: { ...makeTestRules(), defaultFixedCount: 4, allowStudentFixed: true } },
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
      }
    }
  });

  // 2do encuentro ocupado concurrentemente justo al confirmar
  engine.hooks.beforeGetDocsFromServer = ({ target }) => {
    if (target.col === 'bookedSlots') {
      engine.setStoredDoc('bookedSlots', 'taken_wk2', {
        start: slot2.start,
        end: slot2.end,
        status: 'Confirmado',
        ownerUid: 'other'
      });
    }
  };

  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks();
    await h.app.hydrateSessionForUser({ uid: 'stu_1', email: 'dni.33111222@alumnos.licflavia.app' });
    const noteEl = h.registerEl('f-note', 'INPUT', h.appEl);
    noteEl.value = 'Serie semanal';
    h.app.state.bookingSlot = { start: slot1.start, end: slot1.end };
    h.app.state.bookingMod = 'semanal';

    await h.app.confirmStudentBooking({ preventDefault() {} });

    const createdAppts = [...(engine.store.get('appointments')?.values() || [])].filter(
      (a) => a.studentId === 'stu_1'
    );
    assert.equal(createdAppts.length, 3, 'Debe crear exactamente los 3 encuentros libres saltando el 2do ocupado');
    assert.deepEqual(
      createdAppts.map((a) => a.start).sort(),
      [slot1.start, slot3.start, slot4.start].sort()
    );
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('Carrera 6: Registro simultáneo de DNI duplicado en transacción revierte el usuario en Auth sin dejar huérfano', async () => {
  const engine = createMockFirebaseEngine({
    initialData: {
      // dniIndex ya fue reclamado por otro registro en paralelo justo después de crear Auth
      dniIndex: { '40123456': { uid: 'uid_winner' } }
    }
  });

  const { mod: fb, cleanup } = await loadFirebaseModule({ engine });
  try {
    await assert.rejects(
      () =>
        fb.registerStudentAccount({
          email: 'nuevo@mail.com',
          dni: '40.123.456',
          firstName: 'Juan',
          lastName: 'Pérez',
          birthDate: '1998-04-10',
          residenceTz: ARG_TZ
        }),
      (err) => err.code === 'DNI_EXISTS'
    );

    // Usuario creado en Auth debe haberse revertido con deleteUser y no existir perfil en students
    assert.equal(engine.metrics.writes.createUser, 1);
    assert.equal(engine.metrics.writes.deleteUser, 1);
    assert.equal(engine.usersByEmail.has('dni.40123456@alumnos.licflavia.app'), false);
    assert.equal(engine.store.get('students')?.size || 0, 0);
    // El registro ganador en dniIndex permanece intacto
    assert.deepEqual(engine.getStoredDoc('dniIndex', '40123456'), { uid: 'uid_winner' });
  } finally {
    cleanup();
  }
});

test('Carrera 7: _registering bloquea onAuthStateChanged prematuro durante alta para no marcar cuenta como orphan', async () => {
  const txGate = createDeferred();
  const engine = createMockFirebaseEngine({
    initialData: { config: { rules: makeTestRules() } }
  });

  engine.hooks.beforeRunTransaction = async () => {
    await txGate.promise;
  };

  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks();
    h.registerEl('reg-dni', 'INPUT', h.appEl).value = '41999888';
    h.registerEl('reg-name', 'INPUT', h.appEl).value = 'Camila';
    h.registerEl('reg-last', 'INPUT', h.appEl).value = 'Vega';
    h.registerEl('reg-email', 'INPUT', h.appEl).value = 'camila@mail.com';
    h.registerEl('reg-birth', 'INPUT', h.appEl).value = '1997-08-20';
    h.registerEl('reg-tz', 'SELECT', h.appEl).value = 'Europe/Madrid';

    // Inicia registro: createUser dispara onAuthStateChanged ANTES de que exista students/{uid}
    const regPromise = h.app.handleRegister({ preventDefault() {} });
    await h.flushMicrotasks();

    assert.equal(h.app.isRegistering(), true);
    assert.notEqual(h.app.state.session?.role, 'orphan', 'No debe clasificarse como orphan mientras la transacción sigue en curso');

    txGate.resolve();
    await regPromise;

    assert.equal(h.app.isRegistering(), false);
    assert.equal(h.app.state.session?.role, 'student');
    assert.equal(h.app.state.viewTz, 'Europe/Madrid');
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('Carrera 8: Snapshot en vivo limpia bookingSlot / cierra modal / borra recibo si otro usuario ocupa o cancela el turno', async () => {
  const slot = futureIsoSlot(6, '14:00');
  const ownAppt = {
    studentId: 'stu_1',
    start: slot.start,
    end: slot.end,
    tz: ARG_TZ,
    status: 'Confirmado',
    modality: 'suelta',
    recurrence: null,
    seriesId: null,
    isLastSession: false,
    note: ''
  };
  const slotOther = futureIsoSlot(6, '16:00');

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
        }
      },
      appointments: { appt_1: ownAppt },
      bookedSlots: {
        appt_1: { start: slot.start, end: slot.end, status: 'Confirmado', ownerUid: 'stu_1' }
      }
    }
  });

  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks();
    await h.app.hydrateSessionForUser({ uid: 'stu_1', email: 'dni.33111222@alumnos.licflavia.app' });

    // A) Otro alumno reserva el slot que estaba seleccionado en bookingSlot
    h.app.state.bookingSlot = { start: slotOther.start, end: slotOther.end };
    engine.setStoredDoc('bookedSlots', 'taken_now', {
      start: slotOther.start,
      end: slotOther.end,
      status: 'Confirmado',
      ownerUid: 'stu_2'
    });
    engine.emitCollectionChange('bookedSlots');
    h.flushRaf();
    assert.equal(h.app.state.bookingSlot, null, 'Debe limpiar bookingSlot ocupado por terceros');

    // B) El alumno tiene abierto el modal cambiarTurno y recibo, y admin cancela ese turno
    h.app.state.receipt = { id: 'appt_1', ...ownAppt };
    h.app.openCambiarTurno('appt_1', 'student');
    assert.equal(h.app.getActiveModal().type, 'cambiarTurno');

    engine.setStoredDoc('appointments', 'appt_1', { ...ownAppt, status: 'Cancelado' });
    engine.emitCollectionChange('appointments');
    h.flushRaf();

    assert.equal(h.app.state.receipt, null, 'Debe limpiar el recibo si el turno fue cancelado remotamente');
    assert.equal(h.app.getActiveModal().type, null, 'Debe cerrar el modal cambiarTurno si el turno fue cancelado');
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('Carrera 9: Render diferido mientras el usuario edita un campo + deduplicación de syncRulesFromDb en vuelo', async () => {
  const rulesGate = createDeferred();
  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules() },
      admins: { adm_1: { active: true } },
      students: {
        stu_1: {
          uid: 'stu_1',
          dni: '30111222',
          firstName: 'Ana',
          lastName: 'Pérez',
          email: 'ana@mail.com',
          birthDate: '1991-01-01',
          residenceTz: ARG_TZ,
          processStatus: 'Activo'
        }
      }
    }
  });

  engine.hooks.beforeGetDoc = async ({ ref }) => {
    if (ref.col === 'config' && ref.id === 'rules') {
      await rulesGate.promise;
    }
  };

  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks();
    await h.app.hydrateSessionForUser({ uid: 'adm_1', email: 'admin@mail.com' });

    // 1) Deduplicación de syncRulesFromDb(false) en vuelo: 3 llamadas concurrentes -> 1 sola lectura
    engine.resetMetrics();
    const s1 = h.app.syncRulesFromDb(false);
    const s2 = h.app.syncRulesFromDb(false);
    const s3 = h.app.syncRulesFromDb(false);
    await h.flushMicrotasks();
    rulesGate.resolve();
    await Promise.all([s1, s2, s3]);
    assert.equal(engine.metrics.reads.getDoc, 1, 'Llamadas concurrentes no forzadas a syncRulesFromDb deben compartir 1 sola lectura');

    // 2) Render diferido mientras el usuario escribe en un input dentro de #app
    const input = h.registerEl('some-input', 'INPUT', h.appEl);
    input.focus();
    h.resetRenderCount();
    h.app.scheduleLiveRender('students');
    h.flushRaf();
    assert.equal(h.getRenderCount(), 0, 'No debe destruir el DOM mientras el foco está en un campo editable');
    assert.equal(h.app.isDeferredLiveRender(), true);

    // 3) Al salir del foco (focusout), el render diferido se ejecuta sin perder cambios
    h.document.activeElement = null;
    h.appEl.dispatchEvent({ type: 'focusout' });
    await new Promise((r) => setTimeout(r, 10));
    h.flushRaf();
    assert.equal(h.app.isDeferredLiveRender(), false);
    assert.equal(h.getRenderCount(), 1);
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('Carrera 10: proposeRulesChange consulta turnos frescos del servidor antes de guardar para no omitir reservas recién hechas', async () => {
  const slot = futureIsoSlot(5, '10:00');
  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules() },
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
      }
    }
  });

  // El cliente admin aún no vio el turno en memoria, pero el servidor ya tiene una reserva recién confirmada
  engine.hooks.beforeGetDocsFromServer = ({ target }) => {
    if (target.col === 'appointments') {
      engine.setStoredDoc('appointments', 'brand_new_appt', {
        studentId: 'stu_1',
        start: slot.start,
        end: slot.end,
        tz: ARG_TZ,
        status: 'Confirmado',
        modality: 'suelta',
        recurrence: null,
        seriesId: null,
        isLastSession: false,
        note: ''
      });
    }
  };

  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks();
    await h.app.hydrateSessionForUser({ uid: 'adm_1', email: 'admin@mail.com' });
    assert.equal(h.app.state.appts.length, 0);

    const candidate = { ...makeTestRules(), blocked: [slot.dateStr] };
    engine.resetMetrics();

    await h.app.proposeRulesChange(candidate, {
      changeTitle: `Bloquear ${slot.dateStr}`,
      successMsg: 'Bloqueado'
    });

    // Debe haber consultado el servidor, detectado el turno recién reservado y abierto el modal de impacto SIN guardar aún
    assert.equal(engine.metrics.reads.getDocsFromServer, 1);
    assert.equal(engine.metrics.writes.setDoc, 0, 'No debe guardar silenciosamente si apareció un turno afectado en el servidor');
    assert.equal(h.app.getActiveModal().type, 'rulesImpact');
    assert.equal(h.app.getPendingRulesImpact().impact.count, 1);
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

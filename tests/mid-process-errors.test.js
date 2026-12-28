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

test('Errores en medio de proceso 1: fallo de red/permisos en transacción de registro revierte Auth incluso si deleteUser falla', async () => {
  const engine = createMockFirebaseEngine();
  engine.hooks.beforeTransactionCommit = () => {
    const err = new Error('permission-denied');
    err.code = 'permission-denied';
    throw err;
  };
  engine.hooks.beforeDeleteUser = () => {
    throw new Error('auth/requires-recent-login');
  };

  const { mod: fb, cleanup } = await loadFirebaseModule({ engine });
  try {
    // Aunque el rollback deleteUser falle, debe propagarse el error original de la transacción
    await assert.rejects(
      () =>
        fb.registerStudentAccount({
          email: 'error@mail.com',
          dni: '35111222',
          firstName: 'María',
          lastName: 'Sol',
          birthDate: '1993-02-02',
          residenceTz: ARG_TZ
        }),
      (err) => err.code === 'permission-denied'
    );
    assert.equal(engine.metrics.writes.createUser, 1);
    assert.equal(engine.metrics.writes.deleteUser, 1, 'Debe intentar revertir el usuario en Auth');
    assert.equal(engine.store.get('students')?.size || 0, 0);
    assert.equal(engine.store.get('dniIndex')?.size || 0, 0);
  } finally {
    cleanup();
  }
});

test('Errores en medio de proceso 2: persistCandidateRules no muta state.rules ni guarda caché local si falla saveClinicRules', async () => {
  const initialRules = makeTestRules();
  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: initialRules },
      admins: { adm_1: { active: true } }
    }
  });
  engine.hooks.beforeSetDoc = ({ ref }) => {
    if (ref.col === 'config' && ref.id === 'rules') {
      const err = new Error('permission-denied');
      err.code = 'permission-denied';
      throw err;
    }
  };

  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks();
    await h.app.hydrateSessionForUser({ uid: 'adm_1', email: 'admin@mail.com' });

    const beforeDuration = h.app.state.rules.duration;
    const candidate = { ...initialRules, duration: 90, blocked: ['2099-01-01'] };
    const ok = await h.app.persistCandidateRules(candidate, 'Guardado');

    assert.equal(ok, false);
    assert.equal(h.app.state.rules.duration, beforeDuration, 'Debe mantener duration de la BD sin cambios');
    assert.deepEqual(h.app.state.rules.blocked, [], 'Debe mantener blocked de la BD sin cambios');
    assert.equal(h.localStorage.getItem('flavia_rules_v1'), null, 'No debe guardar caché local de reglas');
    assert.ok(h.toasts.some((t) => /permisos/i.test(t.msg)));
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('Errores en medio de proceso 3: applyCancelFlow revierte estado, notas, isLastSession, busySlots, processStatus y receipt si falla el batch', async () => {
  const f1 = futureIso(4, '10:00');
  const f2 = futureIso(11, '10:00');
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
      appointments: {
        s1: { studentId: 'stu_1', start: f1.start, end: f1.end, tz: ARG_TZ, status: 'Confirmado', modality: 'fija', recurrence: 'semanal', seriesId: 'ser_1', isLastSession: false, note: 'Original 1' },
        s2: { studentId: 'stu_1', start: f2.start, end: f2.end, tz: ARG_TZ, status: 'Confirmado', modality: 'fija', recurrence: 'semanal', seriesId: 'ser_1', isLastSession: false, note: 'Original 2' }
      },
      bookedSlots: {
        s1: { start: f1.start, end: f1.end, status: 'Confirmado', ownerUid: 'stu_1' },
        s2: { start: f2.start, end: f2.end, status: 'Confirmado', ownerUid: 'stu_1' }
      }
    }
  });

  engine.hooks.beforeBatchCommit = () => {
    const err = new Error('unavailable');
    err.code = 'auth/network-request-failed';
    throw err;
  };

  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks();
    await h.app.hydrateSessionForUser({ uid: 'stu_1', email: 'dni.33111222@alumnos.licflavia.app' });

    const s1 = h.app.state.appts.find((a) => a.id === 's1');
    h.app.state.receipt = s1;
    h.registerEl('__cscope_checked__', 'INPUT').value = 'series';
    h.registerEl('c-last', 'INPUT').checked = true;
    h.registerEl('c-note', 'INPUT').value = 'Motivo de cierre';

    await h.app.applyCancelFlow({ preventDefault() {} }, 's1', 'student');

    // Todo debe quedar exactamente revertido a su estado previo
    const afterS1 = h.app.state.appts.find((a) => a.id === 's1');
    const afterS2 = h.app.state.appts.find((a) => a.id === 's2');
    assert.equal(afterS1.status, 'Confirmado');
    assert.equal(afterS2.status, 'Confirmado');
    assert.equal(afterS1.note, 'Original 1');
    assert.equal(afterS2.note, 'Original 2');
    assert.equal(afterS1.isLastSession, false);
    assert.equal(h.app.state.students[0].processStatus, 'Activo');
    assert.equal(h.app.state.busySlots.length, 2);
    assert.equal(h.app.state.receipt?.id, 's1');
    assert.ok(h.toasts.some((t) => /Sin conexión/i.test(t.msg)));
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('Errores en medio de proceso 4: applyCambiarTurno revierte fecha/hora/tz y busySlots si falla rescheduleAppointmentDoc', async () => {
  const oldSlot = futureIso(4, '10:00');
  const newSlot = futureIso(6, '15:00');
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
      appointments: {
        a1: { studentId: 'stu_1', start: oldSlot.start, end: oldSlot.end, tz: ARG_TZ, status: 'Confirmado', modality: 'suelta', recurrence: null, seriesId: null, isLastSession: false, note: '' }
      },
      bookedSlots: {
        a1: { start: oldSlot.start, end: oldSlot.end, status: 'Confirmado', ownerUid: 'stu_1' }
      }
    }
  });

  engine.hooks.beforeBatchCommit = () => {
    const err = new Error('permission-denied');
    err.code = 'permission-denied';
    throw err;
  };

  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks();
    await h.app.hydrateSessionForUser({ uid: 'stu_1', email: 'dni.33111222@alumnos.licflavia.app' });
    h.app.setRdraft({ id: 'a1', date: newSlot.dateStr, by: 'student' });

    await h.app.applyCambiarTurno(newSlot.start, newSlot.end, 'Europe/Madrid');

    const a1 = h.app.state.appts.find((a) => a.id === 'a1');
    const b1 = h.app.state.busySlots.find((s) => s.id === 'a1');
    assert.equal(a1.start, oldSlot.start);
    assert.equal(a1.end, oldSlot.end);
    assert.equal(a1.tz, ARG_TZ);
    assert.equal(b1.start, oldSlot.start);
    assert.ok(h.toasts.some((t) => /permisos/i.test(t.msg)));
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('Errores en medio de proceso 5: confirmStudentBooking falla al escribir batch (cierra popup y limpia busy) y fallback cuando popup es bloqueado', async () => {
  const slot = futureIso(5, '10:00');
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

  // A) Fallo al escribir el batch tras pre-abrir ventana WhatsApp
  engine.hooks.beforeBatchCommit = () => {
    throw new Error('batch-network-crash');
  };

  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks();
    await h.app.hydrateSessionForUser({ uid: 'stu_1', email: 'dni.33111222@alumnos.licflavia.app' });
    h.registerEl('f-note', 'INPUT', h.appEl).value = 'Nota';
    h.app.state.bookingSlot = { start: slot.start, end: slot.end };
    h.app.state.bookingMod = 'suelta';

    await h.app.confirmStudentBooking({ preventDefault() {} });

    assert.equal(h.app.state.busy, false);
    assert.equal(h.app.state.receipt, null);
    assert.equal(h.app.state.appts.length, 0);
    assert.equal(h.openedWindows[0].closed, true, 'Debe cerrar la ventana pre-abierta si falla el guardado');

    // B) Ahora el batch funciona, pero el navegador bloquea window.open -> debe abrir modal fallback de WhatsApp
    delete engine.hooks.beforeBatchCommit;
    h.window.open = () => null;
    h.app.state.bookingSlot = { start: slot.start, end: slot.end };

    await h.app.confirmStudentBooking({ preventDefault() {} });

    assert.equal(h.app.state.appts.length, 1);
    assert.ok(h.app.state.receipt);
    assert.equal(h.app.getActiveModal().type, 'whatsapp', 'Debe abrir modal fallback cuando el navegador bloquea el popup');
    assert.match(h.modalBoxEl.innerHTML, /bloqueó la apertura automática/i);
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('Errores en medio de proceso 6: rollbacks de saveStudentProfile, saveAdminNotes, saveAdminStudentData y toggleAltaAlumno', async () => {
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
      },
      studentNotes: {
        stu_1: { notes: 'Nota previa' }
      }
    }
  });

  const failWrite = () => {
    const err = new Error('permission-denied');
    err.code = 'permission-denied';
    throw err;
  };
  engine.hooks.beforeUpdateDoc = failWrite;
  engine.hooks.beforeSetDoc = failWrite;

  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks();

    // 1) Student: saveStudentProfile revierte email, residenceTz y viewTz
    await h.app.hydrateSessionForUser({ uid: 'stu_1', email: 'dni.33111222@alumnos.licflavia.app' });
    h.registerEl('prof-email', 'INPUT', h.appEl).value = 'nuevo@mail.com';
    h.registerEl('prof-tz', 'SELECT', h.appEl).value = 'Europe/Madrid';
    await h.app.saveStudentProfile({ preventDefault() {} });
    assert.equal(h.app.state.students[0].email, 'lucia@mail.com');
    assert.equal(h.app.state.students[0].residenceTz, ARG_TZ);
    assert.equal(h.app.state.viewTz, ARG_TZ);
    assert.equal(h.app.state.busy, false);

    // 2) Admin: saveAdminNotes, saveAdminStudentData y toggleAltaAlumno revierten en fallo
    await h.app.hydrateSessionForUser({ uid: 'adm_1', email: 'admin@mail.com' });

    h.registerEl('ficha-notes', 'TEXTAREA', h.modalBoxEl).value = 'Nota que falla';
    await h.app.saveAdminNotes('stu_1');
    assert.equal(h.app.state.students[0].notes, 'Nota previa');
    assert.equal(h.app.getAdminNotesMap().get('stu_1'), 'Nota previa');

    h.registerEl('ficha-email', 'INPUT', h.modalBoxEl).value = 'falla@mail.com';
    h.registerEl('ficha-tz', 'SELECT', h.modalBoxEl).value = 'America/New_York';
    await h.app.saveAdminStudentData({ preventDefault() {} }, 'stu_1');
    assert.equal(h.app.state.students[0].email, 'lucia@mail.com');
    assert.equal(h.app.state.students[0].residenceTz, ARG_TZ);

    h.app.toggleAltaAlumno('stu_1');
    await h.app.runConfirmedAction();
    assert.equal(h.app.state.students[0].processStatus, 'Activo');
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('Errores en medio de proceso 7: fallback offline de getFreshDoc/getFreshDocs, errores en onSnapshot inicial y unsub que lanza', async () => {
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

  // Simular offline en llamadas *FromServer -> debe caer a caché local getDoc/getDocs
  engine.hooks.beforeGetDocFromServer = () => {
    throw new Error('offline-server-unreachable');
  };
  engine.hooks.beforeGetDocsFromServer = () => {
    throw new Error('offline-server-unreachable');
  };

  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  try {
    const rules = await fb.loadClinicRules(true);
    assert.equal(rules.duration, 50, 'loadClinicRules(true) debe hacer fallback a getDoc si el servidor falla');
    assert.equal(engine.metrics.reads.getDocFromServer, 1);
    assert.equal(engine.metrics.reads.getDoc, 1);

    const ws = await fb.loadStudentWorkspace('stu_1');
    assert.equal(ws.student?.id, 'stu_1', 'loadStudentWorkspace debe caer a caché local si el servidor falla');
    assert.equal(engine.metrics.reads.getDocs, 2);

    // Si tanto servidor como caché fallan, propaga el error
    engine.hooks.beforeGetDoc = () => {
      throw new Error('cache-corrupted');
    };
    await assert.rejects(() => fb.loadClinicRules(true), /cache-corrupted/);
  } finally {
    cleanupFb();
  }

  // Listener que falla en la hidratación inicial NO debe dejar state.loading congelado en true
  const engineErr = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules() },
      students: {
        stu_err: {
          uid: 'stu_err',
          dni: '33999000',
          firstName: 'Test',
          lastName: 'Error',
          email: 'err@mail.com',
          birthDate: '1990-01-01',
          residenceTz: ARG_TZ,
          processStatus: 'Activo'
        }
      }
    }
  });
  let unsubAttempts = 0;
  engineErr.hooks.onSnapshotSubscribe = (listener) => {
    if (listener.targetKey === 'appointments') {
      return { initialError: Object.assign(new Error('permission-denied'), { code: 'permission-denied' }) };
    }
    return null;
  };
  engineErr.hooks.onUnsubscribe = () => {
    unsubAttempts += 1;
    throw new Error('unsub-error');
  };

  const { mod: fb2, cleanup: cleanupFb2 } = await loadFirebaseModule({ engine: engineErr });
  const h2 = await loadAppModule({ backend: fb2, manualRaf: true });
  try {
    await h2.flushMicrotasks();
    await h2.app.hydrateSessionForUser({ uid: 'stu_err', email: 'err@mail.com' });
    assert.equal(h2.app.state.loading, false, 'Error en onSnapshot inicial debe destrabar state.loading');
    assert.ok(h2.toasts.some((t) => /permisos/i.test(t.msg)));

    // stopWorkspaceListeners debe seguir cerrando todos los listeners aunque uno lance excepción
    unsubAttempts = 0;
    assert.doesNotThrow(() => h2.app.stopWorkspaceListeners());
    assert.ok(unsubAttempts >= 1);
  } finally {
    h2.cleanup();
    cleanupFb2();
  }
});

test('Errores en medio de proceso 8: localStorage corrupto/QuotaExceeded, fallback de proposeRulesChange y errores de Auth', async () => {
  const slot = futureIso(5, '10:00');
  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules() },
      admins: { adm_1: { active: true } },
      students: {
        stu_1: { uid: 'stu_1', dni: '33111222', firstName: 'Lucía', lastName: 'Gómez', email: 'l@m.com', birthDate: '1990-01-01', residenceTz: ARG_TZ, processStatus: 'Activo' }
      },
      appointments: {
        a1: { studentId: 'stu_1', start: slot.start, end: slot.end, tz: ARG_TZ, status: 'Confirmado', modality: 'suelta', recurrence: null, seriesId: null, isLastSession: false, note: '' }
      }
    }
  });

  // Simular fallo total al pedir turnos frescos del servidor en proposeRulesChange -> debe usar state.appts en memoria
  engine.hooks.beforeGetDocsFromServer = () => {
    throw new Error('network-down');
  };
  engine.hooks.beforeGetDocs = () => {
    throw new Error('cache-down');
  };

  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({
    engine,
    env: {
      VITE_APP_ENV: 'development',
      VITE_DEV_ADMIN_EMAIL: 'dev@flavia.test',
      VITE_DEV_ADMIN_PASSWORD: 'secret-dev-password'
    }
  });
  const h = await loadAppModule({
    backend: fb,
    manualRaf: true,
    initialStorage: {
      flavia_ui_v1: '{json-corrupto',
      flavia_rules_v1: '{json-corrupto'
    },
    storageThrowOnSet: true
  });

  try {
    await h.flushMicrotasks();
    // Arranca sin caerse pese a localStorage corrupto y QuotaExceededError, y carga reglas desde la BD
    assert.equal(h.app.state.rules.duration, 50);
    assert.equal(h.localStorage.getItem('flavia_rules_v1'), null);

    // Hidratar admin y poblar turno en memoria
    await h.app.hydrateSessionForUser({ uid: 'adm_1', email: 'admin@mail.com' });
    assert.equal(h.app.state.appts.length, 1);

    // Aunque fetchFutureActiveAppointments falle, proposeRulesChange usa state.appts y advierte del conflicto
    await h.app.proposeRulesChange(
      { ...makeTestRules(), blocked: [slot.dateStr] },
      { changeTitle: `Bloquear ${slot.dateStr}`, successMsg: 'Ok' }
    );
    assert.equal(h.app.getActiveModal().type, 'rulesImpact');
    assert.equal(h.app.getPendingRulesImpact().impact.count, 1);

    // signInStudentByDni traduce user-not-found a DNI_NOT_FOUND, pero preserva network-request-failed
    await assert.rejects(() => fb.signInStudentByDni('99999999'), (err) => err.code === 'DNI_NOT_FOUND');

    engine.hooks.beforeSignIn = () => {
      const err = new Error('auth/network-request-failed');
      err.code = 'auth/network-request-failed';
      throw err;
    };
    await assert.rejects(() => fb.signInStudentByDni('99999999'), (err) => err.code === 'auth/network-request-failed');
    delete engine.hooks.beforeSignIn;

    // signInDevAdmin crea automáticamente la cuenta si no existe; si creación falla, devuelve error original
    engine.clearAuthListeners();
    const createdDev = await fb.signInDevAdmin();
    assert.equal(createdDev.email, 'dev@flavia.test');
  } finally {
    engine.clearAuthListeners();
    h.cleanup();
    cleanupFb();
  }
});

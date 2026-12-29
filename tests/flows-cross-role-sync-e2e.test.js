import test from 'node:test';
import assert from 'node:assert/strict';
import { ARG_TZ, parts } from '../src/domain.js';
import { makeTestRules } from './helpers/test-fixtures.js';
import {
  createMockFirebaseEngine,
  loadFirebaseModule,
  loadAppModule
} from './helpers/runtime-harness.js';

async function mountClient(engine, env = {}) {
  const clientAuth = engine.createClientAuth();
  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({
    engine,
    env,
    authApi: clientAuth
  });
  const h = await loadAppModule({ backend: fb, env, manualRaf: true });
  return {
    h,
    fb,
    clientAuth,
    cleanup() {
      h.cleanup();
      cleanupFb();
    }
  };
}

test('Flujo E2E Multi-rol 1: Ciclo completo Alumno <-> Admin sincronizado en tiempo real (registro, reserva, reprogramación, notas privadas y cierre)', async () => {
  const engine = createMockFirebaseEngine({
    initialUsers: [
      { uid: 'adm_1', email: 'admin@consejeriafamiliar.online', password: 'AdminPassword1!' }
    ],
    initialData: {
      config: { rules: makeTestRules() },
      admins: { adm_1: { active: true } }
    }
  });

  const adminClient = await mountClient(engine);
  const studentClient = await mountClient(engine);

  try {
    await adminClient.h.flushMicrotasks(8);
    await studentClient.h.flushMicrotasks(8);

    // 1) Admin inicia sesión y queda escuchando el consultorio en vivo
    adminClient.h.registerEl('adm-email', 'INPUT', adminClient.h.appEl).value = 'admin@consejeriafamiliar.online';
    adminClient.h.registerEl('adm-pass', 'INPUT', adminClient.h.appEl).value = 'AdminPassword1!';
    await adminClient.h.app.handleAdminLogin({ preventDefault() { } });
    await adminClient.h.flushMicrotasks(8);

    assert.equal(adminClient.h.app.state.session?.role, 'admin');
    assert.equal(adminClient.h.app.state.students.length, 0);

    // 2) En paralelo, un nuevo consultante se registra por DNI -> Admin lo recibe en tiempo real
    studentClient.h.registerEl('reg-name', 'INPUT', studentClient.h.appEl).value = 'Julián';
    studentClient.h.registerEl('reg-last', 'INPUT', studentClient.h.appEl).value = 'Castro';
    studentClient.h.registerEl('reg-dni', 'INPUT', studentClient.h.appEl).value = '39123456';
    studentClient.h.registerEl('reg-email', 'INPUT', studentClient.h.appEl).value = 'julian@mail.com';
    studentClient.h.registerEl('reg-birth', 'INPUT', studentClient.h.appEl).value = '1996-07-07';
    studentClient.h.registerEl('reg-tz', 'SELECT', studentClient.h.appEl).value = 'Europe/Madrid';

    await studentClient.h.app.handleRegister({ preventDefault() { } });
    await adminClient.h.flushMicrotasks(8);
    adminClient.h.flushRaf();

    const studentUid = studentClient.h.app.state.session.uid;
    assert.equal(adminClient.h.app.state.students.length, 1);
    assert.equal(adminClient.h.app.state.students[0].id, studentUid);
    assert.equal(adminClient.h.app.state.students[0].firstName, 'Julián');

    // 3) Consultante reserva un turno -> aparece instantáneamente en la agenda y busySlots del Admin
    const freeSlots = studentClient.h.app.getFreeSlots('Europe/Madrid');
    assert.ok(freeSlots.length >= 2);
    const slot1 = freeSlots[0];
    const slot2 = freeSlots[1];

    studentClient.h.app.selectBookingSlot(slot1.start, slot1.end);
    studentClient.h.registerEl('f-note', 'INPUT', studentClient.h.appEl).value = 'Consulta inicial';
    await studentClient.h.app.confirmStudentBooking({ preventDefault() { } });
    await adminClient.h.flushMicrotasks(8);
    adminClient.h.flushRaf();

    assert.equal(adminClient.h.app.state.appts.length, 1);
    const apptId = adminClient.h.app.state.appts[0].id;
    assert.equal(adminClient.h.app.state.appts[0].start, slot1.start);
    assert.equal(adminClient.h.app.state.busySlots.some((b) => b.id === apptId), true);

    // 4) Admin reprograma el turno -> el Consultante recibe el nuevo horario en vivo sin recargar
    adminClient.h.app.openCambiarTurno(apptId, 'admin');
    await adminClient.h.app.applyCambiarTurno(slot2.start, slot2.end, 'Europe/Madrid');
    await studentClient.h.flushMicrotasks(8);
    studentClient.h.flushRaf();

    assert.equal(studentClient.h.app.state.appts[0].start, slot2.start);
    assert.equal(studentClient.h.app.state.appts[0].status, 'Confirmado');

    // 5) Admin escribe notas clínicas privadas -> nunca se filtran al cliente del consultante
    adminClient.h.app.openFicha(studentUid);
    adminClient.h.registerEl('ficha-notes', 'TEXTAREA', adminClient.h.modalBoxEl).value = 'Nota clínica confidencial';
    await adminClient.h.app.saveAdminNotes(studentUid);
    await studentClient.h.flushMicrotasks(8);
    studentClient.h.flushRaf();

    assert.equal(adminClient.h.app.state.students[0].notes, 'Nota clínica confidencial');
    assert.equal(studentClient.h.app.state.students[0].notes, '', 'Las notas privadas nunca deben llegar al espacio alumno');

    // 6) Admin cancela el turno como última sesión (Alta) -> el Consultante ve Cancelado y Alta en vivo
    adminClient.h.app.openCancelFlow(apptId, 'admin');
    adminClient.h.registerEl('c-last', 'INPUT', adminClient.h.modalBoxEl).checked = true;
    adminClient.h.registerEl('c-note', 'INPUT', adminClient.h.modalBoxEl).value = 'Cierre acordado';
    await adminClient.h.app.applyCancelFlow({ preventDefault() { } }, apptId, 'admin');
    await studentClient.h.flushMicrotasks(8);
    studentClient.h.flushRaf();

    assert.equal(studentClient.h.app.state.appts[0].status, 'Cancelado');
    assert.equal(studentClient.h.app.state.appts[0].isLastSession, true);
    assert.equal(studentClient.h.app.state.students[0].processStatus, 'Alta');
  } finally {
    studentClient.cleanup();
    adminClient.cleanup();
  }
});

test('Flujo E2E Multi-rol 2: Dos consultantes compiten por el mismo slot y Admin bloquea un día en vivo', async () => {
  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules() },
      admins: { adm_1: { active: true } },
      students: {
        stu_1: {
          uid: 'stu_1',
          dni: '30111222',
          firstName: 'Ana',
          lastName: 'Gómez',
          email: 'ana@mail.com',
          birthDate: '1991-01-01',
          residenceTz: ARG_TZ,
          processStatus: 'Activo'
        },
        stu_2: {
          uid: 'stu_2',
          dni: '30222333',
          firstName: 'Bruno',
          lastName: 'Díaz',
          email: 'bruno@mail.com',
          birthDate: '1992-02-02',
          residenceTz: ARG_TZ,
          processStatus: 'Activo'
        }
      }
    }
  });

  const adminClient = await mountClient(engine);
  const stu1Client = await mountClient(engine);
  const stu2Client = await mountClient(engine);

  try {
    await Promise.all([
      adminClient.h.flushMicrotasks(8),
      stu1Client.h.flushMicrotasks(8),
      stu2Client.h.flushMicrotasks(8)
    ]);

    await adminClient.h.app.hydrateSessionForUser({ uid: 'adm_1', email: 'admin@mail.com' });
    await stu1Client.h.app.hydrateSessionForUser({ uid: 'stu_1', email: 'dni.30111222@alumnos.licflavia.app' });
    await stu2Client.h.app.hydrateSessionForUser({ uid: 'stu_2', email: 'dni.30222333@alumnos.licflavia.app' });

    // Ambos consultantes seleccionan el mismo slot libre
    const slots = stu1Client.h.app.getFreeSlots(ARG_TZ);
    const contested = slots[0];
    const laterSlotDifferentDay = slots.find((s) => s.argDate !== contested.argDate);
    assert.ok(laterSlotDifferentDay, 'Debe existir al menos otro día con turnos disponibles');

    stu1Client.h.app.selectBookingSlot(contested.start, contested.end);
    stu2Client.h.app.selectBookingSlot(contested.start, contested.end);

    // Consultante 1 confirma primero -> Consultante 2 recibe snapshot en vivo y se limpia su bookingSlot
    stu1Client.h.registerEl('f-note', 'INPUT', stu1Client.h.appEl).value = 'Turno Ana';
    await stu1Client.h.app.confirmStudentBooking({ preventDefault() { } });
    await stu2Client.h.flushMicrotasks(8);
    stu2Client.h.flushRaf();

    assert.equal(stu1Client.h.app.state.appts.length, 1);
    assert.equal(
      stu2Client.h.app.state.bookingSlot,
      null,
      'El segundo consultante debe perder la selección en vivo cuando el horario se ocupa'
    );
    assert.ok(stu2Client.h.toasts.some((t) => /acaba de ocuparse/i.test(t.msg)));

    // Admin bloquea la fecha del segundo día -> Consultante 2 deja de ver slots de ese día inmediatamente
    const dateToBlock = laterSlotDifferentDay.argDate;
    adminClient.h.app.setAdminTab('settings');
    adminClient.h.registerEl('b-d', 'INPUT', adminClient.h.appEl).value = dateToBlock;
    await adminClient.h.app.blockDate();
    await stu2Client.h.flushMicrotasks(8);
    stu2Client.h.flushRaf();

    assert.ok(stu2Client.h.app.state.rules.blocked.includes(dateToBlock));
    const slotsAfterBlock = stu2Client.h.app.getFreeSlots(ARG_TZ);
    assert.equal(
      slotsAfterBlock.some((s) => parts(s.start, ARG_TZ).date === dateToBlock),
      false,
      'Los turnos de una fecha bloqueada por Admin deben desaparecer en vivo para consultantes'
    );
  } finally {
    stu2Client.cleanup();
    stu1Client.cleanup();
    adminClient.cleanup();
  }
});

test('Flujo E2E Multi-rol 3: Acceso rápido Admin DEV, recuperación de contraseña y actualización manual refreshWorkspace', async () => {
  const devEnv = {
    VITE_APP_ENV: 'development',
    MODE: 'development',
    VITE_DEV_ADMIN_EMAIL: 'dev-admin@licflavia.local',
    VITE_DEV_ADMIN_PASSWORD: 'DevPassword123!'
  };

  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules() },
      students: {
        stu_1: {
          uid: 'stu_1',
          dni: '37999000',
          firstName: 'Clara',
          lastName: 'Silva',
          email: 'clara@mail.com',
          birthDate: '1995-10-20',
          residenceTz: ARG_TZ,
          processStatus: 'Activo'
        }
      }
    }
  });

  const devClient = await mountClient(engine, devEnv);

  try {
    await devClient.h.flushMicrotasks(8);

    // 1) Recuperación de contraseña desde pantalla de acceso admin
    devClient.h.app.toggleAdminLogin(true);
    devClient.h.registerEl('adm-email', 'INPUT', devClient.h.appEl).value = 'admin@consejeriafamiliar.online';
    await devClient.h.app.handleForgotPassword();
    assert.equal(engine.metrics.writes.resetPassword, 1);
    assert.ok(devClient.h.toasts.some((t) => /enlace para restablecer/i.test(t.msg)));

    // 2) Acceso rápido Admin DEV (autocrea usuario en Auth si no existe y entra sin doc en /admins)
    await devClient.h.app.handleDevQuickAdminLogin();
    await devClient.h.flushMicrotasks(8);

    assert.equal(devClient.h.app.state.session?.role, 'admin');
    assert.equal(devClient.h.app.state.session?.email, 'dev-admin@licflavia.local');
    assert.equal(devClient.h.app.state.students.length, 1);

    // 3) Inserción directa en BD (simulando cambio externo) + actualización manual refreshWorkspace
    engine.setStoredDoc('students', 'stu_2', {
      uid: 'stu_2',
      dni: '38000111',
      firstName: 'Tomás',
      lastName: 'Acosta',
      email: 'tomas@mail.com',
      birthDate: '1990-04-04',
      residenceTz: ARG_TZ,
      processStatus: 'Activo'
    });
    devClient.h.toasts.length = 0;
    await devClient.h.app.refreshWorkspace();
    await devClient.h.flushMicrotasks(8);

    assert.equal(devClient.h.app.state.students.length, 2);
    assert.ok(devClient.h.toasts.some((t) => /Agenda actualizada/i.test(t.msg)));
  } finally {
    devClient.cleanup();
  }
});

test('Flujo E2E Multi-rol 4: Disponibilidad compartida entre Argentina, España y Costa Rica + aislamiento al cambiar de usuario', async () => {
  const rules = makeTestRules({
    duration: 120,
    buffer: 0,
    minHours: 8,
    maxDays: 21,
    countries: [
      { name: 'Argentina', tz: ARG_TZ },
      { name: 'España', tz: 'Europe/Madrid' },
      { name: 'Costa Rica', tz: 'America/Costa_Rica' }
    ],
    weekly: {
      0: { on: false, blocks: [] },
      1: { on: false, blocks: [] },
      2: { on: true, blocks: [{ start: '10:00', end: '14:00' }] },
      3: { on: false, blocks: [] },
      4: { on: true, blocks: [{ start: '18:00', end: '22:00' }] }, // 20:00 Arg -> 00:00/01:00 viernes en España
      5: { on: false, blocks: [] },
      6: { on: false, blocks: [] }
    }
  });

  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules },
      students: {
        stu_arg: {
          uid: 'stu_arg',
          dni: '30100100',
          firstName: 'Yazmin',
          lastName: 'Arg',
          email: 'yaz@mail.com',
          birthDate: '1992-05-10',
          residenceTz: ARG_TZ,
          processStatus: 'Activo'
        },
        stu_es: {
          uid: 'stu_es',
          dni: '30200200',
          firstName: 'Manuel',
          lastName: 'Es',
          email: 'man@mail.com',
          birthDate: '1990-02-15',
          residenceTz: 'Europe/Madrid',
          processStatus: 'Activo'
        },
        stu_cr: {
          uid: 'stu_cr',
          dni: '30300300',
          firstName: 'Sofía',
          lastName: 'CR',
          email: 'sof@mail.com',
          birthDate: '1993-08-20',
          residenceTz: 'America/Costa_Rica',
          processStatus: 'Activo'
        }
      }
    }
  });

  const cArg = await mountClient(engine);
  const cEs = await mountClient(engine);
  const cCr = await mountClient(engine);

  try {
    await Promise.all([
      cArg.h.app.hydrateSessionForUser({ uid: 'stu_arg', email: 'dni.30100100@alumnos.licflavia.app' }),
      cEs.h.app.hydrateSessionForUser({ uid: 'stu_es', email: 'dni.30200200@alumnos.licflavia.app' }),
      cCr.h.app.hydrateSessionForUser({ uid: 'stu_cr', email: 'dni.30300300@alumnos.licflavia.app' })
    ]);
    await Promise.all([cArg.h.flushMicrotasks(8), cEs.h.flushMicrotasks(8), cCr.h.flushMicrotasks(8)]);

    // Los 3 consultantes ven exactamente los mismos turnos en UTC
    const slotsArg0 = cArg.h.app.getFreeSlots(ARG_TZ);
    const slotsEs0 = cEs.h.app.getFreeSlots('Europe/Madrid');
    const slotsCr0 = cCr.h.app.getFreeSlots('America/Costa_Rica');
    assert.deepEqual(
      slotsEs0.map((s) => s.start),
      slotsArg0.map((s) => s.start),
      'España y Argentina deben tener exactamente los mismos turnos UTC'
    );
    assert.deepEqual(
      slotsCr0.map((s) => s.start),
      slotsArg0.map((s) => s.start),
      'Costa Rica y Argentina deben tener exactamente los mismos turnos UTC'
    );

    // El turno de jueves 20:00 Arg cruza a viernes en España (argVsCliDiff === -1)
    const lateThuArg = slotsArg0.find((s) => s.argTime === '20:00');
    assert.ok(lateThuArg, 'Debe existir un turno a las 20:00 Arg');
    const lateThuInEs = slotsEs0.find((s) => s.start === lateThuArg.start);
    assert.ok(lateThuInEs);
    assert.notEqual(lateThuInEs.cliDate, lateThuArg.argDate, '20:00 Arg debe caer en el día siguiente en España');
    assert.equal(lateThuInEs.argVsCliDiff, -1);

    // Argentina reserva ese turno de 20:00 Arg -> desaparece al instante para España (incluyendo su viernes) y Costa Rica
    cArg.h.app.selectBookingSlot(lateThuArg.start, lateThuArg.end);
    cArg.h.registerEl('f-note', 'INPUT', cArg.h.appEl).value = 'Turno Arg';
    await cArg.h.app.confirmStudentBooking({ preventDefault() { } });
    await Promise.all([cArg.h.flushMicrotasks(8), cEs.h.flushMicrotasks(8), cCr.h.flushMicrotasks(8)]);

    const slotsEs1 = cEs.h.app.getFreeSlots('Europe/Madrid');
    const slotsCr1 = cCr.h.app.getFreeSlots('America/Costa_Rica');
    assert.equal(
      slotsEs1.some((s) => s.start === lateThuArg.start),
      false,
      'El turno reservado por Argentina debe desaparecer para España'
    );
    assert.equal(
      slotsEs1.some((s) => s.cliDate === lateThuInEs.cliDate),
      false,
      'Al ocuparse el único turno post-20:00 del jueves, ese viernes desaparece en España'
    );
    assert.equal(
      slotsCr1.some((s) => s.start === lateThuArg.start),
      false,
      'El turno reservado por Argentina debe desaparecer para Costa Rica'
    );

    // Costa Rica reserva otro turno -> desaparece para Argentina y España
    const crSlot = slotsCr1.find((s) => s.argTime === '10:00');
    assert.ok(crSlot);
    cCr.h.app.selectBookingSlot(crSlot.start, crSlot.end);
    cCr.h.registerEl('f-note', 'INPUT', cCr.h.appEl).value = 'Turno CR';
    await cCr.h.app.confirmStudentBooking({ preventDefault() { } });
    await Promise.all([cArg.h.flushMicrotasks(8), cEs.h.flushMicrotasks(8), cCr.h.flushMicrotasks(8)]);

    assert.equal(cArg.h.app.getFreeSlots(ARG_TZ).some((s) => s.start === crSlot.start), false);
    assert.equal(cEs.h.app.getFreeSlots('Europe/Madrid').some((s) => s.start === crSlot.start), false);

    // Cambio de usuario en la misma pestaña: limpiar estado visual previo (showAllDates, calendarMonth, selectedDate, viewTz)
    cEs.h.app.toggleShowAllDates();
    assert.equal(cEs.h.app.state.showAllDates, true);
    await cEs.h.app.hydrateSessionForUser(null);
    assert.equal(cEs.h.app.state.showAllDates, false);
    assert.equal(cEs.h.app.state.calendarMonth, null);
    assert.equal(cEs.h.app.state.selectedDate, null);
    assert.equal(cEs.h.app.state.viewTz, '');

    await cEs.h.app.hydrateSessionForUser({ uid: 'stu_arg', email: 'dni.30100100@alumnos.licflavia.app' });
    await cEs.h.flushMicrotasks(8);
    assert.equal(cEs.h.app.state.viewTz, ARG_TZ);
  } finally {
    cArg.cleanup();
    cEs.cleanup();
    cCr.cleanup();
  }
});

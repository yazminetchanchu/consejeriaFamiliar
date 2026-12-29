import test from 'node:test';
import assert from 'node:assert/strict';
import { ARG_TZ } from '../src/domain.js';
import { makeTestRules } from './helpers/test-fixtures.js';
import {
  createMockFirebaseEngine,
  loadFirebaseModule,
  loadAppModule,
  createDeferred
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

test('M4.1: Sincronización en vivo Alumno <-> Admin en 2 ventanas (alta, reserva, reprogramación y cierre)', async () => {
  const engine = createMockFirebaseEngine({
    initialUsers: [
      { uid: 'adm_1', email: 'admin@consejeriafamiliar.online', password: 'AdminPassword1!' }
    ],
    initialData: {
      config: { rules: makeTestRules() },
      admins: { adm_1: { active: true } }
    }
  });

  const admin = await mountClient(engine);
  const student = await mountClient(engine);

  try {
    await Promise.all([admin.h.flushMicrotasks(8), student.h.flushMicrotasks(8)]);

    admin.h.registerEl('adm-email', 'INPUT', admin.h.appEl).value = 'admin@consejeriafamiliar.online';
    admin.h.registerEl('adm-pass', 'INPUT', admin.h.appEl).value = 'AdminPassword1!';
    await admin.h.app.handleAdminLogin({ preventDefault() { } });
    await admin.h.flushMicrotasks(8);

    // Registro + reserva en Ventana B -> aparece en vivo en Ventana A sin recargar
    student.h.registerEl('reg-name', 'INPUT', student.h.appEl).value = 'Mateo';
    student.h.registerEl('reg-last', 'INPUT', student.h.appEl).value = 'Peralta';
    student.h.registerEl('reg-dni', 'INPUT', student.h.appEl).value = '94111222';
    student.h.registerEl('reg-email', 'INPUT', student.h.appEl).value = 'mateo@mail.com';
    student.h.registerEl('reg-birth', 'INPUT', student.h.appEl).value = '1994-03-03';
    student.h.registerEl('reg-tz', 'SELECT', student.h.appEl).value = ARG_TZ;
    await student.h.app.handleRegister({ preventDefault() { } });

    const [slot1, slot2] = student.h.app.getFreeSlots(ARG_TZ);
    student.h.app.selectBookingSlot(slot1.start, slot1.end);
    student.h.registerEl('f-note', 'INPUT', student.h.appEl).value = 'Primera sesión';
    await student.h.app.confirmStudentBooking({ preventDefault() { } });

    await admin.h.flushMicrotasks(8);
    admin.h.flushRaf();
    assert.equal(admin.h.app.state.students.length, 1);
    assert.equal(admin.h.app.state.appts.length, 1);

    const apptId = admin.h.app.state.appts[0].id;

    // Admin reprograma -> Ventana B se actualiza en vivo
    admin.h.app.openCambiarTurno(apptId, 'admin');
    await admin.h.app.applyCambiarTurno(slot2.start, slot2.end, ARG_TZ);
    await student.h.flushMicrotasks(8);
    student.h.flushRaf();
    assert.equal(student.h.app.state.appts[0].start, slot2.start);

    // Admin cancela marcando última sesión -> Ventana B ve Cancelado y Alta en vivo
    admin.h.app.openCancelFlow(apptId, 'admin');
    admin.h.registerEl('c-last', 'INPUT', admin.h.modalBoxEl).checked = true;
    admin.h.registerEl('c-note', 'INPUT', admin.h.modalBoxEl).value = 'Alta confirmada';
    await admin.h.app.applyCancelFlow({ preventDefault() { } }, apptId, 'admin');
    await student.h.flushMicrotasks(8);
    student.h.flushRaf();

    assert.equal(student.h.app.state.appts[0].status, 'Cancelado');
    assert.equal(student.h.app.state.students[0].processStatus, 'Alta');
  } finally {
    student.cleanup();
    admin.cleanup();
  }
});

test('M4.2: Doble reserva simultánea entre 2 consultantes (notificación en vivo + choque en el mismo instante)', async () => {
  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules() },
      students: {
        stu_1: {
          uid: 'stu_1',
          dni: '95111222',
          firstName: 'Ana',
          lastName: 'Gómez',
          email: 'ana@mail.com',
          birthDate: '1990-01-01',
          residenceTz: ARG_TZ,
          processStatus: 'Activo'
        },
        stu_2: {
          uid: 'stu_2',
          dni: '95222333',
          firstName: 'Bruno',
          lastName: 'Díaz',
          email: 'bruno@mail.com',
          birthDate: '1991-02-02',
          residenceTz: ARG_TZ,
          processStatus: 'Activo'
        }
      }
    }
  });

  const stu1 = await mountClient(engine);
  const stu2 = await mountClient(engine);

  try {
    await Promise.all([stu1.h.flushMicrotasks(8), stu2.h.flushMicrotasks(8)]);
    await stu1.h.app.hydrateSessionForUser({ uid: 'stu_1', email: 'dni.95111222@alumnos.licflavia.app' });
    await stu2.h.app.hydrateSessionForUser({ uid: 'stu_2', email: 'dni.95222333@alumnos.licflavia.app' });

    const [slotA, slotB] = stu1.h.app.getFreeSlots(ARG_TZ);

    // Caso A: Ambos seleccionan slotA; stu1 confirma -> stu2 pierde selección en vivo con toast
    stu1.h.app.selectBookingSlot(slotA.start, slotA.end);
    stu2.h.app.selectBookingSlot(slotA.start, slotA.end);
    stu1.h.registerEl('f-note', 'INPUT', stu1.h.appEl).value = 'Turno A';

    await stu1.h.app.confirmStudentBooking({ preventDefault() { } });
    await stu2.h.flushMicrotasks(8);
    stu2.h.flushRaf();

    assert.equal(stu2.h.app.state.bookingSlot, null);
    assert.ok(stu2.h.toasts.some((t) => /acaba de ocuparse/i.test(t.msg)));

    // Caso B: Ambos pulsan Confirmar sobre slotB en el mismo instante (stu2 consulta justo después de que stu1 commitea)
    stu1.h.app.clearReceipt();
    stu1.h.app.selectBookingSlot(slotB.start, slotB.end);
    stu2.h.app.selectBookingSlot(slotB.start, slotB.end);
    stu1.h.registerEl('f-note', 'INPUT', stu1.h.appEl).value = 'Turno B Ana';
    stu2.h.registerEl('f-note', 'INPUT', stu2.h.appEl).value = 'Turno B Bruno';

    const gateStu2Read = createDeferred();
    let bookedSlotsReads = 0;
    engine.hooks.beforeGetDocsFromServer = async ({ target }) => {
      if (target.col === 'bookedSlots') {
        bookedSlotsReads += 1;
        if (bookedSlotsReads === 2) {
          await gateStu2Read.promise;
        }
      }
    };

    engine.resetMetrics();
    stu2.h.openedWindows.length = 0;
    stu2.h.toasts.length = 0;

    const p1 = stu1.h.app.confirmStudentBooking({ preventDefault() { } });
    const p2 = stu2.h.app.confirmStudentBooking({ preventDefault() { } });
    await p1; // stu1 escribe primero
    gateStu2Read.resolve();
    await p2; // stu2 lee estado fresco y aborta
    delete engine.hooks.beforeGetDocsFromServer;

    assert.equal(engine.metrics.writes.batchCommits, 1, 'Solo uno de los dos debe confirmar slotB');
    assert.equal(stu2.h.openedWindows[0].closed, true, 'La pestaña temporal de WhatsApp del segundo debe cerrarse');
    assert.ok(stu2.h.toasts.some((t) => /ya fue ocupado/i.test(t.msg)));
  } finally {
    stu2.cleanup();
    stu1.cleanup();
  }
});

test('M4.3: Doble clic rápido evita duplicados y edición en curso en buscador o notas privadas no pierde foco ni texto', async () => {
  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules() },
      admins: { adm_1: { active: true } },
      students: {
        stu_1: {
          uid: 'stu_1',
          dni: '96111222',
          firstName: 'Clara',
          lastName: 'Méndez',
          email: 'clara@mail.com',
          birthDate: '1993-08-08',
          residenceTz: ARG_TZ,
          processStatus: 'Activo'
        }
      },
      studentNotes: { stu_1: { notes: 'Nota inicial' } }
    }
  });

  const admin = await mountClient(engine);
  const student = await mountClient(engine);

  try {
    await Promise.all([admin.h.flushMicrotasks(8), student.h.flushMicrotasks(8)]);
    await admin.h.app.hydrateSessionForUser({ uid: 'adm_1', email: 'admin@mail.com' });
    await student.h.app.hydrateSessionForUser({ uid: 'stu_1', email: 'dni.96111222@alumnos.licflavia.app' });

    // 1) Doble clic rápido en Confirmar turno del alumno -> exactamente 1 batch commit
    const [slot1, slot2] = student.h.app.getFreeSlots(ARG_TZ);
    const gate = createDeferred();
    engine.hooks.beforeBatchCommit = async () => { await gate.promise; };

    student.h.app.selectBookingSlot(slot1.start, slot1.end);
    student.h.registerEl('f-note', 'INPUT', student.h.appEl).value = 'Sin duplicar';
    engine.resetMetrics();

    const c1 = student.h.app.confirmStudentBooking({ preventDefault() { } });
    const c2 = student.h.app.confirmStudentBooking({ preventDefault() { } });
    await student.h.flushMicrotasks(6);
    gate.resolve();
    await Promise.all([c1, c2]);
    delete engine.hooks.beforeBatchCommit;

    assert.equal(engine.metrics.writes.batchCommits, 1);

    // 2) Mientras Admin edita notas privadas en el modal ficha y el buscador en Consultantes,
    //    un nuevo turno del alumno llega en vivo -> NO borra texto ni cierra modal ni quita foco
    admin.h.app.setAdminTab('patients');
    const searchEl = admin.h.registerEl('admin-patients-search', 'INPUT', admin.h.appEl);
    const gridEl = admin.h.registerEl('admin-patients-grid', 'DIV', admin.h.appEl);
    searchEl.value = 'Clara';
    searchEl.focus();

    admin.h.app.openFicha('stu_1');
    const notesEl = admin.h.registerEl('ficha-notes', 'TEXTAREA', admin.h.modalBoxEl);
    notesEl.value = 'Borrador clínico sin guardar todavía';
    notesEl.focus();

    // Alumno reserva un segundo turno -> dispara snapshot en vivo hacia Admin
    student.h.app.clearReceipt();
    student.h.app.selectBookingSlot(slot2.start, slot2.end);
    student.h.registerEl('f-note', 'INPUT', student.h.appEl).value = 'Segundo turno';
    await student.h.app.confirmStudentBooking({ preventDefault() { } });

    await admin.h.flushMicrotasks(8);
    admin.h.flushRaf();

    assert.equal(admin.h.app.getActiveModal().type, 'ficha');
    assert.equal(notesEl.value, 'Borrador clínico sin guardar todavía', 'El borrador en el textarea no debe perderse');
    assert.equal(admin.h.document.activeElement, notesEl);

    // Probar también foco en buscador (sin modal): actualiza grilla in-place sin re-renderizar #app
    admin.h.app.closeModal();
    searchEl.focus();
    admin.h.resetRenderCount();
    admin.h.app.scheduleLiveRender('appointments');
    admin.h.flushRaf();
    assert.equal(admin.h.getRenderCount(), 0);
    assert.equal(admin.h.document.activeElement, searchEl);
    assert.match(gridEl.innerHTML, /Clara Méndez/);
  } finally {
    student.cleanup();
    admin.cleanup();
  }
});

test('M4.4: Sin conexión / fallo de red no confirma falsamente reglas, perfil ni reserva y recupera al volver la red', async () => {
  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules({ duration: 50 }) },
      admins: { adm_1: { active: true } },
      students: {
        stu_1: {
          uid: 'stu_1',
          dni: '97111222',
          firstName: 'Laura',
          lastName: 'Salas',
          email: 'laura@mail.com',
          birthDate: '1992-09-09',
          residenceTz: ARG_TZ,
          processStatus: 'Activo'
        }
      }
    }
  });

  const admin = await mountClient(engine);
  const student = await mountClient(engine);

  try {
    await Promise.all([admin.h.flushMicrotasks(8), student.h.flushMicrotasks(8)]);
    await admin.h.app.hydrateSessionForUser({ uid: 'adm_1', email: 'admin@mail.com' });
    await student.h.app.hydrateSessionForUser({ uid: 'stu_1', email: 'dni.97111222@alumnos.licflavia.app' });

    const offlineErr = () => {
      const e = new Error('auth/network-request-failed');
      e.code = 'auth/network-request-failed';
      return e;
    };

    // Activar modo offline simulado en todas las escrituras
    engine.hooks.beforeSetDoc = async () => { throw offlineErr(); };
    engine.hooks.beforeUpdateDoc = async () => { throw offlineErr(); };
    engine.hooks.beforeBatchCommit = async () => { throw offlineErr(); };

    // 1) Admin intenta cambiar duración -> falla sin mutar estado
    admin.h.toasts.length = 0;
    await admin.h.app.updateRule('duration', '60', 15, 180, 'Duración');
    assert.equal(admin.h.app.state.rules.duration, 50);
    assert.ok(admin.h.toasts.some((t) => /Sin conexión/i.test(t.msg)));
    assert.equal(admin.h.toasts.some((t) => /guardado y confirmado/i.test(t.msg)), false);

    // 2) Alumno intenta actualizar perfil -> falla sin mutar estado
    student.h.registerEl('prof-email', 'INPUT', student.h.appEl).value = 'laura.nueva@mail.com';
    student.h.registerEl('prof-tz', 'SELECT', student.h.appEl).value = 'Europe/Madrid';
    student.h.toasts.length = 0;
    await student.h.app.saveStudentProfile({ preventDefault() { } });
    assert.equal(student.h.app.state.students[0].email, 'laura@mail.com');
    assert.equal(student.h.app.state.students[0].residenceTz, ARG_TZ);
    assert.ok(student.h.toasts.some((t) => /Sin conexión/i.test(t.msg)));

    // 3) Alumno intenta confirmar turno -> falla sin crear turno y cierra ventana temporal WhatsApp
    const slot = student.h.app.getFreeSlots(ARG_TZ)[0];
    student.h.app.selectBookingSlot(slot.start, slot.end);
    student.h.registerEl('f-note', 'INPUT', student.h.appEl).value = 'Intento offline';
    student.h.toasts.length = 0;
    student.h.openedWindows.length = 0;
    await student.h.app.confirmStudentBooking({ preventDefault() { } });

    assert.equal(student.h.app.state.receipt, null);
    assert.equal(student.h.app.state.appts.length, 0);
    assert.equal(student.h.openedWindows[0].closed, true);
    assert.ok(student.h.toasts.some((t) => /Sin conexión/i.test(t.msg)));

    // 4) Restaurar red -> las mismas operaciones ahora sí confirman correctamente
    delete engine.hooks.beforeSetDoc;
    delete engine.hooks.beforeUpdateDoc;
    delete engine.hooks.beforeBatchCommit;

    await admin.h.app.updateRule('duration', '60', 15, 180, 'Duración');
    assert.equal(admin.h.app.state.rules.duration, 60);

    await student.h.app.saveStudentProfile({ preventDefault() { } });
    assert.equal(student.h.app.state.students[0].email, 'laura.nueva@mail.com');

    await student.h.app.confirmStudentBooking({ preventDefault() { } });
    assert.ok(student.h.app.state.receipt);
    assert.equal(student.h.app.state.appts.length, 1);
  } finally {
    student.cleanup();
    admin.cleanup();
  }
});

test('M5 Smoke Test pre-deploy: flujo completo sin jerga técnica en UI (ingreso -> reserva -> reprograma -> cancela -> libera)', async () => {
  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules() },
      admins: { adm_1: { active: true } },
      students: {
        stu_1: {
          uid: 'stu_1',
          dni: '98111222',
          firstName: 'Sofía',
          lastName: 'Benítez',
          email: 'sofia@mail.com',
          birthDate: '1995-05-05',
          residenceTz: ARG_TZ,
          processStatus: 'Activo'
        }
      }
    }
  });

  const admin = await mountClient(engine);
  const student = await mountClient(engine);

  try {
    await Promise.all([admin.h.flushMicrotasks(8), student.h.flushMicrotasks(8)]);

    // Verificar portada sin términos técnicos expuestos
    assert.doesNotMatch(student.h.appEl.innerHTML, /\b(Firebase|Firestore)\b/i);

    await student.h.app.hydrateSessionForUser({ uid: 'stu_1', email: 'dni.98111222@alumnos.licflavia.app' });
    await admin.h.app.hydrateSessionForUser({ uid: 'adm_1', email: 'admin@mail.com' });

    assert.doesNotMatch(student.h.appEl.innerHTML, /\b(Firebase|Firestore)\b/i);
    assert.doesNotMatch(admin.h.appEl.innerHTML, /\b(Firebase|Firestore)\b/i);

    // 1) Consultante reserva 1 turno
    const [slot1, slot2] = student.h.app.getFreeSlots(ARG_TZ);
    student.h.app.selectBookingSlot(slot1.start, slot1.end);
    student.h.registerEl('f-note', 'INPUT', student.h.appEl).value = 'Smoke test';
    await student.h.app.confirmStudentBooking({ preventDefault() { } });
    await admin.h.flushMicrotasks(8);
    admin.h.flushRaf();

    const apptId = student.h.app.state.receipt.id;
    assert.equal(admin.h.app.state.appts.some((a) => a.id === apptId), true);

    // 2) Admin reprograma a slot2
    admin.h.app.openCambiarTurno(apptId, 'admin');
    await admin.h.app.applyCambiarTurno(slot2.start, slot2.end, ARG_TZ);
    await student.h.flushMicrotasks(8);
    student.h.flushRaf();

    // 3) Admin cancela el turno -> ambos horarios quedan libres de nuevo
    admin.h.app.openCancelFlow(apptId, 'admin');
    admin.h.registerEl('c-last', 'INPUT', admin.h.modalBoxEl).checked = false;
    admin.h.registerEl('c-note', 'INPUT', admin.h.modalBoxEl).value = '';
    await admin.h.app.applyCancelFlow({ preventDefault() { } }, apptId, 'admin');
    await student.h.flushMicrotasks(8);
    student.h.flushRaf();

    const freeNow = student.h.app.getFreeSlots(ARG_TZ);
    assert.equal(freeNow.some((s) => s.start === slot1.start), true);
    assert.equal(freeNow.some((s) => s.start === slot2.start), true);
  } finally {
    student.cleanup();
    admin.cleanup();
  }
});

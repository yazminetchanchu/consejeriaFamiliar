import test from 'node:test';
import assert from 'node:assert/strict';
import { ARG_TZ, toUtc, addDays, parts, getDowInTz } from '../src/domain.js';
import { makeTestRules } from './helpers/test-fixtures.js';
import {
  createMockFirebaseEngine,
  loadFirebaseModule,
  loadAppModule,
  createDeferred
} from './helpers/runtime-harness.js';

function nextFutureDowDate(targetDow, minDaysAhead = 3) {
  const todayArg = parts(new Date(), ARG_TZ).date;
  for (let offset = minDaysAhead; offset <= minDaysAhead + 10; offset++) {
    const d = addDays(todayArg, offset, ARG_TZ);
    if (getDowInTz(d, ARG_TZ) === targetDow) return d;
  }
  throw new Error(`No future date found for dow=${targetDow}`);
}

test('M1.1: Portada inicial sin sesión carga al instante y muestra/oculta botón flotante de WhatsApp según BD', async () => {
  // Caso A: BD vacía (sin número de WhatsApp) -> botón flotante oculto
  const emptyEngine = createMockFirebaseEngine({ initialData: {} });
  const fbEmpty = await loadFirebaseModule({ engine: emptyEngine });
  const hEmpty = await loadAppModule({ backend: fbEmpty.mod, manualRaf: true });

  try {
    assert.equal(hEmpty.app.state.loading, false, 'La portada no debe bloquearse en pantalla de carga sin sesión previa');
    await hEmpty.flushMicrotasks(8);
    assert.equal(hEmpty.waFloatEl.hidden, true);
    assert.equal(hEmpty.waFloatEl.href, '#');
    assert.match(hEmpty.appEl.innerHTML, /Flavia Intorre/i);
    assert.doesNotMatch(hEmpty.appEl.innerHTML, /Lic\.\s*Flavia|psicolog/i);
  } finally {
    hEmpty.cleanup();
    fbEmpty.cleanup();
  }

  // Caso B: BD con WhatsApp configurado -> botón flotante visible con link wa.me prearmado
  const cfgEngine = createMockFirebaseEngine({
    initialData: { config: { rules: makeTestRules({ whatsappNumber: '5491155554444' }) } }
  });
  const fbCfg = await loadFirebaseModule({ engine: cfgEngine });
  const hCfg = await loadAppModule({ backend: fbCfg.mod, manualRaf: true });

  try {
    await hCfg.flushMicrotasks(8);
    assert.equal(hCfg.waFloatEl.hidden, false);
    assert.match(hCfg.waFloatEl.href, /^https:\/\/wa\.me\/5491155554444\?text=/);
    assert.match(decodeURIComponent(hCfg.waFloatEl.href), /Hola Flavia/i);
  } finally {
    hCfg.cleanup();
    fbCfg.cleanup();
  }
});

test('M1.2: Portada mobile conserva descripción, abre panel lateral de acceso y se cierra con Escape', async () => {
  const engine = createMockFirebaseEngine({
    initialData: { config: { rules: makeTestRules() } }
  });
  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks(8);
    assert.equal(h.app.state.mobileAuthOpen, false);

    // Abrir panel lateral mobile en pestaña Ingresar
    h.app.openMobileAuthPanel('login');
    assert.equal(h.app.state.mobileAuthOpen, true);
    assert.equal(h.app.state.authTab, 'login');
    assert.match(h.appEl.innerHTML, /Ingresar/);
    assert.match(h.appEl.innerHTML, /Crear sesión/);

    // Cambiar a pestaña Crear sesión
    h.app.openMobileAuthPanel('register');
    assert.equal(h.app.state.authTab, 'register');
    assert.match(h.appEl.innerHTML, /reg-dni/);

    // Presionar Escape cierra el panel lateral
    h.document.dispatchEvent({ type: 'keydown', key: 'Escape' });
    assert.equal(h.app.state.mobileAuthOpen, false);
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('M1.3: Validaciones de registro, ingreso con DNI inexistente, contraseña admin incorrecta y recuperación', async () => {
  const engine = createMockFirebaseEngine({
    initialUsers: [
      { uid: 'adm_1', email: 'admin@consejeriafamiliar.online', password: 'ClaveCorrecta123!' }
    ],
    initialData: {
      config: { rules: makeTestRules() },
      admins: { adm_1: { active: true } }
    }
  });
  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks(8);

    // 1) Registro con campos vacíos y DNI corto (<6 dígitos) -> error sin escribir
    h.registerEl('reg-name', 'INPUT', h.appEl).value = '';
    h.registerEl('reg-last', 'INPUT', h.appEl).value = '';
    h.registerEl('reg-dni', 'INPUT', h.appEl).value = '12345';
    h.registerEl('reg-email', 'INPUT', h.appEl).value = 'test@mail.com';
    h.registerEl('reg-birth', 'INPUT', h.appEl).value = '1990-01-01';
    h.registerEl('reg-tz', 'SELECT', h.appEl).value = ARG_TZ;

    h.toasts.length = 0;
    await h.app.handleRegister({ preventDefault() { } });
    assert.ok(h.toasts.some((t) => /nombre y apellido/i.test(t.msg)));
    assert.equal(engine.metrics.writes.createUser, 0);

    h.elements.get('reg-name').value = 'Ana';
    h.elements.get('reg-last').value = 'Pérez';
    h.toasts.length = 0;
    await h.app.handleRegister({ preventDefault() { } });
    assert.ok(h.toasts.some((t) => /DNI válido/i.test(t.msg)));
    assert.equal(engine.metrics.writes.createUser, 0);

    // 2) Ingreso con DNI no registrado -> aviso claro
    h.registerEl('log-dni', 'INPUT', h.appEl).value = '99887766';
    h.toasts.length = 0;
    await h.app.handleLogin({ preventDefault() { } });
    assert.equal(h.app.state.session, null);
    assert.ok(h.toasts.some((t) => /No encontramos una sesión registrada con ese DNI/i.test(t.msg)));

    // 3) Admin login con contraseña errónea -> error amigable
    h.app.toggleAdminLogin(true);
    h.registerEl('adm-email', 'INPUT', h.appEl).value = 'admin@consejeriafamiliar.online';
    h.registerEl('adm-pass', 'INPUT', h.appEl).value = 'ClaveEquivocada';
    h.toasts.length = 0;
    await h.app.handleAdminLogin({ preventDefault() { } });
    assert.equal(h.app.state.session, null);
    assert.ok(h.toasts.some((t) => /Correo o contraseña incorrectos/i.test(t.msg)));

    // 4) Recuperación de contraseña con correo vacío y luego correo válido
    h.elements.get('adm-email').value = '';
    h.toasts.length = 0;
    await h.app.handleForgotPassword();
    assert.equal(engine.metrics.writes.resetPassword, 0);
    assert.ok(h.toasts.some((t) => /Escribe primero tu correo/i.test(t.msg)));

    h.elements.get('adm-email').value = 'admin@consejeriafamiliar.online';
    h.toasts.length = 0;
    await h.app.handleForgotPassword();
    assert.equal(engine.metrics.writes.resetPassword, 1);
    assert.ok(h.toasts.some((t) => /enlace para restablecer/i.test(t.msg)));
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('M2.1 + M2.2 + M2.3: Registro España (DNI con puntos) -> calendario mensual -> reserva suelta + WhatsApp/fallback + Google Calendar -> logout -> reingreso', async () => {
  const engine = createMockFirebaseEngine({
    initialData: { config: { rules: makeTestRules() } }
  });
  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks(8);

    // M2.1: Registro con DNI formateado con puntos y residencia España
    h.registerEl('reg-name', 'INPUT', h.appEl).value = 'Prueba';
    h.registerEl('reg-last', 'INPUT', h.appEl).value = 'España';
    h.registerEl('reg-dni', 'INPUT', h.appEl).value = '90.111.222';
    h.registerEl('reg-email', 'INPUT', h.appEl).value = 'prueba.esp@mail.com';
    h.registerEl('reg-birth', 'INPUT', h.appEl).value = '1992-05-10';
    h.registerEl('reg-tz', 'SELECT', h.appEl).value = 'Europe/Madrid';

    await h.app.handleRegister({ preventDefault() { } });
    await h.flushMicrotasks(8);

    const uid = h.app.state.session?.uid;
    assert.equal(h.app.state.session?.role, 'student');
    assert.equal(h.app.state.studentTab, 'book');
    assert.equal(h.app.state.viewTz, 'Europe/Madrid');
    assert.equal(h.waFloatEl.hidden, false);
    assert.deepEqual(engine.getStoredDoc('dniIndex', '90111222'), { uid });

    // M2.2: Probar vista calendario mensual ("Ver todos") y selección de fecha/horario
    h.app.toggleShowAllDates();
    assert.equal(h.app.state.showAllDates, true);
    assert.match(h.appEl.innerHTML, /Ver franja/);

    const slotsMadrid = h.app.getFreeSlots('Europe/Madrid');
    assert.ok(slotsMadrid.length >= 2);
    const chosen = slotsMadrid[0];
    h.app.selectCalendarDate(chosen.cliDate);
    assert.equal(h.app.state.selectedDate, chosen.cliDate);
    assert.match(h.appEl.innerHTML, /Arg/);

    h.app.selectBookingSlot(chosen.start, chosen.end);
    h.registerEl('f-note', 'INPUT', h.appEl).value = 'Primera entrevista';
    await h.app.confirmStudentBooking({ preventDefault() { } });
    await h.flushMicrotasks(8);

    assert.ok(h.app.state.receipt);
    const apptId = h.app.state.receipt.id;
    assert.match(h.appEl.innerHTML, /Turno confirmado/);
    assert.match(h.appEl.innerHTML, /Referencia Argentina/);
    assert.match(h.appEl.innerHTML, /bg-white[^"]*border-\[#CBEBD6\][^"]*[\s\S]*?Enviar recordatorio por WhatsApp a Flavia/);
    assert.match(h.appEl.innerHTML, /Guardar en Google Calendar/);
    assert.equal(h.openedWindows.length, 1);
    assert.match(decodeURIComponent(h.openedWindows[0].url), /Prueba España/);
    assert.match(decodeURIComponent(h.openedWindows[0].url), /hs Argentina/);

    // Volver a la agenda: horario reservado ya no debe ofrecerse
    h.app.clearReceipt();
    assert.equal(h.app.state.receipt, null);
    assert.equal(h.app.getFreeSlots('Europe/Madrid').some((s) => s.start === chosen.start), false);

    // M2.3: Logout confirmado -> reingreso con DNI sin puntos -> verificar Mis turnos y barra mobile
    h.app.logout();
    assert.equal(h.app.getActiveModal().type, 'confirm');
    await h.app.runConfirmedAction();
    await h.flushMicrotasks(8);
    assert.equal(h.app.state.session, null);

    h.registerEl('log-dni', 'INPUT', h.appEl).value = '90111222';
    await h.app.handleLogin({ preventDefault() { } });
    await h.flushMicrotasks(8);

    h.app.setStudentTab('my');
    assert.match(h.appEl.innerHTML, /id="mobile-bottom-nav"/);
    assert.match(h.appEl.innerHTML, /Mis turnos \(1\)/);
    assert.match(h.appEl.innerHTML, new RegExp(`openCambiarTurno\\('${apptId}'`));
    assert.match(h.appEl.innerHTML, new RegExp(`openCancelFlow\\('${apptId}'`));
    assert.match(h.appEl.innerHTML, /Enviar por WhatsApp/);
    assert.match(h.appEl.innerHTML, /Google Calendar/);
  } finally {
    h.cleanup();
    cleanupFb();
  }

  // Verificar también fallback cuando el navegador bloquea el popup automático de WhatsApp
  const hBlocked = await loadAppModule({
    backend: fb,
    manualRaf: true,
    windowOpenImpl: () => null
  });
  try {
    await hBlocked.flushMicrotasks(8);
    hBlocked.registerEl('log-dni', 'INPUT', hBlocked.appEl).value = '90111222';
    await hBlocked.app.handleLogin({ preventDefault() { } });
    await hBlocked.flushMicrotasks(8);

    const nextSlot = hBlocked.app.getFreeSlots('Europe/Madrid')[0];
    hBlocked.app.selectBookingSlot(nextSlot.start, nextSlot.end);
    hBlocked.registerEl('f-note', 'INPUT', hBlocked.appEl).value = 'Segunda consulta';
    await hBlocked.app.confirmStudentBooking({ preventDefault() { } });
    await hBlocked.flushMicrotasks(8);

    assert.equal(hBlocked.app.getActiveModal().type, 'whatsapp');
    assert.match(hBlocked.modalBoxEl.innerHTML, /Enviar por WhatsApp a Flavia/);
    assert.match(hBlocked.modalBoxEl.innerHTML, /bloqueó la apertura automática/i);
  } finally {
    hBlocked.cleanup();
  }
});

test('M2.4 + M2.5 + M2.6: Serie fija (vista previa feriado/ocupado) -> reprogramar 1 encuentro (confirmación BD) -> cancelar con aviso y Alta', async () => {
  const w1Date = nextFutureDowDate(1, 3);
  const w2Date = addDays(w1Date, 7, ARG_TZ); // Feriado
  const w3Date = addDays(w1Date, 14, ARG_TZ); // Ocupado
  const w4Date = addDays(w1Date, 21, ARG_TZ); // Disponible

  const w1Start = toUtc(w1Date, '10:00', ARG_TZ).toISOString();
  const w1End = new Date(new Date(w1Start).getTime() + 50 * 60000).toISOString();
  const w3Start = toUtc(w3Date, '10:00', ARG_TZ).toISOString();
  const w3End = new Date(new Date(w3Start).getTime() + 50 * 60000).toISOString();

  const engine = createMockFirebaseEngine({
    initialData: {
      config: {
        rules: makeTestRules({
          defaultFixedCount: 4,
          allowStudentFixed: true,
          blocked: [w2Date]
        })
      },
      students: {
        stu_1: {
          uid: 'stu_1',
          dni: '90222333',
          firstName: 'Lucía',
          lastName: 'Campos',
          email: 'lucia@mail.com',
          birthDate: '1991-04-04',
          residenceTz: ARG_TZ,
          processStatus: 'Activo'
        }
      },
      bookedSlots: {
        other_w3: { start: w3Start, end: w3End, status: 'Confirmado', ownerUid: 'stu_other' }
      }
    }
  });

  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks(8);
    await h.app.hydrateSessionForUser({ uid: 'stu_1', email: 'dni.90222333@alumnos.licflavia.app' });
    await h.flushMicrotasks(8);

    // M2.4: Seleccionar slot y modalidad semanal -> verificar vista previa en HTML (Feriado, Ocupado, Disponible)
    h.app.selectBookingSlot(w1Start, w1End);
    h.app.selectBookingMod('semanal');
    assert.match(h.appEl.innerHTML, /Vista previa de encuentros/);
    assert.match(h.appEl.innerHTML, /2 de 4 disponibles/);
    assert.match(h.appEl.innerHTML, /Feriado/);
    assert.match(h.appEl.innerHTML, /Ocupado/);

    h.registerEl('f-note', 'INPUT', h.appEl).value = 'Serie semanal';
    await h.app.confirmStudentBooking({ preventDefault() { } });
    await h.flushMicrotasks(8);

    assert.match(h.appEl.innerHTML, /Sesión fija semanal · 2 encuentros/);
    h.app.clearReceipt();
    h.app.setStudentTab('my');
    assert.match(h.appEl.innerHTML, /Fija · semanal/);
    assert.equal(h.app.state.appts.length, 2);

    const [appt1, appt2] = h.app.state.appts;

    // M2.5: Reprogramar solo 1er encuentro -> modal no cierra hasta confirmación en BD; horario viejo se libera
    const reschedGate = createDeferred();
    engine.hooks.beforeBatchCommit = async () => { await reschedGate.promise; };

    h.app.openCambiarTurno(appt1.id, 'student');
    h.app.setRescheduleDate(w1Date);
    const newStart = toUtc(w1Date, '15:00', ARG_TZ).toISOString();
    const newEnd = new Date(new Date(newStart).getTime() + 50 * 60000).toISOString();

    const pResched = h.app.applyCambiarTurno(newStart, newEnd, ARG_TZ);
    await h.flushMicrotasks(6);
    assert.equal(h.app.getActiveModal().type, 'cambiarTurno', 'Modal de cambio no debe cerrarse antes de confirmar BD');

    reschedGate.resolve();
    await pResched;
    delete engine.hooks.beforeBatchCommit;
    await h.flushMicrotasks(6);

    assert.equal(h.app.getActiveModal().type, null);
    assert.equal(engine.getStoredDoc('appointments', appt1.id).start, newStart);
    assert.equal(engine.getStoredDoc('appointments', appt2.id).start, toUtc(w4Date, '10:00', ARG_TZ).toISOString());
    const freeAfterResched = h.app.getFreeSlots(ARG_TZ);
    assert.equal(freeAfterResched.some((s) => s.start === w1Start), true, 'El horario anterior debe volver a liberarse');
    assert.equal(freeAfterResched.some((s) => s.start === newStart), false, 'El nuevo horario debe quedar ocupado');

    // M2.6: Cancelar con cscope='one' + c-last=true -> muestra hint de turnos restantes;
    // luego cambiar a cscope='series' desde el 1er encuentro -> cancela toda la serie y pasa a Alta
    h.app.openCancelFlow(appt1.id, 'student');
    const scopeEl = h.registerEl('__cscope_checked__', 'INPUT', h.modalBoxEl);
    const lastEl = h.registerEl('c-last', 'INPUT', h.modalBoxEl);
    const noteEl = h.registerEl('c-note', 'INPUT', h.modalBoxEl);
    const hintEl = h.registerEl('c-alta-hint', 'DIV', h.modalBoxEl);

    scopeEl.value = 'one';
    lastEl.checked = true;
    h.app.updateCancelAltaHint();
    assert.equal(hintEl.classList.contains('hidden'), false);
    assert.match(hintEl.textContent, /1 turno/);

    scopeEl.value = 'series';
    noteEl.value = 'Cierre de etapa';
    h.app.updateCancelAltaHint();
    assert.equal(hintEl.classList.contains('hidden'), true);

    await h.app.applyCancelFlow({ preventDefault() { } }, appt1.id, 'student');
    await h.flushMicrotasks(8);

    assert.equal(engine.getStoredDoc('appointments', appt1.id).status, 'Cancelado');
    assert.equal(engine.getStoredDoc('appointments', appt2.id).status, 'Cancelado');
    assert.equal(engine.getStoredDoc('bookedSlots', appt1.id).status, 'Cancelado');
    assert.equal(engine.getStoredDoc('bookedSlots', appt2.id).status, 'Cancelado');
    assert.equal(engine.getStoredDoc('students', 'stu_1').processStatus, 'Alta');
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('M2.7 + M2.8: Bloqueo UI por minHours (<12 hs), cambio temporal de país y edición permanente de Mi perfil con recarga', async () => {
  const soonStart = new Date(Date.now() + 3 * 3600000).toISOString();
  const soonEnd = new Date(new Date(soonStart).getTime() + 50 * 60000).toISOString();

  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules({ minHours: 12 }) },
      students: {
        stu_1: {
          uid: 'stu_1',
          dni: '90444555',
          firstName: 'Paula',
          lastName: 'Rojas',
          email: 'paula@mail.com',
          birthDate: '1993-07-12',
          residenceTz: 'Europe/Madrid',
          processStatus: 'Activo'
        }
      },
      appointments: {
        a_soon: {
          studentId: 'stu_1',
          start: soonStart,
          end: soonEnd,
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
        a_soon: { start: soonStart, end: soonEnd, status: 'Confirmado', ownerUid: 'stu_1' }
      }
    }
  });

  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks(8);
    await h.app.hydrateSessionForUser({ uid: 'stu_1', email: 'dni.90444555@alumnos.licflavia.app' });
    await h.flushMicrotasks(8);

    // M2.7: En Mis turnos los botones Cambiar/Cancelar están deshabilitados y muestra aviso de minHours
    h.app.setStudentTab('my');
    assert.match(h.appEl.innerHTML, /Cambios y cancelaciones hasta 12 hs antes/);
    assert.match(h.appEl.innerHTML, /Faltan menos de 12 hs para la sesión · Los cambios y cancelaciones online ya no están disponibles/);
    assert.match(h.appEl.innerHTML, /<button disabled onclick="openCambiarTurno\('a_soon'/);
    assert.match(h.appEl.innerHTML, /<button disabled onclick="openCancelFlow\('a_soon'/);

    h.app.openCambiarTurno('a_soon', 'student');
    h.app.openCancelFlow('a_soon', 'student');
    assert.equal(h.app.getActiveModal().type, null);

    // M2.8: Cambio temporal de país en Reservar -> muestra aviso "Tu residencia es España" y "Volver"
    h.app.setStudentTab('book');
    assert.match(h.appEl.innerHTML, /Cambios y cancelaciones hasta 12 hs antes/);
    h.app.changeAgendaCountry('America/Mexico_City');
    assert.equal(h.app.state.viewTz, 'America/Mexico_City');
    assert.match(h.appEl.innerHTML, /Tu residencia es <strong>España<\/strong>/);
    assert.match(h.appEl.innerHTML, /Volver/);

    // Editar Mi perfil (nuevo correo y residencia Argentina)
    h.app.setStudentTab('profile');
    h.registerEl('prof-email', 'INPUT', h.appEl).value = 'paula.arg@mail.com';
    h.registerEl('prof-tz', 'SELECT', h.appEl).value = ARG_TZ;
    await h.app.saveStudentProfile({ preventDefault() { } });
    await h.flushMicrotasks(8);
  } finally {
    h.cleanup();
  }

  // Simular recarga completa (F5) con nueva instancia de app sobre la misma BD
  const hReload = await loadAppModule({ backend: fb, manualRaf: true });
  try {
    await hReload.flushMicrotasks(8);
    await hReload.app.hydrateSessionForUser({ uid: 'stu_1', email: 'dni.90444555@alumnos.licflavia.app' });
    await hReload.flushMicrotasks(8);

    assert.equal(hReload.app.state.students[0].email, 'paula.arg@mail.com');
    assert.equal(hReload.app.state.students[0].residenceTz, ARG_TZ);
    assert.equal(hReload.app.state.viewTz, ARG_TZ);
  } finally {
    hReload.cleanup();
    cleanupFb();
  }
});

test('Prod Admin: ingreso con DNI (con o sin puntos) y recuperación con mail preestablecido editable', async () => {
  const prodEnv = {
    VITE_APP_ENV: 'production',
    MODE: 'production',
    VITE_ADMIN_DNI: '23939605',
    VITE_ADMIN_EMAIL: 'yazminetchanchu@gmail.com'
  };
  const resetEmails = [];
  const engine = createMockFirebaseEngine({
    initialUsers: [
      { uid: 'adm_prod', email: 'yazminetchanchu@gmail.com', password: '000000' }
    ],
    initialData: {
      config: { rules: makeTestRules() },
      admins: { adm_prod: { active: true } }
    }
  });
  engine.hooks.beforeResetPassword = ({ email }) => {
    resetEmails.push(email);
  };

  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine, env: prodEnv });
  const h = await loadAppModule({ backend: fb, env: prodEnv, manualRaf: true });

  try {
    await h.flushMicrotasks(8);

    // 1) Abrir acceso admin -> muestra DNI o Mail
    h.app.toggleAdminLogin(true);
    assert.match(h.appEl.innerHTML, /DNI o Mail/);
    assert.match(h.appEl.innerHTML, /23939605/);

    // 2) DNI incorrecto -> rechazado sin llamar a signIn
    h.registerEl('adm-email', 'INPUT', h.appEl).value = '11222333';
    h.registerEl('adm-pass', 'INPUT', h.appEl).value = '000000';
    h.toasts.length = 0;
    await h.app.handleAdminLogin({ preventDefault() { } });
    assert.equal(engine.metrics.writes.signIn, 0);
    assert.ok(h.toasts.some((t) => /DNI o contraseña incorrectos/i.test(t.msg)));

    // 3) Recuperación de contraseña -> viene preestablecido yazminetchanchu@gmail.com
    h.app.openAdminRecovery();
    assert.equal(h.app.state.showAdminRecovery, true);
    assert.equal(h.app.state.adminRecoveryEmail, 'yazminetchanchu@gmail.com');
    assert.match(h.appEl.innerHTML, /id="adm-recovery-email"/);
    assert.match(h.appEl.innerHTML, /yazminetchanchu@gmail\.com/);

    const recEl = h.registerEl('adm-recovery-email', 'INPUT', h.appEl);
    recEl.value = 'yazminetchanchu@gmail.com';
    await h.app.handleForgotPassword({ preventDefault() { } });
    assert.deepEqual(resetEmails, ['yazminetchanchu@gmail.com']);
    assert.equal(h.app.state.showAdminRecovery, false);

    // 4) Recuperación editando el correo por otro distinto -> envía al correo escrito
    h.app.openAdminRecovery();
    const recEl2 = h.registerEl('adm-recovery-email', 'INPUT', h.appEl);
    recEl2.value = 'otro.correo@gmail.com';
    h.app.setAdminRecoveryEmail('otro.correo@gmail.com');
    await h.app.handleForgotPassword({ preventDefault() { } });
    assert.deepEqual(resetEmails, ['yazminetchanchu@gmail.com', 'otro.correo@gmail.com']);

    // 5) Ingreso admin con DNI formateado con puntos y contraseña válida
    h.registerEl('adm-email', 'INPUT', h.appEl).value = '23.939.605';
    h.registerEl('adm-pass', 'INPUT', h.appEl).value = '000000';
    await h.app.handleAdminLogin({ preventDefault() { } });
    await h.flushMicrotasks(8);

    assert.equal(h.app.state.session?.role, 'admin');
    assert.equal(h.app.state.session?.email, 'yazminetchanchu@gmail.com');
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

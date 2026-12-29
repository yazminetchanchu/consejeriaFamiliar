import test from 'node:test';
import assert from 'node:assert/strict';
import { ARG_TZ, toUtc, addDays, parts } from '../src/domain.js';
import { makeTestRules } from './helpers/test-fixtures.js';
import {
  createMockFirebaseEngine,
  loadFirebaseModule,
  loadAppModule
} from './helpers/runtime-harness.js';

test('UX Portada: traspasa DNI de Ingresar a Crear usuario y alterna visibilidad de contraseña admin', async () => {
  const engine = createMockFirebaseEngine({
    initialData: { config: { rules: makeTestRules() } }
  });
  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks(8);

    // Portada limpia: sin subtítulo eliminado ni información duplicada en pies de foto o pie de acceso
    assert.doesNotMatch(h.appEl.innerHTML, /Consejería familiar y acompañamiento online/i);
    assert.doesNotMatch(h.appEl.innerHTML, /Consejería familiar online/i);
    assert.doesNotMatch(h.appEl.innerHTML, /A tu ritmo/i);
    assert.doesNotMatch(h.appEl.innerHTML, /Acceso simple solo con DNI/i);

    // Escribir DNI en Ingresar y cambiar a Crear usuario -> lo conserva en el borrador
    h.registerEl('log-dni', 'INPUT', h.appEl).value = '38444555';
    h.app.setAuthTab('register');
    assert.equal(h.app.state.authTab, 'register');
    assert.equal(h.app.state.regDraft?.dni, '38444555');
    assert.match(h.appEl.innerHTML, /value="38444555"/);

    // Acceso admin -> alternar visibilidad de contraseña
    h.app.toggleAdminLogin(true);
    assert.equal(h.app.state.showAdminPass, false);
    assert.match(h.appEl.innerHTML, /id="adm-pass"[^>]*type="password"/);

    const passInput = h.registerEl('adm-pass', 'INPUT', h.appEl);
    passInput.type = 'password';
    h.registerEl('adm-pass-toggle', 'BUTTON', h.appEl);
    h.window.toggleAdminPassVisibility();
    assert.equal(h.app.state.showAdminPass, true);
    assert.equal(passInput.type, 'text');

    h.window.toggleAdminPassVisibility();
    assert.equal(h.app.state.showAdminPass, false);
    assert.equal(passInput.type, 'password');
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('UX Alumno: sin duplicar horario Argentina ni modalidad, sin dividir mañana/tarde y mostrando todos los días', async () => {
  const nowMs = Date.now();
  const futureStart = new Date(nowMs + 48 * 3600000).toISOString();
  const futureEnd = new Date(nowMs + 48 * 3600000 + 50 * 60000).toISOString();
  const cancelledStart = new Date(nowMs + 72 * 3600000).toISOString();
  const cancelledEnd = new Date(nowMs + 72 * 3600000 + 50 * 60000).toISOString();
  const blockedDate = addDays(parts(new Date(), ARG_TZ).date, 3, ARG_TZ);

  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules({ whatsappNumber: '', blocked: [blockedDate], maxDays: 10 }) },
      students: {
        stu_1: {
          uid: 'stu_1',
          dni: '34555666',
          firstName: 'Clara',
          lastName: 'Méndez',
          email: 'clara@mail.com',
          birthDate: '1990-08-22',
          residenceTz: ARG_TZ,
          processStatus: 'Activo'
        }
      },
      appointments: {
        a_active: {
          studentId: 'stu_1',
          start: futureStart,
          end: futureEnd,
          tz: ARG_TZ,
          status: 'Confirmado',
          modality: 'fija',
          recurrence: 'semanal',
          seriesId: 'ser_1',
          isLastSession: false,
          note: 'Sesión fija semanal'
        },
        a_cancel: {
          studentId: 'stu_1',
          start: cancelledStart,
          end: cancelledEnd,
          tz: ARG_TZ,
          status: 'Cancelado',
          modality: 'suelta',
          recurrence: null,
          seriesId: null,
          isLastSession: false,
          note: ''
        }
      },
      bookedSlots: {
        a_active: { start: futureStart, end: futureEnd, status: 'Confirmado', ownerUid: 'stu_1' }
      }
    }
  });
  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks(8);
    await h.app.hydrateSessionForUser({ uid: 'stu_1', email: 'dni.34555666@alumnos.licflavia.app' });
    await h.flushMicrotasks(8);

    // En Mis turnos (zona Argentina): no duplica "Argentina: HH:MM" ni segunda línea de modalidad
    h.app.setStudentTab('my');
    const myHtml = h.appEl.innerHTML;
    assert.match(myHtml, /Próximos encuentros \(1\)/);
    assert.match(myHtml, /Confirmado/);
    assert.match(myHtml, /Cancelado/);
    assert.doesNotMatch(myHtml, /Argentina:\s*\d{2}:\d{2}\s*hs/);
    assert.doesNotMatch(myHtml, /Sesión fija semanal/);

    // En Mi perfil: fecha formateada DD/MM/YYYY y estado del proceso sin duplicar "Zona actual"
    h.app.setStudentTab('profile');
    assert.match(h.appEl.innerHTML, /22\/08\/1990/);
    assert.match(h.appEl.innerHTML, /Activo/);
    assert.doesNotMatch(h.appEl.innerHTML, /Zona actual/);

    // En Reservar: no divide en Mañana / Tarde, no duplica el nombre dentro del cuerpo y muestra TODOS los días
    h.app.setStudentTab('book');
    const bookHtml = h.appEl.innerHTML;
    assert.doesNotMatch(bookHtml, /<span>Mañana<\/span>/);
    assert.doesNotMatch(bookHtml, /Tarde \/ Noche/);
    assert.equal((bookHtml.match(/Clara Méndez/g) || []).length, 1);
    assert.match(bookHtml, new RegExp(`data-strip-date="${blockedDate}"`));

    // Al hacer clic en un día sin turnos disponibles, se queda en ese día y avisa claramente
    h.app.setSelectedDate(blockedDate);
    assert.equal(h.app.state.selectedDate, blockedDate);
    assert.match(h.appEl.innerHTML, /No hay turnos disponibles para este día/);

    // Al confirmar reserva en Argentina: no duplica "· Argentina: HH:MM" y adapta aviso sin WhatsApp
    const slot = h.app.getFreeSlots(ARG_TZ)[0];
    h.app.selectBookingSlot(slot.start, slot.end);
    assert.doesNotMatch(h.appEl.innerHTML, /· Argentina:\s*\d{2}:\d{2}/);
    assert.doesNotMatch(h.appEl.innerHTML, /se abrirá WhatsApp automáticamente/i);
    assert.match(h.appEl.innerHTML, /Google Calendar/);
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('UX Admin: sin Consultorio, sin opción de teléfono, solo búsqueda en Consultantes y alta de usuario sin cerrar sesión', async () => {
  const futureDate = addDays(parts(new Date(), ARG_TZ).date, 4, ARG_TZ);
  const futureStart = toUtc(futureDate, '11:00', ARG_TZ).toISOString();
  const futureEnd = new Date(new Date(futureStart).getTime() + 50 * 60000).toISOString();

  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules() },
      admins: { adm_1: { active: true } },
      students: {
        stu_1: {
          uid: 'stu_1',
          dni: '31111222',
          firstName: 'Ana',
          lastName: 'López',
          email: 'ana@mail.com',
          birthDate: '1991-02-14',
          residenceTz: ARG_TZ,
          processStatus: 'Activo'
        }
      },
      appointments: {
        a_next: {
          studentId: 'stu_1',
          start: futureStart,
          end: futureEnd,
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
        a_next: { start: futureStart, end: futureEnd, status: 'Confirmado', ownerUid: 'stu_1' }
      }
    }
  });
  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks(8);
    await h.app.hydrateSessionForUser({ uid: 'adm_1', email: 'admin@mail.com' });
    await h.flushMicrotasks(8);

    // Encabezado admin: solo Panel de Administración (sin "Consultorio")
    assert.match(h.appEl.innerHTML, /Panel de Administración/);
    assert.doesNotMatch(h.appEl.innerHTML, />Consultorio</);

    // Mis horarios: no muestra opción de número de teléfono / WhatsApp
    h.app.setAdminTab('settings');
    assert.doesNotMatch(h.appEl.innerHTML, /wa-num-input/);
    assert.doesNotMatch(h.appEl.innerHTML, /WhatsApp para recordatorios/);

    // Consultantes: solo búsqueda (sin filtros Todos/Activos/Alta) y botón Crear usuario
    h.app.setAdminTab('patients');
    assert.doesNotMatch(h.appEl.innerHTML, /Filtrar por estado/);
    assert.match(h.appEl.innerHTML, /openAdminCreateStudent\(\)/);

    // Limpiar búsqueda
    h.app.setPatientSearch('Ana');
    assert.equal(h.app.state.patientSearch, 'Ana');
    h.window.clearPatientSearch();
    assert.equal(h.app.state.patientSearch, '');

    // Crear nuevo consultante desde administración con los mismos campos que en portada
    h.window.openAdminCreateStudent();
    assert.equal(h.app.getActiveModal().type, 'adminCreateStudent');
    assert.match(h.modalBoxEl.innerHTML, /id="adm-reg-name"/);
    assert.match(h.modalBoxEl.innerHTML, /id="adm-reg-last"/);
    assert.match(h.modalBoxEl.innerHTML, /id="adm-reg-dni"/);
    assert.match(h.modalBoxEl.innerHTML, /id="adm-reg-birth"/);
    assert.match(h.modalBoxEl.innerHTML, /id="adm-reg-email"/);
    assert.match(h.modalBoxEl.innerHTML, /id="adm-reg-tz"/);

    h.registerEl('adm-reg-name', 'INPUT', h.modalBoxEl).value = 'Mateo';
    h.registerEl('adm-reg-last', 'INPUT', h.modalBoxEl).value = 'Suárez';
    h.registerEl('adm-reg-dni', 'INPUT', h.modalBoxEl).value = '40.123.456';
    h.registerEl('adm-reg-birth', 'INPUT', h.modalBoxEl).value = '1995-03-19';
    h.registerEl('adm-reg-email', 'INPUT', h.modalBoxEl).value = 'mateo@mail.com';
    h.registerEl('adm-reg-tz', 'SELECT', h.modalBoxEl).value = 'Europe/Madrid';

    await h.window.handleAdminCreateStudent({ preventDefault() { } });
    await h.flushMicrotasks(8);

    // El admin sigue autenticado, el modal se cerró y el consultante aparece en la lista y en dniIndex
    assert.equal(h.app.state.session?.role, 'admin');
    assert.equal(h.app.getActiveModal().type, null);
    assert.ok(engine.getStoredDoc('dniIndex', '40123456')?.uid);
    assert.ok(h.app.state.students.some((s) => s.dni === '40123456' && s.firstName === 'Mateo'));

    // En Ficha del Consultante: el estado del proceso aparece una sola vez (sin duplicar badge)
    h.app.openFicha('stu_1');
    assert.equal((h.modalBoxEl.innerHTML.match(/\bActivo\b/g) || []).length, 1);
    h.window.closeModal();

    // En Agendar sesión: no duplica horario de Argentina si el consultante reside en Argentina, sí lo muestra si reside en otro país
    const freeSlot = h.app.getFreeSlots(ARG_TZ, null, false)[0];
    h.window.openAdminAgendar(freeSlot.start, freeSlot.end);
    assert.doesNotMatch(h.modalBoxEl.innerHTML, /Para <strong[^>]*>Ana López<\/strong> en Argentina/);
    const mateo = h.app.state.students.find((s) => s.dni === '40123456');
    h.window.setAdmAgField('studentId', mateo.id);
    assert.match(h.modalBoxEl.innerHTML, /Para <strong[^>]*>Mateo Suárez<\/strong> en España/);
    h.window.closeModal();

    // Salto rápido desde Próxima sesión lleva directo a Agenda en la fecha de la próxima sesión
    h.window.jumpToAdminDate(futureDate);
    assert.equal(h.app.state.adminTab, 'agenda');
    assert.equal(h.app.state.adminDay, futureDate);
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ARG_TZ,
  toUtc,
  normalizeDni,
  isValidDni,
  isValidEmail,
  escHtml,
  buildWhatsAppReminderTextFor,
  buildWhatsAppReminderUrlFor,
  buildGoogleCalendarUrlFor,
  buildIcsContent,
  filterStudentsList,
  computeAdminSummary,
  buildDailyAgendaSummaryText
} from '../src/domain.js';
import { makeTestRules } from './helpers/test-fixtures.js';
import { createMockFirebaseEngine, loadFirebaseModule, loadAppModule } from './helpers/runtime-harness.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Objetivo 4: Normalización y validación de DNI, correo electrónico y escape seguro HTML', () => {
  assert.equal(normalizeDni('0034.567.890'), '34567890');
  assert.equal(isValidDni('34.567.890'), true);
  assert.equal(isValidDni('12345'), false);
  assert.equal(isValidDni('1234567890123456'), false);

  assert.equal(isValidEmail('flavia@consejeria.com'), true);
  assert.equal(isValidEmail('invalido@'), false);

  assert.equal(
    escHtml(`<img src="x" onerror='alert(1)'> &`),
    '&lt;img src=&quot;x&quot; onerror=&#39;alert(1)&#39;&gt; &amp;'
  );
});

test('Objetivo 4: Recordatorios de WhatsApp, Google Calendar y archivo .ics para pacientes globales', () => {
  const start = toUtc('2026-07-15', '15:00', ARG_TZ).toISOString();
  const end = toUtc('2026-07-15', '15:50', ARG_TZ).toISOString();
  const student = { id: 'u1', firstName: 'Lucía', lastName: 'Gómez', residenceTz: 'Europe/Madrid' };
  const apptSpain = { id: 't1', studentId: 'u1', start, end, tz: 'Europe/Madrid', modality: 'fija', recurrence: 'semanal', note: 'Tema familiar, parte 1; seguimiento' };
  const apptArg = { id: 't2', studentId: 'u1', start, end, tz: ARG_TZ, modality: 'suelta', note: '' };

  // WhatsApp incluye referencia Argentina solo cuando el paciente está en otra zona
  const waSpainText = buildWhatsAppReminderTextFor({ appt: apptSpain, student });
  assert.match(waSpainText, /Lucía Gómez/);
  assert.match(waSpainText, /20:00 hs/);
  assert.match(waSpainText, /\(15:00 hs Argentina\)/);

  const waArgText = buildWhatsAppReminderTextFor({ appt: apptArg, student });
  assert.match(waArgText, /15:00 hs\./);
  assert.doesNotMatch(waArgText, /hs Argentina/);

  const waUrl = buildWhatsAppReminderUrlFor({
    appt: apptSpain,
    student,
    rules: { whatsappNumber: '+54 9 11 5555-4444' }
  });
  assert.ok(waUrl.startsWith('https://wa.me/5491155554444?text='));

  // Google Calendar
  const calUrl = buildGoogleCalendarUrlFor({ appt: apptSpain });
  assert.ok(calUrl.startsWith('https://calendar.google.com/calendar/render?'));
  assert.match(calUrl, /ctz=Europe%2FMadrid/);
  assert.match(calUrl, /20260715T180000Z%2F20260715T185000Z/);

  // Archivo .ics RFC 5545 con alarma de 30 minutos y caracteres escapados
  const ics = buildIcsContent({ appt: apptSpain, student, now: new Date('2026-07-01T12:00:00Z') });
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.endsWith('\r\nEND:VCALENDAR'));
  assert.match(ics, /DTSTART:20260715T180000Z/);
  assert.match(ics, /DTEND:20260715T185000Z/);
  assert.match(ics, /TRIGGER:-PT30M/);
  assert.match(ics, /Consultante: Lucía Gómez/);
  assert.match(ics, /Tema familiar\\, parte 1\\; seguimiento/);
});

test('Objetivo 4: Buscador de alumnos, filtros por estado, métricas del consultorio y resumen diario', () => {
  const students = [
    { id: 's1', firstName: 'Ana', lastName: 'Pérez', dni: '30111222', email: 'ana@mail.com', residenceTz: 'Europe/Madrid', processStatus: 'Activo', notes: 'Prefiere tarde' },
    { id: 's2', firstName: 'Carlos', lastName: 'Ruiz', dni: '28999888', email: 'carlos@mail.com', residenceTz: 'America/Mexico_City', processStatus: 'Alta', notes: 'Proceso cerrado' },
    { id: 's3', firstName: 'Sofía', lastName: 'Díaz', dni: '35444555', email: 'sofia@mail.com', residenceTz: ARG_TZ, processStatus: 'Activo', notes: '' }
  ];

  // Búsqueda por país, DNI y filtro de estado
  assert.deepEqual(filterStudentsList(students, { query: 'españa' }).map((s) => s.id), ['s1']);
  assert.deepEqual(filterStudentsList(students, { query: '28999' }).map((s) => s.id), ['s2']);
  assert.deepEqual(filterStudentsList(students, { status: 'Activo' }).map((s) => s.id), ['s1', 's3']);
  assert.deepEqual(filterStudentsList(students, { status: 'Alta' }).map((s) => s.id), ['s2']);

  // Métricas del consultorio
  const now = toUtc('2026-07-08', '11:00', ARG_TZ); // Miércoles
  const appts = [
    { id: 'a1', studentId: 's1', status: 'Confirmado', modality: 'fija', recurrence: 'semanal', tz: 'Europe/Madrid', start: toUtc('2026-07-08', '09:00', ARG_TZ).toISOString(), end: toUtc('2026-07-08', '09:50', ARG_TZ).toISOString() },
    { id: 'a2', studentId: 's3', status: 'Confirmado', modality: 'suelta', tz: ARG_TZ, start: toUtc('2026-07-08', '15:00', ARG_TZ).toISOString(), end: toUtc('2026-07-08', '15:50', ARG_TZ).toISOString() },
    { id: 'a3', studentId: 's1', status: 'Cancelado', modality: 'suelta', tz: 'Europe/Madrid', start: toUtc('2026-07-08', '16:00', ARG_TZ).toISOString(), end: toUtc('2026-07-08', '16:50', ARG_TZ).toISOString() },
    { id: 'a4', studentId: 's1', status: 'Confirmado', modality: 'fija', recurrence: 'semanal', tz: 'Europe/Madrid', start: toUtc('2026-07-10', '10:00', ARG_TZ).toISOString(), end: toUtc('2026-07-10', '10:50', ARG_TZ).toISOString() }
  ];

  const summary = computeAdminSummary({ students, appts, now });
  assert.equal(summary.todayCount, 2);
  assert.equal(summary.weekCount, 3);
  assert.equal(summary.activeStudentsCount, 2);
  assert.equal(summary.totalStudentsCount, 3);
  assert.equal(summary.nextAppt?.id, 'a2');
  assert.equal(summary.nextStudent?.id, 's3');

  // Resumen textual de la agenda diaria (excluye cancelados y muestra referencia del país)
  const dayText = buildDailyAgendaSummaryText({ dateStr: '2026-07-08', appts, students });
  assert.match(dayText, /09:00 hs · Ana Pérez \(Fija semanal · 14:00 hs España\)/);
  assert.match(dayText, /15:00 hs · Sofía Díaz \(Suelta\)/);
  assert.doesNotMatch(dayText, /16:00 hs/);
});

test('Objetivo 4: Confirmar turno abre WhatsApp automáticamente con pre-apertura en gesto de usuario y fallback si el popup es bloqueado', () => {
  const appSrc = fs.readFileSync(path.join(rootDir, 'src', 'app.js'), 'utf8');

  assert.match(appSrc, /function prepareWhatsAppWindow\(/);
  assert.match(appSrc, /function closePreparedWhatsAppWindow\(/);
  assert.match(appSrc, /function openWhatsAppReminderAuto\(/);

  // Pre-apertura síncrona antes del await de confirmación, apertura automática al confirmar y cierre si falla
  assert.match(
    appSrc,
    /async function confirmStudentBooking\([\s\S]*?waWindow = getWhatsAppNumber\(\) \? prepareWhatsAppWindow\(\) : null;[\s\S]*?await getBackend\(\)[\s\S]*?if \(confirmedAppt && getWhatsAppNumber\(\)\) \{\s*openWhatsAppReminderAuto\(confirmedAppt, waWindow\);\s*\} else \{\s*closePreparedWhatsAppWindow\(waWindow\);\s*\}/
  );

  // Redirección limpia de la pestaña preparada y fallback al modal solo si el navegador bloquea la apertura
  assert.match(appSrc, /preOpenedWindow\.location\.replace\(waUrl\);/);
  assert.match(appSrc, /openWhatsAppReminderModal\(a,\s*\{\s*blockedAutoOpen:\s*true\s*\}\);/);
});

test('Navegación mobile: panel fijo inferior con las 3 secciones para alumno y administración', async () => {
  const futureStart = new Date(Date.now() + 48 * 3600000).toISOString();
  const futureEnd = new Date(Date.now() + 48 * 3600000 + 50 * 60000).toISOString();

  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules() },
      admins: { adm_1: { role: 'admin' } },
      students: {
        stu_1: {
          firstName: 'Lucía',
          lastName: 'Gómez',
          dni: '33111222',
          birthDate: '1992-04-10',
          email: 'lucia@mail.com',
          residenceTz: 'Europe/Madrid',
          processStatus: 'Activo'
        }
      },
      appointments: {
        a_1: {
          studentId: 'stu_1',
          start: futureStart,
          end: futureEnd,
          tz: 'Europe/Madrid',
          status: 'Confirmado',
          modality: 'suelta',
          recurrence: null,
          seriesId: null,
          isLastSession: false,
          note: 'Sesión online'
        }
      },
      bookedSlots: {
        a_1: { start: futureStart, end: futureEnd, status: 'Confirmado', ownerUid: 'stu_1' }
      }
    }
  });

  const fb = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb.mod, manualRaf: true });

  try {
    // Portada: sin panel fijo inferior
    assert.equal(h.document.body.classList.contains('has-mobile-nav'), false);
    assert.doesNotMatch(h.appEl.innerHTML, /id="mobile-bottom-nav"/);

    // Sesión alumno: panel fijo inferior fuera de <main> con Reservar, Mis turnos y Mi perfil
    await h.app.hydrateSessionForUser({ uid: 'stu_1', email: 'dni.33111222@alumnos.licflavia.app' });
    let html = h.appEl.innerHTML;
    assert.equal(h.document.body.classList.contains('has-mobile-nav'), true);
    assert.match(html, /<\/main>\s*<nav id="mobile-bottom-nav"[^>]*class="[^"]*sm:hidden[^"]*fixed bottom-0 inset-x-0/);
    assert.match(html, /class="hidden sm:grid grid-cols-3/);
    const stuBottomNav = html.slice(html.indexOf('id="mobile-bottom-nav"'));
    assert.match(stuBottomNav, /setStudentTab\('book'\)[\s\S]*Reservar/);
    assert.match(stuBottomNav, /setStudentTab\('my'\)[\s\S]*Mis turnos/);
    assert.match(stuBottomNav, /setStudentTab\('profile'\)[\s\S]*Mi perfil/);

    // Navegar desde comprobante de reserva usando las secciones limpia receipt
    h.app.state.receipt = h.app.state.appts[0];
    h.app.setStudentTab('my');
    assert.equal(h.app.state.receipt, null);
    assert.equal(h.app.state.studentTab, 'my');

    // Pestaña Mi perfil muestra la versión de la aplicación
    h.app.setStudentTab('profile');
    assert.match(h.appEl.innerHTML, /Mi perfil[\s\S]*Versión 1\.0/);

    // Sesión administración: panel fijo inferior fuera de <main> con Agenda, Consultantes y Horarios
    await h.app.hydrateSessionForUser({ uid: 'adm_1', email: 'flavia@mail.com' });
    html = h.appEl.innerHTML;
    assert.equal(h.document.body.classList.contains('has-mobile-nav'), true);
    assert.match(html, /<\/main>\s*<nav id="mobile-bottom-nav"[^>]*class="[^"]*sm:hidden[^"]*fixed bottom-0 inset-x-0/);
    assert.match(html, /class="hidden sm:flex gap-1/);
    const admBottomNav = html.slice(html.indexOf('id="mobile-bottom-nav"'));
    assert.match(admBottomNav, /setAdminTab\('agenda'\)[\s\S]*Agenda/);
    assert.match(admBottomNav, /setAdminTab\('patients'\)[\s\S]*Consultantes/);
    assert.match(admBottomNav, /setAdminTab\('settings'\)[\s\S]*Horarios/);

    // Al cerrar sesión se quita el panel y la clase del body
    await h.app.hydrateSessionForUser(null);
    assert.equal(h.document.body.classList.contains('has-mobile-nav'), false);
    assert.doesNotMatch(h.appEl.innerHTML, /id="mobile-bottom-nav"/);
  } finally {
    h.cleanup();
    fb.cleanup();
  }
});

test('Portada mobile: conserva descripción y abre panel lateral derecho desde el ícono de perfil', async () => {
  const engine = createMockFirebaseEngine();
  const fb = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb.mod, manualRaf: true });

  try {
    let html = h.appEl.innerHTML;
    // Botón de perfil en el lateral derecho del header (solo mobile) y panel oculto por defecto en mobile
    assert.match(html, /id="mobile-auth-trigger"[^>]*onclick="toggleMobileAuthPanel\(\)"/);
    assert.match(html, /id="auth-drawer-backdrop"[^>]*class="hidden lg:block lg:col-span-5/);
    assert.equal(h.document.body.classList.contains('mobile-auth-open'), false);
    // Descripción completa visible y sin botones duplicados debajo
    assert.match(html, /Licenciada en Terapia Familiar y Consejería[\s\S]*restaurar vínculos/);
    assert.doesNotMatch(html, /goToAuth\('login'\)/);

    // Al tocar el ícono de perfil se abre el panel lateral derecho sobre la vista mobile
    h.window.toggleMobileAuthPanel();
    html = h.appEl.innerHTML;
    assert.equal(h.app.state.mobileAuthOpen, true);
    assert.equal(h.document.body.classList.contains('mobile-auth-open'), true);
    assert.match(html, /id="auth-drawer-backdrop"[^>]*class="fixed inset-0 z-50 flex justify-end/);
    assert.match(html, /id="auth-panel"[^>]*animate-drawer-right/);

    // Cambiar de pestaña dentro del panel abierto no lo cierra ni re-anima
    h.window.setAuthTab('register');
    html = h.appEl.innerHTML;
    assert.equal(h.app.state.mobileAuthOpen, true);
    assert.doesNotMatch(html, /id="auth-panel"[^>]*animate-drawer-right/);
    assert.match(html, /id="reg-birth"[^>]*type="date"[^>]*max="\d{4}-\d{2}-\d{2}"[^>]*class="[^"]*field-date/);

    // Cerrar el panel lateral vuelve al estado cerrado y libera el scroll del body
    h.window.closeMobileAuthPanel();
    assert.equal(h.app.state.mobileAuthOpen, false);
    assert.equal(h.document.body.classList.contains('mobile-auth-open'), false);
    assert.match(h.appEl.innerHTML, /id="auth-drawer-backdrop"[^>]*class="hidden lg:block/);
  } finally {
    h.cleanup();
    fb.cleanup();
  }
});

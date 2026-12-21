import {
  IS_DEV_ENV,
  USE_EMULATORS,
  DATABASE_ID,
  subscribeAuth,
  signInStudentByDni,
  signInAccount,
  resetAccountPassword,
  signOutAccount,
  isSyntheticDniEmail,
  checkIsAdmin,
  loadClinicRules,
  saveClinicRules,
  registerStudentAccount,
  loadStudentWorkspace,
  loadAdminWorkspace,
  fetchActiveBusySlots,
  updateStudentProfileDoc,
  updateStudentStatusDoc,
  saveStudentPrivateNotesDoc,
  createAppointmentsBatch,
  rescheduleAppointmentDoc,
  cancelAppointmentsBatch,
  formatFirebaseError
} from './firebase.js';

const ARG_TZ = 'America/Argentina/Buenos_Aires';
const DEFAULT_WHATSAPP = '5491100000000';
const COUNTRIES = [
  { name: 'Argentina - Buenos Aires', short: 'Argentina', tz: 'America/Argentina/Buenos_Aires' },
  { name: 'España - Madrid', short: 'España', tz: 'Europe/Madrid' },
  { name: 'México - Ciudad de México', short: 'México', tz: 'America/Mexico_City' },
  { name: 'Estados Unidos - Miami / Nueva York', short: 'Miami / NY', tz: 'America/New_York' },
  { name: 'Estados Unidos - Los Ángeles', short: 'Los Ángeles', tz: 'America/Los_Angeles' },
  { name: 'Chile - Santiago', short: 'Chile', tz: 'America/Santiago' },
  { name: 'Colombia - Bogotá', short: 'Colombia', tz: 'America/Bogota' },
  { name: 'Uruguay - Montevideo', short: 'Uruguay', tz: 'America/Montevideo' },
  { name: 'Reino Unido - Londres', short: 'Londres', tz: 'Europe/London' },
  { name: 'Australia - Sídney', short: 'Sídney', tz: 'Australia/Sydney' }
];
const DAYS_NAME = { 1: 'Lunes', 2: 'Martes', 3: 'Miércoles', 4: 'Jueves', 5: 'Viernes', 6: 'Sábado', 0: 'Domingo' };

const ICON = {
  globe: `<svg class="w-3.5 h-3.5 stroke-current shrink-0" fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19"/><path d="M12 2.5a14 14 0 0 1 0 19a14 14 0 0 1 0-19"/></svg>`,
  clock: `<svg class="w-3.5 h-3.5 stroke-current shrink-0" fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5"/><path d="M12 7v5l3 2"/></svg>`,
  calendar: `<svg class="w-4 h-4 stroke-current shrink-0" fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M16 2.5v4M8 2.5v4M3 10h18"/></svg>`,
  check: `<svg class="w-5 h-5 stroke-current shrink-0" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>`,
  x: `<svg class="w-4 h-4 stroke-current shrink-0" fill="none" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg>`,
  arrowRight: `<svg class="w-3.5 h-3.5 stroke-current shrink-0" fill="none" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`,
  arrowLeft: `<svg class="w-3.5 h-3.5 stroke-current shrink-0" fill="none" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M19 12H5M11 18l-6-6 6-6"/></svg>`,
  lock: `<svg class="w-3.5 h-3.5 stroke-current shrink-0" fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>`,
  whatsapp: `<svg class="w-4 h-4 fill-current shrink-0" viewBox="0 0 32 32"><path d="M16.004 3.2C8.947 3.2 3.2 8.947 3.2 16.004c0 2.26.592 4.464 1.714 6.404L3.09 29.06l6.817-1.787a12.76 12.76 0 0 0 6.097 1.553h.005c7.055 0 12.801-5.747 12.801-12.803 0-3.421-1.333-6.637-3.752-9.058A12.718 12.718 0 0 0 16.004 3.2zm0 23.46h-.004a10.61 10.61 0 0 1-5.408-1.48l-.388-.23-4.045 1.06 1.08-3.943-.253-.402a10.588 10.588 0 0 1-1.624-5.661c0-5.869 4.776-10.644 10.646-10.644 2.843 0 5.514 1.108 7.523 3.12a10.573 10.573 0 0 1 3.116 7.527c-.002 5.87-4.777 10.653-10.643 10.653zm5.84-7.972c-.32-.16-1.894-.935-2.187-1.042-.293-.107-.507-.16-.72.16-.214.32-.827 1.041-1.014 1.255-.187.213-.374.24-.694.08-.32-.16-1.352-.498-2.575-1.59-.952-.849-1.595-1.897-1.782-2.217-.187-.32-.02-.493.14-.652.144-.143.32-.374.48-.56.16-.187.214-.32.32-.534.107-.213.054-.4-.026-.56-.08-.16-.72-1.735-.987-2.376-.26-.624-.524-.54-.72-.55l-.614-.01c-.213 0-.56.08-.854.4-.293.32-1.12 1.095-1.12 2.67s1.147 3.096 1.307 3.31c.16.213 2.257 3.446 5.468 4.832.764.33 1.36.527 1.825.675.767.244 1.465.21 2.017.127.615-.092 1.894-.774 2.16-1.522.267-.748.267-1.389.187-1.522-.08-.133-.293-.213-.614-.373z"/></svg>`,
  plus: `<svg class="w-3.5 h-3.5 stroke-current shrink-0" fill="none" stroke-width="1.8" stroke-linecap="round" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>`,
  info: `<svg class="w-3.5 h-3.5 stroke-current shrink-0" fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5"/><path d="M12 16v-4M12 8h.01"/></svg>`
};

const meta = tz => COUNTRIES.find(c => c.tz === tz) || { name: tz, short: tz.split('/').pop(), tz };
const escHtml = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// --- Conversión UTC <-> IANA en fecha exacta ---
function tzOffset(utc, tz) {
  const p = {};
  new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    .formatToParts(utc).forEach(x => p[x.type] = x.value);
  const h = p.hour === '24' ? '00' : p.hour;
  return Date.UTC(+p.year, +p.month - 1, +p.day, +h, +p.minute, +p.second) - utc.getTime();
}
function toUtc(dateStr, timeStr, tz) {
  const [y, m, d] = dateStr.split('-').map(Number), [hh, mm] = timeStr.split(':').map(Number);
  const g = new Date(Date.UTC(y, m - 1, d, hh, mm, 0));
  const a = new Date(g.getTime() - tzOffset(g, tz));
  return new Date(g.getTime() - tzOffset(a, tz));
}
function parts(utc, tz) {
  const d = typeof utc === 'string' ? new Date(utc) : utc, p = {};
  new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(d).forEach(x => p[x.type] = x.value);
  const h = p.hour === '24' ? '00' : p.hour;
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${h}:${p.minute}`, mins: +h * 60 + +p.minute };
}
function fmtDate(dateStr, tz, long = false) {
  const u = toUtc(dateStr, '12:00', tz);
  const s = new Intl.DateTimeFormat('es-ES', { timeZone: tz, ...(long ? { weekday: 'long', day: 'numeric', month: 'long' } : { weekday: 'short', day: 'numeric', month: 'short' }) }).format(u);
  return s.charAt(0).toUpperCase() + s.slice(1).replace('.', '');
}
function fmtDayChip(dateStr, tz) {
  const u = toUtc(dateStr, '12:00', tz);
  const wk = new Intl.DateTimeFormat('es-ES', { timeZone: tz, weekday: 'short' }).format(u).replace('.', '');
  const day = new Intl.DateTimeFormat('es-ES', { timeZone: tz, day: 'numeric' }).format(u);
  const mon = new Intl.DateTimeFormat('es-ES', { timeZone: tz, month: 'short' }).format(u).replace('.', '');
  return {
    wk: wk.charAt(0).toUpperCase() + wk.slice(1),
    day,
    mon: mon.charAt(0).toUpperCase() + mon.slice(1)
  };
}
const nowTimeInTz = tz => parts(new Date(), tz).time;
const addDays = (dStr, n, tz) => parts(new Date(toUtc(dStr, '12:00', tz).getTime() + n * 86400000), tz).date;
const toM = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
const toH = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

// --- Estado respaldado por Cloud Firestore + Firebase Auth ---
const UI_PREFS_KEY = 'flavia_ui_v1';

function defaultRules() {
  return {
    duration: 50,
    buffer: 10,
    minHours: 12,
    maxDays: 45,
    defaultFixedCount: 4,
    allowStudentFixed: true,
    whatsappNumber: DEFAULT_WHATSAPP,
    blocked: [],
    weekly: {
      1: { on: true, blocks: [{ start: '09:00', end: '13:00' }, { start: '15:00', end: '19:00' }] },
      2: { on: true, blocks: [{ start: '09:00', end: '13:00' }, { start: '15:00', end: '18:00' }] },
      3: { on: true, blocks: [{ start: '09:00', end: '13:00' }, { start: '15:00', end: '19:00' }] },
      4: { on: true, blocks: [{ start: '10:00', end: '14:00' }, { start: '18:00', end: '23:00' }] },
      5: { on: true, blocks: [{ start: '09:00', end: '14:00' }] },
      6: { on: false, blocks: [{ start: '10:00', end: '13:00' }] },
      0: { on: false, blocks: [] }
    }
  };
}

function loadUiPrefs() {
  try {
    const raw = localStorage.getItem(UI_PREFS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

const uiPrefs = loadUiPrefs();
const detectedTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
const initialTz = COUNTRIES.some(c => c.tz === uiPrefs.viewTz)
  ? uiPrefs.viewTz
  : (COUNTRIES.some(c => c.tz === detectedTz) ? detectedTz : 'America/Argentina/Buenos_Aires');

const state = {
  loading: true,
  busy: false,
  session: null,
  authTab: uiPrefs.authTab || 'login',
  showAdminLogin: false,
  loginDni: '',
  adminEmail: '',
  regDraft: null,
  studentTab: uiPrefs.studentTab || 'book',
  viewTz: initialTz,
  selectedDate: null,
  bookingSlot: null,
  bookingMod: 'suelta',
  bookingNote: '',
  receipt: null,
  adminTab: uiPrefs.adminTab || 'agenda',
  adminDay: uiPrefs.adminDay || parts(new Date(), ARG_TZ).date,
  compareTz: uiPrefs.compareTz || '',
  rules: defaultRules(),
  rulesLoadedFromDb: false,
  students: [],
  appts: [],
  busySlots: []
};

function saveUiPrefs() {
  try {
    localStorage.setItem(UI_PREFS_KEY, JSON.stringify({
      authTab: state.authTab,
      studentTab: state.studentTab,
      viewTz: state.viewTz,
      adminTab: state.adminTab,
      adminDay: state.adminDay,
      compareTz: state.compareTz
    }));
  } catch {
    // Preferencias visuales opcionales
  }
  syncWhatsAppFloat();
}

function getCurrentWeekBounds(tz = ARG_TZ) {
  const todayStr = parts(new Date(), tz).date;
  const noon = toUtc(todayStr, '12:00', tz);
  const dow = new Date(noon.getTime() + tzOffset(noon, tz)).getUTCDay();
  const daysSinceMon = (dow + 6) % 7;
  const monStr = addDays(todayStr, -daysSinceMon, tz);
  const nextMonStr = addDays(monStr, 7, tz);
  return {
    startDate: monStr,
    endDate: addDays(monStr, 6, tz),
    startMs: toUtc(monStr, '00:00', tz).getTime(),
    endMs: toUtc(nextMonStr, '00:00', tz).getTime()
  };
}
function isInCurrentWeek(iso, tz = ARG_TZ) {
  const ms = new Date(iso).getTime();
  const wk = getCurrentWeekBounds(tz);
  return ms >= wk.startMs && ms < wk.endMs;
}
function visibleApptsList(appts) {
  const wk = getCurrentWeekBounds(ARG_TZ);
  return appts.filter(a => {
    const startMs = new Date(a.start).getTime();
    const endMs = new Date(a.end).getTime();
    if (startMs >= wk.startMs && startMs < wk.endMs) return true;
    if (endMs > Date.now() && a.status !== 'Cancelado') return true;
    return false;
  });
}

const normalizeDni = val => String(val || '').replace(/\D/g, '').replace(/^0+/, '');
const currentStudent = () => state.session?.role === 'student'
  ? state.students.find(s => s.id === state.session.id)
  : null;
const fullName = s => s ? `${s.firstName || ''} ${s.lastName || ''}`.trim() : 'Alumno';
const isFutureActive = a => a.status !== 'Cancelado' && new Date(a.end).getTime() > Date.now();

// --- WhatsApp y Recordatorios ---
function getWhatsAppNumber() {
  const digits = String(state.rules?.whatsappNumber || DEFAULT_WHATSAPP).replace(/\D/g, '');
  return digits || DEFAULT_WHATSAPP;
}
function syncWhatsAppFloat() {
  const el = document.getElementById('wa-float-btn');
  if (!el) return;
  const msg = encodeURIComponent('Hola Flavia, quisiera más información sobre las sesiones online.');
  el.href = `https://wa.me/${getWhatsAppNumber()}?text=${msg}`;
}
async function persistRulesWithFeedback(successMsg, rerender = true) {
  try {
    await saveClinicRules(state.rules);
    state.rulesLoadedFromDb = true;
    syncWhatsAppFloat();
    if (rerender) render();
    if (successMsg) toast(successMsg, 'success');
    return true;
  } catch (err) {
    toast(formatFirebaseError(err, 'No se pudieron guardar los horarios en Firestore.'), 'error');
    render();
    return false;
  }
}
async function saveWhatsAppNumber(val) {
  const clean = String(val || '').replace(/\D/g, '');
  if (clean.length < 8 || clean.length > 15) {
    toast('Ingresa un número de WhatsApp válido con código de país (8 a 15 dígitos)', 'error');
    render();
    return;
  }
  state.rules.whatsappNumber = clean;
  await persistRulesWithFeedback(`Número de WhatsApp guardado (+${clean})`);
}
function getSeriesActiveCount(a) {
  if (!a || a.modality !== 'fija' || !a.seriesId) return 1;
  const startMs = new Date(a.start).getTime();
  const count = state.appts.filter(x => x.seriesId === a.seriesId && x.status !== 'Cancelado' && new Date(x.start).getTime() >= startMs).length;
  return Math.max(count, 1);
}
function buildWhatsAppReminderText(appt) {
  const st = state.students.find(s => s.id === appt.studentId) || currentStudent();
  const tz = appt.tz || state.viewTz;
  const pC = parts(appt.start, tz), pA = parts(appt.start, ARG_TZ);
  const nombre = st ? fullName(st) : '';
  const fecha = fmtDate(pC.date, tz, true).toLowerCase().replace(',', '');
  const refArg = tz !== ARG_TZ ? ` (${pA.time} hs Argentina)` : '';
  return `Hola Flavia, soy ${nombre}, reservé un turno para el ${fecha} a las ${pC.time} hs${refArg}.`;
}
function buildWhatsAppReminderUrl(apptId) {
  const a = state.appts.find(x => x.id === apptId) || (state.receipt?.id === apptId ? state.receipt : null);
  if (!a) return '#';
  return `https://wa.me/${getWhatsAppNumber()}?text=${encodeURIComponent(buildWhatsAppReminderText(a))}`;
}
function toCalUtc(iso) {
  return new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}
function buildGoogleCalendarUrl(apptId) {
  const a = state.appts.find(x => x.id === apptId) || (state.receipt?.id === apptId ? state.receipt : null);
  if (!a) return '#';
  const tz = a.tz || state.viewTz;
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: 'Sesión de Consejería Familiar · Lic. Flavia',
    dates: `${toCalUtc(a.start)}/${toCalUtc(a.end)}`,
    ctz: tz
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
function getRemindersPanelHTML(a) {
  const waUrl = buildWhatsAppReminderUrl(a.id);
  const calUrl = buildGoogleCalendarUrl(a.id);
  return `
    <div class="mt-5 flex flex-col gap-2">
      <a href="${waUrl}" target="_blank" rel="noopener noreferrer" onclick="toast('Abriendo WhatsApp con tu recordatorio')"
         class="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-white hover:bg-[#F5F5F6] border border-[#E4E4E7] text-xs font-medium text-[#52525B] hover:text-[#27272A] transition">
        <span>Enviar recordatorio por WhatsApp</span>
        <span class="text-[#A1A1AA]">→</span>
      </a>
      <a href="${calUrl}" target="_blank" rel="noopener noreferrer" onclick="toast('Abriendo tu calendario con fecha y hora')"
         class="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-white hover:bg-[#F5F5F6] border border-[#E4E4E7] text-xs font-medium text-[#52525B] hover:text-[#27272A] transition">
        <span>Guardar recordatorio en el calendario</span>
        <span class="text-[#A1A1AA]">→</span>
      </a>
    </div>`;
}

// Comprueba solapamiento usando busySlots (espejo sin PII para alumnos, sincronizado en admin)
function hasOverlap(startIso, endIso, excludeId = null, sourceList = state.busySlots) {
  const s = new Date(startIso).getTime(), e = new Date(endIso).getTime();
  return sourceList.some(a => a.status !== 'Cancelado' && a.id !== excludeId && s < new Date(a.end).getTime() && e > new Date(a.start).getTime());
}

const toast = (m, type = 'success') => {
  const e = document.getElementById('toast');
  const dot = document.getElementById('toast-dot');
  document.getElementById('toast-msg').textContent = m;
  e.classList.remove('hidden', 'bg-[#2E1A47]', 'bg-[#4E1E24]', 'border-[#9B6BCE]/30', 'border-[#E26D5A]/60');
  dot.classList.remove('bg-[#68B684]', 'bg-[#F27E6B]', 'bg-[#C4A1E8]');
  if (type === 'error') {
    e.classList.add('flex', 'bg-[#4E1E24]', 'border-[#E26D5A]/60');
    dot.classList.add('bg-[#F27E6B]');
  } else if (type === 'info') {
    e.classList.add('flex', 'bg-[#2E1A47]', 'border-[#9B6BCE]/30');
    dot.classList.add('bg-[#C4A1E8]');
  } else {
    e.classList.add('flex', 'bg-[#2E1A47]', 'border-[#9B6BCE]/30');
    dot.classList.add('bg-[#68B684]');
  }
  clearTimeout(window._t);
  window._t = setTimeout(() => { e.classList.add('hidden'); e.classList.remove('flex'); }, type === 'error' ? 4800 : 3600);
};

let _confirmCb = null;
function confirmAction({ title, message, confirmLabel = 'Confirmar', cancelLabel = 'Cancelar', danger = false, onConfirm }) {
  _confirmCb = onConfirm;
  openModal(`
    <div class="p-6">
      <div class="flex justify-between items-start gap-3">
        <h3 class="serif text-2xl text-[#2E1A47] leading-snug">${escHtml(title)}</h3>
        <button type="button" onclick="closeModal()" aria-label="Cerrar" class="shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-muted hover:text-[#5B2E87] hover:bg-[#F7F1FC] transition">${ICON.x}</button>
      </div>
      <p class="text-xs text-secondary mt-2.5 leading-relaxed">${escHtml(message)}</p>
      <div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 mt-6">
        <button type="button" onclick="closeModal()" class="btn-ghost w-full sm:w-auto min-h-[42px] px-4 py-2 rounded-xl text-xs font-medium">${escHtml(cancelLabel)}</button>
        <button type="button" onclick="runConfirmedAction()" class="${danger ? 'bg-[#B84747] hover:bg-[#9E3939] text-white' : 'btn-primary'} w-full sm:w-auto min-h-[42px] px-5 py-2 rounded-xl text-xs font-medium transition">${escHtml(confirmLabel)}</button>
      </div>
    </div>`);
}
async function runConfirmedAction() {
  const cb = _confirmCb;
  _confirmCb = null;
  closeModal();
  if (!cb) return;
  try {
    await cb();
  } catch (err) {
    toast(formatFirebaseError(err, 'No se pudo completar la acción. Intenta nuevamente.'), 'error');
  }
}
const isValidEmail = em => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em);
const openModal = h => {
  const handle = '<div class="sm:hidden flex justify-center pt-2.5 pb-1 sticky top-0 bg-white z-10"><span class="w-9 h-1 rounded-full bg-[#DFCEEB]"></span></div>';
  const box = document.getElementById('modal-box');
  box.innerHTML = handle + h;
  const m = document.getElementById('modal');
  m.classList.remove('hidden'); m.classList.add('flex');
  document.body.style.overflow = 'hidden';
};
const closeModal = () => {
  document.getElementById('modal').classList.add('hidden');
  document.getElementById('modal').classList.remove('flex');
  document.body.style.overflow = '';
};
document.getElementById('modal').onclick = e => { if (e.target.id === 'modal') closeModal(); };
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

function getFreeSlots(targetTz, excludeId = null, checkMinHours = true) {
  const r = state.rules, step = r.duration + r.buffer, now = Date.now();
  const minMs = now + (checkMinHours ? r.minHours * 3600000 : 1800000);
  const maxMs = now + r.maxDays * 86400000;
  const today = parts(new Date(), ARG_TZ).date;
  const list = [];
  for (let i = 0; i <= r.maxDays + 1; i++) {
    const dStr = addDays(today, i, ARG_TZ);
    if (r.blocked.includes(dStr)) continue;
    const noon = toUtc(dStr, '12:00', ARG_TZ);
    const dow = new Date(noon.getTime() + tzOffset(noon, ARG_TZ)).getUTCDay();
    const dayR = r.weekly[dow];
    if (!dayR || !dayR.on) continue;
    for (const b of dayR.blocks) {
      for (let m = toM(b.start); m + r.duration <= toM(b.end); m += step) {
        const sUtc = toUtc(dStr, toH(m), ARG_TZ), eUtc = new Date(sUtc.getTime() + r.duration * 60000);
        if (sUtc.getTime() < minMs || sUtc.getTime() > maxMs) continue;
        if (hasOverlap(sUtc.toISOString(), eUtc.toISOString(), excludeId)) continue;
        const pA = parts(sUtc, ARG_TZ), pC = parts(sUtc, targetTz);
        list.push({ start: sUtc.toISOString(), end: eUtc.toISOString(), argDate: pA.date, argTime: pA.time, cliDate: pC.date, cliTime: pC.time, cliMins: pC.mins, diffDay: pA.date !== pC.date });
      }
    }
  }
  return list;
}

// --- Carga desde Cloud Firestore ---
async function syncRulesFromDb() {
  try {
    const remote = await loadClinicRules();
    if (remote) {
      state.rules = remote;
      state.rulesLoadedFromDb = true;
    } else {
      state.rules = defaultRules();
      state.rulesLoadedFromDb = false;
    }
  } catch {
    state.rules = defaultRules();
  }
  syncWhatsAppFloat();
}

async function hydrateSessionForUser(user) {
  state.loading = true;
  render();
  try {
    await syncRulesFromDb();
    if (!user) {
      state.session = null;
      state.students = [];
      state.appts = [];
      state.busySlots = [];
      state.bookingSlot = null;
      state.receipt = null;
      state.loading = false;
      render();
      return;
    }

    const isAdmin = await checkIsAdmin(user.uid);
    if (isAdmin) {
      state.session = { role: 'admin', uid: user.uid, email: user.email || '' };
      if (!state.rulesLoadedFromDb) {
        try {
          await saveClinicRules(state.rules);
          state.rulesLoadedFromDb = true;
        } catch {
          // Continuar aunque falle inicialización silenciosa
        }
      }
      const data = await loadAdminWorkspace();
      state.students = data.students;
      state.appts = visibleApptsList(data.appts);
      state.busySlots = data.busySlots;
    } else {
      const data = await loadStudentWorkspace(user.uid);
      if (data.student) {
        state.session = { role: 'student', id: data.student.id, uid: user.uid, email: user.email || '' };
        state.students = [data.student];
        state.appts = visibleApptsList(data.appts);
        state.busySlots = data.busySlots;
        state.viewTz = data.student.residenceTz || state.viewTz;
        saveUiPrefs();
      } else {
        state.session = { role: 'orphan', uid: user.uid, email: user.email || '' };
        state.students = [];
        state.appts = [];
        state.busySlots = [];
      }
    }
  } catch (err) {
    toast(formatFirebaseError(err, 'No se pudieron cargar los datos desde Firebase.'), 'error');
  } finally {
    state.loading = false;
    render();
  }
}

async function refreshWorkspace() {
  if (!state.session) return;
  try {
    await syncRulesFromDb();
    if (state.session.role === 'admin') {
      const data = await loadAdminWorkspace();
      state.students = data.students;
      state.appts = visibleApptsList(data.appts);
      state.busySlots = data.busySlots;
    } else if (state.session.role === 'student') {
      const data = await loadStudentWorkspace(state.session.uid);
      if (data.student) state.students = [data.student];
      state.appts = visibleApptsList(data.appts);
      state.busySlots = data.busySlots;
    }
    render();
    toast('Datos sincronizados con Firebase', 'info');
  } catch (err) {
    toast(formatFirebaseError(err, 'No se pudo actualizar la agenda.'), 'error');
  }
}

// --- Autenticación (Alumnos por DNI sin contraseña + Admin con correo/contraseña) ---
let _registering = false;

async function handleLogin(e) {
  e.preventDefault();
  if (state.busy) return;
  try {
    const rawDni = document.getElementById('log-dni').value.trim();
    const dni = normalizeDni(rawDni);
    state.loginDni = rawDni;
    if (dni.length < 6 || dni.length > 15) {
      toast('Ingresa un DNI válido (6 a 15 dígitos, sin puntos)', 'error');
      return;
    }
    state.busy = true;
    render();
    await signInStudentByDni(dni);
    state.loginDni = '';
    toast('Sesión iniciada correctamente', 'success');
  } catch (err) {
    toast(formatFirebaseError(err, 'No se pudo ingresar con ese DNI. Intenta nuevamente.'), 'error');
  } finally {
    state.busy = false;
    render();
  }
}

async function handleAdminLogin(e) {
  e.preventDefault();
  if (state.busy) return;
  try {
    const email = document.getElementById('adm-email').value.trim().toLowerCase();
    const password = document.getElementById('adm-pass').value;
    state.adminEmail = email;
    if (!isValidEmail(email)) { toast('Ingresa un correo electrónico válido', 'error'); return; }
    if (!password || password.length < 6) { toast('Ingresa tu contraseña (mínimo 6 caracteres)', 'error'); return; }
    state.busy = true;
    render();
    await signInAccount(email, password);
    state.showAdminLogin = false;
    state.adminEmail = '';
    toast('Sesión iniciada correctamente', 'success');
  } catch (err) {
    toast(formatFirebaseError(err, 'Error al iniciar sesión. Intenta nuevamente.'), 'error');
  } finally {
    state.busy = false;
    render();
  }
}

async function handleForgotPassword() {
  const emailEl = document.getElementById('adm-email');
  const email = (emailEl?.value || '').trim().toLowerCase();
  if (!isValidEmail(email)) {
    toast('Escribe primero tu correo electrónico para recibir el enlace de recuperación', 'info');
    if (emailEl) emailEl.focus();
    return;
  }
  try {
    await resetAccountPassword(email);
    toast(`Enviamos un enlace para restablecer la contraseña a ${email}`, 'success');
  } catch (err) {
    toast(formatFirebaseError(err, 'No se pudo enviar el correo de recuperación.'), 'error');
  }
}

async function handleRegister(e) {
  e.preventDefault();
  if (state.busy) return;
  try {
    const rawDni = document.getElementById('reg-dni').value.trim();
    const dni = normalizeDni(rawDni);
    const firstName = document.getElementById('reg-name').value.trim();
    const lastName = document.getElementById('reg-last').value.trim();
    const email = document.getElementById('reg-email').value.trim().toLowerCase();
    const birthDate = document.getElementById('reg-birth').value;
    const residenceTz = document.getElementById('reg-tz').value;

    state.regDraft = { firstName, lastName, dni: rawDni, birthDate, email, residenceTz };

    if (!firstName || !lastName) { toast('Completa tu nombre y apellido', 'error'); return; }
    if (dni.length < 6 || dni.length > 15) { toast('Ingresa un DNI válido (6 a 15 dígitos, sin puntos)', 'error'); return; }
    if (!isValidEmail(email)) { toast('Ingresa un correo electrónico válido', 'error'); return; }
    if (!birthDate) { toast('Selecciona tu fecha de nacimiento', 'error'); return; }

    state.busy = true;
    _registering = true;
    render();

    const newSt = await registerStudentAccount({
      email,
      dni,
      firstName,
      lastName,
      birthDate,
      residenceTz
    });

    const data = await loadStudentWorkspace(newSt.uid);
    state.session = { role: 'student', id: newSt.uid, uid: newSt.uid, email };
    state.students = [data.student || newSt];
    state.appts = visibleApptsList(data.appts);
    state.busySlots = data.busySlots;
    state.studentTab = 'book';
    state.viewTz = residenceTz;
    state.selectedDate = null;
    state.bookingSlot = null;
    state.bookingMod = 'suelta';
    state.bookingNote = '';
    state.receipt = null;
    state.regDraft = null;
    state.loginDni = '';
    saveUiPrefs();
    toast(`Sesión creada correctamente. Horarios en ${meta(residenceTz).short}.`, 'success');
  } catch (err) {
    toast(formatFirebaseError(err, 'No se pudo crear la sesión. Intenta nuevamente.'), 'error');
  } finally {
    _registering = false;
    state.busy = false;
    render();
  }
}

function logout() {
  confirmAction({
    title: 'Cerrar sesión',
    message: '¿Deseas salir de tu sesión actual?',
    confirmLabel: 'Salir',
    onConfirm: async () => {
      state.showAdminLogin = false;
      state.loginDni = '';
      state.adminEmail = '';
      await signOutAccount();
      toast('Sesión cerrada correctamente', 'info');
    }
  });
}

// --- Generador de series fijas ---
function buildSeriesOccurrences(startUtc, modality, count, slotSource = state.busySlots) {
  if (modality === 'suelta') {
    const endIso = new Date(new Date(startUtc).getTime() + state.rules.duration * 60000).toISOString();
    return [{ start: startUtc, end: endIso, conflict: hasOverlap(startUtc, endIso, null, slotSource), blocked: false }];
  }
  const stepDays = modality === 'quincenal' ? 14 : 7;
  const pArg = parts(startUtc, ARG_TZ);
  const res = [];
  for (let i = 0; i < count; i++) {
    const dStr = addDays(pArg.date, i * stepDays, ARG_TZ);
    const sUtc = toUtc(dStr, pArg.time, ARG_TZ);
    const eUtc = new Date(sUtc.getTime() + state.rules.duration * 60000);
    res.push({
      dateStr: dStr,
      start: sUtc.toISOString(),
      end: eUtc.toISOString(),
      blocked: state.rules.blocked.includes(dStr),
      conflict: hasOverlap(sUtc.toISOString(), eUtc.toISOString(), null, slotSource)
    });
  }
  return res;
}

// --- Acciones Alumno ---
function changeAgendaCountry(tz) {
  state.viewTz = tz;
  state.selectedDate = null;
  state.bookingSlot = null;
  saveUiPrefs();
  render();
  toast(`Horarios adaptados a ${meta(tz).name}`, 'info');
}
function selectBookingMod(mod) {
  const noteEl = document.getElementById('f-note');
  if (noteEl) state.bookingNote = noteEl.value;
  state.bookingMod = mod;
  render();
}
async function saveStudentProfile(e) {
  e.preventDefault();
  if (state.busy) return;
  try {
    const st = currentStudent();
    if (!st) { toast('No se pudo cargar tu perfil. Vuelve a iniciar sesión.', 'error'); return; }
    const email = document.getElementById('prof-email').value.trim().toLowerCase();
    const residenceTz = document.getElementById('prof-tz').value;
    if (!isValidEmail(email)) { toast('Ingresa un correo electrónico válido', 'error'); return; }
    state.busy = true;
    render();
    await updateStudentProfileDoc(st.id, { email, residenceTz });
    st.email = email;
    st.residenceTz = residenceTz;
    state.viewTz = residenceTz;
    state.selectedDate = null;
    saveUiPrefs();
    toast(`Cambios guardados. Residencia: ${meta(st.residenceTz).short}`, 'success');
  } catch (err) {
    toast(formatFirebaseError(err, 'No se pudieron guardar los cambios del perfil'), 'error');
  } finally {
    state.busy = false;
    render();
  }
}

async function confirmStudentBooking(e) {
  e.preventDefault();
  if (state.busy) return;
  try {
    const st = currentStudent();
    if (!st || !state.bookingSlot) {
      toast('No se pudo procesar la reserva. Selecciona el horario nuevamente.', 'error');
      state.bookingSlot = null;
      render();
      return;
    }
    const modSel = state.rules.allowStudentFixed ? (state.bookingMod || 'suelta') : 'suelta';
    const note = document.getElementById('f-note').value.trim();

    state.busy = true;
    render();

    // Verificación fresca contra Cloud Firestore para evitar doble reserva concurrente
    const freshSlots = await fetchActiveBusySlots();
    state.busySlots = freshSlots;

    if (hasOverlap(state.bookingSlot.start, state.bookingSlot.end, null, freshSlots)) {
      toast('Este horario ya fue ocupado. Por favor elige otro.', 'error');
      state.bookingSlot = null;
      return;
    }

    const nowTs = Date.now();
    if (modSel === 'suelta') {
      const appt = {
        id: `t_${nowTs}_${st.id.slice(0, 6)}`,
        studentId: st.id,
        start: state.bookingSlot.start,
        end: state.bookingSlot.end,
        tz: state.viewTz,
        status: 'Confirmado',
        modality: 'suelta',
        recurrence: null,
        seriesId: null,
        isLastSession: false,
        note: note || 'Sesión online'
      };
      await createAppointmentsBatch([appt], st.id, 'Activo');
      state.appts.push(appt);
      state.busySlots.push({ id: appt.id, start: appt.start, end: appt.end, status: 'Confirmado', ownerUid: st.id });
      st.processStatus = 'Activo';
      state.receipt = appt;
      state.bookingSlot = null;
      state.bookingMod = 'suelta';
      state.bookingNote = '';
      toast('Turno confirmado y guardado en Firebase', 'success');
    } else {
      const occs = buildSeriesOccurrences(state.bookingSlot.start, modSel, state.rules.defaultFixedCount, freshSlots);
      const valid = occs.filter(o => !o.conflict && !o.blocked);
      if (valid.length === 0) {
        toast('No hay disponibilidad para generar la serie fija', 'error');
        return;
      }
      const serId = `ser_${nowTs}_${st.id.slice(0, 6)}`;
      const created = valid.map((o, idx) => ({
        id: `t_${nowTs}_${idx}_${st.id.slice(0, 6)}`,
        studentId: st.id,
        start: o.start,
        end: o.end,
        tz: state.viewTz,
        status: 'Confirmado',
        modality: 'fija',
        recurrence: modSel,
        seriesId: serId,
        isLastSession: false,
        note: note || `Sesión fija ${modSel}`
      }));
      await createAppointmentsBatch(created, st.id, 'Activo');
      created.forEach(a => {
        state.appts.push(a);
        state.busySlots.push({ id: a.id, start: a.start, end: a.end, status: 'Confirmado', ownerUid: st.id });
      });
      st.processStatus = 'Activo';
      state.receipt = created[0];
      state.bookingSlot = null;
      state.bookingMod = 'suelta';
      state.bookingNote = '';
      toast(`Serie fija confirmada (${created.length} encuentros)`, 'success');
    }
  } catch (err) {
    toast(formatFirebaseError(err, 'Ocurrió un error al confirmar el turno. Intenta nuevamente.'), 'error');
  } finally {
    state.busy = false;
    render();
  }
}

// --- Cancelar / Baja / Última sesión ---
let cancelCtx = { id: null, by: 'student' };
function openCancelFlow(id, by) {
  const a = state.appts.find(x => x.id === id), st = state.students.find(x => x.id === a?.studentId);
  if (!a || !st) { toast('No se encontró el turno seleccionado', 'error'); return; }
  const hoursUntil = (new Date(a.start).getTime() - Date.now()) / 3600000;
  if (by === 'student' && hoursUntil < state.rules.minHours) {
    toast(`Faltan menos de ${state.rules.minHours} hs: no es posible cancelar desde el panel`, 'error');
    return;
  }
  cancelCtx = { id, by };
  const tz = by === 'admin' ? ARG_TZ : state.viewTz, pC = parts(a.start, tz), m = meta(tz);
  const isFija = a.modality === 'fija' && a.seriesId;
  const futureInSeries = isFija ? state.appts.filter(x => x.seriesId === a.seriesId && x.status !== 'Cancelado' && new Date(x.start).getTime() >= new Date(a.start).getTime()).length : 0;

  openModal(`
    <form onsubmit="applyCancelFlow(event,'${id}','${by}')" class="p-6">
      <div class="flex justify-between items-start gap-3">
        <div class="min-w-0">
          <h3 class="serif text-2xl text-[#2E1A47] leading-snug">${by === 'admin' ? `Gestionar cancelación · ${escHtml(fullName(st))}` : 'Cancelar turno'}</h3>
          <p class="text-xs text-muted mt-1 leading-relaxed tabular">${fmtDate(pC.date, tz, true)} · ${pC.time} hs (${m.short}) · <span class="text-[#2E1A47] font-medium">${a.modality === 'fija' ? `Fija ${a.recurrence}` : 'Suelta'}</span></p>
        </div>
        <button type="button" onclick="closeModal()" aria-label="Cerrar" class="shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-muted hover:text-[#5B2E87] hover:bg-[#F7F1FC] transition">${ICON.x}</button>
      </div>

      ${isFija ? `
        <div class="mt-5 p-4 rounded-2xl tint-clay border space-y-2.5 text-xs">
          <div class="font-medium text-[#2E1A47]">Turno dentro de una serie fija (${futureInSeries} encuentros pendientes)</div>
          <label class="flex items-start gap-2.5 cursor-pointer py-0.5 text-secondary"><input type="radio" name="cscope" value="one" checked onchange="updateCancelAltaHint()" class="mt-0.5 w-4 h-4 accent-[#6D3B9E] shrink-0" /><span>Cancelar solo este día y mantener el horario fijo futuro</span></label>
          <label class="flex items-start gap-2.5 cursor-pointer py-0.5 text-secondary"><input type="radio" name="cscope" value="series" onchange="updateCancelAltaHint()" class="mt-0.5 w-4 h-4 accent-[#6D3B9E] shrink-0" /><span>Cancelar este y todos los turnos futuros de la serie</span></label>
        </div>` : ''}

      <div class="mt-4 p-4 rounded-2xl tint-neutral border space-y-3 text-xs">
        <label class="flex items-start gap-2.5 cursor-pointer font-medium text-[#2E1A47]">
          <input id="c-last" type="checkbox" onchange="updateCancelAltaHint()" class="mt-0.5 w-4 h-4 accent-[#6D3B9E] shrink-0" />
          <span class="leading-relaxed">${by === 'admin' ? 'Aclarar como última sesión / Finalizar proceso' : 'Aclarar que es mi última sesión (cierre / no continuaré por el momento)'}</span>
        </label>
        <div id="c-alta-hint" class="hidden text-[11px] tint-clay border px-3 py-2 rounded-xl leading-relaxed"></div>
        <input id="c-note" placeholder="Motivo o nota breve de cierre (opcional)" class="field w-full min-h-[42px] px-3.5 py-2 rounded-xl text-xs" />
      </div>

      <div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 mt-6">
        <button type="button" onclick="closeModal()" class="btn-ghost w-full sm:w-auto min-h-[42px] px-4 py-2 rounded-xl text-xs font-medium">Volver</button>
        <button type="submit" class="w-full sm:w-auto min-h-[42px] px-5 py-2 rounded-xl bg-[#B24C4C] hover:bg-[#993E3E] text-white text-xs font-medium transition">Confirmar cancelación</button>
      </div>
    </form>`);
}

function updateCancelAltaHint() {
  const hint = document.getElementById('c-alta-hint');
  if (!hint) return;
  const isLast = document.getElementById('c-last')?.checked;
  if (!isLast) { hint.classList.add('hidden'); return; }
  const a = state.appts.find(x => x.id === cancelCtx.id);
  const scope = document.querySelector('input[name="cscope"]:checked')?.value || 'one';
  const startMs = new Date(a.start).getTime();

  const remainingAfter = state.appts.filter(x => {
    if (x.studentId !== a.studentId || !isFutureActive(x)) return false;
    if (x.id === a.id) return false;
    if (scope === 'series' && a.seriesId && x.seriesId === a.seriesId && new Date(x.start).getTime() >= startMs) return false;
    return true;
  }).length;

  if (remainingAfter > 0) {
    hint.textContent = `Aviso: aún quedarán ${remainingAfter} turno(s) futuro(s) activo(s). El estado seguirá como Activo hasta completar o cancelar los restantes.`;
    hint.classList.remove('hidden');
  } else {
    hint.classList.add('hidden');
  }
}

async function applyCancelFlow(e, id, by) {
  e.preventDefault();
  try {
    const a = state.appts.find(x => x.id === id), st = state.students.find(x => x.id === a?.studentId);
    if (!a || !st) { toast('No se encontró el turno a cancelar', 'error'); closeModal(); return; }
    const scope = document.querySelector('input[name="cscope"]:checked')?.value || 'one';
    const isLast = document.getElementById('c-last').checked;
    const note = document.getElementById('c-note').value.trim();

    let affected = [];
    if (scope === 'series' && a.seriesId) {
      const tMs = new Date(a.start).getTime();
      affected = state.appts.filter(x => x.seriesId === a.seriesId && new Date(x.start).getTime() >= tMs && x.status !== 'Cancelado');
    } else {
      affected = [a];
    }

    const affectedIds = new Set(affected.map(x => x.id));
    const remainingFuture = state.appts.some(x => x.studentId === st.id && !affectedIds.has(x.id) && isFutureActive(x));
    const nextProcessStatus = (isLast && !remainingFuture) ? 'Alta' : null;

    const batchItems = affected.map(x => ({
      id: x.id,
      ...(note ? { note } : {}),
      ...(isLast && x.id === a.id ? { isLastSession: true } : {})
    }));

    await cancelAppointmentsBatch({
      items: batchItems,
      studentUid: st.id,
      nextProcessStatus
    });

    affected.forEach(x => {
      x.status = 'Cancelado';
      if (note) x.note = note;
      if (isLast && x.id === a.id) x.isLastSession = true;
    });
    state.busySlots = state.busySlots.filter(s => !affectedIds.has(s.id));
    if (nextProcessStatus) st.processStatus = nextProcessStatus;
    if (state.receipt?.id === id) state.receipt = null;

    closeModal();
    render();
    if (isLast && !remainingFuture) toast('Turno cancelado y proceso finalizado (Alta)', 'success');
    else if (isLast && remainingFuture) toast('Marcado como última sesión prevista. Sigue Activo por tener otros turnos futuros.', 'info');
    else toast(scope === 'series' ? 'Serie fija cancelada y horarios liberados' : 'Turno cancelado correctamente', 'success');
  } catch (err) {
    toast(formatFirebaseError(err, 'No se pudo completar la cancelación. Intenta nuevamente.'), 'error');
  }
}

// --- Modal Cambiar Turno ---
let rDraft = { id: null, date: null, by: 'student' };
function openCambiarTurno(id, by) {
  const a = state.appts.find(x => x.id === id);
  if (!a) { toast('No se encontró el turno seleccionado', 'error'); return; }
  if (by === 'student' && (new Date(a.start).getTime() - Date.now()) / 3600000 < state.rules.minHours) {
    toast(`Faltan menos de ${state.rules.minHours} hs: no es posible cambiar desde el panel`, 'error');
    return;
  }
  rDraft = { id, date: null, by };
  renderCambiarTurno();
}
function setRescheduleDate(d) {
  rDraft.date = d;
  renderCambiarTurno();
}
function renderCambiarTurno() {
  const a = state.appts.find(x => x.id === rDraft.id), st = state.students.find(x => x.id === a.studentId);
  const isAdm = rDraft.by === 'admin', tz = isAdm ? a.tz : state.viewTz, m = meta(tz);
  const slots = getFreeSlots(tz, a.id, !isAdm), key = isAdm ? 'argDate' : 'cliDate';
  const dates = [...new Set(slots.map(s => s[key]))];
  if (!rDraft.date || !dates.includes(rDraft.date)) rDraft.date = dates[0] || null;
  const daySlots = slots.filter(s => s[key] === rDraft.date);

  openModal(`
    <div class="p-6">
      <div class="flex justify-between items-start gap-3 pb-4 border-b border-hairline">
        <div class="min-w-0">
          <div class="text-[11px] font-medium uppercase tracking-[0.08em] text-[#D46250]">Reprogramación</div>
          <h3 class="serif text-2xl mt-0.5 text-[#2E1A47] leading-snug">${isAdm ? `Nuevo horario · ${escHtml(fullName(st))}` : 'Elige un nuevo horario'}</h3>
        </div>
        <button onclick="closeModal()" aria-label="Cerrar" class="shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-muted hover:text-[#5B2E87] hover:bg-[#F7F1FC] transition">${ICON.x}</button>
      </div>

      <div class="mt-4 px-3.5 py-2.5 rounded-xl tint-neutral border text-xs leading-relaxed">
        ${a.modality === 'fija'
      ? `<strong class="text-[#2E1A47] font-medium">Sesión fija (${a.recurrence}):</strong> este cambio aplica solo a este encuentro; el resto de la serie conserva su horario habitual.`
      : `<strong class="text-[#2E1A47] font-medium">Sesión suelta:</strong> encuentro único de ${state.rules.duration} minutos.`}
      </div>

      <div class="flex gap-2 overflow-x-auto no-scrollbar snap-x snap-mandatory -mx-6 px-6 sm:mx-0 sm:px-0 py-4">
        ${dates.map(d => {
        const ch = fmtDayChip(d, isAdm ? ARG_TZ : tz);
        const active = d === rDraft.date;
        return `
            <button onclick="setRescheduleDate('${d}')" class="snap-start shrink-0 min-w-[74px] px-3 py-2.5 rounded-xl border text-center transition ${active ? 'btn-primary border-transparent shadow-[0_6px_14px_-8px_rgba(109,59,158,0.55)]' : 'bg-white border-[#E6D9F0] hover:border-[#9B6BCE] text-[#2E1A47]'}">
              <div class="text-[10px] uppercase tracking-wider ${active ? 'text-white/75' : 'text-muted'}">${ch.wk}</div>
              <div class="text-sm font-semibold tabular mt-0.5">${ch.day} ${ch.mon}</div>
            </button>`;
      }).join('')}
      </div>

      <div class="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-1">
        ${daySlots.map(s => `
          <button onclick="confirmCambiarTurno('${s.start}','${s.end}','${tz}')" class="slot-pill min-h-[58px] p-3 rounded-xl text-center">
            <div class="text-sm font-semibold tabular text-[#2E1A47]">${isAdm ? s.argTime : s.cliTime} hs</div>
            <div class="text-[11px] text-muted mt-0.5 tabular leading-tight">${isAdm ? `${s.cliTime} ${m.short}${s.diffDay ? ' (+1d)' : ''}` : `${s.argTime} Arg${s.diffDay ? ' · otro día' : ''}`}</div>
          </button>`).join('')}
      </div>
    </div>`);
}
function confirmCambiarTurno(s, e, tz) {
  const isAdm = rDraft.by === 'admin';
  const showTz = isAdm ? ARG_TZ : tz;
  const p = parts(s, showTz);
  confirmAction({
    title: 'Confirmar cambio de horario',
    message: `La sesión pasará al ${fmtDate(p.date, showTz, true)} a las ${p.time} hs (${meta(showTz).short}). ¿Deseas confirmar el cambio?`,
    confirmLabel: 'Confirmar cambio',
    onConfirm: () => applyCambiarTurno(s, e, tz)
  });
}
async function applyCambiarTurno(s, e, tz) {
  try {
    const freshSlots = await fetchActiveBusySlots();
    state.busySlots = freshSlots;
    if (hasOverlap(s, e, rDraft.id, freshSlots)) {
      toast('El horario elegido ya no está disponible. Elige otro.', 'error');
      renderCambiarTurno();
      return;
    }
    const a = state.appts.find(x => x.id === rDraft.id);
    if (!a) { toast('No se encontró el turno a modificar', 'error'); return; }
    const nextTz = rDraft.by === 'student' ? tz : a.tz;
    await rescheduleAppointmentDoc(a.id, { start: s, end: e, tz: nextTz });

    a.start = s; a.end = e; a.status = 'Confirmado'; a.tz = nextTz;
    const slot = state.busySlots.find(x => x.id === a.id);
    if (slot) { slot.start = s; slot.end = e; slot.status = 'Confirmado'; }
    else state.busySlots.push({ id: a.id, start: s, end: e, status: 'Confirmado', ownerUid: a.studentId });
    if (state.receipt?.id === a.id) state.receipt = a;

    closeModal();
    render();
    toast(a.modality === 'fija' ? 'Cambio completado solo para este encuentro; la serie mantiene su horario habitual' : 'Cambio de horario completado correctamente', 'success');
  } catch (err) {
    toast(formatFirebaseError(err, 'No se pudo cambiar el horario. Intenta nuevamente.'), 'error');
  }
}

// --- Modal Agendar Admin ---
let admAg = { sUtc: null, eUtc: null, studentId: null, modality: 'suelta', count: 4, isLast: false };
function openAdminAgendar(sUtc, eUtc) {
  if (!state.students.length) {
    toast('Todavía no hay alumnos registrados para agendar.', 'info');
    return;
  }
  admAg = { sUtc, eUtc, studentId: state.students[0].id, modality: 'suelta', count: state.rules.defaultFixedCount, isLast: false };
  renderAdminAgendar();
}
function setAdmAgField(key, val) {
  admAg[key] = val;
  if (key !== 'isLast') renderAdminAgendar();
}
function renderAdminAgendar() {
  const p = state.students.find(x => x.id === admAg.studentId);
  if (!p) return;
  const m = meta(p.residenceTz);
  const pArg = parts(admAg.sUtc, ARG_TZ), pCli = parts(admAg.sUtc, p.residenceTz);
  const occs = admAg.modality === 'suelta' ? [] : buildSeriesOccurrences(admAg.sUtc, admAg.modality, admAg.count);

  openModal(`
    <form onsubmit="saveAdminAgendar(event)" class="p-6">
      <div class="flex justify-between items-start gap-3 pb-4 border-b border-hairline">
        <div class="min-w-0">
          <h3 class="serif text-2xl text-[#2E1A47]">Agendar sesión</h3>
          <p class="text-xs text-muted mt-0.5 tabular">${fmtDate(pArg.date, ARG_TZ, true)} · ${pArg.time} hs Argentina</p>
        </div>
        <button type="button" onclick="closeModal()" aria-label="Cerrar" class="shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-muted hover:text-[#5B2E87] hover:bg-[#F7F1FC] transition">${ICON.x}</button>
      </div>
      <div class="mt-4 space-y-4 text-xs">
        <div>
          <label class="block font-medium text-secondary mb-1.5">Alumno</label>
          <select onchange="setAdmAgField('studentId', this.value)" class="field field-select w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm">
            ${state.students.map(s => `<option value="${s.id}" ${s.id === admAg.studentId ? 'selected' : ''}>${escHtml(fullName(s))} (${meta(s.residenceTz).short})</option>`).join('')}
          </select>
        </div>
        <div class="px-3.5 py-3 rounded-xl tint-plum border leading-relaxed flex items-center gap-2.5">
          ${ICON.globe}
          <span class="tabular">Para <strong class="font-semibold">${escHtml(fullName(p))}</strong> en ${m.short}: <strong class="font-semibold">${pCli.time} hs</strong> (${fmtDate(pCli.date, p.residenceTz)}${pCli.date !== pArg.date ? ' · otro día' : ''})</span>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block font-medium text-secondary mb-1.5">Modalidad</label>
            <select onchange="setAdmAgField('modality', this.value)" class="field field-select w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-xs font-medium">
              <option value="suelta" ${admAg.modality === 'suelta' ? 'selected' : ''}>Sesión suelta (única)</option>
              <option value="semanal" ${admAg.modality === 'semanal' ? 'selected' : ''}>Sesión fija semanal</option>
              <option value="quincenal" ${admAg.modality === 'quincenal' ? 'selected' : ''}>Sesión fija quincenal</option>
            </select>
          </div>
          ${admAg.modality !== 'suelta' ? `
            <div>
              <label class="block font-medium text-secondary mb-1.5">Cantidad de sesiones</label>
              <select onchange="setAdmAgField('count', Number(this.value))" class="field field-select w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-xs font-medium">
                ${[2, 4, 6, 8, 12].map(n => `<option value="${n}" ${n === admAg.count ? 'selected' : ''}>${n} encuentros</option>`).join('')}
              </select>
            </div>` : `
            <div class="flex items-center sm:items-end pb-1 sm:pb-2.5">
              <label class="inline-flex items-center gap-2.5 cursor-pointer font-medium text-secondary py-1"><input type="checkbox" ${admAg.isLast ? 'checked' : ''} onchange="setAdmAgField('isLast', this.checked)" class="w-4 h-4 accent-[#6D3B9E]" /><span>Es última sesión (alta)</span></label>
            </div>`}
        </div>
        ${admAg.modality !== 'suelta' ? `
          <div class="p-3.5 rounded-xl tint-neutral border space-y-1.5 max-h-32 overflow-y-auto">
            <div class="font-medium text-[#2E1A47] mb-1 tabular">Fechas a generar (${pArg.time} hs Argentina)</div>
            ${occs.map(o => `<div class="flex justify-between gap-2 tabular ${o.conflict || o.blocked ? 'text-[#B24C4C] line-through' : 'text-secondary'}"><span>${fmtDate(o.dateStr, ARG_TZ)}</span><span class="shrink-0 text-[11px]">${o.blocked ? 'Feriado' : o.conflict ? 'Ocupado' : 'Disponible'}</span></div>`).join('')}
          </div>` : ''}
        <div>
          <label class="block font-medium text-secondary mb-1.5">Nota breve <span class="text-muted font-normal">(opcional)</span></label>
          <input id="ag-note" placeholder="Ej. Seguimiento semanal" class="field w-full min-h-[44px] px-3.5 py-2 rounded-xl text-sm" />
        </div>
      </div>
      <div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 mt-6">
        <button type="button" onclick="closeModal()" class="btn-ghost w-full sm:w-auto min-h-[42px] px-4 py-2 rounded-xl text-xs font-medium">Cancelar</button>
        <button type="submit" class="btn-primary w-full sm:w-auto min-h-[42px] px-5 py-2 rounded-xl text-xs font-medium">Confirmar</button>
      </div>
    </form>`);
}
async function saveAdminAgendar(e) {
  e.preventDefault();
  try {
    const p = state.students.find(x => x.id === admAg.studentId);
    const note = document.getElementById('ag-note').value.trim();
    if (!p) { toast('Selecciona un alumno válido', 'error'); return; }

    const freshSlots = await fetchActiveBusySlots();
    state.busySlots = freshSlots;
    const nowTs = Date.now();

    if (admAg.modality === 'suelta') {
      if (hasOverlap(admAg.sUtc, admAg.eUtc, null, freshSlots)) {
        toast('Ese horario ya fue ocupado. Elige otro.', 'error');
        return;
      }
      const appt = {
        id: `t_${nowTs}_${p.id.slice(0, 6)}`,
        studentId: p.id,
        start: admAg.sUtc,
        end: admAg.eUtc,
        tz: p.residenceTz,
        status: 'Confirmado',
        modality: 'suelta',
        recurrence: null,
        seriesId: null,
        isLastSession: admAg.isLast,
        note: note || (admAg.isLast ? 'Última sesión / Alta' : 'Sesión suelta')
      };
      const setAlta = admAg.isLast && !state.appts.some(x => x.studentId === p.id && isFutureActive(x) && new Date(x.start) > new Date(admAg.sUtc));
      await createAppointmentsBatch([appt], p.id, setAlta ? 'Alta' : null);
      state.appts.push(appt);
      state.busySlots.push({ id: appt.id, start: appt.start, end: appt.end, status: 'Confirmado', ownerUid: p.id });
      if (setAlta) p.processStatus = 'Alta';
      closeModal();
      render();
      toast(`Sesión agendada correctamente con ${fullName(p)}`, 'success');
    } else {
      const occs = buildSeriesOccurrences(admAg.sUtc, admAg.modality, admAg.count, freshSlots).filter(o => !o.conflict && !o.blocked);
      if (occs.length === 0) { toast('No hubo fechas libres para generar la serie fija', 'error'); return; }
      const serId = `ser_${nowTs}_${p.id.slice(0, 6)}`;
      const created = occs.map((o, i) => ({
        id: `t_${nowTs}_${i}_${p.id.slice(0, 6)}`,
        studentId: p.id,
        start: o.start,
        end: o.end,
        tz: p.residenceTz,
        status: 'Confirmado',
        modality: 'fija',
        recurrence: admAg.modality,
        seriesId: serId,
        isLastSession: false,
        note: note || `Fija ${admAg.modality}`
      }));
      await createAppointmentsBatch(created, p.id, 'Activo');
      created.forEach(a => {
        state.appts.push(a);
        state.busySlots.push({ id: a.id, start: a.start, end: a.end, status: 'Confirmado', ownerUid: p.id });
      });
      p.processStatus = 'Activo';
      closeModal();
      render();
      toast(`Serie fija (${created.length} sesiones) agendada con ${fullName(p)}`, 'success');
    }
  } catch (err) {
    toast(formatFirebaseError(err, 'No se pudo agendar la sesión. Intenta nuevamente.'), 'error');
  }
}

// --- Bloqueo de días y reglas ---
function blockDate() {
  const v = document.getElementById('b-d').value;
  const todayArg = parts(new Date(), ARG_TZ).date;
  if (!v) { toast('Selecciona una fecha para bloquear', 'error'); return; }
  if (v < todayArg) { toast('No es posible bloquear una fecha pasada', 'error'); return; }
  if (state.rules.blocked.includes(v)) { toast('Esa fecha ya se encuentra bloqueada', 'error'); return; }
  const existing = state.appts.filter(a => a.status !== 'Cancelado' && parts(a.start, ARG_TZ).date === v).length;
  const doBlock = async () => {
    state.rules.blocked.push(v);
    state.rules.blocked.sort();
    await persistRulesWithFeedback(existing > 0 ? `Día bloqueado para nuevas reservas (${existing} turno/s ya agendado/s)` : 'Día bloqueado correctamente');
  };
  if (existing > 0) {
    confirmAction({
      title: 'Bloquear día con turnos',
      message: `El ${fmtDate(v, ARG_TZ, true)} ya tiene ${existing} sesión(es) agendada(s). ¿Deseas bloquearlo igualmente para nuevas reservas?`,
      confirmLabel: 'Bloquear día',
      onConfirm: doBlock
    });
  } else {
    doBlock();
  }
}
function unblockDate(d) {
  confirmAction({
    title: 'Quitar bloqueo de fecha',
    message: `¿Volver a habilitar el ${fmtDate(d, ARG_TZ, true)} para reservas?`,
    confirmLabel: 'Habilitar fecha',
    onConfirm: async () => {
      state.rules.blocked = state.rules.blocked.filter(x => x !== d);
      await persistRulesWithFeedback('Fecha desbloqueada correctamente');
    }
  });
}
async function updateRule(key, rawVal, min, max, label) {
  const n = Number(rawVal);
  if (!Number.isFinite(n) || n < min || n > max) {
    toast(`${label} debe estar entre ${min} y ${max}`, 'error');
    render();
    return;
  }
  state.rules[key] = Math.round(n);
  await persistRulesWithFeedback(`${label} actualizado correctamente`);
}
async function toggleAllowStudentFixed(checked) {
  state.rules.allowStudentFixed = checked;
  await persistRulesWithFeedback('Opción actualizada correctamente', false);
}
async function toggleWeeklyDay(day, checked) {
  state.rules.weekly[day].on = checked;
  await persistRulesWithFeedback(`Agenda de ${DAYS_NAME[day]} actualizada`);
}
async function updateWeeklyBlockTime(day, idx, field, val) {
  const b = state.rules.weekly[day]?.blocks[idx];
  if (!b || !val) { toast('Ingresa un horario válido', 'error'); render(); return; }
  const nextStart = field === 'start' ? val : b.start;
  const nextEnd = field === 'end' ? val : b.end;
  if (toM(nextStart) >= toM(nextEnd)) {
    toast('La hora de inicio debe ser anterior a la hora de fin', 'error');
    render();
    return;
  }
  b[field] = val;
  await persistRulesWithFeedback('Horario guardado correctamente', false);
}
function removeWeeklyBlock(day, idx) {
  confirmAction({
    title: 'Quitar bloque horario',
    message: `¿Eliminar esta franja horaria de ${DAYS_NAME[day]}?`,
    confirmLabel: 'Quitar',
    danger: true,
    onConfirm: async () => {
      state.rules.weekly[day].blocks.splice(idx, 1);
      await persistRulesWithFeedback('Bloque horario eliminado');
    }
  });
}
async function addWeeklyBlock(day) {
  state.rules.weekly[day].blocks.push({ start: '15:00', end: '18:00' });
  await persistRulesWithFeedback('Bloque horario agregado');
}

// --- Ficha del Alumno ---
function openFicha(id) {
  const p = state.students.find(x => x.id === id);
  if (!p) return;
  const m = meta(p.residenceTz);
  openModal(`
    <div class="p-6">
      <div class="flex justify-between items-start gap-3 pb-4 border-b border-hairline">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <h3 class="serif text-2xl text-[#2E1A47] leading-tight">${escHtml(fullName(p))}</h3>
            <span class="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-0.5 rounded-full border ${p.processStatus === 'Alta' ? 'tint-clay' : 'tint-plum'}">
              <span class="w-1.5 h-1.5 rounded-full ${p.processStatus === 'Alta' ? 'bg-[#E26D5A]' : 'bg-[#7A49AC]'}"></span>${p.processStatus}
            </span>
          </div>
          <p class="text-xs text-muted mt-1 break-words leading-relaxed tabular">${escHtml(m.short)} · DNI ${escHtml(p.dni)} · Nac. ${escHtml(p.birthDate)}</p>
        </div>
        <button onclick="closeModal()" aria-label="Cerrar" class="shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-muted hover:text-[#5B2E87] hover:bg-[#F7F1FC] transition">${ICON.x}</button>
      </div>

      <div class="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 py-3 rounded-2xl tint-neutral border text-xs">
        <span class="text-secondary">Estado del proceso: <strong class="text-[#2E1A47] font-semibold">${p.processStatus}</strong></span>
        <button onclick="toggleAltaAlumno('${p.id}')" class="btn-ghost bg-white w-full sm:w-auto min-h-[38px] px-3.5 py-1.5 rounded-xl font-medium text-xs">${p.processStatus === 'Activo' ? 'Finalizar proceso (Alta)' : 'Reactivar proceso'}</button>
      </div>

      <form onsubmit="saveAdminStudentData(event,'${p.id}')" class="mt-4 p-4 rounded-2xl bg-[#FAF7FC] border border-hairline space-y-3">
        <div class="text-xs font-medium text-[#2E1A47]">Datos de contacto y residencia</div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-[11px] font-medium text-muted mb-1">Mail</label>
            <input id="ficha-email" type="email" required value="${escHtml(p.email)}" class="field w-full min-h-[42px] px-3 py-2 rounded-xl text-sm" />
          </div>
          <div>
            <label class="block text-[11px] font-medium text-muted mb-1">País donde resides</label>
            <select id="ficha-tz" class="field field-select w-full min-h-[42px] px-3 py-2 rounded-xl text-xs font-medium">
              ${COUNTRIES.map(c => `<option value="${c.tz}" ${c.tz === p.residenceTz ? 'selected' : ''}>${c.name}</option>`).join('')}
            </select>
          </div>
        </div>
        <button type="submit" class="btn-primary w-full sm:w-auto min-h-[40px] px-4 py-2 rounded-xl text-xs font-medium">Guardar datos</button>
      </form>

      <div class="mt-4">
        <label class="block text-xs font-medium text-secondary mb-1.5">Notas privadas <span class="text-muted font-normal">(solo visibles para administración)</span></label>
        <textarea id="ficha-notes" rows="3" placeholder="Observaciones o preferencias de horario..." class="field w-full p-3.5 rounded-xl text-sm leading-relaxed">${escHtml(p.notes || '')}</textarea>
        <button onclick="saveAdminNotes('${id}')" class="mt-2.5 btn-subtle w-full sm:w-auto min-h-[40px] px-4 py-2 rounded-xl text-xs font-medium">Guardar nota</button>
      </div>
    </div>`);
}
async function saveAdminNotes(id) {
  try {
    const p = state.students.find(x => x.id === id);
    if (!p) { toast('No se encontró la ficha del alumno', 'error'); return; }
    const notes = document.getElementById('ficha-notes').value;
    await saveStudentPrivateNotesDoc(id, notes);
    p.notes = notes;
    render();
    toast('Notas privadas guardadas en Firestore', 'success');
  } catch (err) {
    toast(formatFirebaseError(err, 'No se pudieron guardar las notas'), 'error');
  }
}
async function saveAdminStudentData(e, id) {
  e.preventDefault();
  try {
    if (state.session?.role !== 'admin') { toast('No tienes permisos para realizar esta acción', 'error'); return; }
    const p = state.students.find(x => x.id === id);
    if (!p) { toast('No se encontró el alumno seleccionado', 'error'); return; }
    const email = document.getElementById('ficha-email').value.trim().toLowerCase();
    const residenceTz = document.getElementById('ficha-tz').value;
    if (!isValidEmail(email)) { toast('Ingresa un correo electrónico válido', 'error'); return; }
    await updateStudentProfileDoc(id, { email, residenceTz });
    p.email = email;
    p.residenceTz = residenceTz;
    openFicha(id);
    render();
    toast(`Datos de ${fullName(p)} actualizados (${meta(p.residenceTz).short})`, 'success');
  } catch (err) {
    toast(formatFirebaseError(err, 'No se pudieron actualizar los datos del alumno'), 'error');
  }
}
function toggleAltaAlumno(id) {
  const p = state.students.find(x => x.id === id);
  if (!p) { toast('No se encontró el alumno seleccionado', 'error'); return; }
  const goingAlta = p.processStatus === 'Activo';
  confirmAction({
    title: goingAlta ? 'Finalizar proceso (Alta)' : 'Reactivar proceso',
    message: goingAlta
      ? `¿Confirmas pasar a ${fullName(p)} a estado Alta?`
      : `¿Confirmas reactivar el proceso de ${fullName(p)}?`,
    confirmLabel: goingAlta ? 'Confirmar alta' : 'Reactivar',
    onConfirm: async () => {
      const nextStatus = goingAlta ? 'Alta' : 'Activo';
      await updateStudentStatusDoc(id, nextStatus);
      p.processStatus = nextStatus;
      openFicha(id);
      render();
      toast(goingAlta ? 'Proceso finalizado correctamente (Alta)' : 'Proceso reactivado correctamente', 'success');
    }
  });
}

// --- Helpers de navegación / estado UI ---
function setAuthTab(tab) { state.authTab = tab; state.showAdminLogin = false; saveUiPrefs(); render(); }
function toggleAdminLogin(show) { state.showAdminLogin = Boolean(show); render(); }
function setStudentTab(tab) { state.studentTab = tab; state.bookingSlot = null; saveUiPrefs(); render(); }
function setAdminTab(tab) { state.adminTab = tab; saveUiPrefs(); render(); }
function setSelectedDate(d) { state.selectedDate = d; render(); }
function selectBookingSlot(start, end) { state.bookingSlot = { start, end }; state.bookingMod = 'suelta'; state.bookingNote = ''; render(); }
function clearBookingSlot() { state.bookingSlot = null; render(); }
function clearReceipt() { state.receipt = null; render(); }
function setAdminDay(d) { state.adminDay = d; saveUiPrefs(); render(); }
function shiftAdminDay(delta) { state.adminDay = addDays(state.adminDay, delta, ARG_TZ); saveUiPrefs(); render(); }
function goToTodayAdmin() { state.adminDay = parts(new Date(), ARG_TZ).date; saveUiPrefs(); render(); }
function setCompareTz(tz) { state.compareTz = tz; saveUiPrefs(); render(); toast(tz ? 'Comparando con ' + meta(tz).short : 'Solo Argentina'); }
function goToAuth(tab) {
  state.authTab = tab;
  state.showAdminLogin = false;
  saveUiPrefs();
  render();
  const el = document.getElementById('auth-panel');
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// =========================================================
// RENDERIZADO
// =========================================================
function render() {
  syncWhatsAppFloat();

  if (state.loading) {
    document.getElementById('app').innerHTML = `
      <div class="min-h-screen flex flex-col items-center justify-center px-4 text-center">
        <div class="w-10 h-10 rounded-full monogram flex items-center justify-center serif text-lg font-medium mb-3">F</div>
        <p class="serif text-xl text-[#2E1A47]">Conectando con tu espacio...</p>
        <p class="text-xs text-muted mt-1">Sincronizando agenda con Firebase</p>
      </div>`;
    return;
  }

  if (!state.session) { renderLanding(); return; }

  if (state.session.role === 'orphan') {
    const label = isSyntheticDniEmail(state.session.email)
      ? 'este DNI'
      : `<strong>${escHtml(state.session.email)}</strong>`;
    document.getElementById('app').innerHTML = `
      <div class="min-h-screen flex items-center justify-center px-4">
        <div class="max-w-md w-full surface rounded-3xl p-7 text-center">
          <div class="w-10 h-10 rounded-full monogram flex items-center justify-center serif text-lg font-medium mx-auto">F</div>
          <h2 class="serif text-2xl text-[#2E1A47] mt-4">Cuenta sin ficha asignada</h2>
          <p class="text-xs text-secondary mt-2 leading-relaxed">
            Iniciaste sesión con ${label}, pero esta cuenta aún no tiene perfil de alumno ni permisos de administración en Firestore.
          </p>
          <p class="text-[11px] text-muted mt-3 bg-[#FAF7FC] border border-hairline rounded-xl p-3 text-left break-all">
            UID: <span class="font-mono text-[#2E1A47]">${escHtml(state.session.uid)}</span>
          </p>
          <button onclick="logout()" class="btn-primary w-full min-h-[44px] py-2.5 rounded-xl text-xs font-medium mt-5">Cerrar sesión</button>
        </div>
      </div>`;
    return;
  }

  const st = currentStudent();
  document.getElementById('app').innerHTML = `
    <header class="bg-[#FCF9FB]/85 backdrop-blur-md border-b border-hairline sticky top-0 z-30">
      <div class="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
        <div class="flex items-center gap-3 min-w-0">
          ${st ? `
            <div class="min-w-0">
              <div class="serif text-base sm:text-lg leading-tight truncate text-[#2E1A47]">${escHtml(fullName(st))}</div>
              <div class="text-[11px] text-muted truncate">${meta(st.residenceTz).short}</div>
            </div>
          ` : `
            <div class="min-w-0">
              <div class="serif text-base sm:text-lg leading-tight truncate text-[#2E1A47]">Consultorio</div>
              <div class="text-[11px] text-muted truncate">Panel de Administración</div>
            </div>
          `}
        </div>
        <div class="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button onclick="refreshWorkspace()" title="Actualizar desde Firebase" class="px-2.5 py-1.5 min-h-[36px] rounded-xl text-xs text-muted hover:text-[#5B2E87] hover:bg-[#F5EFF9] transition">Actualizar</button>
          <button onclick="logout()" class="btn-ghost bg-white px-3.5 py-1.5 min-h-[36px] rounded-xl text-xs font-medium">Salir</button>
        </div>
      </div>
    </header>
    <main class="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-9 animate-in">${state.session.role === 'student' ? getStudentHTML() : getAdminHTML()}</main>`;
}

function renderLanding() {
  const defaultRegTz = state.regDraft?.residenceTz || (COUNTRIES.some(c => c.tz === detectedTz) ? detectedTz : 'Europe/Madrid');
  const draft = state.regDraft || {};

  document.getElementById('app').innerHTML = `
    <header class="bg-[#FCF9FB]/85 backdrop-blur-md border-b border-hairline sticky top-0 z-30">
      <div class="max-w-6xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3">
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-8 h-8 rounded-full monogram flex items-center justify-center serif text-base font-medium shrink-0">F</div>
          <div class="min-w-0 flex flex-col sm:flex-row sm:items-baseline sm:gap-2.5">
            <span class="serif text-lg sm:text-xl leading-tight text-[#2E1A47]">Lic. Flavia</span>
            <span class="text-[11px] sm:text-xs text-muted truncate">Lic. en Consejería Familiar · Online</span>
          </div>
        </div>
        <span class="inline-flex items-center gap-1.5 text-[11px] sm:text-xs text-[#5B2E87] bg-white border border-[#E3D4EE] px-3 py-1 rounded-full shrink-0">
          <span class="w-1.5 h-1.5 rounded-full bg-[#E26D5A]"></span>
          Atención global
        </span>
      </div>
    </header>

    <main class="max-w-6xl mx-auto px-4 sm:px-6 py-7 sm:py-12 lg:py-14 grid lg:grid-cols-12 gap-8 lg:gap-12 items-start animate-in">
      <!-- Columna editorial -->
      <section class="lg:col-span-7 space-y-8 sm:space-y-10">
        <div>
          <p class="text-[11px] font-medium uppercase tracking-[0.14em] text-[#D46250] mb-3.5">Consejería familiar y acompañamiento online</p>
          <h1 class="serif text-[2rem] sm:text-[2.75rem] text-[#2E1A47] leading-[1.15] font-normal">
            Un espacio de escucha <em class="italic text-[#6D3B9E]">sereno</em> y cercano, en el país que estés.
          </h1>
          <p class="text-secondary mt-4 sm:mt-5 leading-relaxed text-sm sm:text-[15px] max-w-xl">
            Soy <strong class="text-[#2E1A47] font-medium">Flavia</strong>, licenciada en consejería familiar especializada en acompañamiento online para personas, parejas y familias. Coordina sesiones sueltas o un espacio fijo semanal adaptado automáticamente a tu hora local.
          </p>

          <div class="grid grid-cols-2 gap-2.5 mt-6 lg:hidden">
            <button type="button" onclick="goToAuth('login')" class="btn-primary min-h-[44px] py-2.5 px-4 rounded-xl text-xs font-medium text-center">Ingresar</button>
            <button type="button" onclick="goToAuth('register')" class="btn-salmon-subtle min-h-[44px] py-2.5 px-4 rounded-xl text-xs font-medium text-center">Crear usuario</button>
          </div>
        </div>

        <!-- Fotografías serenas -->
        <div class="grid grid-cols-2 gap-3.5 sm:gap-5">
          <figure class="group">
            <div class="aspect-[4/3] rounded-2xl overflow-hidden bg-[#F4EEF9] border border-hairline">
              <img src="https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=800&q=80" onerror="this.style.display='none'" alt="Lic. Flavia" class="w-full h-full object-cover transition duration-700 group-hover:scale-[1.02]" />
            </div>
            <figcaption class="mt-2.5 px-0.5 flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5">
              <span class="text-xs font-medium text-[#2E1A47]">Lic. Flavia</span>
              <span class="text-[11px] text-muted">Consejería familiar online</span>
            </figcaption>
          </figure>
          <figure class="group">
            <div class="aspect-[4/3] rounded-2xl overflow-hidden bg-[#FFF3EF] border border-hairline">
              <img src="https://images.unsplash.com/photo-1518134401586-70feb7eea215?auto=format&fit=crop&w=800&q=80" onerror="this.style.display='none'" alt="Espacio de consejería familiar" class="w-full h-full object-cover transition duration-700 group-hover:scale-[1.02]" />
            </div>
            <figcaption class="mt-2.5 px-0.5 flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5">
              <span class="text-xs font-medium text-[#2E1A47]">Fijas o sueltas</span>
              <span class="text-[11px] text-muted">A tu ritmo</span>
            </figcaption>
          </figure>
        </div>

        <!-- Detalles editoriales con línea fina -->
        <div class="grid sm:grid-cols-3 gap-6 pt-6 border-t border-hairline">
          <div>
            <div class="text-[11px] font-medium tracking-[0.1em] text-[#D46250] tabular">01</div>
            <div class="text-sm font-medium text-[#2E1A47] mt-1">Tu hora local</div>
            <p class="text-xs text-muted mt-1.5 leading-relaxed">Conversión exacta al país donde resides, incluyendo cambios horarios estacionales.</p>
          </div>
          <div>
            <div class="text-[11px] font-medium tracking-[0.1em] text-[#7D4EB0] tabular">02</div>
            <div class="text-sm font-medium text-[#2E1A47] mt-1">Modalidad flexible</div>
            <p class="text-xs text-muted mt-1.5 leading-relaxed">Sesiones sueltas o espacios fijos semanales de ${state.rules.duration} minutos.</p>
          </div>
          <div>
            <div class="text-[11px] font-medium tracking-[0.1em] text-[#D46250] tabular">03</div>
            <div class="text-sm font-medium text-[#2E1A47] mt-1">Gestión simple</div>
            <p class="text-xs text-muted mt-1.5 leading-relaxed">Recordatorio por WhatsApp, calendario y cambios hasta ${state.rules.minHours} hs antes.</p>
          </div>
        </div>
      </section>

      <!-- Panel de acceso -->
      <aside id="auth-panel" class="scroll-mt-24 lg:col-span-5 surface rounded-2xl sm:rounded-3xl p-6 sm:p-8 lg:sticky lg:top-24">
        ${state.showAdminLogin ? `
          <button type="button" onclick="toggleAdminLogin(false)" class="inline-flex items-center gap-1.5 min-h-[32px] text-xs text-[#6D3B9E] hover:text-[#4C2474] font-medium mb-4 transition">
            ${ICON.arrowLeft}<span>Volver al ingreso con DNI</span>
          </button>
          <h2 class="serif text-2xl text-[#2E1A47]">Acceso administración</h2>
          <p class="text-xs text-muted mt-1">Panel exclusivo para la Lic. Flavia.</p>
          <form onsubmit="handleAdminLogin(event)" class="mt-5 space-y-4">
            <div>
              <label class="block text-xs font-medium text-secondary mb-1.5">Mail</label>
              <input id="adm-email" type="email" autocomplete="email" required value="${escHtml(state.adminEmail || '')}" placeholder="flavia@email.com" class="field w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm" />
            </div>
            <div>
              <div class="flex items-center justify-between mb-1.5">
                <label class="block text-xs font-medium text-secondary">Contraseña</label>
                <button type="button" onclick="handleForgotPassword()" class="text-[11px] text-[#6D3B9E] hover:underline font-medium">¿Olvidaste tu contraseña?</button>
              </div>
              <input id="adm-pass" type="password" autocomplete="current-password" minlength="6" required placeholder="••••••••" class="field w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm" />
            </div>
            <button type="submit" ${state.busy ? 'disabled' : ''} class="btn-primary w-full min-h-[46px] py-3 rounded-xl font-medium text-sm mt-1 disabled:opacity-60">${state.busy ? 'Ingresando...' : 'Ingresar al panel'}</button>
          </form>
        ` : `
          <div class="grid grid-cols-2 p-1 rounded-xl bg-[#F6F0FA] border border-[#E8DCF1] mb-6">
            <button onclick="setAuthTab('login')" class="min-h-[38px] py-2 text-xs font-medium rounded-lg transition ${state.authTab === 'login' ? 'bg-white text-[#5B2E87] border border-[#E2D3EE] shadow-[0_1px_3px_rgba(46,26,71,0.06)]' : 'text-muted hover:text-[#2E1A47] border border-transparent'}">Ingresar</button>
            <button onclick="setAuthTab('register')" class="min-h-[38px] py-2 text-xs font-medium rounded-lg transition ${state.authTab === 'register' ? 'bg-white text-[#5B2E87] border border-[#E2D3EE] shadow-[0_1px_3px_rgba(46,26,71,0.06)]' : 'text-muted hover:text-[#2E1A47] border border-transparent'}">Crear usuario</button>
          </div>

          ${state.authTab === 'login' ? `
            <h2 class="serif text-2xl text-[#2E1A47]">Ingresar con tu DNI</h2>
            <p class="text-xs text-muted mt-1">Sin contraseñas. Consulta horarios disponibles y gestiona tus sesiones.</p>
            <form onsubmit="handleLogin(event)" class="mt-5 space-y-4">
              <div>
                <label class="block text-xs font-medium text-secondary mb-1.5">DNI</label>
                <input id="log-dni" type="text" inputmode="numeric" autocomplete="off" required value="${escHtml(state.loginDni || '')}" placeholder="Ej. 34567890 (sin puntos)" class="field w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm tabular" />
              </div>
              <button type="submit" ${state.busy ? 'disabled' : ''} class="btn-primary w-full min-h-[46px] py-3 rounded-xl font-medium text-sm mt-1 disabled:opacity-60">${state.busy ? 'Ingresando...' : 'Ingresar'}</button>
            </form>
            <p class="text-[11px] text-muted mt-4 text-center">
              ¿Es tu primera vez?
              <button type="button" onclick="setAuthTab('register')" class="text-[#6D3B9E] hover:underline font-medium ml-0.5">Crear sesión con tus datos</button>
            </p>
          ` : `
            <h2 class="serif text-2xl text-[#2E1A47]">Crear usuario</h2>
            <p class="text-xs text-muted mt-1">Completa tus datos una sola vez, sin contraseñas. Luego ingresarás solo con tu DNI.</p>
            <form onsubmit="handleRegister(event)" class="mt-5 space-y-3.5">
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div><label class="block text-xs font-medium text-secondary mb-1">Nombre</label><input id="reg-name" autocomplete="given-name" required value="${escHtml(draft.firstName || '')}" class="field w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm" /></div>
                <div><label class="block text-xs font-medium text-secondary mb-1">Apellido</label><input id="reg-last" autocomplete="family-name" required value="${escHtml(draft.lastName || '')}" class="field w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm" /></div>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs font-medium text-secondary mb-1">DNI</label>
                  <input id="reg-dni" inputmode="numeric" required value="${escHtml(draft.dni || '')}" placeholder="Sin puntos" class="field w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm tabular" />
                </div>
                <div><label class="block text-xs font-medium text-secondary mb-1">Fecha de nacimiento</label><input id="reg-birth" type="date" required value="${escHtml(draft.birthDate || '')}" class="field w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm tabular" /></div>
              </div>
              <div><label class="block text-xs font-medium text-secondary mb-1">Mail</label><input id="reg-email" type="email" autocomplete="email" required value="${escHtml(draft.email || '')}" class="field w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm" /></div>
              <div>
                <label class="block text-xs font-medium text-secondary mb-1">País donde resides</label>
                <select id="reg-tz" class="field field-select w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm">
                  ${COUNTRIES.map(c => `<option value="${c.tz}" ${c.tz === defaultRegTz ? 'selected' : ''}>${c.name}</option>`).join('')}
                </select>
              </div>
              <button type="submit" ${state.busy ? 'disabled' : ''} class="btn-primary w-full min-h-[46px] py-3 rounded-xl font-medium text-sm mt-1 disabled:opacity-60">${state.busy ? 'Creando sesión...' : 'Crear sesión e ingresar'}</button>
            </form>
          `}

          <div class="mt-6 pt-4 border-t border-hairline flex items-center justify-between gap-2 text-[11px] text-muted">
            <span>Acceso simple solo con DNI</span>
            <button type="button" onclick="toggleAdminLogin(true)" class="inline-flex items-center gap-1.5 text-muted hover:text-[#5B2E87] transition shrink-0">
              ${ICON.lock}<span>Administración</span>
            </button>
          </div>
        `}
      </aside>
    </main>`;
}

function getStudentHTML() {
  const st = currentStudent(), resMeta = meta(st.residenceTz), viewMeta = meta(state.viewTz);
  const isDiff = state.viewTz !== st.residenceTz;
  const allSlots = getFreeSlots(state.viewTz, null, true), byDate = {};
  allSlots.forEach(s => { (byDate[s.cliDate] = byDate[s.cliDate] || []).push(s); });
  const dates = Object.keys(byDate);
  if (!state.selectedDate || !byDate[state.selectedDate]) state.selectedDate = dates[0] || null;
  const daySlots = state.selectedDate ? byDate[state.selectedDate] : [];
  const morning = daySlots.filter(s => s.cliMins < 720), afternoon = daySlots.filter(s => s.cliMins >= 720);

  const allMy = state.appts.filter(a => a.studentId === st.id).sort((a, b) => new Date(a.start) - new Date(b.start));
  const futureMy = allMy.filter(isFutureActive);

  if (state.receipt) {
    const a = state.receipt, cm = meta(a.tz), pC = parts(a.start, a.tz), pA = parts(a.start, ARG_TZ);
    const seriesCount = getSeriesActiveCount(a);
    return `
      <div class="max-w-lg mx-auto surface rounded-2xl sm:rounded-3xl p-6 sm:p-8 text-center animate-in">
        <div class="w-11 h-11 rounded-full monogram flex items-center justify-center mx-auto">
          ${ICON.check}
        </div>
        <h2 class="serif text-2xl sm:text-3xl mt-4 text-[#2E1A47]">Turno confirmado</h2>
        <p class="text-xs text-muted mt-1">${a.modality === 'fija' ? `Sesión fija ${a.recurrence}${seriesCount > 1 ? ` · ${seriesCount} encuentros` : ''}` : 'Sesión suelta'} · ${state.rules.duration} min</p>

        <div class="mt-6 p-5 rounded-2xl bg-[#FAF7FC] border border-[#E8DDF1] text-left">
          <div class="text-[11px] font-medium uppercase tracking-[0.08em] text-[#7D4EB0]">Tu horario · ${cm.short}</div>
          <div class="text-2xl font-semibold text-[#2E1A47] tabular mt-1">${pC.time} hs</div>
          <div class="text-sm text-secondary mt-0.5">${fmtDate(pC.date, a.tz, true)}</div>
          <div class="pt-3 mt-3 border-t border-[#E8DDF1] text-xs text-muted tabular">Referencia Argentina: <span class="text-[#2E1A47] font-medium">${pA.time} hs</span> (${fmtDate(pA.date, ARG_TZ)})</div>
        </div>

        ${getRemindersPanelHTML(a)}

        <div class="flex flex-col-reverse sm:flex-row gap-2.5 mt-6">
          <button onclick="openCambiarTurno('${a.id}','student')" class="btn-ghost bg-white w-full sm:flex-1 min-h-[44px] py-2.5 rounded-xl text-xs font-medium">Cambiar turno</button>
          <button onclick="clearReceipt()" class="btn-primary w-full sm:flex-1 min-h-[44px] py-2.5 rounded-xl text-xs font-medium">Volver a la agenda</button>
        </div>
      </div>`;
  }

  const nav = `
    <nav class="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#F5EFF9] border border-[#E7DAF0] mb-6 sm:mb-8 max-w-md mx-auto">
      <button onclick="setStudentTab('book')" class="min-h-[38px] px-2 py-2 rounded-xl text-xs font-medium transition text-center ${state.studentTab === 'book' ? 'bg-white text-[#5B2E87] border border-[#E1D1EE] shadow-[0_1px_3px_rgba(46,26,71,0.06)]' : 'text-muted hover:text-[#2E1A47] border border-transparent'}">Reservar</button>
      <button onclick="setStudentTab('my')" class="min-h-[38px] px-2 py-2 rounded-xl text-xs font-medium transition text-center inline-flex items-center justify-center gap-1.5 ${state.studentTab === 'my' ? 'bg-white text-[#5B2E87] border border-[#E1D1EE] shadow-[0_1px_3px_rgba(46,26,71,0.06)]' : 'text-muted hover:text-[#2E1A47] border border-transparent'}">
        <span>Mis turnos</span>
        <span class="tabular text-[10px] px-1.5 py-0.5 rounded-full ${state.studentTab === 'my' ? 'bg-[#FFF2EE] text-[#C8533F]' : 'bg-white/70 text-muted'}">${futureMy.length}</span>
      </button>
      <button onclick="setStudentTab('profile')" class="min-h-[38px] px-2 py-2 rounded-xl text-xs font-medium transition text-center ${state.studentTab === 'profile' ? 'bg-white text-[#5B2E87] border border-[#E1D1EE] shadow-[0_1px_3px_rgba(46,26,71,0.06)]' : 'text-muted hover:text-[#2E1A47] border border-transparent'}">Mi perfil</button>
    </nav>`;

  if (state.studentTab === 'profile') {
    return nav + `
      <div class="max-w-lg mx-auto surface rounded-2xl sm:rounded-3xl p-6 sm:p-8 animate-in">
        <div class="flex items-start justify-between gap-3">
          <div>
            <h2 class="serif text-2xl text-[#2E1A47]">Mi perfil</h2>
            <p class="text-xs text-muted mt-1">Tu país de residencia ajusta automáticamente la agenda.</p>
          </div>
          <span class="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-full border shrink-0 ${st.processStatus === 'Alta' ? 'tint-clay' : 'tint-plum'}">
            <span class="w-1.5 h-1.5 rounded-full ${st.processStatus === 'Alta' ? 'bg-[#E26D5A]' : 'bg-[#7A49AC]'}"></span>${st.processStatus}
          </span>
        </div>

        <div class="mt-5 p-4 rounded-2xl bg-[#FAF7FC] border border-hairline grid grid-cols-2 gap-y-3 gap-x-4 text-xs">
          <div><div class="text-[11px] text-muted">Nombre y apellido</div><div class="font-medium text-[#2E1A47] mt-0.5">${escHtml(fullName(st))}</div></div>
          <div><div class="text-[11px] text-muted">DNI</div><div class="font-medium text-[#2E1A47] mt-0.5 tabular">${escHtml(st.dni)}</div></div>
          <div><div class="text-[11px] text-muted">Nacimiento</div><div class="font-medium text-[#2E1A47] mt-0.5 tabular">${escHtml(st.birthDate)}</div></div>
          <div><div class="text-[11px] text-muted">Zona actual</div><div class="font-medium text-[#2E1A47] mt-0.5">${escHtml(resMeta.short)}</div></div>
        </div>

        <form onsubmit="saveStudentProfile(event)" class="mt-5 space-y-4">
          <div>
            <label class="block text-xs font-medium text-secondary mb-1.5">Mail</label>
            <input id="prof-email" type="email" required value="${escHtml(st.email)}" class="field w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm" />
          </div>
          <div>
            <label class="block text-xs font-medium text-secondary mb-1.5">País donde resides</label>
            <select id="prof-tz" class="field field-select w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm">
              ${COUNTRIES.map(c => `<option value="${c.tz}" ${c.tz === st.residenceTz ? 'selected' : ''}>${c.name}</option>`).join('')}
            </select>
          </div>
          <button type="submit" ${state.busy ? 'disabled' : ''} class="btn-primary w-full min-h-[46px] py-3 rounded-xl text-sm font-medium mt-1 disabled:opacity-60">${state.busy ? 'Guardando...' : 'Guardar cambios'}</button>
        </form>
      </div>`;
  }

  if (state.studentTab === 'my') {
    const visibleMy = allMy.filter(a => isInCurrentWeek(a.start, state.viewTz) || isFutureActive(a));
    const renderCard = a => {
      const pC = parts(a.start, state.viewTz), pA = parts(a.start, ARG_TZ);
      const isCancelled = a.status === 'Cancelado';
      const isPast = new Date(a.end).getTime() <= Date.now();
      const hoursUntil = (new Date(a.start).getTime() - Date.now()) / 3600000;
      const canModify = !isCancelled && hoursUntil >= state.rules.minHours;
      const isLockedSoon = !isCancelled && !isPast && hoursUntil < state.rules.minHours;

      return `
        <div class="${isCancelled ? 'bg-[#F4F4F6] border border-[#E4E4E7] text-[#8E8E98]' : 'surface'} rounded-2xl p-5 sm:p-6">
          <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="text-[11px] px-2.5 py-0.5 rounded-full border ${isCancelled ? 'bg-[#ECECEF] border-[#DFDFE3] text-[#8E8E98]' : 'tint-neutral'}">${a.modality === 'fija' ? `Fija · ${a.recurrence}` : 'Suelta'}</span>
                ${a.isLastSession ? `<span class="text-[11px] px-2.5 py-0.5 rounded-full border ${isCancelled ? 'bg-[#ECECEF] border-[#DFDFE3] text-[#8E8E98]' : 'tint-plum'}">Última sesión</span>` : ''}
              </div>
              <div class="text-xl font-semibold mt-3 tabular ${isCancelled ? 'line-through text-[#8E8E98]' : 'text-[#2E1A47]'}">${pC.time} hs <span class="text-xs font-normal ${isCancelled ? 'text-[#A1A1AA]' : 'text-muted'}">· ${viewMeta.short}</span></div>
              <div class="text-sm mt-0.5 ${isCancelled ? 'text-[#8E8E98]' : 'text-secondary'}">${fmtDate(pC.date, state.viewTz, true)}</div>
              <div class="text-xs mt-1.5 tabular ${isCancelled ? 'text-[#A1A1AA]' : 'text-muted'}">Argentina: ${pA.time} hs (${fmtDate(pA.date, ARG_TZ)})</div>
            </div>

            ${!isCancelled && !isPast ? `
              <div class="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto shrink-0">
                <button ${!canModify ? 'disabled' : ''} onclick="openCambiarTurno('${a.id}','student')" class="min-h-[38px] px-3.5 py-2 rounded-xl border text-xs font-medium text-center transition ${canModify ? 'border-[#E2D3EE] bg-white hover:bg-[#FAF6FD] hover:border-[#B895DA] text-[#5B2E87]' : 'border-[#E4E4E7] bg-[#F4F4F6] text-[#A1A1AA] cursor-not-allowed'}">Cambiar</button>
                <button ${!canModify ? 'disabled' : ''} onclick="openCancelFlow('${a.id}','student')" class="min-h-[38px] px-3.5 py-2 rounded-xl border text-xs font-medium text-center transition ${canModify ? 'border-[#F2CAC2] bg-white text-[#B84747] hover:bg-[#FFF5F4] hover:border-[#E28D80]' : 'border-[#E4E4E7] bg-[#F4F4F6] text-[#A1A1AA] cursor-not-allowed'}">Cancelar</button>
              </div>` : ''}
          </div>

          ${!isCancelled && !isPast ? `
            <div class="mt-4 pt-3.5 border-t border-hairline flex flex-wrap items-center gap-2">
              <a href="${buildWhatsAppReminderUrl(a.id)}" target="_blank" rel="noopener noreferrer" onclick="toast('Abriendo WhatsApp con tu recordatorio')" class="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-white hover:bg-[#F5F5F6] border border-[#E4E4E7] text-xs font-medium text-[#52525B] hover:text-[#27272A] transition">
                Enviar por WhatsApp →
              </a>
              <a href="${buildGoogleCalendarUrl(a.id)}" target="_blank" rel="noopener noreferrer" onclick="toast('Abriendo tu calendario con fecha y hora')" class="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-white hover:bg-[#F5F5F6] border border-[#E4E4E7] text-xs font-medium text-[#52525B] hover:text-[#27272A] transition">
                Guardar en calendario →
              </a>
            </div>` : ''}

          ${isLockedSoon ? `
            <div class="mt-3 flex items-center gap-1.5 text-xs font-medium text-[#D46250]">
              ${ICON.clock}
              <span>Faltan menos de ${state.rules.minHours} hs</span>
            </div>` : ''}
        </div>`;
    };

    return nav + `
      <div class="max-w-2xl mx-auto space-y-5 animate-in">
        <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 class="serif text-2xl sm:text-[1.75rem] text-[#2E1A47]">Mis turnos</h2>
            <p class="text-xs text-muted mt-0.5">Semana en curso y próximos encuentros · Cambios hasta ${state.rules.minHours} hs antes.</p>
          </div>
          <select onchange="changeAgendaCountry(this.value)" class="field field-select w-full sm:w-auto min-h-[40px] text-xs px-3 py-2 rounded-xl font-medium">
            ${COUNTRIES.map(c => `<option value="${c.tz}" ${c.tz === state.viewTz ? 'selected' : ''}>${c.name}</option>`).join('')}
          </select>
        </div>
        ${visibleMy.length === 0
        ? `<div class="surface rounded-2xl p-10 text-center">
              <p class="serif text-lg text-[#2E1A47]">Sin sesiones registradas</p>
              <p class="text-xs text-muted mt-1">Cuando quieras coordinar un encuentro, elige un horario desde Reservar.</p>
              <button onclick="setStudentTab('book')" class="btn-primary mt-4 px-4 py-2 rounded-xl text-xs font-medium">Ver disponibilidad</button>
            </div>`
        : `<div class="space-y-3">${visibleMy.map(a => renderCard(a)).join('')}</div>`}
      </div>`;
  }

  return nav + `
    <div class="surface rounded-2xl sm:rounded-3xl overflow-hidden grid md:grid-cols-12 animate-in">
      <div class="md:col-span-4 bg-gradient-to-b from-[#FBF7FC] to-[#FFF9F7] p-5 sm:p-6 md:p-7 border-b md:border-b-0 md:border-r border-hairline flex flex-col justify-between gap-5">
        <div>
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] font-medium uppercase tracking-[0.12em] text-[#D46250]">Sesión Online</span>
            <span class="md:hidden text-[11px] text-muted tabular">${state.rules.duration} min</span>
          </div>
          <h2 class="serif text-2xl sm:text-[1.7rem] mt-1.5 text-[#2E1A47] leading-tight">Reservar turno</h2>

          <div class="mt-4 space-y-2 text-xs text-secondary">
            <div class="flex items-center gap-2 text-[#2E1A47] font-medium">${escHtml(fullName(st))}</div>
            <div class="hidden md:flex items-center gap-2 text-muted">${ICON.clock}<span>Duración: ${state.rules.duration} minutos</span></div>
            <div class="flex items-center gap-2 text-muted">${ICON.info}<span>Cambios hasta ${state.rules.minHours} hs antes</span></div>
          </div>
        </div>

        <div class="p-4 rounded-2xl bg-white border border-hairline">
          <div class="flex items-center justify-between gap-2 mb-2">
            <label class="text-[11px] font-medium text-[#5B2E87] flex items-center gap-1.5">${ICON.globe}<span>Tu horario</span></label>
            <span class="text-[11px] text-muted tabular">Ahora ${nowTimeInTz(state.viewTz)}</span>
          </div>
          <select onchange="changeAgendaCountry(this.value)" class="field field-select w-full min-h-[40px] px-3 py-2 rounded-xl text-xs font-medium">
            ${COUNTRIES.map(c => `<option value="${c.tz}" ${c.tz === state.viewTz ? 'selected' : ''}>${c.name}</option>`).join('')}
          </select>
          ${isDiff
      ? `<div class="mt-2.5 text-[11px] tint-clay border px-3 py-2 rounded-xl leading-relaxed">Tu residencia es <strong>${resMeta.short}</strong>. <button onclick="changeAgendaCountry('${st.residenceTz}')" class="underline font-medium ml-0.5">Volver</button></div>`
      : `<p class="text-[11px] text-muted mt-2 leading-relaxed">Según tu residencia (${resMeta.short}). Cámbialo si estás de viaje.</p>`}
        </div>
      </div>

      <div class="md:col-span-8 p-5 sm:p-6 md:p-8 min-w-0">
        ${state.bookingSlot ? (() => {
      const pC = parts(state.bookingSlot.start, state.viewTz), pA = parts(state.bookingSlot.start, ARG_TZ);
      const selMod = state.bookingMod || 'suelta';
      const modOptions = [
        { id: 'suelta', title: 'Sesión suelta', sub: 'Encuentro único' },
        { id: 'semanal', title: 'Fija semanal', sub: `${state.rules.defaultFixedCount} encuentros` },
        { id: 'quincenal', title: 'Fija quincenal', sub: `${state.rules.defaultFixedCount} encuentros` }
      ];
      return `
            <button onclick="clearBookingSlot()" class="inline-flex items-center gap-1.5 min-h-[34px] text-xs text-[#6D3B9E] hover:text-[#4C2474] font-medium mb-4 transition">
              ${ICON.arrowLeft}<span>Cambiar horario</span>
            </button>
            <h2 class="serif text-2xl text-[#2E1A47]">Confirmar reserva</h2>

            <div class="mt-4 p-4 rounded-2xl bg-[#FAF7FC] border border-[#E7DAF0] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div class="text-base font-semibold text-[#2E1A47] tabular">${fmtDate(pC.date, state.viewTz, true)} · ${pC.time} hs</div>
                <div class="text-xs text-muted mt-0.5 tabular">Hora en ${viewMeta.short} · Argentina: ${pA.time} hs (${fmtDate(pA.date, ARG_TZ)})</div>
              </div>
              <span class="self-start sm:self-center text-[11px] px-2.5 py-1 rounded-full bg-white border border-[#E2D3EE] text-[#5B2E87] tabular shrink-0">${state.rules.duration} min</span>
            </div>

            <form onsubmit="confirmStudentBooking(event)" class="mt-5 space-y-5">
              ${state.rules.allowStudentFixed ? `
                <div>
                  <label class="block text-xs font-medium text-secondary mb-2">Modalidad</label>
                  <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    ${modOptions.map(o => `
                      <button type="button" onclick="selectBookingMod('${o.id}')" class="choice-card ${selMod === o.id ? 'is-selected' : ''} p-3 rounded-xl text-left">
                        <div class="text-xs font-semibold text-[#2E1A47]">${o.title}</div>
                        <div class="text-[11px] text-muted mt-0.5">${o.sub}</div>
                      </button>`).join('')}
                  </div>
                </div>` : ''}

              <div>
                <label class="block text-xs font-medium text-secondary mb-1.5">Nota breve <span class="text-muted font-normal">(opcional)</span></label>
                <input id="f-note" value="${escHtml(state.bookingNote || '')}" placeholder="Motivo o comentario breve" class="field w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm" />
              </div>

              <p class="text-[11px] text-muted leading-relaxed">Al confirmar podrás enviar un aviso por WhatsApp y guardar el recordatorio en tu calendario.</p>

              <button type="submit" ${state.busy ? 'disabled' : ''} class="btn-primary w-full min-h-[46px] py-3 rounded-xl font-medium text-sm disabled:opacity-60">${state.busy ? 'Confirmando...' : 'Confirmar turno'}</button>
            </form>`;
    })() : `
          <div class="flex items-center justify-between gap-2">
            <div class="text-xs font-medium text-[#2E1A47]"><span class="text-[#D46250] mr-1.5 tabular">01</span>Elige un día</div>
            <span class="text-[11px] text-muted sm:hidden">Desliza →</span>
          </div>

          <div class="flex gap-2 overflow-x-auto no-scrollbar snap-x snap-mandatory -mx-5 px-5 sm:mx-0 sm:px-0 py-3.5">
            ${dates.slice(0, 12).map(d => {
      const active = d === state.selectedDate;
      const ch = fmtDayChip(d, state.viewTz);
      return `
                <button onclick="setSelectedDate('${d}')" class="snap-start shrink-0 min-w-[74px] px-3 py-2.5 rounded-2xl border text-center transition active:scale-[0.97] ${active ? 'btn-primary border-transparent shadow-[0_8px_18px_-10px_rgba(109,59,158,0.65)]' : 'bg-white border-[#E8DDF0] hover:border-[#9B6BCE] hover:bg-[#FAF6FD] text-[#2E1A47]'}">
                  <div class="text-[10px] uppercase tracking-wider ${active ? 'text-white/75' : 'text-muted'}">${ch.wk}</div>
                  <div class="text-base font-semibold tabular leading-tight mt-0.5">${ch.day}</div>
                  <div class="text-[10px] ${active ? 'text-white/80' : 'text-muted'} mt-0.5">${ch.mon}</div>
                </button>`;
    }).join('')}
          </div>

          <div class="mt-4 pt-4 border-t border-hairline">
            <div class="flex items-baseline justify-between gap-2 mb-3.5">
              <div class="text-xs font-medium text-[#2E1A47]"><span class="text-[#7D4EB0] mr-1.5 tabular">02</span>Elige un horario <span class="text-muted font-normal">(${viewMeta.short})</span></div>
              ${state.selectedDate ? `<span class="text-[11px] text-muted hidden sm:inline">${fmtDate(state.selectedDate, state.viewTz, true)}</span>` : ''}
            </div>

            ${daySlots.length === 0 ? '<p class="text-sm text-muted py-8 text-center">No quedan turnos disponibles para este día.</p>' : `
              ${morning.length > 0 ? `
                <div class="text-[11px] font-medium text-muted mb-2">Mañana</div>
                <div class="grid grid-cols-2 min-[400px]:grid-cols-3 sm:grid-cols-4 gap-2 mb-5">${morning.map(s => slotBtn(s)).join('')}</div>` : ''}
              ${afternoon.length > 0 ? `
                <div class="text-[11px] font-medium text-muted mb-2">Tarde / Noche</div>
                <div class="grid grid-cols-2 min-[400px]:grid-cols-3 sm:grid-cols-4 gap-2">${afternoon.map(s => slotBtn(s)).join('')}</div>` : ''}
            `}
          </div>
        `}
      </div>
    </div>`;
}
const slotBtn = s => {
  const showArgRef = state.viewTz !== ARG_TZ;
  return `
    <button onclick="selectBookingSlot('${s.start}','${s.end}')" class="slot-pill min-h-[54px] py-2.5 px-2 rounded-xl text-center flex flex-col items-center justify-center">
      <div class="text-sm font-semibold text-[#2E1A47] tabular">${s.cliTime}${showArgRef ? '' : ' hs'}</div>
      ${showArgRef ? `<div class="text-[10px] text-muted mt-0.5 tabular leading-tight">${s.argTime} Arg${s.diffDay ? ' · +1d' : ''}</div>` : ''}
    </button>`;
};

function getAdminHTML() {
  const nav = (id, mobileLabel, desktopLabel) => `
    <button onclick="setAdminTab('${id}')" class="min-h-[38px] px-3 sm:px-4 py-1.5 rounded-xl text-xs font-medium transition text-center ${state.adminTab === id ? 'bg-white text-[#5B2E87] border border-[#E1D1EE] shadow-[0_1px_3px_rgba(46,26,71,0.06)]' : 'text-muted hover:text-[#2E1A47] border border-transparent'}">
      <span class="sm:hidden">${mobileLabel}</span><span class="hidden sm:inline">${desktopLabel}</span>
    </button>`;
  let body = '';

  if (state.adminTab === 'agenda') {
    const allFree = getFreeSlots(state.compareTz || ARG_TZ, null, false);
    const dayFree = allFree.filter(s => s.argDate === state.adminDay);
    const wk = getCurrentWeekBounds(ARG_TZ);
    const dayInCurrentWeek = state.adminDay >= wk.startDate && state.adminDay <= wk.endDate;
    const dayBusy = state.appts.filter(a => a.status !== 'Cancelado' && parts(a.start, ARG_TZ).date === state.adminDay);
    const dayCancelled = dayInCurrentWeek ? state.appts.filter(a => a.status === 'Cancelado' && parts(a.start, ARG_TZ).date === state.adminDay) : [];
    const timeline = [
      ...dayBusy.map(a => ({ type: 'b', ms: new Date(a.start).getTime(), a })),
      ...dayCancelled.map(a => ({ type: 'c', ms: new Date(a.start).getTime(), a })),
      ...dayFree.map(s => ({ type: 'f', ms: new Date(s.start).getTime(), s }))
    ].sort((x, y) => x.ms - y.ms);
    const isToday = state.adminDay === parts(new Date(), ARG_TZ).date;

    body = `
      <div class="surface rounded-2xl sm:rounded-3xl p-5 sm:p-6">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-hairline">
          <div class="space-y-1.5">
            <div class="flex items-center gap-1.5 sm:gap-2">
              <button onclick="shiftAdminDay(-1)" aria-label="Día anterior" class="btn-ghost bg-white w-10 h-10 rounded-xl flex items-center justify-center shrink-0">${ICON.arrowLeft}</button>
              <input type="date" value="${state.adminDay}" onchange="setAdminDay(this.value)" class="field flex-1 sm:flex-none min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-medium tabular min-w-0" />
              <button onclick="shiftAdminDay(1)" aria-label="Día siguiente" class="btn-ghost bg-white w-10 h-10 rounded-xl flex items-center justify-center shrink-0">${ICON.arrowRight}</button>
              <button onclick="goToTodayAdmin()" class="${isToday ? 'btn-primary' : 'btn-ghost bg-white'} min-h-[40px] px-3 rounded-xl text-xs font-medium shrink-0">Hoy</button>
            </div>
            <div class="flex items-center gap-2 text-xs text-muted pl-0.5">
              <span class="font-medium text-[#2E1A47]">${fmtDate(state.adminDay, ARG_TZ, true)}</span>
              <span>·</span>
              <span class="tabular">${dayBusy.length} ${dayBusy.length === 1 ? 'sesión' : 'sesiones'}</span>
            </div>
          </div>

          <div class="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 text-xs w-full lg:w-auto">
            <span class="text-muted shrink-0">Comparar con:</span>
            <select onchange="setCompareTz(this.value)" class="field field-select w-full sm:w-auto min-h-[40px] px-3 py-2 rounded-xl text-xs font-medium">
              <option value="">Solo Argentina</option>
              ${COUNTRIES.filter(c => c.tz !== ARG_TZ).map(c => `<option value="${c.tz}" ${c.tz === state.compareTz ? 'selected' : ''}>${c.name}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="mt-5 space-y-2.5">
          ${timeline.length === 0 ? '<p class="text-center text-muted py-12 text-sm">No hay atención configurada este día.</p>' : timeline.map(item => {
      if (item.type === 'c') {
        const a = item.a, p = state.students.find(x => x.id === a.studentId) || { id: a.studentId, firstName: 'Alumno', lastName: '' };
        const m = meta(a.tz), pA = parts(a.start, ARG_TZ), pC = parts(a.start, a.tz), diffD = pA.date !== pC.date;
        return `
                <div class="p-4 rounded-2xl bg-[#F4F4F6] border border-[#E4E4E7] flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-[#8E8E98]">
                  <div class="flex items-start sm:items-center gap-3.5 sm:gap-4 min-w-0">
                    <div class="text-center min-w-[54px] sm:min-w-[66px] shrink-0 pt-0.5 sm:pt-0">
                      <div class="text-base font-semibold line-through tabular">${pA.time}</div>
                      <div class="text-[10px] uppercase tracking-wider">Arg</div>
                    </div>
                    <div class="self-stretch w-px bg-[#DFDFE3] shrink-0"></div>
                    <div class="min-w-0">
                      <div class="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <button onclick="openFicha('${p.id}')" class="font-medium text-sm text-left line-through hover:underline">${escHtml(fullName(p))}</button>
                        <span class="text-[10px] px-2 py-0.5 rounded-full bg-[#ECECEF] border border-[#DFDFE3] text-[#8E8E98]">${a.modality === 'fija' ? `Fija ${a.recurrence}` : 'Suelta'}</span>
                      </div>
                      <div class="text-xs mt-1 leading-relaxed tabular">
                        ${pC.time} hs en ${m.short}${diffD ? ` (${fmtDate(pC.date, a.tz)})` : ''}${a.note ? ` · ${escHtml(a.note)}` : ''}
                      </div>
                    </div>
                  </div>
                </div>`;
      }
      if (item.type === 'b') {
        const a = item.a, p = state.students.find(x => x.id === a.studentId) || { id: a.studentId, firstName: 'Alumno', lastName: '' };
        const m = meta(a.tz), pA = parts(a.start, ARG_TZ), pC = parts(a.start, a.tz), diffD = pA.date !== pC.date;
        const isPast = new Date(a.end).getTime() <= Date.now();
        return `
                <div class="p-4 rounded-2xl bg-[#FFFDFC] border border-[#EFE2EC] border-l-[2.5px] border-l-[#E26D5A]/75 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 transition hover:border-[#DFCCE9] hover:border-l-[#E26D5A]">
                  <div class="flex items-start sm:items-center gap-3.5 sm:gap-4 min-w-0">
                    <div class="text-center min-w-[54px] sm:min-w-[66px] shrink-0 pt-0.5 sm:pt-0">
                      <div class="text-base font-semibold text-[#2E1A47] tabular">${pA.time}</div>
                      <div class="text-[10px] text-muted uppercase tracking-wider">Arg</div>
                    </div>
                    <div class="self-stretch w-px bg-[#EFE4EE] shrink-0"></div>
                    <div class="min-w-0">
                      <div class="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <button onclick="openFicha('${p.id}')" class="font-semibold text-sm text-left text-[#2E1A47] hover:text-[#6D3B9E] hover:underline">${escHtml(fullName(p))}</button>
                        <span class="text-[10px] px-2 py-0.5 rounded-full bg-white border border-hairline text-muted">${a.modality === 'fija' ? `Fija ${a.recurrence}` : 'Suelta'}</span>
                        ${a.isLastSession ? `<span class="text-[10px] px-2 py-0.5 rounded-full tint-plum border">Última sesión</span>` : ''}
                      </div>
                      <div class="text-xs text-muted mt-1 leading-relaxed tabular">
                        <span class="text-[#2E1A47] font-medium">${pC.time} hs</span> en ${m.short}${diffD ? ` (${fmtDate(pC.date, a.tz)})` : ''}${a.note ? ` · ${escHtml(a.note)}` : ''}
                      </div>
                    </div>
                  </div>
                  ${!isPast ? `
                    <div class="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto shrink-0">
                      <button onclick="openCambiarTurno('${a.id}','admin')" class="btn-ghost bg-white min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium text-center">Cambiar</button>
                      <button onclick="openCancelFlow('${a.id}','admin')" class="min-h-[38px] px-3 py-1.5 rounded-xl bg-white border border-[#F2CAC2] text-[#B84747] text-xs font-medium hover:bg-[#FFF5F4] hover:border-[#E28D80] text-center transition">Cancelar</button>
                    </div>` : ''}
                </div>`;
      }
      const s = item.s, cm = state.compareTz ? meta(state.compareTz) : null;
      return `
              <div class="px-4 py-3 rounded-2xl border border-dashed border-[#E2D3EC] hover:border-[#9B6BCE]/75 hover:bg-[#FAF6FD]/70 flex items-center justify-between gap-3 transition group">
                <div class="flex items-center gap-3.5 sm:gap-4 min-w-0">
                  <div class="text-center min-w-[54px] sm:min-w-[66px] shrink-0">
                    <div class="text-sm font-medium text-[#6D3B9E] tabular">${s.argTime}</div>
                    <div class="text-[10px] text-muted uppercase tracking-wider">Libre</div>
                  </div>
                  <div class="text-xs text-muted min-w-0 leading-snug tabular">${cm ? `En ${cm.short}: <span class="text-[#2E1A47] font-medium">${s.cliTime} hs</span>${s.diffDay ? ` (${fmtDate(s.cliDate, state.compareTz)})` : ''}` : 'Espacio disponible'}</div>
                </div>
                <button onclick="openAdminAgendar('${s.start}','${s.end}')" class="btn-subtle shrink-0 min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1">${ICON.plus}<span>Agendar</span></button>
              </div>`;
    }).join('')}
        </div>
      </div>`;
  } else if (state.adminTab === 'patients') {
    body = state.students.length === 0
      ? `<div class="surface rounded-2xl p-10 text-center">
          <p class="serif text-lg text-[#2E1A47]">Todavía no hay alumnos registrados</p>
          <p class="text-xs text-muted mt-1">Cuando los alumnos creen su usuario en la página principal, aparecerán aquí automáticamente.</p>
        </div>`
      : `
      <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        ${state.students.map(p => {
        const m = meta(p.residenceTz), activeNum = state.appts.filter(a => a.studentId === p.id && isFutureActive(a)).length;
        return `
            <div class="surface rounded-2xl p-5 flex flex-col justify-between gap-4">
              <div>
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0">
                    <h3 class="font-semibold text-sm text-[#2E1A47] truncate">${escHtml(fullName(p))}</h3>
                    <p class="text-[11px] text-muted truncate mt-0.5">${escHtml(m.short)} · <span class="tabular">${activeNum} activas</span></p>
                  </div>
                  <span class="shrink-0 inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full border ${p.processStatus === 'Alta' ? 'tint-clay' : 'tint-plum'}">
                    <span class="w-1.5 h-1.5 rounded-full ${p.processStatus === 'Alta' ? 'bg-[#E26D5A]' : 'bg-[#7A49AC]'}"></span>${p.processStatus}
                  </span>
                </div>
                <p class="text-[11px] text-muted mt-3 truncate tabular">DNI ${escHtml(p.dni)} · ${escHtml(p.email)}</p>
                <p class="text-xs text-secondary mt-3 bg-[#FAF7FC] border border-hairline p-3 rounded-xl leading-relaxed">${escHtml(p.notes) || 'Sin notas privadas'}</p>
              </div>
              <button onclick="openFicha('${p.id}')" class="btn-ghost bg-white w-full min-h-[38px] py-2 rounded-xl text-xs font-medium">Ver ficha y editar</button>
            </div>`;
      }).join('')}
      </div>`;
  } else {
    const r = state.rules, todayArg = parts(new Date(), ARG_TZ).date;
    body = `
      <div class="grid lg:grid-cols-3 gap-5 sm:gap-6">
        <div class="space-y-4 text-xs">
          <div class="surface rounded-2xl p-5 space-y-4">
            <h3 class="text-sm font-semibold text-[#2E1A47]">Reglas y sesiones fijas</h3>
            <div class="grid grid-cols-2 gap-3">
              <div><label class="text-[11px] text-muted">Duración (min)</label><input type="number" inputmode="numeric" value="${r.duration}" onchange="updateRule('duration',this.value,15,180,'Duración')" class="field w-full min-h-[40px] mt-1 px-3 py-1.5 rounded-xl tabular" /></div>
              <div><label class="text-[11px] text-muted">Descanso (min)</label><input type="number" inputmode="numeric" value="${r.buffer}" onchange="updateRule('buffer',this.value,0,60,'Descanso')" class="field w-full min-h-[40px] mt-1 px-3 py-1.5 rounded-xl tabular" /></div>
              <div><label class="text-[11px] text-muted">Mín. hs antes</label><input type="number" inputmode="numeric" value="${r.minHours}" onchange="updateRule('minHours',this.value,0,168,'Anticipación mínima')" class="field w-full min-h-[40px] mt-1 px-3 py-1.5 rounded-xl tabular" /></div>
              <div><label class="text-[11px] text-muted">Máx. días</label><input type="number" inputmode="numeric" value="${r.maxDays}" onchange="updateRule('maxDays',this.value,1,365,'Máximo de días')" class="field w-full min-h-[40px] mt-1 px-3 py-1.5 rounded-xl tabular" /></div>
            </div>
            <div class="pt-3.5 border-t border-hairline space-y-3.5">
              <div><label class="text-[11px] text-muted">Sesiones por defecto en serie fija</label><input type="number" inputmode="numeric" min="2" max="24" value="${r.defaultFixedCount}" onchange="updateRule('defaultFixedCount',this.value,2,24,'Cantidad de sesiones fijas')" class="field w-full min-h-[40px] mt-1 px-3 py-1.5 rounded-xl tabular" /></div>
              <label class="flex items-center justify-between gap-3 cursor-pointer">
                <span class="text-secondary leading-snug">Permitir elegir sesión fija</span>
                <span class="toggle"><input type="checkbox" ${r.allowStudentFixed ? 'checked' : ''} onchange="toggleAllowStudentFixed(this.checked)" /><span class="toggle-track"></span></span>
              </label>
            </div>
          </div>

          <div class="surface rounded-2xl p-5 space-y-2.5 border-[#F3D2C7]">
            <label class="font-semibold text-sm text-[#2E1A47] block">WhatsApp para recordatorios</label>
            <p class="text-[11px] text-muted leading-relaxed">Número internacional sin + ni espacios (ej. 54911...).</p>
            <div class="flex flex-col min-[380px]:flex-row gap-2 pt-1">
              <input id="wa-num-input" type="tel" inputmode="numeric" value="${escHtml(getWhatsAppNumber())}" placeholder="5491155554444" class="field flex-1 min-w-0 min-h-[40px] px-3 py-2 rounded-xl tabular" />
              <button type="button" onclick="saveWhatsAppNumber(document.getElementById('wa-num-input').value)" class="btn-salmon min-h-[40px] px-4 py-2 rounded-xl font-medium shrink-0">Guardar</button>
            </div>
          </div>

          <div class="surface rounded-2xl p-5">
            <label class="font-semibold text-sm text-[#2E1A47] block">Bloquear día libre o feriado</label>
            <div class="flex flex-col min-[380px]:flex-row gap-2 mt-3">
              <input id="b-d" type="date" min="${todayArg}" class="field flex-1 min-w-0 min-h-[40px] px-3 py-2 rounded-xl tabular" />
              <button onclick="blockDate()" class="btn-subtle min-h-[40px] px-4 py-2 rounded-xl font-medium shrink-0">Bloquear</button>
            </div>
            ${r.blocked.length ? `
              <div class="flex flex-wrap gap-1.5 mt-3">
                ${r.blocked.map(d => `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg tint-clay border tabular">${d} <button onclick="unblockDate('${d}')" class="text-[#B54D3B] hover:text-[#2E1A47] font-semibold">×</button></span>`).join('')}
              </div>` : ''}
          </div>
        </div>

        <div class="lg:col-span-2 surface rounded-2xl p-5 sm:p-6">
          <div class="flex items-baseline justify-between gap-2 mb-3">
            <h3 class="text-sm font-semibold text-[#2E1A47]">Días y horarios de atención</h3>
            <span class="text-[11px] text-[#D46250] font-medium">Hora Argentina</span>
          </div>
          <div class="divide-y divide-[#F1E7F4]">
            ${[1, 2, 3, 4, 5, 6, 0].map(d => {
      const dr = r.weekly[d];
      return `
                <div class="py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 sm:gap-4">
                  <label class="inline-flex items-center gap-3 sm:min-w-[138px] sm:pt-2 text-xs cursor-pointer">
                    <span class="toggle"><input type="checkbox" ${dr.on ? 'checked' : ''} onchange="toggleWeeklyDay(${d}, this.checked)" /><span class="toggle-track"></span></span>
                    <span class="${dr.on ? 'font-medium text-[#2E1A47]' : 'text-muted'}">${DAYS_NAME[d]}</span>
                  </label>
                  <div class="flex-1 space-y-2 min-w-0">
                    ${dr.on ? dr.blocks.map((b, i) => `
                      <div class="grid grid-cols-[1fr_auto_1fr_auto] sm:flex items-center gap-2 text-xs">
                        <input type="time" value="${b.start}" onchange="updateWeeklyBlockTime(${d},${i},'start',this.value)" class="field min-w-0 w-full sm:w-auto min-h-[38px] px-2.5 py-1.5 rounded-xl tabular" />
                        <span class="text-muted text-center">a</span>
                        <input type="time" value="${b.end}" onchange="updateWeeklyBlockTime(${d},${i},'end',this.value)" class="field min-w-0 w-full sm:w-auto min-h-[38px] px-2.5 py-1.5 rounded-xl tabular" />
                        <button onclick="removeWeeklyBlock(${d},${i})" aria-label="Quitar bloque" class="min-h-[38px] text-muted hover:text-[#B84747] px-2 rounded-lg hover:bg-[#FFF5F4] transition">Quitar</button>
                      </div>`).join('') + `<button onclick="addWeeklyBlock(${d})" class="inline-flex items-center gap-1 min-h-[34px] text-xs text-[#6D3B9E] hover:underline font-medium pt-0.5">${ICON.plus}<span>Agregar bloque</span></button>`
          : '<span class="text-xs text-muted block sm:pt-2">Sin atención</span>'}
                  </div>
                </div>`;
    }).join('')}
          </div>
        </div>
      </div>`;
  }

  return `
    <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
      <div>
        <h1 class="serif text-2xl sm:text-3xl leading-tight text-[#2E1A47]">Consultorio</h1>
        <p class="text-xs text-muted mt-1">Hora base Argentina con referencia automática del país de cada alumno.</p>
      </div>
      <nav class="grid grid-cols-3 sm:flex gap-1 p-1 rounded-2xl bg-[#F5EFF9] border border-[#E7DAF0] w-full sm:w-auto shrink-0">${nav('agenda', 'Agenda', 'Agenda del día')}${nav('patients', 'Alumnos', 'Alumnos')}${nav('settings', 'Horarios', 'Mis horarios')}</nav>
    </div>${body}`;
}

// Exponer handlers globales para atributos inline en HTML
Object.assign(window, {
  toast,
  closeModal,
  runConfirmedAction,
  handleLogin,
  handleAdminLogin,
  toggleAdminLogin,
  handleForgotPassword,
  handleRegister,
  logout,
  refreshWorkspace,
  changeAgendaCountry,
  selectBookingMod,
  saveStudentProfile,
  confirmStudentBooking,
  openCancelFlow,
  updateCancelAltaHint,
  applyCancelFlow,
  openCambiarTurno,
  setRescheduleDate,
  confirmCambiarTurno,
  openAdminAgendar,
  setAdmAgField,
  saveAdminAgendar,
  saveWhatsAppNumber,
  blockDate,
  unblockDate,
  updateRule,
  toggleAllowStudentFixed,
  toggleWeeklyDay,
  updateWeeklyBlockTime,
  removeWeeklyBlock,
  addWeeklyBlock,
  openFicha,
  saveAdminNotes,
  saveAdminStudentData,
  toggleAltaAlumno,
  setAuthTab,
  setStudentTab,
  setAdminTab,
  setSelectedDate,
  selectBookingSlot,
  clearBookingSlot,
  clearReceipt,
  setAdminDay,
  shiftAdminDay,
  goToTodayAdmin,
  setCompareTz,
  goToAuth
});

function mountDevEnvironmentBanner() {
  if (!IS_DEV_ENV || typeof document === 'undefined') return;
  if (!document.title.startsWith('[DEV]')) {
    document.title = `[DEV] ${document.title}`;
  }
  if (document.getElementById('dev-env-banner')) return;
  const bar = document.createElement('div');
  bar.id = 'dev-env-banner';
  bar.setAttribute('role', 'status');
  bar.className = 'w-full bg-[#2E1A47] text-[#FCF9FB] text-[11px] tracking-wide px-3 py-1.5 flex items-center justify-center gap-2 border-b border-[#9B6BCE]/40';
  const dbLabel = USE_EMULATORS ? 'Emuladores locales' : `Firestore: ${DATABASE_ID}`;
  bar.innerHTML = `<span class="inline-block w-1.5 h-1.5 rounded-full bg-[#ED8977]"></span><span class="font-semibold uppercase">Entorno Desarrollo</span><span class="opacity-65">·</span><span class="opacity-85">${escHtml(dbLabel)}</span>`;
  document.body.prepend(bar);
}

// Inicializar suscripción a Firebase Auth + reglas públicas
mountDevEnvironmentBanner();
render();
subscribeAuth((user) => {
  if (_registering) return;
  hydrateSessionForUser(user);
});

import {
  ARG_TZ,
  MAX_WEEKLY_BLOCKS,
  MAX_BLOCKED_DATES,
  MAX_COUNTRIES,
  MAX_IMMEDIATE_WINDOWS,
  COUNTRY_CATALOG,
  getAllCountriesCatalog,
  filterCountriesCatalog,
  findCountryInCatalogByName,
  resolveCountryByTz,
  DAYS_NAME,
  meta,
  isValidIanaTz,
  normalizeCountriesList,
  findCountryDuplicate,
  addCountryToList,
  removeCountryFromList,
  escHtml,
  normalizeDni,
  isValidDni,
  isValidEmail,
  fullName,
  emptyRules,
  validateRulesForSave,
  tzOffset,
  toUtc,
  parts,
  fmtDate,
  fmtDayChip,
  nowTimeInTz,
  addDays,
  toM,
  toH,
  calendarDayDiff,
  formatDayOffsetBadge,
  getDowInTz,
  getCurrentWeekBounds,
  isInCurrentWeek,
  isFutureActive,
  visibleApptsList,
  hasOverlap,
  getFreeSlotsFor,
  buildSeriesOccurrencesFor,
  canStudentModifyAppointment,
  evaluateCancellationPlan,
  getCleanWhatsAppNumber,
  buildWhatsAppReminderTextFor,
  buildWhatsAppReminderUrlFor,
  buildGoogleCalendarUrlFor,
  filterStudentsList,
  computeAdminSummary,
  buildDailyAgendaSummaryText,
  hasWeeklyBlockOverlap,
  cloneRules,
  purgePastBlockedDates,
  mergeImmediateWindowsForRulesChange,
  evaluateAppointmentAgainstRules,
  findAffectedAppointmentsForRulesChange
} from './domain.js';

const APP_VERSION = '1.0';
const BUILD_ID_STORAGE_KEY = 'app_build_id_v1';
const BUILD_RELOAD_GUARD_KEY = 'app_reloaded_build_id_v1';
const BUILD_CHECK_INTERVAL_MS = 5 * 60 * 1000;
const APP_ENV = import.meta.env.VITE_APP_ENV || import.meta.env.MODE || 'production';
const IS_DEV_ENV = APP_ENV !== 'production';
const DEV_ADMIN_EMAIL = IS_DEV_ENV
  ? String(import.meta.env.VITE_DEV_ADMIN_EMAIL || '').trim().toLowerCase()
  : '';
const DEV_ADMIN_PASSWORD = IS_DEV_ENV
  ? String(import.meta.env.VITE_DEV_ADMIN_PASSWORD || '')
  : '';
const HAS_DEV_QUICK_ADMIN = Boolean(IS_DEV_ENV && DEV_ADMIN_EMAIL && DEV_ADMIN_PASSWORD);
const ADMIN_DNI = normalizeDni(import.meta.env.VITE_ADMIN_DNI || '');
const ADMIN_EMAIL = String(import.meta.env.VITE_ADMIN_EMAIL || '').trim().toLowerCase();

function resolveCurrentBuildId() {
  const fromEnv = String(import.meta.env.VITE_BUILD_ID || '').trim();
  if (fromEnv) return fromEnv;
  if (typeof __APP_BUILD_ID__ !== 'undefined' && __APP_BUILD_ID__) {
    return String(__APP_BUILD_ID__).trim();
  }
  try {
    const metaEl = document.querySelector?.('meta[name="app-build-id"]');
    const content = String(metaEl?.getAttribute?.('content') || '').trim();
    if (content && content !== '__APP_BUILD_ID__') return content;
  } catch {
    // Ignorar si el DOM no soporta querySelector
  }
  return 'dev';
}

const BUILD_ID = resolveCurrentBuildId();

function checkNavigatorOnline() {
  if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
    return navigator.onLine;
  }
  return true;
}

function createIdempotencyKey(prefix = 'bk') {
  let raw = '';
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      raw = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
    }
  } catch {
    // Fallback abajo
  }
  if (!raw) {
    raw = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  }
  return `${prefix}_${raw}`;
}

// Carga diferida del backend para que la página inicial pinte al instante
let _backend = null;
let _backendPromise = null;
function getBackend() {
  if (_backend) return Promise.resolve(_backend);
  if (!_backendPromise) {
    _backendPromise = import('./firebase.js').then((mod) => {
      _backend = mod;
      return mod;
    });
  }
  return _backendPromise;
}

function formatBackendError(err, fallback = 'Ocurrió un error de conexión. Intenta nuevamente.') {
  if (_backend?.formatFirebaseError) {
    return _backend.formatFirebaseError(err, fallback);
  }
  return fallback;
}

function isSyntheticDniEmail(email) {
  return typeof email === 'string' && email.endsWith('@alumnos.licflavia.app');
}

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
  info: `<svg class="w-3.5 h-3.5 stroke-current shrink-0" fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5"/><path d="M12 16v-4M12 8h.01"/></svg>`,
  search: `<svg class="w-3.5 h-3.5 stroke-current shrink-0" fill="none" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>`,
  copy: `<svg class="w-3.5 h-3.5 stroke-current shrink-0" fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
  navCalendar: `<svg class="w-5 h-5 stroke-current shrink-0" fill="none" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M16 2.5v4M8 2.5v4M3 10h18"/></svg>`,
  navAppointments: `<svg class="w-5 h-5 stroke-current shrink-0" fill="none" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7.5V12l3 2"/></svg>`,
  navUser: `<svg class="w-5 h-5 stroke-current shrink-0" fill="none" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><circle cx="12" cy="8.25" r="3.75"/><path d="M5 19.5a7 7 0 0 1 14 0"/></svg>`,
  navUsers: `<svg class="w-5 h-5 stroke-current shrink-0" fill="none" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><circle cx="9.5" cy="8.5" r="3.25"/><path d="M3.5 19.25a6 6 0 0 1 12 0"/><circle cx="17" cy="9.5" r="2.25"/><path d="M17 14.25a4.5 4.5 0 0 1 3.75 5"/></svg>`,
  navSliders: `<svg class="w-5 h-5 stroke-current shrink-0" fill="none" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h10M18 17h2"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="16" cy="17" r="2"/></svg>`,
  eye: `<svg class="w-4 h-4 stroke-current shrink-0" fill="none" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12Z"/><circle cx="12" cy="12" r="2.75"/></svg>`,
  eyeOff: `<svg class="w-4 h-4 stroke-current shrink-0" fill="none" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M10.7 5.6A10.6 10.6 0 0 1 12 5.5c6.5 0 10 6.5 10 6.5a18.2 18.2 0 0 1-3.1 4.1M6.6 6.7C3.8 8.6 2 12 2 12s3.5 6.5 10 6.5c1.8 0 3.4-.5 4.8-1.2"/><path d="M9.9 9.9a2.75 2.75 0 0 0 3.9 3.9"/><path d="M3 3l18 18"/></svg>`,
  sun: `<svg class="w-3.5 h-3.5 stroke-current shrink-0" fill="none" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2.5 12h2M19.5 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`,
  sunset: `<svg class="w-3.5 h-3.5 stroke-current shrink-0" fill="none" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M12 3v3M4.9 8.9l2.1 2.1M19.1 8.9l-2.1 2.1M3 16h18M6 20h12"/><path d="M8 16a4 4 0 0 1 8 0"/></svg>`,
  chevronRight: `<svg class="w-3.5 h-3.5 stroke-current shrink-0" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>`,
  chevronDown: `<svg class="w-3.5 h-3.5 stroke-current shrink-0" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>`,
  checkSm: `<svg class="w-3.5 h-3.5 stroke-current shrink-0" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>`,
  logOut: `<svg class="w-3.5 h-3.5 stroke-current shrink-0" fill="none" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>`,
  spinner: `<svg class="w-4 h-4 animate-spin shrink-0" fill="none" viewBox="0 0 24 24" aria-hidden="true"><circle class="opacity-25" cx="12" cy="12" r="9.5" stroke="currentColor" stroke-width="2.5"/><path class="opacity-90" fill="currentColor" d="M12 2.5a9.5 9.5 0 0 1 9.5 9.5h-2.5A7 7 0 0 0 12 5V2.5z"/></svg>`
};

function initialsOf(person) {
  const f = String(person?.firstName || '').trim();
  const l = String(person?.lastName || '').trim();
  const chars = `${f.charAt(0)}${l.charAt(0)}`.toUpperCase();
  return chars || 'C';
}

function formatBirthDateEs(iso) {
  const clean = String(iso || '').trim();
  const m = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return clean;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function relativeDayLabel(dateStr, tz) {
  const todayStr = parts(new Date(), tz).date;
  const diff = calendarDayDiff(todayStr, dateStr);
  if (diff === 0) return 'Hoy';
  if (diff === 1) return 'Mañana';
  if (diff > 1 && diff <= 7) return `En ${diff} días`;
  return '';
}

// --- Estado de la aplicación (datos estrictamente desde la base de datos, sin preestablecidos) ---
const UI_PREFS_KEY = 'flavia_ui_v1';

// Limpiar cualquier caché local heredada de reglas y sincronizar BUILD_ID sin borrar auth ni viewTz
function syncStoredBuildId() {
  try {
    localStorage.removeItem('flavia_rules_v1');
    const prevBuildId = localStorage.getItem(BUILD_ID_STORAGE_KEY);
    if (prevBuildId !== BUILD_ID) {
      localStorage.setItem(BUILD_ID_STORAGE_KEY, BUILD_ID);
    }
  } catch {
    // Ignorar si localStorage no está disponible
  }
  try {
    const ss = typeof sessionStorage !== 'undefined' ? sessionStorage : window?.sessionStorage;
    if (ss && ss.getItem(BUILD_RELOAD_GUARD_KEY) === BUILD_ID) {
      ss.removeItem(BUILD_RELOAD_GUARD_KEY);
    }
  } catch {
    // Ignorar si sessionStorage no está disponible
  }
}
syncStoredBuildId();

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
const initialTz = typeof uiPrefs.viewTz === 'string' && isValidIanaTz(uiPrefs.viewTz) ? uiPrefs.viewTz : '';

const state = {
  // Si no había sesión previa, mostramos la portada al instante sin pantalla de espera
  loading: Boolean(uiPrefs.lastRole),
  busy: false,
  session: null,
  authTab: uiPrefs.authTab || 'login',
  showAdminLogin: false,
  showAdminRecovery: false,
  showAdminPass: false,
  mobileAuthOpen: false,
  loginDni: '',
  adminEmail: '',
  adminRecoveryEmail: ADMIN_EMAIL,
  regDraft: null,
  studentTab: uiPrefs.studentTab || 'book',
  viewTz: initialTz,
  selectedDate: null,
  showAllDates: false,
  calendarMonth: null,
  bookingSlot: null,
  bookingIdempotencyKey: null,
  bookingMod: 'suelta',
  bookingNote: '',
  uncertainBooking: null,
  isOnline: checkNavigatorOnline(),
  pendingBuildUpdate: null,
  receipt: null,
  adminTab: uiPrefs.adminTab || 'agenda',
  adminDay: parts(new Date(), ARG_TZ).date,
  compareTz: uiPrefs.compareTz || '',
  patientSearch: '',
  rules: emptyRules(),
  rulesDraft: null,
  rulesLoadedFromDb: false,
  students: [],
  appts: [],
  busySlots: []
};

let _slotsCacheVersion = 0;
const _slotsMemo = new Map();
function invalidateSlotsCache() {
  _slotsCacheVersion += 1;
  _slotsMemo.clear();
}

function saveUiPrefs(lastRoleOverride) {
  try {
    const lastRole = lastRoleOverride !== undefined
      ? lastRoleOverride
      : (state.session?.role === 'student' || state.session?.role === 'admin' ? state.session.role : uiPrefs.lastRole || null);
    uiPrefs.lastRole = lastRole;
    localStorage.setItem(UI_PREFS_KEY, JSON.stringify({
      authTab: state.authTab,
      studentTab: state.studentTab,
      viewTz: state.viewTz,
      adminTab: state.adminTab,
      adminDay: state.adminDay,
      compareTz: state.compareTz,
      lastRole
    }));
  } catch {
    // Preferencias visuales opcionales
  }
  syncWhatsAppFloat();
}

const currentStudent = () => state.session?.role === 'student'
  ? state.students.find(s => s.id === state.session.id)
  : null;

function getEditableRules() {
  if (state.rulesLoadedFromDb) return state.rules;
  if (!state.rulesDraft) state.rulesDraft = emptyRules();
  return state.rulesDraft;
}

function getActiveCountries() {
  return normalizeCountriesList(state.rules?.countries, MAX_COUNTRIES);
}

function getAllCountries() {
  return getAllCountriesCatalog(getActiveCountries());
}

function countryMeta(tz) {
  return meta(tz, getActiveCountries());
}

// --- Selector buscable de países del mundo (todos los países, independiente de los configurados por admin) ---
const _countryPickerState = new Map();

function getCountryPickerEntry(id) {
  let entry = _countryPickerState.get(id);
  if (!entry) {
    entry = { open: false, activeIdx: -1, matches: [], blurTimer: null };
    _countryPickerState.set(id, entry);
  }
  return entry;
}

function syncCountryPickerControls(id, hasText) {
  const clearBtn = document.getElementById(`${id}-clear`);
  const toggleBtn = document.getElementById(`${id}-toggle`);
  if (clearBtn) {
    clearBtn.classList.toggle('hidden', !hasText);
    clearBtn.classList.toggle('flex', hasText);
  }
  if (toggleBtn) {
    toggleBtn.classList.toggle('hidden', hasText);
    toggleBtn.classList.toggle('flex', !hasText);
  }
}

function renderCountryPickerOptions(id, query, syncRegDraft = false) {
  const listbox = document.getElementById(`${id}-listbox`);
  const searchEl = document.getElementById(`${id}-search`);
  const hiddenEl = document.getElementById(id);
  if (!listbox) return;

  const entry = getCountryPickerEntry(id);
  const allCountries = getAllCountries();
  const selectedTz = String(hiddenEl?.value || '').trim();
  const matches = filterCountriesCatalog(query, allCountries);
  entry.matches = matches;
  entry.open = true;

  if (matches.length === 0) {
    entry.activeIdx = -1;
    listbox.innerHTML = '<div class="px-3.5 py-3 text-xs text-muted text-center">No se encontró ningún país</div>';
  } else {
    const cleanQuery = String(query || '').trim();
    const selIdx = selectedTz ? matches.findIndex(c => c.tz === selectedTz) : -1;
    entry.activeIdx = (!cleanQuery && selIdx >= 0) ? selIdx : 0;
    listbox.innerHTML = matches.map((c, idx) => {
      const isSelected = c.tz === selectedTz;
      const isActive = idx === entry.activeIdx;
      return `<button type="button" role="option" data-country-idx="${idx}" data-country-tz="${escHtml(c.tz)}" aria-selected="${isSelected ? 'true' : 'false'}"
        onmousedown="event.preventDefault(); selectCountryPicker('${escHtml(id)}', '${escHtml(c.tz)}', ${syncRegDraft ? 'true' : 'false'})"
        class="w-full text-left px-3.5 py-2 text-sm flex items-center justify-between gap-2 transition ${isActive ? 'bg-[#F5ECFB] text-[#5B2E87]' : 'text-[#2E1A47] hover:bg-[#FAF6FD]'} ${isSelected ? 'font-semibold' : 'font-normal'}">
        <span class="truncate">${escHtml(c.name)}</span>
        ${isSelected ? `<span class="text-[#6D3B9E] shrink-0">${ICON.checkSm}</span>` : ''}
      </button>`;
    }).join('');
  }

  listbox.hidden = false;
  listbox.classList.remove('hidden');
  if (searchEl) searchEl.setAttribute('aria-expanded', 'true');
  if (typeof listbox.scrollIntoView === 'function') {
    listbox.scrollIntoView({ block: 'nearest' });
  }
}

function updateCountryPickerHighlight(id) {
  const listbox = document.getElementById(`${id}-listbox`);
  if (!listbox || typeof listbox.querySelectorAll !== 'function') return;
  const entry = getCountryPickerEntry(id);
  const options = listbox.querySelectorAll('[role="option"]');
  options.forEach((btn, idx) => {
    const isActive = idx === entry.activeIdx;
    btn.classList.toggle('bg-[#F5ECFB]', isActive);
    btn.classList.toggle('text-[#5B2E87]', isActive);
    btn.classList.toggle('text-[#2E1A47]', !isActive);
    if (isActive && typeof btn.scrollIntoView === 'function') {
      btn.scrollIntoView({ block: 'nearest' });
    }
  });
}

function openCountryPicker(id, syncRegDraft = false) {
  const entry = getCountryPickerEntry(id);
  if (entry.blurTimer) {
    clearTimeout(entry.blurTimer);
    entry.blurTimer = null;
  }
  const searchEl = document.getElementById(`${id}-search`);
  const hiddenEl = document.getElementById(id);
  const rawSearch = String(searchEl?.value || '');
  const selectedTz = String(hiddenEl?.value || '').trim();
  const selectedCountry = selectedTz ? resolveCountryByTz(selectedTz, getAllCountries()) : null;
  // Si ya hay un país seleccionado y coincide con el texto visible, mostrar toda la lista para facilitar el cambio
  const query = (selectedCountry && rawSearch.trim() === selectedCountry.name) ? '' : rawSearch;
  renderCountryPickerOptions(id, query, syncRegDraft);
}

function toggleCountryPicker(id, syncRegDraft = false) {
  const entry = getCountryPickerEntry(id);
  if (entry.open) {
    closeCountryPicker(id, syncRegDraft);
    return;
  }
  const searchEl = document.getElementById(`${id}-search`);
  if (searchEl && typeof searchEl.focus === 'function') searchEl.focus();
  openCountryPicker(id, syncRegDraft);
}

function onCountryPickerInput(id, rawValue, syncRegDraft = false) {
  const entry = getCountryPickerEntry(id);
  if (entry.blurTimer) {
    clearTimeout(entry.blurTimer);
    entry.blurTimer = null;
  }
  const val = String(rawValue || '');
  syncCountryPickerControls(id, Boolean(val.trim()));
  const exact = findCountryInCatalogByName(val, getAllCountries());
  const hiddenEl = document.getElementById(id);
  if (hiddenEl) hiddenEl.value = exact ? exact.tz : '';
  if (syncRegDraft) {
    state.regDraft = { ...(state.regDraft || {}), residenceTz: exact ? exact.tz : '' };
  }
  renderCountryPickerOptions(id, val, syncRegDraft);
}

function selectCountryPicker(id, tz, syncRegDraft = false) {
  const entry = getCountryPickerEntry(id);
  if (entry.blurTimer) {
    clearTimeout(entry.blurTimer);
    entry.blurTimer = null;
  }
  const allCountries = getAllCountries();
  const found = resolveCountryByTz(tz, allCountries) || (isValidIanaTz(tz) ? { name: countryMeta(tz).name, tz } : null);
  if (!found) return;
  const hiddenEl = document.getElementById(id);
  const searchEl = document.getElementById(`${id}-search`);
  if (hiddenEl) hiddenEl.value = found.tz;
  if (searchEl) searchEl.value = found.name;
  syncCountryPickerControls(id, true);
  if (syncRegDraft) {
    state.regDraft = { ...(state.regDraft || {}), residenceTz: found.tz };
  }
  closeCountryPicker(id, syncRegDraft, { skipAutoResolve: true });
}

function clearCountryPicker(id, syncRegDraft = false) {
  const entry = getCountryPickerEntry(id);
  if (entry.blurTimer) {
    clearTimeout(entry.blurTimer);
    entry.blurTimer = null;
  }
  const hiddenEl = document.getElementById(id);
  const searchEl = document.getElementById(`${id}-search`);
  if (hiddenEl) hiddenEl.value = '';
  if (searchEl) {
    searchEl.value = '';
    if (typeof searchEl.focus === 'function') searchEl.focus();
  }
  syncCountryPickerControls(id, false);
  if (syncRegDraft) {
    state.regDraft = { ...(state.regDraft || {}), residenceTz: '' };
  }
  renderCountryPickerOptions(id, '', syncRegDraft);
}

function onCountryPickerKeydown(e, id, syncRegDraft = false) {
  const key = e?.key;
  if (!key) return;
  const entry = getCountryPickerEntry(id);
  if (key === 'ArrowDown') {
    e.preventDefault();
    if (!entry.open) {
      openCountryPicker(id, syncRegDraft);
      return;
    }
    if (entry.matches.length > 0) {
      entry.activeIdx = (entry.activeIdx + 1) % entry.matches.length;
      updateCountryPickerHighlight(id);
    }
  } else if (key === 'ArrowUp') {
    e.preventDefault();
    if (!entry.open) {
      openCountryPicker(id, syncRegDraft);
      return;
    }
    if (entry.matches.length > 0) {
      entry.activeIdx = (entry.activeIdx - 1 + entry.matches.length) % entry.matches.length;
      updateCountryPickerHighlight(id);
    }
  } else if (key === 'Enter') {
    if (entry.open && entry.matches.length > 0) {
      e.preventDefault();
      const target = entry.matches[entry.activeIdx >= 0 ? entry.activeIdx : 0];
      if (target) selectCountryPicker(id, target.tz, syncRegDraft);
    }
  } else if (key === 'Escape') {
    if (entry.open) {
      e.preventDefault();
      closeCountryPicker(id, syncRegDraft);
    }
  }
}

function closeCountryPicker(id, syncRegDraft = false, { skipAutoResolve = false } = {}) {
  const entry = getCountryPickerEntry(id);
  if (entry.blurTimer) {
    clearTimeout(entry.blurTimer);
    entry.blurTimer = null;
  }
  entry.open = false;
  const listbox = document.getElementById(`${id}-listbox`);
  const searchEl = document.getElementById(`${id}-search`);
  const hiddenEl = document.getElementById(id);
  if (listbox) {
    listbox.hidden = true;
    listbox.classList.add('hidden');
  }
  if (searchEl) searchEl.setAttribute('aria-expanded', 'false');

  if (!skipAutoResolve && hiddenEl && searchEl && !String(hiddenEl.value || '').trim()) {
    const exact = findCountryInCatalogByName(searchEl.value, getAllCountries());
    if (exact) {
      hiddenEl.value = exact.tz;
      searchEl.value = exact.name;
      syncCountryPickerControls(id, true);
      if (syncRegDraft) {
        state.regDraft = { ...(state.regDraft || {}), residenceTz: exact.tz };
      }
    }
  }
}

function closeCountryPickerDeferred(id, syncRegDraft = false) {
  const entry = getCountryPickerEntry(id);
  if (entry.blurTimer) clearTimeout(entry.blurTimer);
  entry.blurTimer = setTimeout(() => {
    entry.blurTimer = null;
    closeCountryPicker(id, syncRegDraft);
  }, 120);
}

function readCountryPickerValue(id) {
  const hiddenEl = document.getElementById(id);
  const direct = String(hiddenEl?.value || '').trim();
  if (direct) return direct;
  const searchEl = document.getElementById(`${id}-search`);
  const typed = String(searchEl?.value || '').trim();
  if (!typed) return '';
  const exact = findCountryInCatalogByName(typed, getAllCountries());
  if (exact) {
    if (hiddenEl) hiddenEl.value = exact.tz;
    if (searchEl) searchEl.value = exact.name;
    return exact.tz;
  }
  return '';
}

function renderCountrySearchPickerHTML({
  id,
  selectedTz = '',
  placeholder = 'Buscar país... (ej. Argentina, España)',
  inputClass = 'field w-full min-h-[44px] pl-9 pr-10 py-2.5 rounded-xl text-sm',
  syncRegDraft = false
}) {
  const allCountries = getAllCountries();
  const resolved = selectedTz
    ? (resolveCountryByTz(selectedTz, allCountries) || (isValidIanaTz(selectedTz) ? { name: countryMeta(selectedTz).name, tz: selectedTz } : null))
    : null;
  const valueTz = resolved ? resolved.tz : '';
  const labelName = resolved ? resolved.name : '';
  const syncFlag = syncRegDraft ? 'true' : 'false';

  return `
    <div id="${escHtml(id)}-picker" class="relative">
      <input id="${escHtml(id)}" type="hidden" value="${escHtml(valueTz)}" />
      <div class="relative">
        <span class="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted">${ICON.search}</span>
        <input id="${escHtml(id)}-search" type="text" role="combobox" autocomplete="off" required
          aria-autocomplete="list" aria-expanded="false" aria-controls="${escHtml(id)}-listbox"
          value="${escHtml(labelName)}"
          placeholder="${escHtml(placeholder)}"
          onfocus="openCountryPicker('${escHtml(id)}', ${syncFlag})"
          oninput="onCountryPickerInput('${escHtml(id)}', this.value, ${syncFlag})"
          onkeydown="onCountryPickerKeydown(event, '${escHtml(id)}', ${syncFlag})"
          onblur="closeCountryPickerDeferred('${escHtml(id)}', ${syncFlag})"
          class="${inputClass}" />
        <button id="${escHtml(id)}-clear" type="button"
          onmousedown="event.preventDefault(); clearCountryPicker('${escHtml(id)}', ${syncFlag})"
          aria-label="Limpiar búsqueda de país"
          class="${labelName ? 'flex' : 'hidden'} absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg items-center justify-center text-muted hover:text-[#5B2E87] hover:bg-[#F7F1FC] transition">${ICON.x}</button>
        <button id="${escHtml(id)}-toggle" type="button"
          onmousedown="event.preventDefault(); toggleCountryPicker('${escHtml(id)}', ${syncFlag})"
          aria-label="Mostrar lista de países"
          class="${labelName ? 'hidden' : 'flex'} absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg items-center justify-center text-muted hover:text-[#5B2E87] hover:bg-[#F7F1FC] transition">${ICON.chevronDown}</button>
      </div>
      <div id="${escHtml(id)}-listbox" role="listbox" aria-label="Países disponibles" hidden
        class="hidden absolute left-0 right-0 top-full mt-1.5 z-40 bg-white border border-[#DECBE9] rounded-xl shadow-[0_14px_32px_-12px_rgba(46,26,71,0.24)] max-h-56 overflow-y-auto overscroll-contain thin-scroll py-1">
      </div>
    </div>`;
}

function renderCountryOptionsHTML(selectedTz, { excludeArg = false, includePlaceholder = false } = {}) {
  const list = getActiveCountries().filter(c => !excludeArg || c.tz !== ARG_TZ);
  if (list.length === 0 && !selectedTz) {
    return `<option value="">${_rulesServerChecked ? 'Sin países configurados' : 'Cargando países...'}</option>`;
  }
  const hasSelected = Boolean(selectedTz && list.some(c => c.tz === selectedTz));
  const placeholder = includePlaceholder && !selectedTz
    ? '<option value="" disabled selected>Selecciona un país...</option>'
    : '';
  const extra = (!hasSelected && selectedTz && (!excludeArg || selectedTz !== ARG_TZ))
    ? (() => {
      const fromCatalog = COUNTRY_CATALOG.find(c => c.tz === selectedTz);
      const label = fromCatalog ? fromCatalog.name : countryMeta(selectedTz).name;
      return `<option value="${escHtml(selectedTz)}" selected>${escHtml(label)}</option>`;
    })()
    : '';
  return placeholder + list
    .map(c => `<option value="${escHtml(c.tz)}" ${c.tz === selectedTz ? 'selected' : ''}>${escHtml(c.name)}</option>`)
    .join('') + extra;
}

// --- WhatsApp y Recordatorios ---
function getWhatsAppNumber() {
  return getCleanWhatsAppNumber(state.rules);
}
function shouldHideWhatsAppFloat() {
  return !getWhatsAppNumber() || state.session?.role === 'admin' || (state.loading && uiPrefs.lastRole === 'admin');
}
function syncWhatsAppFloat() {
  const el = document.getElementById('wa-float-btn');
  if (!el) return;
  const waNumber = getWhatsAppNumber();
  const hide = shouldHideWhatsAppFloat();
  el.hidden = hide;
  el.classList.toggle('hidden', hide);
  el.classList.toggle('flex', !hide);
  el.setAttribute('aria-hidden', hide ? 'true' : 'false');
  if (hide || !waNumber) {
    el.href = '#';
    return;
  }
  const msg = encodeURIComponent('Hola Flavia, quisiera más información sobre las sesiones online.');
  el.href = `https://wa.me/${waNumber}?text=${msg}`;
}
function requireOnlineForAction(actionLabel = 'confirmar esta acción') {
  state.isOnline = checkNavigatorOnline();
  if (!state.isOnline) {
    toast(`Sin conexión a internet. No se puede ${actionLabel} sin red.`, 'error');
    render({ silent: true });
    return false;
  }
  return true;
}

function ensureBookingIdempotencyKey() {
  if (!state.bookingIdempotencyKey) {
    state.bookingIdempotencyKey = createIdempotencyKey('bk');
  }
  return state.bookingIdempotencyKey;
}

const WEEKLY_TIME_START_RE = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const WEEKLY_TIME_END_RE = /^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$/;
const _weeklyBlockDrafts = new Map();

function hasDirtyWeeklyBlockDrafts() {
  return _weeklyBlockDrafts.size > 0;
}

function clearWeeklyBlockDrafts() {
  _weeklyBlockDrafts.clear();
}

function clearWeeklyBlockDraftsForDay(day) {
  const prefix = `${day}:`;
  for (const key of [..._weeklyBlockDrafts.keys()]) {
    if (key.startsWith(prefix)) _weeklyBlockDrafts.delete(key);
  }
}

function hasActiveHold() {
  return Boolean(
    state.busy ||
    _savingAdminAgendar ||
    _registering ||
    state.bookingSlot ||
    state.uncertainBooking ||
    hasDirtyWeeklyBlockDrafts() ||
    _activeModal.type === 'cambiarTurno' ||
    _activeModal.type === 'cancelFlow' ||
    _activeModal.type === 'adminAgendar'
  );
}

function shouldDeferBuildReload() {
  return hasActiveHold() || Boolean(state.receipt);
}

function extractBuildIdFromHtml(html) {
  if (typeof html !== 'string') return '';
  const m =
    html.match(/<meta\s+[^>]*name=["']app-build-id["'][^>]*content=["']([^"']+)["']/i) ||
    html.match(/<meta\s+[^>]*content=["']([^"']+)["'][^>]*name=["']app-build-id["']/i);
  const val = String(m?.[1] || '').trim();
  return val && val !== '__APP_BUILD_ID__' ? val : '';
}

async function fetchRemoteBuildId() {
  const fetchFn = typeof fetch === 'function' ? fetch : window?.fetch;
  if (typeof fetchFn !== 'function' || !checkNavigatorOnline()) return null;
  const ts = Date.now();
  const reqInit = {
    cache: 'no-store',
    headers: { 'Cache-Control': 'no-cache' }
  };

  try {
    const res = await fetchFn(`/version.json?b=${ts}`, reqInit);
    if (res && res.ok) {
      const text = await res.text();
      try {
        const parsed = JSON.parse(text);
        const id = String(parsed?.buildId || '').trim();
        if (id && id !== '__APP_BUILD_ID__') return id;
      } catch {
        const fromHtml = extractBuildIdFromHtml(text);
        if (fromHtml) return fromHtml;
      }
    }
  } catch {
    // Reintentar contra index.html abajo
  }

  try {
    const res = await fetchFn(`/index.html?b=${ts}`, reqInit);
    if (res && res.ok) {
      const html = await res.text();
      const fromHtml = extractBuildIdFromHtml(html);
      if (fromHtml) return fromHtml;
    }
  } catch {
    // Sin conexión o entorno local sin servidor HTTP
  }

  return null;
}

function performSafeReloadForBuild(nextBuildId) {
  if (!nextBuildId || nextBuildId === BUILD_ID) {
    state.pendingBuildUpdate = null;
    return { action: 'current', buildId: BUILD_ID };
  }

  if (shouldDeferBuildReload()) {
    const alreadyPending = state.pendingBuildUpdate === nextBuildId;
    state.pendingBuildUpdate = nextBuildId;
    if (!alreadyPending) {
      toast('Nueva versión disponible. Se actualizará automáticamente al finalizar tu reserva.', 'info');
      render({ silent: true });
    }
    return { action: 'deferred', buildId: nextBuildId };
  }

  const ss = typeof sessionStorage !== 'undefined' ? sessionStorage : window?.sessionStorage;
  try {
    if (ss && ss.getItem(BUILD_RELOAD_GUARD_KEY) === nextBuildId) {
      state.pendingBuildUpdate = nextBuildId;
      return { action: 'skipped_loop', buildId: nextBuildId };
    }
  } catch {
    // Ignorar si sessionStorage falla
  }

  // Preservar preferencias de UI (incluyendo viewTz) sin tocar credenciales de sesión (auth)
  saveUiPrefs();
  try {
    localStorage.setItem(BUILD_ID_STORAGE_KEY, nextBuildId);
  } catch {
    // Ignorar
  }
  try {
    ss?.setItem(BUILD_RELOAD_GUARD_KEY, nextBuildId);
  } catch {
    // Ignorar
  }

  state.pendingBuildUpdate = null;
  if (typeof window?.location?.reload === 'function') {
    window.location.reload();
  } else if (typeof window?.location?.replace === 'function' && window.location.href) {
    window.location.replace(window.location.href);
  }
  return { action: 'reloaded', buildId: nextBuildId };
}

let _buildCheckInFlight = null;
async function checkForBuildUpdate() {
  state.isOnline = checkNavigatorOnline();
  if (!state.isOnline) return { action: 'offline', buildId: BUILD_ID };
  if (_buildCheckInFlight) return _buildCheckInFlight;
  _buildCheckInFlight = (async () => {
    try {
      const remoteBuildId = await fetchRemoteBuildId();
      if (!remoteBuildId || remoteBuildId === BUILD_ID) {
        state.pendingBuildUpdate = null;
        return { action: 'current', buildId: BUILD_ID };
      }
      return performSafeReloadForBuild(remoteBuildId);
    } finally {
      _buildCheckInFlight = null;
    }
  })();
  return _buildCheckInFlight;
}

function applyPendingBuildUpdateIfSafe() {
  if (!state.pendingBuildUpdate) return { action: 'none', buildId: BUILD_ID };
  if (shouldDeferBuildReload()) return { action: 'deferred', buildId: state.pendingBuildUpdate };
  return performSafeReloadForBuild(state.pendingBuildUpdate);
}

async function persistCandidateRules(candidateRules, successMsg, rerender = true) {
  if (state.busy) return false;
  if (!requireOnlineForAction('guardar la configuración')) return false;
  const now = new Date();
  const normalized = cloneRules(candidateRules);
  const todayArg = parts(now, ARG_TZ).date;
  normalized.blocked = purgePastBlockedDates(normalized.blocked, todayArg, MAX_BLOCKED_DATES);
  normalized.countries = normalizeCountriesList(normalized.countries, MAX_COUNTRIES);
  const prevRulesForDiff = state.rulesLoadedFromDb ? state.rules : emptyRules();
  normalized.immediateWindows = mergeImmediateWindowsForRulesChange({
    prevRules: prevRulesForDiff,
    nextRules: normalized,
    now,
    maxCount: MAX_IMMEDIATE_WINDOWS
  });

  const validation = validateRulesForSave(normalized);
  if (!validation.ok) {
    toast(validation.error, 'error');
    if (rerender) render({ silent: true });
    return false;
  }

  state.busy = true;
  try {
    const fb = await getBackend();
    const saved = await fb.saveClinicRules(normalized);
    // Solo actualizamos y confirmamos cuando el guardado fue confirmado por la base de datos
    state.rules = saved || normalized;
    state.rulesLoadedFromDb = true;
    state.rulesDraft = null;
    clearWeeklyBlockDrafts();
    _rulesServerChecked = true;
    if (!state.viewTz && state.rules.countries.length > 0) {
      state.viewTz = state.rules.countries.some(c => c.tz === detectedTz)
        ? detectedTz
        : state.rules.countries[0].tz;
    }
    invalidateSlotsCache();
    syncWhatsAppFloat();
    if (rerender) render({ silent: true });
    if (successMsg) toast(successMsg, 'success');
    return true;
  } catch (err) {
    toast(formatBackendError(err, 'No se pudieron guardar los cambios. Intenta nuevamente.'), 'error');
    render({ silent: true });
    return false;
  } finally {
    state.busy = false;
  }
}
async function saveWhatsAppNumber(val) {
  const clean = String(val || '').replace(/\D/g, '');
  if (clean.length < 8 || clean.length > 15) {
    toast('Ingresa un número de WhatsApp válido con código de país (8 a 15 dígitos)', 'error');
    render();
    return;
  }
  if (!state.rulesLoadedFromDb) {
    const draft = cloneRules(getEditableRules());
    draft.whatsappNumber = clean;
    state.rulesDraft = draft;
    render({ silent: true });
    toast('Número cargado en el borrador. Guarda la configuración para confirmar.', 'info');
    return;
  }
  const candidate = cloneRules(state.rules);
  candidate.whatsappNumber = clean;
  await persistCandidateRules(candidate, `Número de WhatsApp guardado y confirmado (+${clean})`);
}
function getSeriesActiveCount(a) {
  if (!a || a.modality !== 'fija' || !a.seriesId) return 1;
  const startMs = new Date(a.start).getTime();
  const count = state.appts.filter(x => x.seriesId === a.seriesId && x.status !== 'Cancelado' && new Date(x.start).getTime() >= startMs).length;
  return Math.max(count, 1);
}
function buildWhatsAppReminderText(appt) {
  const st = state.students.find(s => s.id === appt.studentId) || currentStudent();
  return buildWhatsAppReminderTextFor({ appt, student: st, fallbackTz: state.viewTz });
}
function buildWhatsAppReminderUrl(apptId) {
  const a = state.appts.find(x => x.id === apptId) || (state.receipt?.id === apptId ? state.receipt : null);
  if (!a) return '#';
  const st = state.students.find(s => s.id === a.studentId) || currentStudent();
  return buildWhatsAppReminderUrlFor({ appt: a, student: st, rules: state.rules, fallbackTz: state.viewTz });
}
function buildGoogleCalendarUrl(apptId) {
  const a = state.appts.find(x => x.id === apptId) || (state.receipt?.id === apptId ? state.receipt : null);
  if (!a) return '#';
  return buildGoogleCalendarUrlFor({ appt: a, fallbackTz: state.viewTz });
}
function prepareWhatsAppWindow() {
  try {
    const win = window.open('', '_blank');
    if (!win) return null;
    try {
      win.document.title = 'Abriendo WhatsApp · Flavia Intorre';
      if (win.document?.body) {
        win.document.body.innerHTML =
          '<div style="font-family:system-ui,-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#FAF7FC;color:#2E1A47;text-align:center;padding:24px;">' +
          '<div style="max-width:340px;">' +
          '<p style="font-size:16px;font-weight:600;margin:0 0 8px;">Confirmando tu turno...</p>' +
          '<p style="font-size:13px;line-height:1.5;color:#6E5A82;margin:0;">En un instante se abrirá WhatsApp con tu recordatorio listo para enviar a Flavia Intorre.</p>' +
          '</div></div>';
      }
    } catch {
      // Si el navegador restringe escribir en about:blank, igual se redirigirá luego
    }
    return win;
  } catch {
    return null;
  }
}
function closePreparedWhatsAppWindow(win) {
  if (!win) return;
  try {
    if (!win.closed) win.close();
  } catch {
    // Ignorar si el navegador impide cerrar la pestaña
  }
}
function openWhatsAppReminderAuto(a, preOpenedWindow = null) {
  if (!a) {
    closePreparedWhatsAppWindow(preOpenedWindow);
    return false;
  }
  const waUrl = buildWhatsAppReminderUrl(a.id);
  if (!waUrl || waUrl === '#') {
    closePreparedWhatsAppWindow(preOpenedWindow);
    return false;
  }

  let opened = false;
  if (preOpenedWindow && !preOpenedWindow.closed) {
    try {
      try { preOpenedWindow.opener = null; } catch { /* ignorar */ }
      preOpenedWindow.location.replace(waUrl);
      opened = true;
    } catch {
      closePreparedWhatsAppWindow(preOpenedWindow);
    }
  }

  if (!opened) {
    try {
      const fallbackWin = window.open(waUrl, '_blank');
      if (fallbackWin) {
        try { fallbackWin.opener = null; } catch { /* ignorar */ }
        opened = true;
      }
    } catch {
      opened = false;
    }
  }

  if (opened) {
    const seriesCount = getSeriesActiveCount(a);
    toast(
      a.modality === 'fija' && seriesCount > 1
        ? `Serie fija confirmada (${seriesCount} encuentros) · Abriendo WhatsApp`
        : 'Turno confirmado · Abriendo WhatsApp para avisar a Flavia',
      'success'
    );
    return true;
  }

  // Fallback si el navegador bloqueó la ventana emergente automática
  openWhatsAppReminderModal(a, { blockedAutoOpen: true });
  return false;
}
function openWhatsAppReminderModal(a, { blockedAutoOpen = false } = {}) {
  if (!a) return;
  const waUrl = buildWhatsAppReminderUrl(a.id);
  const waText = buildWhatsAppReminderText(a);
  const seriesCount = getSeriesActiveCount(a);
  const subtitle = a.modality === 'fija' && seriesCount > 1
    ? (blockedAutoOpen
      ? `Tu serie fija (${seriesCount} encuentros · ${a.recurrence}) quedó confirmada. Tu navegador bloqueó la apertura automática de WhatsApp; toca el botón para enviar el aviso a Flavia Intorre.`
      : `Tu serie fija (${seriesCount} encuentros · ${a.recurrence}) quedó confirmada. Envía este aviso por WhatsApp a Flavia Intorre.`)
    : (blockedAutoOpen
      ? 'Tu turno quedó confirmado. Tu navegador bloqueó la apertura automática de WhatsApp; toca el botón para enviar el aviso a Flavia Intorre.'
      : 'Tu turno quedó confirmado. Envía este aviso por WhatsApp a Flavia Intorre.');

  openModal(`
    <div class="p-6">
      <div class="flex justify-between items-start gap-3">
        <div class="min-w-0">
          <div class="text-[11px] font-medium uppercase tracking-[0.08em] text-[#1E8E4A]">Recordatorio por WhatsApp</div>
          <h3 class="serif text-2xl text-[#2E1A47] mt-0.5 leading-snug">Enviar aviso a Flavia</h3>
        </div>
        <button type="button" onclick="closeModal()" aria-label="Cerrar" class="shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-muted hover:text-[#5B2E87] hover:bg-[#F7F1FC] transition">${ICON.x}</button>
      </div>
      <p class="text-xs text-secondary mt-2 leading-relaxed">${escHtml(subtitle)}</p>

      <div class="mt-4 p-4 rounded-2xl bg-[#F4FBF6] border border-[#CBEBD6] text-left">
        <div class="text-[11px] font-medium uppercase tracking-[0.06em] text-[#1E8E4A]">Mensaje listo para enviar</div>
        <p class="text-xs text-[#2E1A47] mt-1.5 leading-relaxed">${escHtml(waText)}</p>
      </div>

      <div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 mt-6">
        <button type="button" onclick="closeModal()" class="btn-ghost w-full sm:w-auto min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-medium">Ahora no</button>
        <a href="${escHtml(waUrl)}" target="_blank" rel="noopener noreferrer" onclick="closeModal(); toast('Abriendo WhatsApp con tu recordatorio para Flavia')"
           class="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-xl bg-[#25D366] hover:bg-[#1EBE5D] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 shadow-[0_8px_20px_-8px_rgba(37,211,102,0.65)] transition">
          ${ICON.whatsapp}
          <span>Enviar por WhatsApp a Flavia</span>
        </a>
      </div>
    </div>`, { type: 'whatsapp', id: a.id });
}
function getRemindersPanelHTML(a) {
  const waUrl = buildWhatsAppReminderUrl(a.id);
  const calUrl = buildGoogleCalendarUrl(a.id);
  const hasWa = Boolean(waUrl && waUrl !== '#');
  return `
    <div class="mt-5 flex flex-col gap-2.5">
      ${hasWa ? `
      <a href="${escHtml(waUrl)}" target="_blank" rel="noopener noreferrer" onclick="toast('Abriendo WhatsApp con tu recordatorio para Flavia')"
         class="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-white hover:bg-[#F4FBF6] border border-[#CBEBD6] hover:border-[#9AD9B0] text-xs font-medium text-[#2E1A47] hover:text-[#1D7A41] transition active:scale-[0.99]">
        <span class="inline-flex items-center gap-2"><span class="text-[#25D366]">${ICON.whatsapp}</span><span>Enviar recordatorio por WhatsApp a Flavia</span></span>
        <span class="text-muted">${ICON.arrowRight}</span>
      </a>` : ''}
      <a href="${escHtml(calUrl)}" target="_blank" rel="noopener noreferrer" onclick="toast('Abriendo Google Calendar con fecha y hora')"
         class="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-white hover:bg-[#FAF6FD] border border-[#E5D7EF] hover:border-[#C3A6DF] text-xs font-medium text-[#2E1A47] hover:text-[#5B2E87] transition active:scale-[0.99]">
        <span class="inline-flex items-center gap-2"><span class="text-[#7D4EB0]">${ICON.calendar}</span><span>Guardar en Google Calendar</span></span>
        <span class="text-muted">${ICON.arrowRight}</span>
      </a>
    </div>`;
}

const toast = (m, type = 'success') => {
  const e = document.getElementById('toast');
  const dot = document.getElementById('toast-dot');
  document.getElementById('toast-msg').textContent = m;
  e.hidden = false;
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
  window._t = setTimeout(() => { e.hidden = true; e.classList.add('hidden'); e.classList.remove('flex'); }, type === 'error' ? 4800 : 3600);
};

let _confirmCb = null;
function confirmAction({ title, message, confirmLabel = 'Confirmar', cancelLabel = 'Cancelar', danger = false, onConfirm }) {
  _confirmCb = onConfirm;
  openModal(`
    <div class="p-6">
      <div class="flex justify-between items-start gap-3">
        <div class="min-w-0">
          ${danger ? '<div class="text-[11px] font-medium uppercase tracking-[0.08em] text-[#B84747] mb-0.5">Confirmación</div>' : ''}
          <h3 class="serif text-2xl text-[#2E1A47] leading-snug">${escHtml(title)}</h3>
        </div>
        <button type="button" onclick="closeModal()" aria-label="Cerrar" class="shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-muted hover:text-[#5B2E87] hover:bg-[#F7F1FC] transition">${ICON.x}</button>
      </div>
      <p class="text-xs text-secondary mt-2.5 leading-relaxed">${escHtml(message)}</p>
      <div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 mt-6">
        <button type="button" onclick="closeModal()" class="btn-ghost w-full sm:w-auto min-h-[42px] px-4 py-2 rounded-xl text-xs font-medium">${escHtml(cancelLabel)}</button>
        <button type="button" onclick="runConfirmedAction()" class="${danger ? 'bg-[#B84747] hover:bg-[#9E3939] text-white' : 'btn-primary'} w-full sm:w-auto min-h-[42px] px-5 py-2 rounded-xl text-xs font-medium transition">${escHtml(confirmLabel)}</button>
      </div>
    </div>`, { type: 'confirm' });
}
async function runConfirmedAction() {
  const cb = _confirmCb;
  _confirmCb = null;
  closeModal();
  if (!cb) return;
  try {
    await cb();
  } catch (err) {
    toast(formatBackendError(err, 'No se pudo completar la acción. Intenta nuevamente.'), 'error');
  }
}
let _activeModal = { type: null, id: null };
const openModal = (h, modalMeta = null) => {
  const handle = '<div class="sm:hidden flex justify-center pt-2.5 pb-1 sticky top-0 bg-white z-10"><span class="w-9 h-1 rounded-full bg-[#DFCEEB]"></span></div>';
  const m = document.getElementById('modal');
  const box = document.getElementById('modal-box');
  const wasOpen = !m.classList.contains('hidden');
  const nextMeta = modalMeta || { type: 'generic', id: null };
  const isSameModal = wasOpen && _activeModal.type === nextMeta.type && _activeModal.id === nextMeta.id;
  const prevScroll = isSameModal ? box.scrollTop : 0;

  _activeModal = { type: nextMeta.type || 'generic', id: nextMeta.id ?? null };
  box.classList.toggle('animate-modal', !wasOpen);
  box.innerHTML = handle + h;
  if (isSameModal && prevScroll > 0) box.scrollTop = prevScroll;

  m.hidden = false;
  m.classList.remove('hidden'); m.classList.add('flex');
  document.body.style.overflow = 'hidden';
};
const closeModal = () => {
  const prevType = _activeModal.type;
  _activeModal = { type: null, id: null };
  const m = document.getElementById('modal');
  m.hidden = true;
  m.classList.add('hidden');
  m.classList.remove('flex');
  document.body.style.overflow = '';
  if (_pendingRulesImpact) {
    _pendingRulesImpact = null;
    render({ silent: true });
  }
  if (prevType && state.pendingBuildUpdate) {
    applyPendingBuildUpdateIfSafe();
  }
};
document.getElementById('modal').onclick = e => { if (e.target.id === 'modal') closeModal(); };
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (state.mobileAuthOpen) closeMobileAuthPanel();
    closeModal();
  }
});

function getFreeSlots(targetTz, excludeId = null, checkMinHours = true) {
  const minuteBucket = Math.floor(Date.now() / 60000);
  const key = `${_slotsCacheVersion}|${minuteBucket}|${targetTz}|${excludeId || ''}|${checkMinHours ? 1 : 0}`;
  const cached = _slotsMemo.get(key);
  if (cached) return cached;
  const result = getFreeSlotsFor({
    rules: state.rules,
    busySlots: state.busySlots,
    targetTz,
    excludeId,
    checkMinHours
  });
  if (_slotsMemo.size > 24) _slotsMemo.clear();
  _slotsMemo.set(key, result);
  return result;
}

// --- Carga y sincronización en tiempo real (priorizando siempre el servidor de la BD) ---
let _unsubRules = null;
let _unsubWorkspace = null;
let _sessionEpoch = 0;
let _hydratingUid = null;
let _rulesServerChecked = false;
let _adminRawStudents = [];
let _adminNotesMap = new Map();
let _savingAdminAgendar = false;
let _liveRenderQueued = false;
let _liveRenderReasons = new Set();
let _deferredLiveRender = false;
let _deferredReasons = new Set();

function upsertLocalAppointments(items) {
  const byId = new Map(state.appts.map(a => [a.id, a]));
  for (const item of items) {
    if (item?.id) byId.set(item.id, item);
  }
  state.appts = visibleApptsList([...byId.values()]).sort((a, b) =>
    a.start < b.start ? -1 : a.start > b.start ? 1 : 0
  );
}

function upsertLocalBusySlots(items) {
  const byId = new Map(state.busySlots.map(s => [s.id, s]));
  for (const item of items) {
    if (!item?.id) continue;
    if (item.status === 'Cancelado') byId.delete(item.id);
    else byId.set(item.id, item);
  }
  state.busySlots = [...byId.values()];
}

function rebuildAdminStudents() {
  state.students = _adminRawStudents
    .map(s => ({ ...s, notes: _adminNotesMap.get(s.id) || '' }))
    .sort((a, b) =>
      `${a.lastName || ''} ${a.firstName || ''}`.localeCompare(`${b.lastName || ''} ${b.firstName || ''}`, 'es')
    );
}

function stopWorkspaceListeners() {
  if (_unsubWorkspace) {
    try { _unsubWorkspace(); } catch { /* ignorar */ }
    _unsubWorkspace = null;
  }
  _adminRawStudents = [];
  _adminNotesMap = new Map();
  clearWeeklyBlockDrafts();
}

function refreshOpenModalFromLiveState(reasons) {
  if (!_activeModal.type) return;

  if (_activeModal.type === 'cambiarTurno' && rDraft.id) {
    const a = state.appts.find(x => x.id === rDraft.id);
    if (!a || a.status === 'Cancelado') {
      closeModal();
      toast('Este turno fue cancelado.', 'info');
      return;
    }
    if (rDraft.by === 'student' && !ensureStudentCanModifyAppointment(a, 'cambiar')) {
      closeModal();
      return;
    }
    if (reasons.has('busySlots') || reasons.has('appointments') || reasons.has('rules') || reasons.has('visibility')) {
      renderCambiarTurno();
    }
    return;
  }

  if (_activeModal.type === 'cancelFlow' && cancelCtx.id) {
    const a = state.appts.find(x => x.id === cancelCtx.id);
    if (!a || a.status === 'Cancelado') {
      closeModal();
      toast('Este turno ya fue cancelado.', 'info');
      return;
    }
    if (cancelCtx.by === 'student' && !ensureStudentCanModifyAppointment(a, 'cancelar')) {
      closeModal();
    }
    return;
  }

  if (_activeModal.type === 'adminAgendar' && admAg.sUtc && !_savingAdminAgendar) {
    if (hasOverlap(admAg.sUtc, admAg.eUtc, null, state.busySlots)) {
      closeModal();
      toast('Ese horario acaba de ser reservado.', 'info');
      return;
    }
    if (reasons.has('students') || reasons.has('appointments') || reasons.has('rules')) {
      const modalBox = document.getElementById('modal-box');
      const activeEl = document.activeElement;
      const editingModal = modalBox && activeEl && modalBox.contains(activeEl) &&
        (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'SELECT');
      if (!editingModal && state.students.some(s => s.id === admAg.studentId)) {
        const noteVal = document.getElementById('ag-note')?.value || '';
        renderAdminAgendar();
        const noteInput = document.getElementById('ag-note');
        if (noteInput && noteVal) noteInput.value = noteVal;
      }
    }
    return;
  }

  if (_activeModal.type === 'ficha' && _activeModal.id) {
    if (reasons.has('students') || reasons.has('notes') || reasons.has('appointments')) {
      const modalBox = document.getElementById('modal-box');
      const activeEl = document.activeElement;
      const editingModal = modalBox && activeEl && modalBox.contains(activeEl) &&
        (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'SELECT');
      if (!editingModal) {
        if (state.students.some(s => s.id === _activeModal.id)) {
          openFicha(_activeModal.id);
        } else {
          closeModal();
        }
      }
    }
  }
}

function patchAdminPatientsInPlace() {
  const grid = document.getElementById('admin-patients-grid');
  if (!grid) return false;
  const filtered = filterStudentsList(state.students, {
    query: state.patientSearch,
    countries: getActiveCountries()
  });
  grid.innerHTML = renderAdminPatientsCardsHTML(filtered);
  const countEl = document.getElementById('admin-patients-count');
  if (countEl) countEl.textContent = `${filtered.length} de ${state.students.length}`;
  const clearBtn = document.getElementById('admin-patients-clear');
  if (clearBtn) {
    const hasQ = Boolean(String(state.patientSearch || '').trim());
    clearBtn.classList.toggle('hidden', !hasQ);
    clearBtn.classList.toggle('flex', hasQ);
  }

  const summary = computeAdminSummary({ students: state.students, appts: state.appts });
  const todayEl = document.getElementById('admin-summary-today');
  const weekEl = document.getElementById('admin-summary-week');
  const nextEl = document.getElementById('admin-summary-next');
  const nextStEl = document.getElementById('admin-summary-next-student');
  if (todayEl) todayEl.textContent = String(summary.todayCount);
  if (weekEl) weekEl.textContent = String(summary.weekCount);
  if (nextEl) {
    nextEl.textContent = summary.nextAppt
      ? `${fmtDate(parts(summary.nextAppt.start, ARG_TZ).date, ARG_TZ)} · ${parts(summary.nextAppt.start, ARG_TZ).time}`
      : 'Sin pendientes';
  }
  if (nextStEl) {
    nextStEl.textContent = summary.nextStudent ? fullName(summary.nextStudent) : 'Agenda libre';
  }
  return true;
}

function flushLiveRender() {
  _liveRenderQueued = false;
  const reasons = new Set(_liveRenderReasons);
  _liveRenderReasons.clear();

  if (state.loading) return;

  const appEl = document.getElementById('app');
  const activeEl = document.activeElement;
  const editingInApp = Boolean(
    appEl &&
    activeEl &&
    appEl.contains(activeEl) &&
    (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'SELECT')
  );

  const editingWeeklyDraft = Boolean(
    state.session?.role === 'admin' &&
    state.adminTab === 'settings' &&
    hasDirtyWeeklyBlockDrafts()
  );

  if (editingInApp || editingWeeklyDraft) {
    if (activeEl?.id === 'admin-patients-search' && patchAdminPatientsInPlace()) {
      refreshOpenModalFromLiveState(reasons);
      return;
    }
    if (activeEl?.id === 'f-note') {
      state.bookingNote = activeEl.value;
      const selStart = activeEl.selectionStart;
      const selEnd = activeEl.selectionEnd;
      render({ silent: true });
      const nextNoteEl = document.getElementById('f-note');
      if (nextNoteEl) {
        nextNoteEl.focus();
        if (typeof selStart === 'number' && typeof selEnd === 'number') {
          try { nextNoteEl.setSelectionRange(selStart, selEnd); } catch { /* ignorar */ }
        }
      }
      refreshOpenModalFromLiveState(reasons);
      return;
    }
    _deferredLiveRender = true;
    reasons.forEach(r => _deferredReasons.add(r));
    refreshOpenModalFromLiveState(reasons);
    return;
  }

  _deferredLiveRender = false;
  _deferredReasons.clear();
  render({ silent: true });
  refreshOpenModalFromLiveState(reasons);
}

function scheduleLiveRender(reason = 'update') {
  _liveRenderReasons.add(reason);
  if (_liveRenderQueued) return;
  _liveRenderQueued = true;
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(flushLiveRender);
  } else {
    setTimeout(flushLiveRender, 16);
  }
}

function applyRemoteRules(remote, metaInfo = {}) {
  // Priorizar exclusivamente datos confirmados por la base de datos (ignorar caché local y escrituras pendientes)
  if (metaInfo.fromCache || metaInfo.hasPendingWrites) {
    return false;
  }
  const prevSerialized = JSON.stringify(state.rules);
  const prevLoaded = state.rulesLoadedFromDb;
  const prevChecked = _rulesServerChecked;
  _rulesServerChecked = true;
  if (remote) {
    state.rules = remote;
    state.rulesLoadedFromDb = true;
    state.rulesDraft = null;
    if (!state.viewTz && Array.isArray(remote.countries) && remote.countries.length > 0) {
      state.viewTz = remote.countries.some(c => c.tz === detectedTz)
        ? detectedTz
        : remote.countries[0].tz;
    }
  } else {
    state.rules = emptyRules();
    state.rulesLoadedFromDb = false;
  }
  const changed =
    JSON.stringify(state.rules) !== prevSerialized ||
    state.rulesLoadedFromDb !== prevLoaded ||
    _rulesServerChecked !== prevChecked;
  if (changed) invalidateSlotsCache();
  syncWhatsAppFloat();
  return changed;
}

function ensureRulesSubscription(fb) {
  if (_unsubRules) return;
  _unsubRules = fb.subscribeClinicRules(
    (remote, metaInfo) => {
      const changed = applyRemoteRules(remote, metaInfo);
      if (changed) {
        scheduleLiveRender('rules');
      }
    },
    () => {
      // Si el listener falla temporalmente, no inventar datos preestablecidos
    }
  );
}

let _rulesSyncInFlight = null;
async function syncRulesFromDb(force = true) {
  if (_rulesSyncInFlight && !force) return _rulesSyncInFlight;
  _rulesSyncInFlight = (async () => {
    try {
      const fb = await getBackend();
      const remote = await fb.loadClinicRules(force);
      return applyRemoteRules(remote, { fromCache: false, hasPendingWrites: false });
    } catch {
      return false;
    } finally {
      _rulesSyncInFlight = null;
    }
  })();
  return _rulesSyncInFlight;
}

function startStudentWorkspaceListeners(fb, uid, user, epoch, { onReady, initialStudent = null } = {}) {
  stopWorkspaceListeners();
  let readyProfile = Boolean(initialStudent);
  let readyAppts = false;
  let readySlots = false;
  let completed = false;
  let initialTzApplied = Boolean(initialStudent);

  const finishInitial = () => {
    if (completed || epoch !== _sessionEpoch) return;
    completed = true;
    onReady?.();
  };

  const maybeFinishInitial = () => {
    if (readyProfile && readyAppts && readySlots) {
      finishInitial();
    }
  };

  if (initialStudent) {
    state.session = { role: 'student', id: initialStudent.id, uid, email: user?.email || initialStudent.email || '' };
    state.students = [initialStudent];
    state.viewTz = initialStudent.residenceTz || state.viewTz;
    saveUiPrefs('student');
  }

  _unsubWorkspace = fb.subscribeStudentWorkspace(uid, {
    onProfile: (student, metaInfo) => {
      if (epoch !== _sessionEpoch) return;
      if (metaInfo?.fromCache || metaInfo?.hasPendingWrites) return;
      if (student) {
        const prevStudent = state.students.find(s => s.id === student.id);
        const prevResidenceTz = prevStudent?.residenceTz;
        state.session = { role: 'student', id: student.id, uid, email: user?.email || student.email || '' };
        state.students = [student];
        if (!initialTzApplied || (prevResidenceTz && state.viewTz === prevResidenceTz && student.residenceTz !== prevResidenceTz)) {
          state.viewTz = student.residenceTz || state.viewTz;
          initialTzApplied = true;
        }
        saveUiPrefs('student');
        readyProfile = true;
        if (completed) scheduleLiveRender('student-profile');
        else maybeFinishInitial();
      } else {
        state.session = { role: 'orphan', uid, email: user?.email || '' };
        state.students = [];
        state.appts = [];
        state.busySlots = [];
        invalidateSlotsCache();
        saveUiPrefs(null);
        stopWorkspaceListeners();
        finishInitial();
      }
    },
    onAppointments: (appts, metaInfo) => {
      if (epoch !== _sessionEpoch) return;
      if (metaInfo?.fromCache || metaInfo?.hasPendingWrites) return;
      state.appts = visibleApptsList(appts);
      if (state.receipt) {
        const latest = appts.find(x => x.id === state.receipt.id);
        if (latest && latest.status === 'Cancelado') {
          state.receipt = null;
          toast('Este turno fue cancelado.', 'info');
        } else if (latest) {
          state.receipt = latest;
        }
      }
      readyAppts = true;
      if (completed) scheduleLiveRender('appointments');
      else maybeFinishInitial();
    },
    onBusySlots: (slots, metaInfo) => {
      if (epoch !== _sessionEpoch) return;
      if (metaInfo?.fromCache || metaInfo?.hasPendingWrites) return;
      state.busySlots = slots;
      invalidateSlotsCache();
      if (
        state.bookingSlot &&
        !state.busy &&
        hasOverlap(state.bookingSlot.start, state.bookingSlot.end, null, state.busySlots)
      ) {
        state.bookingSlot = null;
        toast('Ese horario acaba de ocuparse. Por favor elige otro disponible.', 'info');
      }
      readySlots = true;
      if (completed) scheduleLiveRender('busySlots');
      else maybeFinishInitial();
    },
    onError: (err, source) => {
      if (epoch !== _sessionEpoch) return;
      if (!completed) {
        toast(formatBackendError(err, 'No se pudieron cargar los datos. Intenta nuevamente.'), 'error');
        if (source === 'appointments') {
          readyAppts = true;
          maybeFinishInitial();
          return;
        }
        if (source === 'busySlots') {
          readySlots = true;
          maybeFinishInitial();
          return;
        }
        finishInitial();
      }
    }
  });
}

function startAdminWorkspaceListeners(fb, uid, user, epoch, { onReady } = {}) {
  stopWorkspaceListeners();
  state.session = { role: 'admin', uid, email: user?.email || '' };
  saveUiPrefs('admin');

  let readyStudents = false;
  let readyNotes = false;
  let readyAppts = false;
  let completed = false;

  const finishInitial = () => {
    if (completed || epoch !== _sessionEpoch) return;
    completed = true;
    onReady?.();
  };

  const maybeFinishInitial = () => {
    if (readyStudents && readyNotes && readyAppts) {
      finishInitial();
    }
  };

  _unsubWorkspace = fb.subscribeAdminWorkspace({
    onStudents: (students, metaInfo) => {
      if (epoch !== _sessionEpoch) return;
      if (metaInfo?.fromCache || metaInfo?.hasPendingWrites) return;
      _adminRawStudents = students;
      rebuildAdminStudents();
      readyStudents = true;
      if (completed) scheduleLiveRender('students');
      else maybeFinishInitial();
    },
    onStudentNotes: (notesMap, metaInfo) => {
      if (epoch !== _sessionEpoch) return;
      if (metaInfo?.fromCache || metaInfo?.hasPendingWrites) return;
      _adminNotesMap = notesMap;
      rebuildAdminStudents();
      readyNotes = true;
      if (completed) scheduleLiveRender('notes');
      else maybeFinishInitial();
    },
    onAppointments: (appts, busySlots, metaInfo) => {
      if (epoch !== _sessionEpoch) return;
      if (metaInfo?.fromCache || metaInfo?.hasPendingWrites) return;
      state.appts = visibleApptsList(appts);
      state.busySlots = busySlots;
      invalidateSlotsCache();
      readyAppts = true;
      if (completed) scheduleLiveRender('appointments');
      else maybeFinishInitial();
    },
    onError: (err, source) => {
      if (epoch !== _sessionEpoch) return;
      if (!completed) {
        toast(formatBackendError(err, 'No se pudieron cargar los datos. Intenta nuevamente.'), 'error');
        if (source === 'appointments') {
          readyAppts = true;
          maybeFinishInitial();
          return;
        }
        if (source === 'busySlots') {
          readySlots = true;
          maybeFinishInitial();
          return;
        }
        finishInitial();
      }
    }
  });
}

async function hydrateSessionForUser(user) {
  const epoch = ++_sessionEpoch;
  stopWorkspaceListeners();

  if (!user) {
    _hydratingUid = null;
    const wasShowingLanding = !state.loading && !state.session;
    state.session = null;
    state.mobileAuthOpen = false;
    state.students = [];
    state.appts = [];
    state.busySlots = [];
    state.viewTz = '';
    state.selectedDate = null;
    state.showAllDates = false;
    state.calendarMonth = null;
    state.bookingSlot = null;
    state.bookingIdempotencyKey = null;
    state.bookingMod = 'suelta';
    state.bookingNote = '';
    state.uncertainBooking = null;
    state.receipt = null;
    state.loading = false;
    invalidateSlotsCache();
    saveUiPrefs(null);

    if (!wasShowingLanding) {
      render();
    }
    return;
  }

  _hydratingUid = user.uid;
  state.loading = true;
  render();

  try {
    const fb = await getBackend();
    if (epoch !== _sessionEpoch) return;
    ensureRulesSubscription(fb);

    const isDevQuickAdmin = fb.isDevQuickAdminUser(user);
    const isAdmin = isDevQuickAdmin ? true : await fb.checkIsAdmin(user.uid);
    if (epoch !== _sessionEpoch) return;

    const rulesReadyPromise = _rulesServerChecked ? Promise.resolve() : syncRulesFromDb(true);
    const workspaceReadyPromise = new Promise((resolve) => {
      let resolved = false;
      const done = () => {
        if (resolved) return;
        resolved = true;
        clearTimeout(safetyTimer);
        resolve();
      };
      const safetyTimer = setTimeout(done, 8000);

      if (isAdmin) {
        startAdminWorkspaceListeners(fb, user.uid, user, epoch, { onReady: done });
      } else {
        startStudentWorkspaceListeners(fb, user.uid, user, epoch, { onReady: done });
      }
    });

    await Promise.all([rulesReadyPromise, workspaceReadyPromise]);

    // Fallback directo al servidor si el listener inicial venció antes de entregar el perfil
    if (epoch === _sessionEpoch && !isAdmin && !state.session) {
      try {
        const direct = await fb.loadStudentWorkspace(user.uid);
        if (epoch === _sessionEpoch && !state.session) {
          if (direct.student) {
            state.session = { role: 'student', id: direct.student.id, uid: user.uid, email: user?.email || direct.student.email || '' };
            state.students = [direct.student];
            state.viewTz = direct.student.residenceTz || state.viewTz;
            state.appts = visibleApptsList(direct.appts);
            state.busySlots = direct.busySlots;
            invalidateSlotsCache();
            saveUiPrefs('student');
          } else {
            state.session = { role: 'orphan', uid: user.uid, email: user?.email || '' };
            state.students = [];
            state.appts = [];
            state.busySlots = [];
            invalidateSlotsCache();
            saveUiPrefs(null);
            stopWorkspaceListeners();
          }
        }
      } catch {
        // Mantener el flujo sin bloquear la interfaz
      }
    }
  } catch (err) {
    toast(formatBackendError(err, 'No se pudieron cargar los datos. Intenta nuevamente.'), 'error');
  } finally {
    if (epoch === _sessionEpoch) {
      _hydratingUid = null;
      state.loading = false;
      render();
    }
  }
}

async function refreshWorkspace() {
  if (!state.session) return;
  try {
    const fb = await getBackend();
    ensureRulesSubscription(fb);
    if (state.session.role === 'admin') {
      const [, data] = await Promise.all([syncRulesFromDb(true), fb.loadAdminWorkspace()]);
      _adminRawStudents = data.students.map(({ notes, ...rest }) => rest);
      _adminNotesMap = new Map(data.students.map(s => [s.id, s.notes || '']));
      rebuildAdminStudents();
      state.appts = visibleApptsList(data.appts);
      state.busySlots = data.busySlots;
      if (!_unsubWorkspace) {
        startAdminWorkspaceListeners(fb, state.session.uid, { email: state.session.email }, _sessionEpoch);
      }
    } else if (state.session.role === 'student') {
      const [, data] = await Promise.all([syncRulesFromDb(true), fb.loadStudentWorkspace(state.session.uid)]);
      if (data.student) state.students = [data.student];
      state.appts = visibleApptsList(data.appts);
      state.busySlots = data.busySlots;
      if (!_unsubWorkspace) {
        startStudentWorkspaceListeners(
          fb,
          state.session.uid,
          { email: state.session.email },
          _sessionEpoch,
          { initialStudent: data.student || currentStudent() }
        );
      }
    }
    invalidateSlotsCache();
    render({ silent: true });
    toast('Agenda actualizada', 'info');
  } catch (err) {
    toast(formatBackendError(err, 'No se pudo actualizar la agenda.'), 'error');
  }
}

// --- Autenticación (Consultantes por DNI sin contraseña + Admin con correo/contraseña) ---
let _registering = false;

async function handleLogin(e) {
  e.preventDefault();
  if (state.busy) return;
  if (!requireOnlineForAction('iniciar sesión')) return;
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
    const fb = await getBackend();
    const epochBefore = _sessionEpoch;
    const user = await fb.signInStudentByDni(dni);
    state.loginDni = '';
    state.mobileAuthOpen = false;
    if (user && _sessionEpoch === epochBefore && (!state.session || state.session.uid !== user.uid)) {
      await hydrateSessionForUser(user);
    }
    toast('Sesión iniciada correctamente', 'success');
  } catch (err) {
    toast(formatBackendError(err, 'No se pudo ingresar con ese DNI. Intenta nuevamente.'), 'error');
  } finally {
    state.busy = false;
    render();
  }
}

async function handleAdminLogin(e) {
  e.preventDefault();
  if (state.busy) return;
  if (!requireOnlineForAction('iniciar sesión')) return;
  let usedDni = false;
  try {
    const rawIdentifier = document.getElementById('adm-email').value.trim();
    const password = document.getElementById('adm-pass').value;
    state.adminEmail = rawIdentifier;

    let resolvedEmail = '';
    if (rawIdentifier.includes('@')) {
      const candidateEmail = rawIdentifier.toLowerCase();
      if (!isValidEmail(candidateEmail)) {
        toast('Ingresa un correo electrónico válido', 'error');
        return;
      }
      resolvedEmail = candidateEmail;
    } else if (ADMIN_DNI && ADMIN_EMAIL) {
      usedDni = true;
      const cleanDni = normalizeDni(rawIdentifier);
      if (cleanDni.length < 6 || cleanDni.length > 15) {
        toast('Ingresa un DNI o correo electrónico válido', 'error');
        return;
      }
      if (cleanDni !== ADMIN_DNI) {
        toast('DNI o contraseña incorrectos.', 'error');
        return;
      }
      resolvedEmail = ADMIN_EMAIL;
    } else {
      toast('Ingresa un correo electrónico válido', 'error');
      return;
    }

    if (!password || password.length < 6) {
      toast('Ingresa tu contraseña (mínimo 6 caracteres)', 'error');
      return;
    }
    state.busy = true;
    render();
    const fb = await getBackend();
    const epochBefore = _sessionEpoch;
    const user = await fb.signInAccount(resolvedEmail, password);
    state.showAdminLogin = false;
    state.showAdminRecovery = false;
    state.mobileAuthOpen = false;
    state.adminEmail = '';
    if (user && _sessionEpoch === epochBefore && (!state.session || state.session.uid !== user.uid)) {
      await hydrateSessionForUser(user);
    }
    toast('Sesión iniciada correctamente', 'success');
  } catch (err) {
    const authInvalid =
      err?.code === 'auth/invalid-credential' ||
      err?.code === 'auth/wrong-password' ||
      err?.code === 'auth/user-not-found';
    if (usedDni && authInvalid) {
      toast('DNI o contraseña incorrectos.', 'error');
    } else {
      toast(formatBackendError(err, 'Error al iniciar sesión. Intenta nuevamente.'), 'error');
    }
  } finally {
    state.busy = false;
    render();
  }
}

async function handleDevQuickAdminLogin() {
  if (!HAS_DEV_QUICK_ADMIN) {
    toggleAdminLogin(true);
    return;
  }
  if (state.busy) return;
  try {
    state.busy = true;
    render();
    const fb = await getBackend();
    const epochBefore = _sessionEpoch;
    const user = await fb.signInDevAdmin();
    state.showAdminLogin = false;
    state.mobileAuthOpen = false;
    if (user && _sessionEpoch === epochBefore && (!state.session || state.session.uid !== user.uid)) {
      await hydrateSessionForUser(user);
    }
    toast('Ingresaste a administración (DEV)', 'success');
  } catch (err) {
    toast(formatBackendError(err, 'No se pudo ingresar a administración.'), 'error');
  } finally {
    state.busy = false;
    render();
  }
}

async function handleForgotPassword(e) {
  if (e?.preventDefault) e.preventDefault();
  if (state.busy) return;
  const recoveryEl = document.getElementById('adm-recovery-email');
  const loginEmailEl = document.getElementById('adm-email');
  const targetEl = recoveryEl || loginEmailEl;
  const email = (targetEl?.value || '').trim().toLowerCase();
  if (!isValidEmail(email)) {
    toast('Escribe primero tu correo electrónico para recibir el enlace de recuperación', 'info');
    if (targetEl?.focus) targetEl.focus();
    return;
  }
  state.adminRecoveryEmail = email;
  state.busy = true;
  render({ silent: true });
  try {
    const fb = await getBackend();
    await fb.resetAccountPassword(email);
    state.showAdminRecovery = false;
    toast(`Enviamos un enlace para restablecer la contraseña a ${email}`, 'success');
  } catch (err) {
    toast(formatBackendError(err, 'No se pudo enviar el correo de recuperación.'), 'error');
  } finally {
    state.busy = false;
    render({ silent: true });
  }
}

async function handleRegister(e) {
  e.preventDefault();
  if (state.busy) return;
  if (!requireOnlineForAction('crear tu usuario')) return;
  try {
    const rawDni = document.getElementById('reg-dni').value.trim();
    const dni = normalizeDni(rawDni);
    const firstName = document.getElementById('reg-name').value.trim();
    const lastName = document.getElementById('reg-last').value.trim();
    const email = document.getElementById('reg-email').value.trim().toLowerCase();
    const birthDate = document.getElementById('reg-birth').value;
    const residenceTz = readCountryPickerValue('reg-tz');

    state.regDraft = { firstName, lastName, dni: rawDni, birthDate, email, residenceTz };

    if (!firstName || !lastName) { toast('Completa tu nombre y apellido', 'error'); return; }
    if (dni.length < 6 || dni.length > 15) { toast('Ingresa un DNI válido (6 a 15 dígitos, sin puntos)', 'error'); return; }
    if (!isValidEmail(email)) { toast('Ingresa un correo electrónico válido', 'error'); return; }
    if (!birthDate) { toast('Selecciona tu fecha de nacimiento', 'error'); return; }
    if (!residenceTz || !isValidIanaTz(residenceTz)) { toast('Selecciona el país donde resides', 'error'); return; }

    state.busy = true;
    _registering = true;
    render();

    const fb = await getBackend();
    ensureRulesSubscription(fb);
    const newSt = await fb.registerStudentAccount({
      email,
      dni,
      firstName,
      lastName,
      birthDate,
      residenceTz
    });

    const epoch = ++_sessionEpoch;
    state.session = { role: 'student', id: newSt.uid, uid: newSt.uid, email };
    state.students = [newSt];
    state.appts = [];
    state.busySlots = [];
    state.studentTab = 'book';
    state.viewTz = residenceTz;
    state.selectedDate = null;
    state.bookingSlot = null;
    state.bookingIdempotencyKey = null;
    state.bookingMod = 'suelta';
    state.bookingNote = '';
    state.uncertainBooking = null;
    state.receipt = null;
    state.regDraft = null;
    state.loginDni = '';
    state.mobileAuthOpen = false;
    invalidateSlotsCache();
    saveUiPrefs('student');

    await new Promise((resolve) => {
      let resolved = false;
      const done = () => {
        if (resolved) return;
        resolved = true;
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(done, 5000);
      startStudentWorkspaceListeners(fb, newSt.uid, { email }, epoch, {
        initialStudent: newSt,
        onReady: done
      });
    });

    toast(`Sesión creada correctamente. Horarios en ${countryMeta(residenceTz).short}.`, 'success');
  } catch (err) {
    toast(formatBackendError(err, 'No se pudo crear la sesión. Intenta nuevamente.'), 'error');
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
      state.showAdminRecovery = false;
      state.loginDni = '';
      state.adminEmail = '';
      state.adminRecoveryEmail = ADMIN_EMAIL;
      saveUiPrefs(null);
      const fb = await getBackend();
      await fb.signOutAccount();
      toast('Sesión cerrada correctamente', 'info');
    }
  });
}

// --- Generador de series fijas ---
function buildSeriesOccurrences(startUtc, modality, count, slotSource = state.busySlots, targetTz = ARG_TZ) {
  return buildSeriesOccurrencesFor({
    rules: state.rules,
    startUtc,
    modality,
    count,
    slotSource,
    targetTz
  });
}

// --- Acciones Consultante ---
function changeAgendaCountry(tz) {
  state.viewTz = tz;
  state.selectedDate = null;
  state.calendarMonth = null;
  state.bookingSlot = null;
  state.bookingIdempotencyKey = null;
  state.uncertainBooking = null;
  saveUiPrefs();
  render();
  toast(`Horarios adaptados a ${countryMeta(tz).name}`, 'info');
}
function selectBookingMod(mod) {
  const noteEl = document.getElementById('f-note');
  if (noteEl) state.bookingNote = noteEl.value;
  if (state.bookingMod !== mod) {
    state.bookingIdempotencyKey = createIdempotencyKey('bk');
    state.uncertainBooking = null;
  }
  state.bookingMod = mod;
  render();
}
async function saveStudentProfile(e) {
  e.preventDefault();
  if (state.busy) return;
  if (!requireOnlineForAction('guardar los cambios del perfil')) return;
  const st = currentStudent();
  if (!st) { toast('No se pudo cargar tu perfil. Vuelve a iniciar sesión.', 'error'); return; }
  const email = document.getElementById('prof-email').value.trim().toLowerCase();
  const residenceTz = readCountryPickerValue('prof-tz');
  if (!isValidEmail(email)) { toast('Ingresa un correo electrónico válido', 'error'); return; }
  if (!residenceTz || !isValidIanaTz(residenceTz)) { toast('Selecciona un país de residencia válido', 'error'); return; }

  state.busy = true;
  render({ silent: true });

  try {
    const fb = await getBackend();
    await fb.updateStudentProfileDoc(st.id, { email, residenceTz });
    // Confirmar actualización solo tras el guardado exitoso en la base de datos
    st.email = email;
    st.residenceTz = residenceTz;
    state.viewTz = residenceTz;
    state.selectedDate = null;
    saveUiPrefs();
    toast(`Cambios guardados y confirmados. Residencia: ${countryMeta(st.residenceTz).short}`, 'success');
  } catch (err) {
    toast(formatBackendError(err, 'No se pudieron guardar los cambios del perfil'), 'error');
  } finally {
    state.busy = false;
    render({ silent: true });
  }
}

async function reconcileUncertainBooking() {
  const pending = state.uncertainBooking;
  if (!pending || state.busy) return { status: 'noop' };
  if (!requireOnlineForAction('verificar el estado del turno')) {
    return { status: 'offline' };
  }
  state.busy = true;
  render({ silent: true });
  try {
    const fb = await getBackend();
    const verified = await fb.verifyAppointmentsOnServer(pending.apptIds);
    if (verified.confirmed.length > 0) {
      upsertLocalAppointments(verified.confirmed);
      upsertLocalBusySlots(
        verified.confirmed.map(a => ({ id: a.id, start: a.start, end: a.end, status: 'Confirmado', ownerUid: a.studentId }))
      );
      invalidateSlotsCache();
      const st = state.students.find(s => s.id === pending.studentId) || currentStudent();
      if (st) st.processStatus = 'Activo';
      if (state.session?.role === 'student') {
        state.receipt = verified.confirmed[0];
      }
      state.bookingSlot = null;
      state.bookingIdempotencyKey = null;
      state.bookingMod = 'suelta';
      state.bookingNote = '';
      state.uncertainBooking = null;
      toast(
        verified.confirmed.length > 1
          ? `Verificamos con el servidor: tu serie fija (${verified.confirmed.length} encuentros) quedó confirmada.`
          : 'Verificamos con el servidor: tu turno quedó confirmado.',
        'success'
      );
      return { status: 'confirmed', appts: verified.confirmed };
    }
    state.uncertainBooking = null;
    toast('Verificamos con el servidor: la reserva no se había guardado. Ya podés confirmar nuevamente.', 'info');
    return { status: 'not_found', appts: [] };
  } catch (err) {
    toast(formatBackendError(err, 'Todavía no pudimos verificar el estado con el servidor. Intenta nuevamente.'), 'error');
    return { status: 'uncertain' };
  } finally {
    state.busy = false;
    render({ silent: true });
  }
}

async function confirmStudentBooking(e) {
  e.preventDefault();
  if (state.busy) return;
  if (!requireOnlineForAction('confirmar el turno')) return;
  let confirmedAppt = null;
  let waWindow = null;
  let attemptedAppts = [];
  let attemptedMod = 'suelta';
  let attemptedKey = null;
  let fb = null;
  let st = null;
  try {
    st = currentStudent();
    if (!st || !state.bookingSlot || !state.rulesLoadedFromDb) {
      toast('No se pudo procesar la reserva. Selecciona el horario nuevamente.', 'error');
      state.bookingSlot = null;
      state.bookingIdempotencyKey = null;
      render({ silent: true });
      return;
    }
    if (hasOverlap(state.bookingSlot.start, state.bookingSlot.end, null, state.busySlots)) {
      toast('Este horario ya fue ocupado. Por favor elige otro.', 'error');
      state.bookingSlot = null;
      state.bookingIdempotencyKey = null;
      render({ silent: true });
      return;
    }
    const modSel = state.rules.allowStudentFixed ? (state.bookingMod || 'suelta') : 'suelta';
    attemptedMod = modSel;
    if (modSel !== 'suelta') {
      const localValid = buildSeriesOccurrences(
        state.bookingSlot.start,
        modSel,
        state.rules.defaultFixedCount,
        state.busySlots
      ).filter(o => !o.conflict && !o.blocked);
      if (localValid.length === 0) {
        toast('No hay disponibilidad para generar la serie fija', 'error');
        return;
      }
    }
    const note = document.getElementById('f-note').value.trim();
    attemptedKey = ensureBookingIdempotencyKey();

    // Pre-abrir pestaña dentro del gesto de usuario solo si hay WhatsApp configurado en la BD
    waWindow = getWhatsAppNumber() ? prepareWhatsAppWindow() : null;

    state.busy = true;
    state.uncertainBooking = null;
    render({ silent: true });

    fb = await getBackend();
    // Verificación fresca de disponibilidad en el servidor (online-only) para evitar doble reserva concurrente
    const freshSlots = await fb.fetchActiveBusySlots();
    state.busySlots = freshSlots;
    invalidateSlotsCache();

    if (hasOverlap(state.bookingSlot.start, state.bookingSlot.end, null, freshSlots)) {
      toast('Este horario ya fue ocupado. Por favor elige otro.', 'error');
      state.bookingSlot = null;
      state.bookingIdempotencyKey = null;
      return;
    }

    const bookingTz = state.viewTz || st.residenceTz || ARG_TZ;
    if (modSel === 'suelta') {
      const appt = {
        id: `t_${attemptedKey}_${st.id.slice(0, 6)}`,
        studentId: st.id,
        start: state.bookingSlot.start,
        end: state.bookingSlot.end,
        tz: bookingTz,
        status: 'Confirmado',
        modality: 'suelta',
        recurrence: null,
        seriesId: null,
        isLastSession: false,
        note
      };
      attemptedAppts = [appt];
      await fb.createAppointmentsBatch([appt], st.id, 'Activo', { idempotencyKey: attemptedKey });
      upsertLocalAppointments([appt]);
      upsertLocalBusySlots([{ id: appt.id, start: appt.start, end: appt.end, status: 'Confirmado', ownerUid: st.id }]);
      invalidateSlotsCache();
      st.processStatus = 'Activo';
      state.receipt = appt;
      confirmedAppt = appt;
      state.bookingSlot = null;
      state.bookingIdempotencyKey = null;
      state.bookingMod = 'suelta';
      state.bookingNote = '';
      state.uncertainBooking = null;
      toast('Turno guardado y confirmado correctamente', 'success');
    } else {
      const occs = buildSeriesOccurrences(state.bookingSlot.start, modSel, state.rules.defaultFixedCount, freshSlots);
      const valid = occs.filter(o => !o.conflict && !o.blocked);
      if (valid.length === 0) {
        toast('No hay disponibilidad para generar la serie fija', 'error');
        return;
      }
      const serId = `ser_${attemptedKey}_${st.id.slice(0, 6)}`.slice(0, 64);
      const created = valid.map((o, idx) => ({
        id: `t_${attemptedKey}_${idx}_${st.id.slice(0, 6)}`,
        studentId: st.id,
        start: o.start,
        end: o.end,
        tz: bookingTz,
        status: 'Confirmado',
        modality: 'fija',
        recurrence: modSel,
        seriesId: serId,
        isLastSession: false,
        note
      }));
      attemptedAppts = created;
      await fb.createAppointmentsBatch(created, st.id, 'Activo', { idempotencyKey: attemptedKey });
      upsertLocalAppointments(created);
      upsertLocalBusySlots(
        created.map(a => ({ id: a.id, start: a.start, end: a.end, status: 'Confirmado', ownerUid: st.id }))
      );
      invalidateSlotsCache();
      st.processStatus = 'Activo';
      state.receipt = created[0];
      confirmedAppt = created[0];
      state.bookingSlot = null;
      state.bookingIdempotencyKey = null;
      state.bookingMod = 'suelta';
      state.bookingNote = '';
      state.uncertainBooking = null;
      toast(`Serie fija guardada y confirmada (${created.length} encuentros)`, 'success');
    }
  } catch (err) {
    // Si la escritura quedó en estado incierto (timeout / corte de red), re-consultar directamente al servidor
    if (attemptedAppts.length > 0 && fb?.verifyAppointmentsOnServer && fb?.isUncertainNetworkError?.(err)) {
      const apptIds = attemptedAppts.map(a => a.id);
      try {
        const verified = await fb.verifyAppointmentsOnServer(apptIds);
        if (verified.confirmed.length > 0) {
          upsertLocalAppointments(verified.confirmed);
          upsertLocalBusySlots(
            verified.confirmed.map(a => ({ id: a.id, start: a.start, end: a.end, status: 'Confirmado', ownerUid: a.studentId }))
          );
          invalidateSlotsCache();
          if (st) st.processStatus = 'Activo';
          state.receipt = verified.confirmed[0];
          confirmedAppt = verified.confirmed[0];
          state.bookingSlot = null;
          state.bookingIdempotencyKey = null;
          state.bookingMod = 'suelta';
          state.bookingNote = '';
          state.uncertainBooking = null;
          toast(
            verified.confirmed.length > 1
              ? `Serie fija confirmada tras verificar con el servidor (${verified.confirmed.length} encuentros)`
              : 'Turno confirmado tras verificar con el servidor',
            'success'
          );
        } else {
          state.uncertainBooking = null;
          toast(formatBackendError(err, 'Sin conexión: no se guardó el turno. Verifica tu red e intenta nuevamente.'), 'error');
        }
      } catch {
        // El servidor sigue inaccesible: no confirmar, no encolar offline, registrar estado incierto para re-consulta al reconectar
        state.uncertainBooking = {
          idempotencyKey: attemptedKey,
          apptIds,
          studentId: st?.id || null,
          slot: state.bookingSlot ? { ...state.bookingSlot } : null,
          modality: attemptedMod,
          createdAt: Date.now()
        };
        toast(
          'Sin conexión al confirmar: no pudimos verificar si el turno se guardó. Al recuperar red verificaremos automáticamente antes de reintentar.',
          'error'
        );
      }
    } else {
      toast(formatBackendError(err, 'Ocurrió un error al confirmar el turno. Intenta nuevamente.'), 'error');
    }
  } finally {
    state.busy = false;
    render({ silent: true });
    if (confirmedAppt && getWhatsAppNumber()) {
      openWhatsAppReminderAuto(confirmedAppt, waWindow);
    } else {
      closePreparedWhatsAppWindow(waWindow);
    }
  }
}

// --- Cancelar / Baja / Última sesión ---
let cancelCtx = { id: null, by: 'student' };
function ensureStudentCanModifyAppointment(a, actionVerb = 'modificar') {
  if (!a || a.status === 'Cancelado') {
    toast('Este turno ya fue cancelado.', 'info');
    return false;
  }
  if (!Number.isFinite(state.rules.minHours)) return true;
  const check = canStudentModifyAppointment(a, state.rules.minHours);
  if (!check.allowed) {
    toast(
      check.reason === 'cancelled'
        ? 'Este turno ya fue cancelado.'
        : `Faltan menos de ${state.rules.minHours} hs: no es posible ${actionVerb} desde el panel`,
      check.reason === 'cancelled' ? 'info' : 'error'
    );
    return false;
  }
  return true;
}

function openCancelFlow(id, by) {
  const a = state.appts.find(x => x.id === id), st = state.students.find(x => x.id === a?.studentId);
  if (!a || !st) { toast('No se encontró el turno seleccionado', 'error'); return; }
  if (by === 'student' && !ensureStudentCanModifyAppointment(a, 'cancelar')) return;
  cancelCtx = { id, by };
  const tz = by === 'admin' ? ARG_TZ : (state.viewTz || a.tz || st.residenceTz || ARG_TZ), pC = parts(a.start, tz), m = countryMeta(tz);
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
        <button type="submit" ${!state.isOnline ? 'disabled' : ''} class="w-full sm:w-auto min-h-[42px] px-5 py-2 rounded-xl bg-[#B24C4C] hover:bg-[#993E3E] text-white text-xs font-medium transition disabled:opacity-60">Confirmar cancelación</button>
      </div>
    </form>`, { type: 'cancelFlow', id });
}

function updateCancelAltaHint() {
  const hint = document.getElementById('c-alta-hint');
  if (!hint) return;
  const isLast = document.getElementById('c-last')?.checked;
  if (!isLast) { hint.classList.add('hidden'); return; }
  const a = state.appts.find(x => x.id === cancelCtx.id);
  const scope = document.querySelector('input[name="cscope"]:checked')?.value || 'one';
  const plan = evaluateCancellationPlan({ appts: state.appts, targetAppt: a, scope, isLast: true });

  if (plan.remainingFutureCount > 0) {
    hint.textContent = cancelCtx.by === 'admin'
      ? `Aviso: aún quedarán ${plan.remainingFutureCount} turno(s) futuro(s) activo(s). El estado seguirá como Activo hasta completar o cancelar los restantes.`
      : `Aviso: aún te quedarán ${plan.remainingFutureCount} turno(s) futuro(s) agendado(s).`;
    hint.classList.remove('hidden');
  } else {
    hint.classList.add('hidden');
  }
}

async function applyCancelFlow(e, id, by) {
  e.preventDefault();
  if (state.busy) return;
  if (!requireOnlineForAction('cancelar el turno')) return;
  const a = state.appts.find(x => x.id === id), st = state.students.find(x => x.id === a?.studentId);
  if (!a || !st) { toast('No se encontró el turno a cancelar', 'error'); closeModal(); return; }
  if (by === 'student' && !ensureStudentCanModifyAppointment(a, 'cancelar')) {
    closeModal();
    render({ silent: true });
    return;
  }
  const scope = document.querySelector('input[name="cscope"]:checked')?.value || 'one';
  const isLast = document.getElementById('c-last').checked;
  const note = document.getElementById('c-note').value.trim();

  const { affected, remainingFutureCount, nextProcessStatus } = evaluateCancellationPlan({
    appts: state.appts,
    targetAppt: a,
    scope,
    isLast
  });
  const affectedIds = new Set(affected.map(x => x.id));
  const remainingFuture = remainingFutureCount > 0;

  const batchItems = affected.map(x => ({
    id: x.id,
    ...(note ? { note } : {}),
    ...(isLast && x.id === a.id ? { isLastSession: true } : {})
  }));

  state.busy = true;
  try {
    const fb = await getBackend();
    await fb.cancelAppointmentsBatch({
      items: batchItems,
      studentUid: st.id,
      nextProcessStatus
    });

    // Solo actualizar estado y cerrar modal cuando la cancelación se confirmó en la BD
    affected.forEach(x => {
      x.status = 'Cancelado';
      if (note) x.note = note;
      if (isLast && x.id === a.id) x.isLastSession = true;
    });
    state.busySlots = state.busySlots.filter(s => !affectedIds.has(s.id));
    invalidateSlotsCache();
    if (nextProcessStatus) {
      st.processStatus = nextProcessStatus;
      const rawSt = _adminRawStudents.find(x => x.id === st.id);
      if (rawSt) rawSt.processStatus = nextProcessStatus;
    }
    if (state.receipt?.id === id) state.receipt = null;

    closeModal();
    render({ silent: true });

    if (isLast && !remainingFuture) toast(by === 'admin' ? 'Cancelación guardada y proceso finalizado (Alta)' : 'Turno cancelado y marcado como última sesión', 'success');
    else if (isLast && remainingFuture) toast(by === 'admin' ? 'Cancelación guardada. Sigue Activo por tener otros turnos futuros.' : 'Cancelación guardada. Todavía tienes otros turnos futuros agendados.', 'info');
    else toast(scope === 'series' ? 'Serie fija cancelada y horarios liberados' : 'Cancelación guardada y confirmada', 'success');
  } catch (err) {
    toast(formatBackendError(err, 'No se pudo completar la cancelación. Intenta nuevamente.'), 'error');
  } finally {
    state.busy = false;
  }
}

// --- Modal Cambiar Turno ---
let rDraft = { id: null, date: null, by: 'student' };
function openCambiarTurno(id, by) {
  const a = state.appts.find(x => x.id === id);
  if (!a) { toast('No se encontró el turno seleccionado', 'error'); return; }
  if (by === 'student' && !ensureStudentCanModifyAppointment(a, 'cambiar')) return;
  rDraft = { id, date: null, by };
  renderCambiarTurno();
}
function setRescheduleDate(d) {
  rDraft.date = d;
  renderCambiarTurno();
}
function renderCambiarTurno() {
  const a = state.appts.find(x => x.id === rDraft.id), st = state.students.find(x => x.id === a.studentId);
  const isAdm = rDraft.by === 'admin', tz = isAdm ? a.tz : (state.viewTz || a.tz || st?.residenceTz || ARG_TZ), m = countryMeta(tz);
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

      ${dates.length === 0 ? `
        <p class="text-sm text-muted py-6 text-center">No hay otros horarios disponibles por el momento.</p>
      ` : `
      <div class="relative flex items-center gap-1.5 sm:gap-2 py-3.5">
        <button type="button" data-strip-prev="reschedule-date-strip" onclick="scrollDateStrip('reschedule-date-strip', -1)" aria-label="Ver días anteriores"
          class="flex shrink-0 w-8 h-8 rounded-xl btn-ghost bg-white items-center justify-center disabled:opacity-30 disabled:cursor-not-allowed">${ICON.arrowLeft}</button>
        <div id="reschedule-date-strip" onscroll="syncDateStripArrows('reschedule-date-strip')" class="flex-1 min-w-0 flex gap-2 overflow-x-auto no-scrollbar snap-x snap-mandatory py-1">
          ${dates.map(d => {
        const ch = fmtDayChip(d, isAdm ? ARG_TZ : tz);
        const active = d === rDraft.date;
        return `
              <button type="button" ${active ? 'data-date-chip-active="true"' : ''} onclick="setRescheduleDate('${d}')" class="snap-start shrink-0 min-w-[74px] px-3 py-2.5 rounded-xl border text-center transition ${active ? 'btn-primary border-transparent shadow-[0_6px_14px_-8px_rgba(109,59,158,0.55)]' : 'bg-white border-[#E6D9F0] hover:border-[#9B6BCE] text-[#2E1A47]'}">
                <div class="text-[10px] uppercase tracking-wider ${active ? 'text-white/75' : 'text-muted'}">${ch.wk}</div>
                <div class="text-sm font-semibold tabular mt-0.5">${ch.day} ${ch.mon}</div>
              </button>`;
      }).join('')}
        </div>
        <button type="button" data-strip-next="reschedule-date-strip" onclick="scrollDateStrip('reschedule-date-strip', 1)" aria-label="Ver días próximos"
          class="flex shrink-0 w-8 h-8 rounded-xl btn-ghost bg-white items-center justify-center disabled:opacity-30 disabled:cursor-not-allowed">${ICON.arrowRight}</button>
      </div>

      <div class="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-1">
        ${daySlots.map(s => {
        const admBadge = formatDayOffsetBadge(s.cliVsArgDiff);
        const stuBadge = formatDayOffsetBadge(s.argVsCliDiff);
        const showSub = isAdm ? tz !== ARG_TZ : tz !== ARG_TZ;
        return `
          <button onclick="confirmCambiarTurno('${s.start}','${s.end}','${tz}')" class="slot-pill min-h-[58px] p-3 rounded-xl text-center">
            <div class="text-sm font-semibold tabular text-[#2E1A47]">${isAdm ? s.argTime : s.cliTime} hs</div>
            ${showSub ? `<div class="text-[11px] text-muted mt-0.5 tabular leading-tight">${isAdm ? `${s.cliTime} ${m.short}${admBadge ? ` (${admBadge})` : ''}` : `${s.argTime} Arg${stuBadge ? ` · ${stuBadge}` : ''}`}</div>` : ''}
          </button>`;
      }).join('')}
      </div>`}
    </div>`, { type: 'cambiarTurno', id: rDraft.id });
  scheduleStripSync('reschedule-date-strip', { ensureActive: true });
}
function confirmCambiarTurno(s, e, tz) {
  const isAdm = rDraft.by === 'admin';
  const showTz = isAdm ? ARG_TZ : tz;
  const p = parts(s, showTz);
  confirmAction({
    title: 'Confirmar cambio de horario',
    message: `La sesión pasará al ${fmtDate(p.date, showTz, true)} a las ${p.time} hs (${countryMeta(showTz).short}). ¿Deseas confirmar el cambio?`,
    confirmLabel: 'Confirmar cambio',
    onConfirm: () => applyCambiarTurno(s, e, tz)
  });
}
async function applyCambiarTurno(s, e, tz) {
  if (state.busy) return;
  if (!requireOnlineForAction('cambiar el horario')) return;
  const currentAppt = state.appts.find(x => x.id === rDraft.id);
  if (!currentAppt) { toast('No se encontró el turno a modificar', 'error'); closeModal(); return; }
  if (rDraft.by === 'student' && !ensureStudentCanModifyAppointment(currentAppt, 'cambiar')) {
    closeModal();
    render({ silent: true });
    return;
  }
  state.busy = true;
  try {
    if (hasOverlap(s, e, rDraft.id, state.busySlots)) {
      toast('El horario elegido ya no está disponible. Elige otro.', 'error');
      renderCambiarTurno();
      return;
    }
    const fb = await getBackend();
    const freshSlots = await fb.fetchActiveBusySlots();
    state.busySlots = freshSlots;
    invalidateSlotsCache();
    if (hasOverlap(s, e, rDraft.id, freshSlots)) {
      toast('El horario elegido ya no está disponible. Elige otro.', 'error');
      renderCambiarTurno();
      return;
    }
    const a = state.appts.find(x => x.id === rDraft.id);
    if (!a) { toast('No se encontró el turno a modificar', 'error'); closeModal(); return; }
    if (rDraft.by === 'student' && !ensureStudentCanModifyAppointment(a, 'cambiar')) {
      closeModal();
      render({ silent: true });
      return;
    }
    const nextTz = rDraft.by === 'student' ? tz : a.tz;

    // Esperar confirmación real de la BD antes de actualizar la vista y cerrar el modal
    await fb.rescheduleAppointmentDoc(a.id, { start: s, end: e, tz: nextTz });
    a.start = s; a.end = e; a.status = 'Confirmado'; a.tz = nextTz;
    upsertLocalBusySlots([{ id: a.id, start: s, end: e, status: 'Confirmado', ownerUid: a.studentId }]);
    invalidateSlotsCache();
    if (state.receipt?.id === a.id) state.receipt = a;
    closeModal();
    render({ silent: true });
    toast(a.modality === 'fija' ? 'Cambio guardado y confirmado solo para este encuentro; la serie mantiene su horario habitual' : 'Cambio de horario guardado y confirmado', 'success');
  } catch (err) {
    toast(formatBackendError(err, 'No se pudo cambiar el horario. Intenta nuevamente.'), 'error');
  } finally {
    state.busy = false;
  }
}

// --- Modal Agendar Admin ---
let admAg = { sUtc: null, eUtc: null, studentId: null, modality: 'suelta', count: null, isLast: false, idempotencyKey: null };
function openAdminAgendar(sUtc, eUtc) {
  if (!state.students.length) {
    toast('Todavía no hay consultantes registrados para agendar.', 'info');
    return;
  }
  admAg = {
    sUtc,
    eUtc,
    studentId: state.students[0].id,
    modality: 'suelta',
    count: state.rules.defaultFixedCount || 2,
    isLast: false,
    idempotencyKey: createIdempotencyKey('adm')
  };
  renderAdminAgendar();
}
function setAdmAgField(key, val) {
  admAg[key] = val;
  if (key === 'studentId' || key === 'modality' || key === 'count') {
    admAg.idempotencyKey = createIdempotencyKey('adm');
  }
  if (key !== 'isLast') renderAdminAgendar();
}
function renderAdminAgendar() {
  const p = state.students.find(x => x.id === admAg.studentId);
  if (!p) return;
  const m = countryMeta(p.residenceTz);
  const pArg = parts(admAg.sUtc, ARG_TZ), pCli = parts(admAg.sUtc, p.residenceTz);
  const occs = admAg.modality === 'suelta' ? [] : buildSeriesOccurrences(admAg.sUtc, admAg.modality, admAg.count);
  const validSeriesCount = occs.filter(o => !o.conflict && !o.blocked).length;
  const cannotConfirmSeries = admAg.modality !== 'suelta' && validSeriesCount === 0;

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
          <label class="block font-medium text-secondary mb-1.5">Consultante</label>
          <select onchange="setAdmAgField('studentId', this.value)" class="field field-select w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm">
            ${state.students.map(s => `<option value="${s.id}" ${s.id === admAg.studentId ? 'selected' : ''}>${escHtml(fullName(s))} (${escHtml(countryMeta(s.residenceTz).short)})</option>`).join('')}
          </select>
        </div>
        ${p.residenceTz !== ARG_TZ ? `
        <div class="px-3.5 py-3 rounded-xl tint-plum border leading-relaxed flex items-center gap-2.5">
          ${ICON.globe}
          <span class="tabular">Para <strong class="font-semibold">${escHtml(fullName(p))}</strong> en ${m.short}: <strong class="font-semibold">${pCli.time} hs</strong> (${fmtDate(pCli.date, p.residenceTz)}${pCli.date !== pArg.date ? ` · ${formatDayOffsetBadge(calendarDayDiff(pArg.date, pCli.date))}` : ''})</span>
        </div>` : ''}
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
          <div class="p-3.5 rounded-xl tint-neutral border space-y-1.5 max-h-36 overflow-y-auto thin-scroll">
            <div class="flex items-center justify-between gap-2 mb-1">
              <span class="font-medium text-[#2E1A47] tabular">Fechas a generar (${pArg.time} hs Arg)</span>
              <span class="text-[11px] tabular ${validSeriesCount === 0 ? 'text-[#B84747] font-medium' : 'text-muted'}">${validSeriesCount} de ${occs.length} disponibles</span>
            </div>
            ${occs.map(o => `<div class="flex justify-between gap-2 tabular ${o.conflict || o.blocked ? 'text-[#B24C4C] line-through' : 'text-secondary'}"><span>${fmtDate(o.dateStr, ARG_TZ)}</span><span class="shrink-0 text-[11px]">${o.blocked ? 'Feriado' : o.conflict ? 'Ocupado' : 'Disponible'}</span></div>`).join('')}
          </div>` : ''}
        <div>
          <label class="block font-medium text-secondary mb-1.5">Nota breve <span class="text-muted font-normal">(opcional)</span></label>
          <input id="ag-note" placeholder="Ej. Seguimiento semanal" class="field w-full min-h-[44px] px-3.5 py-2 rounded-xl text-sm" />
        </div>
      </div>
      <div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 mt-6">
        <button type="button" onclick="closeModal()" class="btn-ghost w-full sm:w-auto min-h-[42px] px-4 py-2 rounded-xl text-xs font-medium">Cancelar</button>
        <button type="submit" ${!state.isOnline || cannotConfirmSeries ? 'disabled' : ''} class="btn-primary w-full sm:w-auto min-h-[42px] px-5 py-2 rounded-xl text-xs font-medium disabled:opacity-60">${admAg.modality !== 'suelta' && validSeriesCount > 1 ? `Confirmar (${validSeriesCount})` : 'Confirmar'}</button>
      </div>
    </form>`, { type: 'adminAgendar', id: admAg.sUtc });
}
async function saveAdminAgendar(e) {
  e.preventDefault();
  if (_savingAdminAgendar) return;
  if (!requireOnlineForAction('agendar la sesión')) return;
  _savingAdminAgendar = true;
  let fb = null;
  let p = null;
  let attemptedAppts = [];
  const attemptedKey = admAg.idempotencyKey || createIdempotencyKey('adm');
  admAg.idempotencyKey = attemptedKey;
  try {
    p = state.students.find(x => x.id === admAg.studentId);
    const note = document.getElementById('ag-note').value.trim();
    if (!p) { toast('Selecciona un consultante válido', 'error'); return; }

    fb = await getBackend();
    const freshSlots = await fb.fetchActiveBusySlots();
    state.busySlots = freshSlots;
    invalidateSlotsCache();

    if (admAg.modality === 'suelta') {
      if (hasOverlap(admAg.sUtc, admAg.eUtc, null, freshSlots)) {
        toast('Ese horario ya fue ocupado. Elige otro.', 'error');
        return;
      }
      const appt = {
        id: `t_${attemptedKey}_${p.id.slice(0, 6)}`,
        studentId: p.id,
        start: admAg.sUtc,
        end: admAg.eUtc,
        tz: p.residenceTz,
        status: 'Confirmado',
        modality: 'suelta',
        recurrence: null,
        seriesId: null,
        isLastSession: admAg.isLast,
        note
      };
      attemptedAppts = [appt];
      const setAlta = admAg.isLast && !state.appts.some(x => x.studentId === p.id && isFutureActive(x) && new Date(x.start) > new Date(admAg.sUtc));
      await fb.createAppointmentsBatch([appt], p.id, setAlta ? 'Alta' : null, { idempotencyKey: attemptedKey });
      upsertLocalAppointments([appt]);
      upsertLocalBusySlots([{ id: appt.id, start: appt.start, end: appt.end, status: 'Confirmado', ownerUid: p.id }]);
      invalidateSlotsCache();
      if (setAlta) {
        p.processStatus = 'Alta';
        const rawSt = _adminRawStudents.find(x => x.id === p.id);
        if (rawSt) rawSt.processStatus = 'Alta';
      }
      closeModal();
      render({ silent: true });
      toast(`Sesión guardada y confirmada con ${fullName(p)}`, 'success');
    } else {
      const occs = buildSeriesOccurrences(admAg.sUtc, admAg.modality, admAg.count, freshSlots).filter(o => !o.conflict && !o.blocked);
      if (occs.length === 0) { toast('No hubo fechas libres para generar la serie fija', 'error'); return; }
      const serId = `ser_${attemptedKey}_${p.id.slice(0, 6)}`.slice(0, 64);
      const created = occs.map((o, i) => ({
        id: `t_${attemptedKey}_${i}_${p.id.slice(0, 6)}`,
        studentId: p.id,
        start: o.start,
        end: o.end,
        tz: p.residenceTz,
        status: 'Confirmado',
        modality: 'fija',
        recurrence: admAg.modality,
        seriesId: serId,
        isLastSession: false,
        note
      }));
      attemptedAppts = created;
      await fb.createAppointmentsBatch(created, p.id, 'Activo', { idempotencyKey: attemptedKey });
      upsertLocalAppointments(created);
      upsertLocalBusySlots(
        created.map(a => ({ id: a.id, start: a.start, end: a.end, status: 'Confirmado', ownerUid: p.id }))
      );
      invalidateSlotsCache();
      p.processStatus = 'Activo';
      const rawSt = _adminRawStudents.find(x => x.id === p.id);
      if (rawSt) rawSt.processStatus = 'Activo';
      closeModal();
      render({ silent: true });
      toast(`Serie fija (${created.length} sesiones) guardada y confirmada con ${fullName(p)}`, 'success');
    }
  } catch (err) {
    if (attemptedAppts.length > 0 && fb?.verifyAppointmentsOnServer && fb?.isUncertainNetworkError?.(err)) {
      const apptIds = attemptedAppts.map(a => a.id);
      try {
        const verified = await fb.verifyAppointmentsOnServer(apptIds);
        if (verified.confirmed.length > 0) {
          upsertLocalAppointments(verified.confirmed);
          upsertLocalBusySlots(
            verified.confirmed.map(a => ({ id: a.id, start: a.start, end: a.end, status: 'Confirmado', ownerUid: a.studentId }))
          );
          invalidateSlotsCache();
          closeModal();
          render({ silent: true });
          toast(`Sesión confirmada tras verificar con el servidor (${fullName(p)})`, 'success');
          return;
        }
      } catch {
        state.uncertainBooking = {
          idempotencyKey: attemptedKey,
          apptIds,
          studentId: p?.id || null,
          slot: { start: admAg.sUtc, end: admAg.eUtc },
          modality: admAg.modality,
          createdAt: Date.now()
        };
        toast('Sin conexión al agendar: verificaremos con el servidor al recuperar red.', 'error');
        return;
      }
    }
    toast(formatBackendError(err, 'No se pudo agendar la sesión. Intenta nuevamente.'), 'error');
  } finally {
    _savingAdminAgendar = false;
  }
}

// --- Bloqueo de días y reglas ---
let _pendingRulesImpact = null;

async function getLatestAdminApptsForImpact() {
  try {
    const fb = await getBackend();
    const freshFuture = await fb.fetchFutureActiveAppointments();
    const byId = new Map(state.appts.map(a => [a.id, a]));
    for (const a of freshFuture) {
      byId.set(a.id, a);
    }
    const merged = visibleApptsList([...byId.values()]);
    state.appts = merged;
    return merged;
  } catch {
    return state.appts;
  }
}

async function proposeRulesChange(candidateRules, { changeTitle, successMsg, rerender = true }) {
  const latestAppts = await getLatestAdminApptsForImpact();
  const impact = findAffectedAppointmentsForRulesChange({
    currentRules: state.rules,
    nextRules: candidateRules,
    appts: latestAppts,
    students: state.students
  });

  if (impact.count === 0) {
    await persistCandidateRules(candidateRules, successMsg, rerender);
    return;
  }

  _pendingRulesImpact = {
    candidateRules,
    impact,
    changeTitle,
    successMsg
  };
  openRulesImpactModal(_pendingRulesImpact);
}

function openRulesImpactModal({ impact, changeTitle }) {
  const datesCount = impact.affectedDates.length;
  const seriesNote = impact.uniqueSeriesCount > 0
    ? ` (incluye ${impact.seriesOccurrencesCount} encuentro${impact.seriesOccurrencesCount === 1 ? '' : 's'} de ${impact.uniqueSeriesCount} serie${impact.uniqueSeriesCount === 1 ? '' : 's'} fija${impact.uniqueSeriesCount === 1 ? '' : 's'})`
    : '';
  const visibleItems = impact.affected.slice(0, 8);
  const extraCount = Math.max(0, impact.affected.length - visibleItems.length);

  openModal(`
    <div class="p-6">
      <div class="flex justify-between items-start gap-3 pb-4 border-b border-hairline">
        <div class="min-w-0">
          <div class="text-[11px] font-medium uppercase tracking-[0.08em] text-[#D46250]">Turnos existentes afectados</div>
          <h3 class="serif text-2xl text-[#2E1A47] mt-0.5 leading-snug">${escHtml(changeTitle)}</h3>
        </div>
        <button type="button" onclick="cancelRulesImpactModal()" aria-label="Cerrar" class="shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-muted hover:text-[#5B2E87] hover:bg-[#F7F1FC] transition">${ICON.x}</button>
      </div>

      <div class="mt-4 p-4 rounded-2xl tint-clay border text-xs space-y-1.5 leading-relaxed">
        <div class="font-semibold text-[#2E1A47] tabular">
          Hay ${impact.count} turno${impact.count === 1 ? '' : 's'} futuro${impact.count === 1 ? '' : 's'} activo${impact.count === 1 ? '' : 's'} en ${datesCount} fecha${datesCount === 1 ? '' : 's'}${seriesNote}.
        </div>
        <p class="text-[11px] text-[#8F3A2B]">
          Guardar esta regla <strong>no cancela ni modifica</strong> los turnos ya agendados; solo bloquea nuevas reservas y los marca en tu agenda para que puedas revisarlos.
        </p>
      </div>

      <div class="mt-4">
        <div class="text-[11px] font-medium text-secondary mb-2">Fechas afectadas (${datesCount})</div>
        <div class="flex flex-wrap gap-1.5">
          ${impact.affectedDates.map(d => `
            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FAF7FC] border border-[#E6D9F0] text-[11px] text-[#2E1A47] tabular">
              <span class="font-medium">${fmtDate(d.dateStr, ARG_TZ)}</span>
              <span class="text-[#B54D3B] font-semibold">(${d.count})</span>
            </span>`).join('')}
        </div>
      </div>

      <div class="mt-4 p-3.5 rounded-2xl bg-[#FAF7FC] border border-hairline max-h-48 overflow-y-auto thin-scroll space-y-2 text-xs">
        ${visibleItems.map(item => `
          <div class="flex items-start justify-between gap-2 pb-2 border-b border-hairline last:border-b-0 last:pb-0">
            <div class="min-w-0">
              <div class="font-medium text-[#2E1A47] truncate">
                ${escHtml(item.studentName)} <span class="text-muted font-normal">· ${escHtml(item.countryShort)}</span>
              </div>
              <div class="text-[11px] text-muted tabular mt-0.5">
                ${fmtDate(item.argDate, ARG_TZ)} · ${item.argStart} hs Arg${item.tz !== ARG_TZ ? ` (${item.cliTime} hs ${escHtml(item.countryShort)}${item.cliDate !== item.argDate ? ` ${formatDayOffsetBadge(calendarDayDiff(item.argDate, item.cliDate))}` : ''})` : ''}
              </div>
            </div>
            <div class="flex flex-col items-end gap-1 shrink-0">
              <span class="text-[10px] px-2 py-0.5 rounded-full tint-clay border font-medium">${escHtml(item.label)}</span>
              <span class="text-[10px] text-muted">${item.isSeries ? `Fija ${escHtml(item.recurrence || '')}`.trim() : 'Suelta'}</span>
            </div>
          </div>`).join('')}
        ${extraCount > 0 ? `<div class="text-[11px] text-muted text-center pt-1 tabular">+${extraCount} turno${extraCount === 1 ? '' : 's'} más afectado${extraCount === 1 ? '' : 's'}</div>` : ''}
      </div>

      <div class="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 mt-6">
        <button type="button" onclick="cancelRulesImpactModal()" class="btn-ghost w-full sm:w-auto min-h-[42px] px-4 py-2 rounded-xl text-xs font-medium">Cancelar</button>
        <button type="button" onclick="confirmRulesImpactSave(false)" class="btn-subtle w-full sm:w-auto min-h-[42px] px-4 py-2 rounded-xl text-xs font-medium">Solo guardar</button>
        <button type="button" onclick="confirmRulesImpactSave(true)" class="btn-primary w-full sm:w-auto min-h-[42px] px-5 py-2 rounded-xl text-xs font-medium">Guardar y revisar turnos</button>
      </div>
    </div>`, { type: 'rulesImpact' });
}

function cancelRulesImpactModal() {
  _pendingRulesImpact = null;
  clearWeeklyBlockDrafts();
  closeModal();
  render();
}

async function confirmRulesImpactSave(goToAgenda = true) {
  const pending = _pendingRulesImpact;
  if (!pending) return;

  const { candidateRules, impact } = pending;
  const saved = await persistCandidateRules(candidateRules, null, false);
  if (!saved) return;

  _pendingRulesImpact = null;
  closeModal();

  if (goToAgenda && impact.firstAffectedDate) {
    state.adminTab = 'agenda';
    state.adminDay = impact.firstAffectedDate;
    saveUiPrefs();
  }
  render({ silent: true });

  if (goToAgenda && impact.firstAffectedDate) {
    toast(
      `Regla guardada y confirmada. Revisá ${impact.count} turno${impact.count === 1 ? '' : 's'} marcado${impact.count === 1 ? '' : 's'} en la agenda.`,
      'info'
    );
  } else {
    toast(
      `Regla guardada y confirmada (${impact.count} turno${impact.count === 1 ? '' : 's'} marcado${impact.count === 1 ? '' : 's'} fuera de horario).`,
      'success'
    );
  }
}

function applyPendingWeeklyBlockDraftsToRules(rulesObj) {
  if (_weeklyBlockDrafts.size === 0) return { ok: true };
  const touchedDays = new Set();
  for (const [key, val] of _weeklyBlockDrafts.entries()) {
    const [dayStr, idxStr] = key.split(':');
    const day = Number(dayStr);
    const idx = Number(idxStr);
    const blocks = rulesObj.weekly?.[day]?.blocks;
    if (!Array.isArray(blocks) || !blocks[idx]) continue;
    const nextStart = String(val?.start || '').trim();
    const nextEnd = String(val?.end || '').trim();
    if (!WEEKLY_TIME_START_RE.test(nextStart) || !WEEKLY_TIME_END_RE.test(nextEnd)) {
      return { ok: false, error: `Ingresa un horario válido en ${DAYS_NAME[day]}` };
    }
    if (toM(nextStart) >= toM(nextEnd)) {
      return { ok: false, error: `En ${DAYS_NAME[day]}, la hora de inicio debe ser anterior a la hora de fin` };
    }
    blocks[idx] = { start: nextStart, end: nextEnd };
    touchedDays.add(day);
  }
  for (const day of touchedDays) {
    const blocks = rulesObj.weekly[day].blocks;
    for (let i = 0; i < blocks.length; i++) {
      if (hasWeeklyBlockOverlap(blocks, blocks[i], i)) {
        return { ok: false, error: `Hay franjas superpuestas en ${DAYS_NAME[day]}` };
      }
    }
    blocks.sort((a, c) => toM(a.start) - toM(c.start));
  }
  return { ok: true };
}

async function saveInitialRulesConfig() {
  const draft = cloneRules(getEditableRules());
  const pendingRes = applyPendingWeeklyBlockDraftsToRules(draft);
  if (!pendingRes.ok) {
    toast(pendingRes.error, 'error');
    return;
  }
  const waInput = document.getElementById('wa-num-input');
  if (waInput && waInput.value.trim()) {
    draft.whatsappNumber = waInput.value.replace(/\D/g, '');
  }
  await persistCandidateRules(draft, 'Configuración guardada y confirmada correctamente');
}

async function blockDate() {
  const v = document.getElementById('b-d').value;
  const todayArg = parts(new Date(), ARG_TZ).date;
  if (!v) { toast('Selecciona una fecha para bloquear', 'error'); return; }
  if (v < todayArg) { toast('No es posible bloquear una fecha pasada', 'error'); return; }
  const source = getEditableRules();
  const activeBlocked = purgePastBlockedDates(source.blocked, todayArg, MAX_BLOCKED_DATES + 1);
  if (activeBlocked.includes(v)) { toast('Esa fecha ya se encuentra bloqueada', 'error'); return; }
  if (activeBlocked.length >= MAX_BLOCKED_DATES) {
    toast(`Puedes mantener hasta ${MAX_BLOCKED_DATES} fechas futuras bloqueadas a la vez`, 'error');
    return;
  }
  const candidate = cloneRules(source);
  candidate.blocked = purgePastBlockedDates([...activeBlocked, v], todayArg, MAX_BLOCKED_DATES);
  if (!state.rulesLoadedFromDb) {
    state.rulesDraft = candidate;
    render({ silent: true });
    return;
  }
  await proposeRulesChange(candidate, {
    changeTitle: `Bloquear ${fmtDate(v, ARG_TZ, true)}`,
    successMsg: 'Día bloqueado y confirmado'
  });
}
function unblockDate(d) {
  if (!state.rulesLoadedFromDb) {
    const draft = cloneRules(getEditableRules());
    draft.blocked = draft.blocked.filter(x => x !== d);
    state.rulesDraft = draft;
    render({ silent: true });
    return;
  }
  confirmAction({
    title: 'Quitar bloqueo de fecha',
    message: `¿Volver a habilitar el ${fmtDate(d, ARG_TZ, true)} para reservas?`,
    confirmLabel: 'Habilitar fecha',
    onConfirm: async () => {
      const candidate = cloneRules(state.rules);
      candidate.blocked = candidate.blocked.filter(x => x !== d);
      await persistCandidateRules(candidate, 'Fecha desbloqueada y confirmada');
    }
  });
}
async function updateRule(key, rawVal, min, max, label) {
  if (rawVal === '' || rawVal === null || rawVal === undefined) {
    if (!state.rulesLoadedFromDb) {
      const draft = cloneRules(getEditableRules());
      draft[key] = null;
      state.rulesDraft = draft;
      return;
    }
    toast(`${label} es obligatorio`, 'error');
    render();
    return;
  }
  const n = Number(rawVal);
  if (!Number.isFinite(n) || n < min || n > max) {
    toast(`${label} debe estar entre ${min} y ${max}`, 'error');
    render();
    return;
  }
  if (!state.rulesLoadedFromDb) {
    const draft = cloneRules(getEditableRules());
    draft[key] = Math.round(n);
    state.rulesDraft = draft;
    return;
  }
  const candidate = cloneRules(state.rules);
  candidate[key] = Math.round(n);
  await persistCandidateRules(candidate, `${label} guardado y confirmado`);
}
async function toggleAllowStudentFixed(checked) {
  if (!state.rulesLoadedFromDb) {
    const draft = cloneRules(getEditableRules());
    draft.allowStudentFixed = checked;
    state.rulesDraft = draft;
    return;
  }
  const candidate = cloneRules(state.rules);
  candidate.allowStudentFixed = checked;
  await persistCandidateRules(candidate, 'Opción guardada y confirmada', false);
}
async function toggleWeeklyDay(day, checked) {
  if (!state.rulesLoadedFromDb) {
    const draft = cloneRules(getEditableRules());
    draft.weekly[day].on = checked;
    clearWeeklyBlockDraftsForDay(day);
    state.rulesDraft = draft;
    render({ silent: true });
    return;
  }
  const candidate = cloneRules(state.rules);
  candidate.weekly[day].on = checked;
  if (checked) {
    await persistCandidateRules(candidate, `Agenda de ${DAYS_NAME[day]} guardada y confirmada`);
    return;
  }
  await proposeRulesChange(candidate, {
    changeTitle: `Desactivar ${DAYS_NAME[day]}`,
    successMsg: `Agenda de ${DAYS_NAME[day]} guardada y confirmada`
  });
}
function syncWeeklyBlockRowUi(day, idx, isDirty) {
  const rowEl = document.getElementById(`block-row-${day}-${idx}`);
  const saveEl = document.getElementById(`block-save-${day}-${idx}`);
  const cancelEl = document.getElementById(`block-cancel-${day}-${idx}`);
  const removeEl = document.getElementById(`block-remove-${day}-${idx}`);
  const highlightClasses = ['p-1.5', '-mx-1.5', 'bg-[#FAF7FC]', 'border', 'border-[#DECBE9]'];
  if (rowEl?.classList) {
    for (const cls of highlightClasses) {
      if (isDirty) rowEl.classList.add(cls);
      else rowEl.classList.remove(cls);
    }
  }
  if (saveEl?.classList) {
    if (isDirty) saveEl.classList.remove('hidden');
    else saveEl.classList.add('hidden');
  }
  if (cancelEl?.classList) {
    if (isDirty) cancelEl.classList.remove('hidden');
    else cancelEl.classList.add('hidden');
  }
  if (removeEl?.classList) {
    if (isDirty) removeEl.classList.add('hidden');
    else removeEl.classList.remove('hidden');
  }
}
function onWeeklyBlockDraftChange(day, idx) {
  const source = getEditableRules();
  const b = source.weekly[day]?.blocks?.[idx];
  if (!b) return;
  const startEl = document.getElementById(`block-start-${day}-${idx}`);
  const endEl = document.getElementById(`block-end-${day}-${idx}`);
  const nextStart = startEl ? String(startEl.value || '').trim() : b.start;
  const nextEnd = endEl ? String(endEl.value || '').trim() : b.end;
  const key = `${day}:${idx}`;
  const isDirty = nextStart !== b.start || nextEnd !== b.end;
  if (isDirty) {
    _weeklyBlockDrafts.set(key, { start: nextStart, end: nextEnd });
  } else {
    _weeklyBlockDrafts.delete(key);
  }
  syncWeeklyBlockRowUi(day, idx, isDirty);
}
function onWeeklyBlockKeydown(ev, day, idx) {
  if (!ev) return;
  if (ev.key === 'Enter') {
    ev.preventDefault?.();
    saveWeeklyBlock(day, idx);
  } else if (ev.key === 'Escape') {
    ev.preventDefault?.();
    cancelWeeklyBlockEdit(day, idx);
  }
}
function cancelWeeklyBlockEdit(day, idx) {
  const source = getEditableRules();
  const b = source.weekly[day]?.blocks?.[idx];
  _weeklyBlockDrafts.delete(`${day}:${idx}`);
  if (b) {
    const startEl = document.getElementById(`block-start-${day}-${idx}`);
    const endEl = document.getElementById(`block-end-${day}-${idx}`);
    if (startEl) startEl.value = b.start;
    if (endEl) endEl.value = b.end;
  }
  syncWeeklyBlockRowUi(day, idx, false);
  if (_deferredLiveRender && !hasDirtyWeeklyBlockDrafts()) {
    const reasons = [..._deferredReasons];
    _deferredLiveRender = false;
    _deferredReasons.clear();
    reasons.forEach(r => _liveRenderReasons.add(r));
    scheduleLiveRender('deferred-flush');
  }
}
async function saveWeeklyBlock(day, idx, explicitStart = null, explicitEnd = null) {
  const source = getEditableRules();
  const blocks = source.weekly[day]?.blocks || [];
  const b = blocks[idx];
  if (!b) { toast('No se encontró la franja horaria', 'error'); render(); return; }
  const draft = _weeklyBlockDrafts.get(`${day}:${idx}`);
  const startEl = document.getElementById(`block-start-${day}-${idx}`);
  const endEl = document.getElementById(`block-end-${day}-${idx}`);
  const nextStart = explicitStart !== null
    ? String(explicitStart).trim()
    : String(startEl?.value ?? draft?.start ?? b.start).trim();
  const nextEnd = explicitEnd !== null
    ? String(explicitEnd).trim()
    : String(endEl?.value ?? draft?.end ?? b.end).trim();
  if (!WEEKLY_TIME_START_RE.test(nextStart) || !WEEKLY_TIME_END_RE.test(nextEnd)) {
    toast('Ingresa un horario válido', 'error');
    return;
  }
  if (toM(nextStart) >= toM(nextEnd)) {
    toast('La hora de inicio debe ser anterior a la hora de fin', 'error');
    return;
  }
  if (hasWeeklyBlockOverlap(blocks, { start: nextStart, end: nextEnd }, idx)) {
    toast('Este bloque se superpone con otro horario del mismo día', 'error');
    return;
  }
  if (nextStart === b.start && nextEnd === b.end) {
    cancelWeeklyBlockEdit(day, idx);
    return;
  }
  const candidate = cloneRules(source);
  candidate.weekly[day].blocks[idx] = { start: nextStart, end: nextEnd };
  candidate.weekly[day].blocks.sort((a, c) => toM(a.start) - toM(c.start));
  if (!state.rulesLoadedFromDb) {
    clearWeeklyBlockDraftsForDay(day);
    state.rulesDraft = candidate;
    render({ silent: true });
    return;
  }
  await proposeRulesChange(candidate, {
    changeTitle: `Ajustar horario de ${DAYS_NAME[day]}`,
    successMsg: 'Horario guardado y confirmado',
    rerender: true
  });
}
async function updateWeeklyBlockTime(day, idx, field, val) {
  const source = getEditableRules();
  const blocks = source.weekly[day]?.blocks || [];
  const b = blocks[idx];
  if (!b || !val) { toast('Ingresa un horario válido', 'error'); render(); return; }
  const nextStart = field === 'start' ? String(val).trim() : b.start;
  const nextEnd = field === 'end' ? String(val).trim() : b.end;
  if (!WEEKLY_TIME_START_RE.test(nextStart) || !WEEKLY_TIME_END_RE.test(nextEnd)) {
    toast('Ingresa un horario válido', 'error');
    render();
    return;
  }
  if (toM(nextStart) >= toM(nextEnd)) {
    toast('La hora de inicio debe ser anterior a la hora de fin', 'error');
    render();
    return;
  }
  if (hasWeeklyBlockOverlap(blocks, { start: nextStart, end: nextEnd }, idx)) {
    toast('Este bloque se superpone con otro horario del mismo día', 'error');
    render();
    return;
  }
  const candidate = cloneRules(source);
  candidate.weekly[day].blocks[idx] = { start: nextStart, end: nextEnd };
  candidate.weekly[day].blocks.sort((a, c) => toM(a.start) - toM(c.start));
  if (!state.rulesLoadedFromDb) {
    clearWeeklyBlockDraftsForDay(day);
    state.rulesDraft = candidate;
    render({ silent: true });
    return;
  }
  await proposeRulesChange(candidate, {
    changeTitle: `Ajustar horario de ${DAYS_NAME[day]}`,
    successMsg: 'Horario guardado y confirmado',
    rerender: true
  });
}
async function removeWeeklyBlock(day, idx) {
  const source = getEditableRules();
  const candidate = cloneRules(source);
  candidate.weekly[day].blocks.splice(idx, 1);
  if (!state.rulesLoadedFromDb) {
    clearWeeklyBlockDraftsForDay(day);
    state.rulesDraft = candidate;
    render({ silent: true });
    return;
  }
  const latestAppts = await getLatestAdminApptsForImpact();
  const impact = findAffectedAppointmentsForRulesChange({
    currentRules: state.rules,
    nextRules: candidate,
    appts: latestAppts,
    students: state.students
  });

  if (impact.count > 0) {
    _pendingRulesImpact = {
      candidateRules: candidate,
      impact,
      changeTitle: `Quitar franja horaria de ${DAYS_NAME[day]}`,
      successMsg: 'Bloque horario eliminado y confirmado'
    };
    openRulesImpactModal(_pendingRulesImpact);
    return;
  }

  confirmAction({
    title: 'Quitar bloque horario',
    message: `¿Eliminar esta franja horaria de ${DAYS_NAME[day]}?`,
    confirmLabel: 'Quitar',
    danger: true,
    onConfirm: async () => {
      await persistCandidateRules(candidate, 'Bloque horario eliminado y confirmado');
    }
  });
}
async function addWeeklyBlock(day, explicitStart = null, explicitEnd = null) {
  const source = getEditableRules();
  const blocks = source.weekly[day]?.blocks || [];
  if (blocks.length >= MAX_WEEKLY_BLOCKS) {
    toast(`Puedes configurar hasta ${MAX_WEEKLY_BLOCKS} bloques horarios por día`, 'error');
    return;
  }
  const startVal = explicitStart !== null
    ? String(explicitStart).trim()
    : String(document.getElementById(`new-block-start-${day}`)?.value || '').trim();
  const endVal = explicitEnd !== null
    ? String(explicitEnd).trim()
    : String(document.getElementById(`new-block-end-${day}`)?.value || '').trim();
  if (!WEEKLY_TIME_START_RE.test(startVal) || !WEEKLY_TIME_END_RE.test(endVal)) {
    toast('Indica hora de inicio y fin válidas para agregar el bloque', 'error');
    return;
  }
  if (toM(startVal) >= toM(endVal)) {
    toast('La hora de inicio debe ser anterior a la hora de fin', 'error');
    return;
  }
  const candidateBlock = { start: startVal, end: endVal };
  if (hasWeeklyBlockOverlap(blocks, candidateBlock)) {
    toast('Este bloque se superpone con otro horario del mismo día', 'error');
    return;
  }
  const candidate = cloneRules(source);
  candidate.weekly[day].blocks.push(candidateBlock);
  candidate.weekly[day].blocks.sort((a, b) => toM(a.start) - toM(b.start));
  if (!state.rulesLoadedFromDb) {
    clearWeeklyBlockDraftsForDay(day);
    state.rulesDraft = candidate;
    render({ silent: true });
    return;
  }
  await persistCandidateRules(candidate, 'Bloque horario guardado y confirmado');
}

async function addAdminCountry() {
  const selectEl = document.getElementById('admin-country-select');
  const tz = String(selectEl?.value || '').trim();
  if (!tz) {
    toast('Selecciona un país para agregar', 'error');
    return;
  }
  const entry = COUNTRY_CATALOG.find(c => c.tz === tz);
  if (!entry) {
    toast('El país seleccionado no es válido', 'error');
    return;
  }
  const source = getEditableRules();
  const res = addCountryToList(normalizeCountriesList(source.countries, MAX_COUNTRIES), entry, MAX_COUNTRIES);
  if (!res.ok) {
    toast(res.error, 'error');
    return;
  }
  const candidate = cloneRules(source);
  candidate.countries = res.countries;
  if (!state.rulesLoadedFromDb) {
    state.rulesDraft = candidate;
    render({ silent: true });
    return;
  }
  await persistCandidateRules(candidate, `${entry.name} guardado en los países habilitados`);
}

function removeAdminCountry(tz) {
  const source = getEditableRules();
  const current = normalizeCountriesList(source.countries, MAX_COUNTRIES);
  const entry = current.find(c => c.tz === tz);
  if (!entry) return;
  if (!state.rulesLoadedFromDb) {
    const res = removeCountryFromList(current, tz);
    if (!res.ok) { toast(res.error, 'error'); return; }
    const draft = cloneRules(source);
    draft.countries = res.countries;
    state.rulesDraft = draft;
    render({ silent: true });
    return;
  }
  const usedCount = state.students.filter(s => s.residenceTz === tz).length;
  const message = usedCount > 0
    ? `Hay ${usedCount} ${usedCount === 1 ? 'consultante registrado' : 'consultantes registrados'} con residencia en ${entry.name}. Sus perfiles conservarán su horario, pero dejará de aparecer para nuevas selecciones. ¿Deseas quitarlo?`
    : `¿Quitar a ${entry.name} de la lista de países habilitados?`;
  confirmAction({
    title: 'Quitar país',
    message,
    confirmLabel: 'Quitar',
    danger: true,
    onConfirm: async () => {
      const res = removeCountryFromList(getActiveCountries(), tz);
      if (!res.ok) {
        toast(res.error, 'error');
        return;
      }
      const candidate = cloneRules(state.rules);
      candidate.countries = res.countries;
      const saved = await persistCandidateRules(candidate, `${entry.name} quitado y confirmado`);
      if (saved && state.compareTz === tz) {
        state.compareTz = '';
        saveUiPrefs();
        render({ silent: true });
      }
    }
  });
}

// --- Crear Consultante desde Administración ---
function openAdminCreateStudent() {
  if (state.session?.role !== 'admin') return;
  const todayDateStr = parts(new Date(), ARG_TZ).date;
  const defaultTz = resolveCountryByTz(detectedTz, getAllCountries())?.tz || '';
  openModal(`
    <form onsubmit="handleAdminCreateStudent(event)" class="p-6">
      <div class="flex justify-between items-start gap-3 pb-4 border-b border-hairline">
        <div class="min-w-0">
          <div class="text-[11px] font-medium uppercase tracking-[0.08em] text-[#7D4EB0]">Nuevo consultante</div>
          <h3 class="serif text-2xl text-[#2E1A47] mt-0.5 leading-snug">Crear usuario</h3>
        </div>
        <button type="button" onclick="closeModal()" aria-label="Cerrar" class="shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-muted hover:text-[#5B2E87] hover:bg-[#F7F1FC] transition">${ICON.x}</button>
      </div>
      <p class="text-xs text-muted mt-3 leading-relaxed">Completa los datos del consultante. Luego podrá ingresar directamente solo con su DNI.</p>
      <div class="mt-4 space-y-3.5">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label for="adm-reg-name" class="block text-xs font-medium text-secondary mb-1">Nombre</label>
            <input id="adm-reg-name" autocomplete="given-name" required placeholder="Nombre" class="field w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm" />
          </div>
          <div>
            <label for="adm-reg-last" class="block text-xs font-medium text-secondary mb-1">Apellido</label>
            <input id="adm-reg-last" autocomplete="family-name" required placeholder="Apellido" class="field w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm" />
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label for="adm-reg-dni" class="block text-xs font-medium text-secondary mb-1">DNI</label>
            <input id="adm-reg-dni" type="text" inputmode="numeric" required placeholder="Sin puntos" class="field w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm tabular" />
          </div>
          <div>
            <label for="adm-reg-birth" class="block text-xs font-medium text-secondary mb-1">Fecha de nacimiento</label>
            <input id="adm-reg-birth" type="date" max="${todayDateStr}" required class="field field-date w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm tabular" />
          </div>
        </div>
        <div>
          <label for="adm-reg-email" class="block text-xs font-medium text-secondary mb-1">Mail</label>
          <input id="adm-reg-email" type="email" autocomplete="email" required placeholder="correo@ejemplo.com" class="field w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm" />
        </div>
        <div>
          <label for="adm-reg-tz-search" class="block text-xs font-medium text-secondary mb-1">País de residencia</label>
          ${renderCountrySearchPickerHTML({
    id: 'adm-reg-tz',
    selectedTz: defaultTz,
    placeholder: 'Buscar país... (ej. Argentina, España)',
    inputClass: 'field w-full min-h-[44px] pl-9 pr-10 py-2.5 rounded-xl text-sm'
  })}
        </div>
      </div>
      <div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 mt-6">
        <button type="button" onclick="closeModal()" class="btn-ghost w-full sm:w-auto min-h-[42px] px-4 py-2 rounded-xl text-xs font-medium">Cancelar</button>
        <button id="adm-reg-submit" type="submit" ${!state.isOnline ? 'disabled' : ''} class="btn-primary w-full sm:w-auto min-h-[42px] px-5 py-2 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-2 disabled:opacity-60">Crear usuario</button>
      </div>
    </form>`, { type: 'adminCreateStudent' });
}

async function handleAdminCreateStudent(e) {
  e.preventDefault();
  if (state.busy) return;
  if (state.session?.role !== 'admin') {
    toast('No tienes permisos para realizar esta acción', 'error');
    return;
  }
  if (!requireOnlineForAction('crear el usuario')) return;

  const firstName = document.getElementById('adm-reg-name')?.value.trim() || '';
  const lastName = document.getElementById('adm-reg-last')?.value.trim() || '';
  const rawDni = document.getElementById('adm-reg-dni')?.value.trim() || '';
  const dni = normalizeDni(rawDni);
  const birthDate = document.getElementById('adm-reg-birth')?.value || '';
  const email = (document.getElementById('adm-reg-email')?.value || '').trim().toLowerCase();
  const residenceTz = readCountryPickerValue('adm-reg-tz');

  if (!firstName || !lastName) { toast('Completa el nombre y apellido', 'error'); return; }
  if (dni.length < 6 || dni.length > 15) { toast('Ingresa un DNI válido (6 a 15 dígitos, sin puntos)', 'error'); return; }
  if (!birthDate) { toast('Selecciona la fecha de nacimiento', 'error'); return; }
  if (!isValidEmail(email)) { toast('Ingresa un correo electrónico válido', 'error'); return; }
  if (!residenceTz || !isValidIanaTz(residenceTz)) { toast('Selecciona el país de residencia', 'error'); return; }

  const submitBtn = document.getElementById('adm-reg-submit');
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = `${ICON.spinner}<span>Creando...</span>`;
  }
  state.busy = true;
  try {
    const fb = await getBackend();
    const newSt = await fb.createStudentAccountByAdmin({
      email,
      dni,
      firstName,
      lastName,
      birthDate,
      residenceTz
    });
    if (!_adminRawStudents.some(x => x.id === newSt.id)) {
      const { notes, ...rawProfile } = newSt;
      _adminRawStudents.push(rawProfile);
    }
    rebuildAdminStudents();
    closeModal();
    render({ silent: true });
    toast(`Consultante ${fullName(newSt)} creado correctamente. Ya puede ingresar con su DNI.`, 'success');
  } catch (err) {
    toast(formatBackendError(err, 'No se pudo crear el usuario. Intenta nuevamente.'), 'error');
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Crear usuario';
    }
  } finally {
    state.busy = false;
  }
}

// --- Ficha del Consultante ---
function openFicha(id) {
  const p = state.students.find(x => x.id === id);
  if (!p) return;
  const m = countryMeta(p.residenceTz);
  const upcoming = state.appts
    .filter(a => a.studentId === p.id && isFutureActive(a))
    .sort((a, b) => new Date(a.start) - new Date(b.start));

  openModal(`
    <div class="p-6">
      <div class="flex justify-between items-start gap-3 pb-4 border-b border-hairline">
        <div class="flex items-start gap-3 min-w-0">
          <div class="w-10 h-10 rounded-full monogram flex items-center justify-center text-xs font-semibold shrink-0 mt-0.5">${escHtml(initialsOf(p))}</div>
          <div class="min-w-0">
            <h3 class="serif text-2xl text-[#2E1A47] leading-tight">${escHtml(fullName(p))}</h3>
            <p class="text-xs text-muted mt-1 break-words leading-relaxed tabular">DNI ${escHtml(p.dni)} · Nac. ${escHtml(formatBirthDateEs(p.birthDate))}</p>
          </div>
        </div>
        <button onclick="closeModal()" aria-label="Cerrar" class="shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-muted hover:text-[#5B2E87] hover:bg-[#F7F1FC] transition">${ICON.x}</button>
      </div>

      <div class="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 py-3 rounded-2xl tint-neutral border text-xs">
        <span class="text-secondary inline-flex items-center gap-2">
          <span>Estado del proceso</span>
          <span class="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-0.5 rounded-full border ${p.processStatus === 'Alta' ? 'tint-clay' : 'tint-plum'}">
            <span class="w-1.5 h-1.5 rounded-full ${p.processStatus === 'Alta' ? 'bg-[#E26D5A]' : 'bg-[#7A49AC]'}"></span>${p.processStatus}
          </span>
        </span>
        <button onclick="toggleAltaAlumno('${p.id}')" class="btn-ghost bg-white w-full sm:w-auto min-h-[38px] px-3.5 py-1.5 rounded-xl font-medium text-xs">${p.processStatus === 'Activo' ? 'Finalizar proceso (Alta)' : 'Reactivar proceso'}</button>
      </div>

      <div class="mt-4 p-4 rounded-2xl bg-white border border-hairline">
        <div class="flex items-center justify-between gap-2 mb-2">
          <span class="text-xs font-medium text-[#2E1A47]">Próximas sesiones</span>
          <span class="text-[11px] text-muted tabular">${upcoming.length} ${upcoming.length === 1 ? 'activa' : 'activas'}</span>
        </div>
        ${upcoming.length === 0
      ? '<p class="text-xs text-muted">Sin encuentros futuros agendados.</p>'
      : `<div class="space-y-1.5 max-h-36 overflow-y-auto thin-scroll text-xs">
              ${upcoming.slice(0, 6).map(a => {
        const pA = parts(a.start, ARG_TZ);
        const pC = parts(a.start, p.residenceTz);
        const dayBadge = p.residenceTz !== ARG_TZ ? formatDayOffsetBadge(calendarDayDiff(pA.date, pC.date)) : '';
        return `<div class="flex items-center justify-between gap-2 py-1 border-b border-hairline last:border-b-0 tabular">
                  <span class="text-[#2E1A47] font-medium">${fmtDate(pA.date, ARG_TZ)} · ${pA.time} Arg</span>
                  <span class="text-muted text-[11px]">${p.residenceTz !== ARG_TZ ? `${pC.time} ${m.short}${dayBadge ? ` (${dayBadge})` : ''}` : (a.modality === 'fija' ? `Fija ${a.recurrence}` : 'Suelta')}</span>
                </div>`;
      }).join('')}
              ${upcoming.length > 6 ? `<div class="text-[11px] text-muted text-center pt-1 tabular">+${upcoming.length - 6} sesiones más</div>` : ''}
            </div>`}
      </div>

      <form onsubmit="saveAdminStudentData(event,'${p.id}')" class="mt-4 p-4 rounded-2xl bg-[#FAF7FC] border border-hairline space-y-3">
        <div class="text-xs font-medium text-[#2E1A47]">Datos de contacto y residencia</div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-[11px] font-medium text-muted mb-1">Mail</label>
            <input id="ficha-email" type="email" required value="${escHtml(p.email)}" class="field w-full min-h-[42px] px-3 py-2 rounded-xl text-sm" />
          </div>
          <div>
            <label for="ficha-tz-search" class="block text-[11px] font-medium text-muted mb-1">País de residencia</label>
            ${renderCountrySearchPickerHTML({
        id: 'ficha-tz',
        selectedTz: p.residenceTz,
        placeholder: 'Buscar país...',
        inputClass: 'field w-full min-h-[42px] pl-9 pr-9 py-2 rounded-xl text-xs font-medium'
      })}
          </div>
        </div>
        <button type="submit" class="btn-primary w-full sm:w-auto min-h-[40px] px-4 py-2 rounded-xl text-xs font-medium">Guardar datos</button>
      </form>

      <div class="mt-4">
        <label class="block text-xs font-medium text-secondary mb-1.5">Notas privadas <span class="text-muted font-normal">(solo visibles para administración)</span></label>
        <textarea id="ficha-notes" rows="3" placeholder="Observaciones o preferencias de horario..." class="field w-full p-3.5 rounded-xl text-sm leading-relaxed">${escHtml(p.notes || '')}</textarea>
        <button onclick="saveAdminNotes('${id}')" class="mt-2.5 btn-subtle w-full sm:w-auto min-h-[40px] px-4 py-2 rounded-xl text-xs font-medium">Guardar nota</button>
      </div>
    </div>`, { type: 'ficha', id });
}
async function saveAdminNotes(id) {
  if (state.busy) return;
  if (!requireOnlineForAction('guardar las notas')) return;
  const p = state.students.find(x => x.id === id);
  if (!p) { toast('No se encontró la ficha del consultante', 'error'); return; }
  const notes = document.getElementById('ficha-notes').value;

  state.busy = true;
  try {
    const fb = await getBackend();
    await fb.saveStudentPrivateNotesDoc(id, notes);
    // Confirmar actualización solo tras el guardado exitoso en la BD
    p.notes = notes;
    _adminNotesMap.set(id, notes);
    render({ silent: true });
    toast('Notas privadas guardadas y confirmadas', 'success');
  } catch (err) {
    toast(formatBackendError(err, 'No se pudieron guardar las notas'), 'error');
  } finally {
    state.busy = false;
  }
}
async function saveAdminStudentData(e, id) {
  e.preventDefault();
  if (state.busy) return;
  if (!requireOnlineForAction('actualizar los datos')) return;
  if (state.session?.role !== 'admin') { toast('No tienes permisos para realizar esta acción', 'error'); return; }
  const p = state.students.find(x => x.id === id);
  if (!p) { toast('No se encontró el consultante seleccionado', 'error'); return; }
  const email = document.getElementById('ficha-email').value.trim().toLowerCase();
  const residenceTz = readCountryPickerValue('ficha-tz');
  if (!isValidEmail(email)) { toast('Ingresa un correo electrónico válido', 'error'); return; }
  if (!residenceTz || !isValidIanaTz(residenceTz)) { toast('Selecciona un país de residencia válido', 'error'); return; }

  const rawSt = _adminRawStudents.find(x => x.id === id);
  state.busy = true;
  try {
    const fb = await getBackend();
    await fb.updateStudentProfileDoc(id, { email, residenceTz });
    // Confirmar actualización solo tras el guardado exitoso en la BD
    p.email = email;
    p.residenceTz = residenceTz;
    if (rawSt) { rawSt.email = email; rawSt.residenceTz = residenceTz; }
    openFicha(id);
    render({ silent: true });
    toast(`Datos de ${fullName(p)} guardados y confirmados (${countryMeta(p.residenceTz).short})`, 'success');
  } catch (err) {
    toast(formatBackendError(err, 'No se pudieron actualizar los datos del consultante'), 'error');
  } finally {
    state.busy = false;
  }
}
function toggleAltaAlumno(id) {
  const p = state.students.find(x => x.id === id);
  if (!p) { toast('No se encontró el consultante seleccionado', 'error'); return; }
  const goingAlta = p.processStatus === 'Activo';
  confirmAction({
    title: goingAlta ? 'Finalizar proceso (Alta)' : 'Reactivar proceso',
    message: goingAlta
      ? `¿Confirmas pasar a ${fullName(p)} a estado Alta?`
      : `¿Confirmas reactivar el proceso de ${fullName(p)}?`,
    confirmLabel: goingAlta ? 'Confirmar alta' : 'Reactivar',
    onConfirm: async () => {
      if (!requireOnlineForAction('cambiar el estado del proceso')) return;
      const nextStatus = goingAlta ? 'Alta' : 'Activo';
      const rawSt = _adminRawStudents.find(x => x.id === id);

      const fb = await getBackend();
      await fb.updateStudentStatusDoc(id, nextStatus);
      // Confirmar cambio de estado solo tras el guardado exitoso en la BD
      p.processStatus = nextStatus;
      if (rawSt) rawSt.processStatus = nextStatus;
      openFicha(id);
      render({ silent: true });
      toast(goingAlta ? 'Proceso finalizado y confirmado (Alta)' : 'Proceso reactivado y confirmado', 'success');
    }
  });
}

const MONTHS_ES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const WEEKDAYS_SHORT_ES = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'];

let _ensureActiveChipVisible = false;
let _smoothScrollActiveChip = false;
let _scrollToSlotsAfterRender = false;

function addMonthsToKey(monthKey, delta) {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function syncDateStripArrows(stripId) {
  const el = document.getElementById(stripId);
  if (!el || typeof document.querySelector !== 'function') return;
  const prevBtn = document.querySelector(`[data-strip-prev="${stripId}"]`);
  const nextBtn = document.querySelector(`[data-strip-next="${stripId}"]`);
  const maxScroll = Math.max(0, (el.scrollWidth || 0) - (el.clientWidth || 0));
  if (prevBtn) prevBtn.disabled = (el.scrollLeft || 0) <= 2;
  if (nextBtn) nextBtn.disabled = (el.scrollLeft || 0) >= maxScroll - 2;
}

function scheduleStripSync(stripId, { restoreScroll = null, ensureActive = false, smooth = false } = {}) {
  const run = () => {
    const el = document.getElementById(stripId);
    if (!el) return;
    if (typeof restoreScroll === 'number') {
      el.scrollLeft = restoreScroll;
    }
    if (ensureActive && typeof el.querySelector === 'function') {
      const activeChip = el.querySelector('[data-date-chip-active="true"]');
      if (activeChip) {
        if (typeof el.clientWidth === 'number' && el.clientWidth > 0 && typeof activeChip.offsetWidth === 'number' && activeChip.offsetWidth > 0) {
          const maxScroll = Math.max(0, (el.scrollWidth || 0) - el.clientWidth);
          const targetLeft = Math.max(0, Math.min(maxScroll, Math.round(activeChip.offsetLeft - (el.clientWidth - activeChip.offsetWidth) / 2)));
          if (smooth && typeof el.scrollTo === 'function') {
            el.scrollTo({ left: targetLeft, behavior: 'smooth' });
            setTimeout(() => syncDateStripArrows(stripId), 260);
          } else {
            el.scrollLeft = targetLeft;
          }
        } else if (typeof activeChip.scrollIntoView === 'function') {
          activeChip.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', inline: 'center', block: 'nearest' });
        }
      }
    }
    syncDateStripArrows(stripId);
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
  else run();
}

function scrollDateStrip(stripId, dir) {
  const el = document.getElementById(stripId);
  if (!el) return;
  const step = Math.max(160, Math.round((el.clientWidth || 300) * 0.75));
  if (typeof el.scrollBy === 'function') {
    el.scrollBy({ left: dir * step, behavior: 'smooth' });
  } else {
    el.scrollLeft = Math.max(0, (el.scrollLeft || 0) + dir * step);
  }
  setTimeout(() => syncDateStripArrows(stripId), 260);
}

function buildCalendarMonthHTML({ monthKey, minMonth, maxMonth, minDateStr = null, maxDateStr = null, byDate, myBookedDates = new Set(), selectedDate, todayStr, tz }) {
  const [year, month] = monthKey.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const firstDowUtc = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const leadingBlanks = (firstDowUtc + 6) % 7;
  const canPrev = Boolean(minMonth && monthKey > minMonth);
  const canNext = Boolean(maxMonth && monthKey < maxMonth);

  let monthAvailDays = 0;
  const cells = [];
  for (let i = 0; i < leadingBlanks; i++) {
    cells.push('<div aria-hidden="true"></div>');
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const count = byDate[dateStr]?.length || 0;
    const isSelected = dateStr === selectedDate;
    const isToday = dateStr === todayStr;
    const hasMyAppt = myBookedDates.has(dateStr);
    const inWindow = Boolean(
      (!minDateStr || dateStr >= minDateStr) &&
      (!maxDateStr || dateStr <= maxDateStr)
    );

    if (count > 0) {
      monthAvailDays += 1;
      const title = `${fmtDate(dateStr, tz, true)} · ${count} ${count === 1 ? 'horario disponible' : 'horarios disponibles'}${hasMyAppt ? ' · Tienes un turno reservado' : ''}`;
      cells.push(`
        <button type="button" data-calendar-date="${dateStr}" data-available="true" ${hasMyAppt ? 'data-has-my-appt="true"' : ''} onclick="selectCalendarDate('${dateStr}')" title="${escHtml(title)}" aria-label="${escHtml(title)}" aria-pressed="${isSelected ? 'true' : 'false'}"
          class="min-h-[42px] sm:min-h-[46px] rounded-xl border flex flex-col items-center justify-center gap-0.5 transition active:scale-[0.96] ${isSelected
          ? 'btn-primary border-transparent shadow-[0_6px_14px_-8px_rgba(109,59,158,0.65)]'
          : `bg-white border-[#E6D9F0] hover:border-[#9B6BCE] hover:bg-[#FAF6FD] text-[#2E1A47] ${isToday ? 'ring-1 ring-[#D46250]/70' : ''}`}">
          <span class="text-xs sm:text-[13px] font-semibold tabular leading-none">${day}</span>
          ${hasMyAppt ? `<span data-my-appt-dot="true" class="w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-white/95' : 'bg-[#D46250]'}"></span>` : ''}
        </button>`);
    } else if (inWindow) {
      const title = `${fmtDate(dateStr, tz, true)} · Sin turnos disponibles${hasMyAppt ? ' · Tienes un turno reservado' : ''}`;
      cells.push(`
        <button type="button" data-calendar-date="${dateStr}" data-available="false" ${hasMyAppt ? 'data-has-my-appt="true"' : ''} onclick="selectCalendarDate('${dateStr}')" title="${escHtml(title)}" aria-label="${escHtml(title)}" aria-pressed="${isSelected ? 'true' : 'false'}"
          class="min-h-[42px] sm:min-h-[46px] rounded-xl border flex flex-col items-center justify-center gap-0.5 text-xs tabular transition active:scale-[0.96] ${isSelected
          ? 'bg-[#EDE4F6] border-[#9B6BCE] text-[#4C2474] font-semibold'
          : `bg-[#FAF7FC]/60 border-transparent hover:border-[#DFCCE8] hover:bg-white/80 ${isToday ? 'text-[#5B2E87] font-semibold ring-1 ring-[#E6D9F0]' : 'text-[#9B8BA8] font-medium'}`}">
          <span class="leading-none">${day}</span>
          ${hasMyAppt ? `<span data-my-appt-dot="true" class="w-1.5 h-1.5 rounded-full bg-[#D46250]"></span>` : ''}
        </button>`);
    } else if (hasMyAppt) {
      const title = `${fmtDate(dateStr, tz, true)} · Tienes un turno reservado`;
      cells.push(`
        <div data-calendar-date="${dateStr}" data-available="false" data-has-my-appt="true" aria-disabled="true" title="${escHtml(title)}"
          class="min-h-[42px] sm:min-h-[46px] rounded-xl flex flex-col items-center justify-center gap-0.5 text-xs tabular select-none ${isToday ? 'text-[#5B2E87] font-semibold ring-1 ring-[#E6D9F0]' : 'text-[#8E7B9F] font-medium'}">
          <span class="leading-none">${day}</span>
          <span data-my-appt-dot="true" class="w-1.5 h-1.5 rounded-full bg-[#D46250]"></span>
        </div>`);
    } else {
      cells.push(`
        <div data-calendar-date="${dateStr}" data-available="false" aria-disabled="true" class="min-h-[42px] sm:min-h-[46px] rounded-xl flex flex-col items-center justify-center text-xs tabular select-none ${isToday ? 'text-[#A08EB0] font-medium ring-1 ring-[#E6D9F0]' : 'text-[#C6BAD1]'}">
          ${day}
        </div>`);
    }
  }

  return `
    <div class="mt-3 p-3.5 sm:p-4 rounded-2xl bg-[#FAF7FC] border border-hairline">
      <div class="flex items-center justify-between gap-2 mb-3">
        <button type="button" ${canPrev ? '' : 'disabled'} onclick="shiftCalendarMonth(-1)" aria-label="Mes anterior"
          class="btn-ghost bg-white w-8 h-8 rounded-xl flex items-center justify-center shrink-0 disabled:opacity-30 disabled:cursor-not-allowed">${ICON.arrowLeft}</button>
        <div class="text-center min-w-0">
          <div class="text-sm font-semibold text-[#2E1A47] leading-tight">${MONTHS_ES[month - 1]} ${year}</div>
          <div class="text-[11px] text-muted tabular mt-0.5">${monthAvailDays} ${monthAvailDays === 1 ? 'día con turnos' : 'días con turnos'}</div>
        </div>
        <button type="button" ${canNext ? '' : 'disabled'} onclick="shiftCalendarMonth(1)" aria-label="Mes siguiente"
          class="btn-ghost bg-white w-8 h-8 rounded-xl flex items-center justify-center shrink-0 disabled:opacity-30 disabled:cursor-not-allowed">${ICON.arrowRight}</button>
      </div>

      <div class="grid grid-cols-7 gap-1 sm:gap-1.5 mb-1.5">
        ${WEEKDAYS_SHORT_ES.map(w => `<div class="text-center text-[10px] font-medium uppercase tracking-wider text-muted py-1">${w}</div>`).join('')}
      </div>

      <div class="grid grid-cols-7 gap-1 sm:gap-1.5">
        ${cells.join('')}
      </div>

      <div data-calendar-legend="true" class="mt-3 pt-2.5 border-t border-hairline flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
        <div class="flex flex-wrap items-center gap-3">
          <span class="inline-flex items-center gap-1.5"><span class="w-3 h-3 rounded-[4px] bg-white border border-[#D7C4E7]"></span>Disponible</span>
          <span class="inline-flex items-center gap-1.5"><span class="w-3 h-3 rounded-[4px] bg-[#6D3B9E]"></span>Seleccionado</span>
          <span class="inline-flex items-center gap-1.5"><span class="w-1.5 h-1.5 rounded-full bg-[#D46250]"></span>Tu turno</span>
        </div>
        <span>Toca cualquier día para consultar horarios</span>
      </div>
    </div>`;
}

// --- Helpers de navegación / estado UI ---
let _animateMobileAuthDrawer = false;
function setAuthTab(tab) {
  if (tab === 'register') {
    const typedDni = (document.getElementById('log-dni')?.value || state.loginDni || '').trim();
    if (typedDni && !state.regDraft?.dni) {
      state.regDraft = { ...(state.regDraft || {}), dni: typedDni };
    }
  }
  state.authTab = tab;
  state.showAdminLogin = false;
  state.showAdminRecovery = false;
  saveUiPrefs();
  render({ silent: state.mobileAuthOpen });
}
function toggleAdminLogin(show) {
  state.showAdminLogin = Boolean(show);
  state.showAdminRecovery = false;
  state.showAdminPass = false;
  state.adminRecoveryEmail = ADMIN_EMAIL;
  render({ silent: state.mobileAuthOpen });
}
function toggleAdminPassVisibility() {
  const emailVal = document.getElementById('adm-email')?.value;
  if (typeof emailVal === 'string') state.adminEmail = emailVal;
  const passEl = document.getElementById('adm-pass');
  state.showAdminPass = !state.showAdminPass;
  if (passEl) {
    passEl.type = state.showAdminPass ? 'text' : 'password';
    const btn = document.getElementById('adm-pass-toggle');
    if (btn) {
      btn.setAttribute('aria-label', state.showAdminPass ? 'Ocultar contraseña' : 'Mostrar contraseña');
      btn.innerHTML = state.showAdminPass ? ICON.eyeOff : ICON.eye;
    }
    return;
  }
  render({ silent: true });
}
function toggleAdminRecovery(show) {
  state.showAdminRecovery = Boolean(show);
  if (state.showAdminRecovery) {
    const typed = (document.getElementById('adm-email')?.value || state.adminEmail || '').trim().toLowerCase();
    state.adminRecoveryEmail = isValidEmail(typed) ? typed : (state.adminRecoveryEmail || ADMIN_EMAIL);
  }
  render({ silent: true });
}
function openAdminRecovery() {
  toggleAdminRecovery(true);
}
function setAdminRecoveryEmail(val) {
  state.adminRecoveryEmail = val;
}
function openMobileAuthPanel(tab) {
  if (tab === 'login' || tab === 'register') {
    state.authTab = tab;
    state.showAdminLogin = false;
    saveUiPrefs();
  }
  _animateMobileAuthDrawer = !state.mobileAuthOpen;
  state.mobileAuthOpen = true;
  render({ silent: true });
}
function closeMobileAuthPanel() {
  if (!state.mobileAuthOpen) return;
  state.mobileAuthOpen = false;
  render({ silent: true });
}
function toggleMobileAuthPanel() {
  if (state.mobileAuthOpen) closeMobileAuthPanel();
  else openMobileAuthPanel();
}
function setStudentTab(tab) {
  state.studentTab = tab;
  state.bookingSlot = null;
  state.bookingIdempotencyKey = null;
  state.uncertainBooking = null;
  state.receipt = null;
  saveUiPrefs();
  if (state.pendingBuildUpdate && applyPendingBuildUpdateIfSafe().action === 'reloaded') return;
  render();
  if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') window.scrollTo(0, 0);
}
function setAdminTab(tab) {
  if (tab !== 'settings') clearWeeklyBlockDrafts();
  state.adminTab = tab;
  saveUiPrefs();
  if (state.pendingBuildUpdate && applyPendingBuildUpdateIfSafe().action === 'reloaded') return;
  render();
  if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') window.scrollTo(0, 0);
}
function setSelectedDate(d) {
  state.selectedDate = d;
  if (d) state.calendarMonth = d.slice(0, 7);
  render({ silent: true });
}
function toggleShowAllDates() {
  state.showAllDates = !state.showAllDates;
  if (state.showAllDates && state.selectedDate) {
    state.calendarMonth = state.selectedDate.slice(0, 7);
  } else if (!state.showAllDates) {
    _ensureActiveChipVisible = true;
  }
  render({ silent: true });
}
function shiftCalendarMonth(delta) {
  const base = state.calendarMonth || (state.selectedDate ? state.selectedDate.slice(0, 7) : parts(new Date(), state.viewTz).date.slice(0, 7));
  state.calendarMonth = addMonthsToKey(base, delta);
  render({ silent: true });
}
function selectCalendarDate(d) {
  state.selectedDate = d;
  if (d) state.calendarMonth = d.slice(0, 7);
  _ensureActiveChipVisible = true;
  _smoothScrollActiveChip = !state.showAllDates;
  _scrollToSlotsAfterRender = true;
  render({ silent: true });
}
function selectBookingSlot(start, end) {
  state.bookingSlot = { start, end };
  state.bookingIdempotencyKey = createIdempotencyKey('bk');
  state.bookingMod = 'suelta';
  state.bookingNote = '';
  state.uncertainBooking = null;
  render();
}
function clearBookingSlot() {
  state.bookingSlot = null;
  state.bookingIdempotencyKey = null;
  state.uncertainBooking = null;
  if (state.pendingBuildUpdate && applyPendingBuildUpdateIfSafe().action === 'reloaded') return;
  render();
}
function clearReceipt() {
  state.receipt = null;
  if (state.pendingBuildUpdate && applyPendingBuildUpdateIfSafe().action === 'reloaded') return;
  render();
}
function setAdminDay(d) { state.adminDay = d; saveUiPrefs(); render(); }
function jumpToAdminDate(d) {
  if (!d) return;
  state.adminTab = 'agenda';
  state.adminDay = d;
  saveUiPrefs();
  render();
}
function shiftAdminDay(delta) { state.adminDay = addDays(state.adminDay, delta, ARG_TZ); saveUiPrefs(); render(); }
function goToTodayAdmin() { state.adminDay = parts(new Date(), ARG_TZ).date; saveUiPrefs(); render(); }
function setCompareTz(tz) { state.compareTz = tz; saveUiPrefs(); render(); toast(tz ? 'Comparando con ' + countryMeta(tz).short : 'Solo Argentina'); }
function setPatientSearch(val) {
  state.patientSearch = val;
  if (!patchAdminPatientsInPlace()) {
    render();
  }
}
function clearPatientSearch() {
  state.patientSearch = '';
  const input = document.getElementById('admin-patients-search');
  if (input) {
    input.value = '';
    if (typeof input.focus === 'function') input.focus();
  }
  if (!patchAdminPatientsInPlace()) {
    render();
  }
}
async function copyAdminDaySummary() {
  const text = buildDailyAgendaSummaryText({
    dateStr: state.adminDay,
    appts: state.appts,
    students: state.students,
    countries: getActiveCountries()
  });
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      toast('Resumen del día copiado al portapapeles', 'success');
    } else {
      throw new Error('no-clipboard');
    }
  } catch {
    openModal(`
      <div class="p-6">
        <div class="flex justify-between items-start gap-3">
          <h3 class="serif text-2xl text-[#2E1A47]">Resumen del día</h3>
          <button type="button" onclick="closeModal()" aria-label="Cerrar" class="shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-muted hover:text-[#5B2E87] hover:bg-[#F7F1FC] transition">${ICON.x}</button>
        </div>
        <textarea readonly rows="8" class="field w-full mt-4 p-3 rounded-xl text-xs font-mono leading-relaxed">${escHtml(text)}</textarea>
      </div>`, { type: 'copySummary' });
  }
}
function goToAuth(tab) {
  state.authTab = tab;
  state.showAdminLogin = false;
  saveUiPrefs();
  const isMobileViewport = typeof window !== 'undefined' && typeof window.innerWidth === 'number' && window.innerWidth < 1024;
  if (isMobileViewport) {
    _animateMobileAuthDrawer = !state.mobileAuthOpen;
    state.mobileAuthOpen = true;
    render({ silent: true });
    return;
  }
  render();
  const el = document.getElementById('auth-panel');
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// =========================================================
// RENDERIZADO
// =========================================================
let _renderSilent = false;
const viewAnimClass = () => (_renderSilent ? '' : ' animate-in');

function hasMobileBottomNav() {
  return Boolean(!state.loading && (state.session?.role === 'student' || state.session?.role === 'admin'));
}

function getMobileBottomNavHTML() {
  if (!hasMobileBottomNav()) return '';

  const renderItem = ({ label, icon, active, onClick, badge = 0, ariaLabel = '' }) => `
    <button type="button" onclick="${onClick}" ${active ? 'aria-current="page"' : ''} ${ariaLabel ? `aria-label="${escHtml(ariaLabel)}"` : ''}
      class="min-h-[52px] px-2 py-1.5 rounded-xl border flex flex-col items-center justify-center gap-1 transition active:scale-[0.97] ${active ? 'bg-[#F5EFF9] text-[#5B2E87] border-[#E2D3EE] shadow-[0_1px_3px_rgba(46,26,71,0.06)]' : 'text-muted hover:text-[#2E1A47] border-transparent'}">
      <span class="relative inline-flex items-center justify-center">
        ${icon}
        ${badge > 0 ? `<span class="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full text-[10px] font-semibold leading-none inline-flex items-center justify-center tabular ${active ? 'bg-[#D46250] text-white' : 'bg-[#FFF2EE] text-[#C8533F] border border-[#F3CBBF]'}">${badge}</span>` : ''}
      </span>
      <span class="text-[11px] leading-none truncate max-w-full ${active ? 'font-semibold' : 'font-medium'}">${label}</span>
    </button>`;

  let itemsHTML = '';
  if (state.session.role === 'student') {
    const st = currentStudent();
    const futureCount = st
      ? state.appts.filter(a => a.studentId === st.id && isFutureActive(a)).length
      : 0;
    const activeTab = state.receipt ? 'book' : state.studentTab;
    itemsHTML = [
      renderItem({ label: 'Reservar', icon: ICON.navCalendar, active: activeTab === 'book', onClick: "setStudentTab('book')" }),
      renderItem({ label: 'Mis turnos', icon: ICON.navAppointments, active: activeTab === 'my', onClick: "setStudentTab('my')", badge: futureCount, ariaLabel: `Mis turnos (${futureCount})` }),
      renderItem({ label: 'Mi perfil', icon: ICON.navUser, active: activeTab === 'profile', onClick: "setStudentTab('profile')" })
    ].join('');
  } else {
    itemsHTML = [
      renderItem({ label: 'Agenda', icon: ICON.navCalendar, active: state.adminTab === 'agenda', onClick: "setAdminTab('agenda')" }),
      renderItem({ label: 'Consultantes', icon: ICON.navUsers, active: state.adminTab === 'patients', onClick: "setAdminTab('patients')" }),
      renderItem({ label: 'Horarios', icon: ICON.navSliders, active: state.adminTab === 'settings', onClick: "setAdminTab('settings')" })
    ].join('');
  }

  return `
    <nav id="mobile-bottom-nav" aria-label="Navegación principal"
      class="mobile-bottom-nav sm:hidden fixed bottom-0 inset-x-0 z-30 bg-[#FCF9FB]/95 backdrop-blur-md border-t border-hairline">
      <div class="max-w-lg mx-auto grid grid-cols-3 gap-1.5 px-2.5 py-1.5">
        ${itemsHTML}
      </div>
    </nav>`;
}

function render(options = {}) {
  _renderSilent = Boolean(options?.silent);
  try {
    syncWhatsAppFloat();
    document.body?.classList?.toggle('has-mobile-nav', hasMobileBottomNav());
    document.body?.classList?.toggle('mobile-auth-open', Boolean(!state.loading && !state.session && state.mobileAuthOpen));

    if (state.loading) {
      document.getElementById('app').innerHTML = `
        <div class="min-h-screen flex flex-col items-center justify-center px-4 text-center animate-in">
          <img src="/images/logo.png" alt="Flavia Intorre · Bienestar Integral" width="112" height="112" class="w-24 h-24 sm:w-28 sm:h-28 rounded-full object-contain mb-4 drop-shadow-[0_4px_14px_rgba(46,26,71,0.08)]" />
          <p class="serif text-xl text-[#2E1A47]">Cargando tu espacio...</p>
          <p class="text-xs text-muted mt-1">Preparando tu agenda</p>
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
            <img src="/images/logo.png" alt="Flavia Intorre · Bienestar Integral" width="80" height="80" class="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-contain mx-auto drop-shadow-[0_2px_8px_rgba(46,26,71,0.06)]" />
            <h2 class="serif text-2xl text-[#2E1A47] mt-4">Cuenta sin ficha asignada</h2>
            <p class="text-xs text-secondary mt-2 leading-relaxed">
              Iniciaste sesión con ${label}, pero esta cuenta aún no tiene un perfil asignado. Contacta a Flavia Intorre si necesitas asistencia.
            </p>
            <button onclick="logout()" class="btn-primary w-full min-h-[44px] py-2.5 rounded-xl text-xs font-medium mt-5">Cerrar sesión</button>
          </div>
        </div>`;
      return;
    }

    const prevStripEl = document.getElementById('student-date-strip');
    const prevStripScroll = prevStripEl ? (prevStripEl.scrollLeft || 0) : null;

    const st = currentStudent();
    document.getElementById('app').innerHTML = `
      <header class="bg-[#FCF9FB]/85 backdrop-blur-md border-b border-hairline sticky top-0 z-30">
        <div class="max-w-5xl mx-auto px-4 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-3">
          <div class="flex items-center gap-2.5 sm:gap-3 min-w-0">
            ${st ? `
              <div class="w-9 h-9 rounded-full monogram flex items-center justify-center text-xs font-semibold shrink-0">${escHtml(initialsOf(st))}</div>
              <div class="min-w-0">
                <div class="serif text-base sm:text-lg leading-tight truncate text-[#2E1A47]">${escHtml(fullName(st))}</div>
                <div class="text-[11px] text-muted truncate flex items-center gap-1.5"><span>${escHtml(countryMeta(st.residenceTz).short)}</span></div>
              </div>
            ` : `
              <img src="/images/logo.png" alt="Flavia Intorre · Bienestar Integral" width="36" height="36" class="w-9 h-9 rounded-full object-contain shrink-0 drop-shadow-[0_2px_6px_rgba(46,26,71,0.06)]" />
              <div class="min-w-0">
                <div class="serif text-base sm:text-lg leading-tight truncate text-[#2E1A47]">Panel de Administración</div>
              </div>
            `}
          </div>
          <div class="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button onclick="logout()" class="btn-ghost bg-white px-3.5 py-1.5 min-h-[36px] rounded-xl text-xs font-medium inline-flex items-center gap-1.5">${ICON.logOut}<span>Salir</span></button>
          </div>
        </div>
      </header>
      <main class="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-9${viewAnimClass()}">${!state.isOnline ? '<div id="offline-banner" role="alert" class="mb-4 px-4 py-3 rounded-2xl bg-[#FFF3F0] border border-[#F2CAC2] text-[#8F3A2B] text-xs font-medium flex items-center justify-between gap-3"><span>Sin conexión a internet. Las reservas y cambios están bloqueados hasta recuperar la red.</span></div>' : ''}${state.uncertainBooking ? '<div id="uncertain-booking-banner" role="status" class="mb-4 px-4 py-3 rounded-2xl tint-clay border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"><span>Se cortó la conexión durante tu reserva. Verifica el estado antes de volver a reservar para evitar duplicados.</span><button type="button" onclick="reconcileUncertainBooking()" class="btn-ghost bg-white min-h-[34px] px-3 py-1 rounded-xl text-xs font-medium shrink-0">Verificar estado</button></div>' : ''}${state.session.role === 'student' ? getStudentHTML() : getAdminHTML()}</main>
      ${getMobileBottomNavHTML()}`;

    const ensureActive = _ensureActiveChipVisible || prevStripScroll === null;
    const smoothChip = _smoothScrollActiveChip;
    _ensureActiveChipVisible = false;
    _smoothScrollActiveChip = false;
    scheduleStripSync('student-date-strip', {
      restoreScroll: prevStripScroll,
      ensureActive,
      smooth: smoothChip
    });

    if (_scrollToSlotsAfterRender) {
      _scrollToSlotsAfterRender = false;
      const slotsEl = document.getElementById('student-day-slots');
      if (slotsEl && typeof slotsEl.scrollIntoView === 'function') {
        slotsEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }
  } finally {
    _renderSilent = false;
  }
}

function renderLanding() {
  const allRegCountries = getAllCountries();
  const hasDraftTz = Boolean(state.regDraft && Object.prototype.hasOwnProperty.call(state.regDraft, 'residenceTz'));
  const defaultRegTz = hasDraftTz
    ? (state.regDraft.residenceTz || '')
    : (resolveCountryByTz(detectedTz, allRegCountries)?.tz || '');
  const draft = state.regDraft || {};
  const todayDateStr = parts(new Date(), ARG_TZ).date;
  const animateDrawer = _animateMobileAuthDrawer;
  _animateMobileAuthDrawer = false;
  const hasDbRules = state.rulesLoadedFromDb;

  document.getElementById('app').innerHTML = `
    <header class="bg-[#FCF9FB]/85 backdrop-blur-md border-b border-hairline sticky top-0 z-30">
      <div class="max-w-6xl mx-auto px-4 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-3">
        <div class="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <img src="/images/logo.png" alt="Flavia Intorre · Bienestar Integral" width="48" height="48" class="w-10 h-10 sm:w-12 sm:h-12 rounded-full object-contain shrink-0 drop-shadow-[0_2px_6px_rgba(46,26,71,0.06)]" />
          <span class="serif text-[1.05rem] sm:text-xl leading-tight text-[#2E1A47] truncate">Terapia Familiar y Consejería</span>
        </div>
        <div class="hidden lg:inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/80 border border-hairline text-[11px] text-secondary shrink-0">
          <span class="text-[#7D4EB0]">${ICON.globe}</span>
          <span>Sesiones online</span>
        </div>
        <button id="mobile-auth-trigger" type="button" onclick="toggleMobileAuthPanel()"
          aria-haspopup="dialog" aria-expanded="${state.mobileAuthOpen ? 'true' : 'false'}" aria-controls="auth-panel"
          aria-label="${state.mobileAuthOpen ? 'Cerrar panel de ingreso' : 'Ingresar o crear usuario'}"
          title="Ingresar"
          class="lg:hidden inline-flex items-center gap-1.5 min-h-[40px] pl-1.5 pr-3 py-1 rounded-full border transition active:scale-[0.97] shrink-0 ${state.mobileAuthOpen ? 'bg-[#6D3B9E] border-[#5A2E86] text-white shadow-[0_6px_16px_-6px_rgba(109,59,158,0.55)]' : 'bg-[#F7F1FC] hover:bg-[#EFE4F9] border-[#DFCCE8] text-[#5B2E87] shadow-[0_1px_3px_rgba(46,26,71,0.06)]'}">
          <span class="w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${state.mobileAuthOpen ? 'bg-white/15 text-white' : 'bg-white border border-[#E5D7EF] text-[#6D3B9E]'}">${ICON.navUser}</span>
          <span class="text-xs font-medium leading-none">Ingresar</span>
        </button>
      </div>
    </header>

    <main class="max-w-6xl mx-auto px-4 sm:px-6 py-7 sm:py-12 lg:py-14 grid lg:grid-cols-12 gap-8 lg:gap-12 items-start${viewAnimClass()}">
      <!-- Columna editorial -->
      <section class="lg:col-span-7 space-y-8 sm:space-y-10">
        <div>
          <h1 class="serif text-[2rem] sm:text-[2.75rem] text-[#2E1A47] leading-[1.14] font-normal">
            Un espacio de escucha <em class="italic text-[#6D3B9E]">sereno</em> y cercano, en el país que estés.
          </h1>
          <p class="text-secondary mt-4 sm:mt-5 leading-relaxed text-sm sm:text-[15px] max-w-xl">
            <strong class="text-[#2E1A47] font-semibold">Flavia Intorre</strong> — Licenciada en Terapia Familiar y Consejería, especialista en neuropsicoeducación, reprogramación de traumas e inteligencia emocional. Acompaño procesos individuales, de pareja y familias desde la terapia familiar sistémica, integrando una mirada espiritual arraigada en principios bíblicos y de gracia para restaurar vínculos, resignificar historias y construir cambios sostenibles.
          </p>
        </div>

        <!-- Fotografías serenas -->
        <div class="grid grid-cols-2 gap-3.5 sm:gap-5">
          <figure class="group">
            <div class="aspect-[4/5] rounded-2xl overflow-hidden bg-[#F4EEF9] border border-hairline shadow-[0_12px_28px_-18px_rgba(46,26,71,0.22)] ring-1 ring-inset ring-[#2E1A47]/5">
              <img src="/images/flavia-1.jpg" width="900" height="1192" decoding="async" fetchpriority="high" alt="Flavia Intorre en sesión online" class="w-full h-full object-cover object-[50%_30%] transition duration-700 group-hover:scale-[1.025]" />
            </div>
          </figure>
          <figure class="group">
            <div class="aspect-[4/5] rounded-2xl overflow-hidden bg-[#FFF3EF] border border-hairline shadow-[0_12px_28px_-18px_rgba(46,26,71,0.22)] ring-1 ring-inset ring-[#2E1A47]/5">
              <img src="/images/flavia-2.jpg" width="900" height="1194" decoding="async" fetchpriority="high" alt="Espacio de acompañamiento online de Flavia Intorre" class="w-full h-full object-cover object-[50%_25%] transition duration-700 group-hover:scale-[1.025]" />
            </div>
          </figure>
        </div>

        <!-- Detalles editoriales con línea fina -->
        <div class="grid sm:grid-cols-3 gap-6 pt-6 border-t border-hairline">
          <div class="space-y-1">
            <div class="flex items-center gap-2">
              <span class="text-[11px] font-semibold tracking-[0.1em] text-[#D46250] tabular">01</span>
              <span class="h-px w-5 bg-[#F3CBBF]"></span>
            </div>
            <div class="text-sm font-medium text-[#2E1A47] pt-0.5">Tu hora local</div>
            <p class="text-xs text-muted leading-relaxed">Conversión exacta al país donde resides, incluyendo cambios horarios estacionales.</p>
          </div>
          <div class="space-y-1">
            <div class="flex items-center gap-2">
              <span class="text-[11px] font-semibold tracking-[0.1em] text-[#7D4EB0] tabular">02</span>
              <span class="h-px w-5 bg-[#DECBE9]"></span>
            </div>
            <div class="text-sm font-medium text-[#2E1A47] pt-0.5">Modalidad flexible</div>
            <p class="text-xs text-muted leading-relaxed">${hasDbRules && state.rules.duration ? `Sesiones sueltas o espacios fijos semanales de ${state.rules.duration} minutos.` : 'Sesiones sueltas o espacios fijos semanales adaptados a tu proceso.'}</p>
          </div>
          <div class="space-y-1">
            <div class="flex items-center gap-2">
              <span class="text-[11px] font-semibold tracking-[0.1em] text-[#D46250] tabular">03</span>
              <span class="h-px w-5 bg-[#F3CBBF]"></span>
            </div>
            <div class="text-sm font-medium text-[#2E1A47] pt-0.5">Gestión simple</div>
            <p class="text-xs text-muted leading-relaxed">${hasDbRules && state.rules.minHours != null ? `Recordatorio por WhatsApp, calendario, cambios y cancelaciones hasta ${state.rules.minHours} hs antes.` : 'Recordatorio por WhatsApp, calendario y gestión flexible de tus turnos.'}</p>
          </div>
        </div>
      </section>

      <!-- Panel de acceso: lateral derecho deslizable en mobile, columna derecha sticky en desktop -->
      <div id="auth-drawer-backdrop"
        onclick="if (event.target.id === 'auth-drawer-backdrop') closeMobileAuthPanel()"
        class="${state.mobileAuthOpen
      ? 'fixed inset-0 z-50 flex justify-end bg-[#2E1A47]/35 backdrop-blur-[3px]'
      : 'hidden'} lg:block lg:col-span-5 lg:sticky lg:top-24 lg:inset-auto lg:z-auto lg:bg-transparent lg:backdrop-blur-none">
        <aside id="auth-panel"
          class="scroll-mt-24 surface w-[min(92vw,400px)] lg:w-auto h-full lg:h-auto max-h-[100dvh] lg:max-h-none overflow-y-auto lg:overflow-visible overscroll-contain thin-scroll rounded-l-3xl rounded-r-none lg:rounded-3xl p-5 sm:p-7 lg:p-8 safe-pb lg:pb-8 ${animateDrawer ? 'animate-drawer-right' : ''}">
          <!-- Encabezado de cierre solo mobile -->
          <div class="lg:hidden flex items-center justify-between gap-3 pb-4 mb-5 border-b border-hairline">
            <div class="flex items-center gap-2.5 min-w-0">
              <span class="w-8 h-8 rounded-full bg-[#F7F1FC] border border-[#DFCCE8] text-[#6D3B9E] flex items-center justify-center shrink-0">${ICON.navUser}</span>
              <div class="min-w-0">
                <div class="text-xs font-semibold text-[#2E1A47] leading-tight truncate">Acceso online</div>
                <div class="text-[11px] text-muted leading-tight truncate">Flavia Intorre</div>
              </div>
            </div>
            <button type="button" onclick="closeMobileAuthPanel()" aria-label="Cerrar panel de ingreso"
              class="shrink-0 w-9 h-9 rounded-full flex items-center justify-center text-muted hover:text-[#5B2E87] hover:bg-[#F7F1FC] transition">${ICON.x}</button>
          </div>

          ${!state.isOnline ? '<div role="alert" class="mb-4 px-3.5 py-2.5 rounded-xl bg-[#FFF3F0] border border-[#F2CAC2] text-[#8F3A2B] text-[11px] font-medium leading-relaxed">Sin conexión a internet. Reconéctate para ingresar o crear tu usuario.</div>' : ''}

          ${state.showAdminLogin ? (state.showAdminRecovery ? `
            <button type="button" onclick="toggleAdminRecovery(false)" class="inline-flex items-center gap-1.5 min-h-[36px] sm:min-h-[32px] text-xs text-[#6D3B9E] hover:text-[#4C2474] font-medium mb-4 transition">
              ${ICON.arrowLeft}<span>Volver al ingreso</span>
            </button>
            <h2 class="serif text-2xl text-[#2E1A47]">Recuperar contraseña</h2>
            <p class="text-xs text-muted mt-1 leading-relaxed">Te enviaremos un enlace al correo que indiques para establecer una nueva contraseña.</p>
            <form onsubmit="handleForgotPassword(event)" class="mt-5 space-y-4">
              <div>
                <label for="adm-recovery-email" class="block text-xs font-medium text-secondary mb-1.5">Mail de recuperación</label>
                <input id="adm-recovery-email" type="email" autocomplete="email" required value="${escHtml(state.adminRecoveryEmail || '')}" oninput="setAdminRecoveryEmail(this.value)" placeholder="contacto@consejeriafamiliar.online" class="field w-full min-h-[46px] sm:min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm" />
                ${ADMIN_EMAIL ? '<p class="text-[11px] text-muted mt-1.5 leading-relaxed">Viene preestablecido el correo configurado, pero podés editarlo si querés usar otro.</p>' : ''}
              </div>
              <button type="submit" ${state.busy || !state.isOnline ? 'disabled' : ''} class="btn-primary w-full min-h-[46px] py-3 rounded-xl font-medium text-sm mt-1 inline-flex items-center justify-center gap-2 disabled:opacity-60">${state.busy ? `${ICON.spinner}<span>Enviando enlace...</span>` : 'Enviar enlace por mail'}</button>
            </form>
          ` : `
            <button type="button" onclick="toggleAdminLogin(false)" class="inline-flex items-center gap-1.5 min-h-[36px] sm:min-h-[32px] text-xs text-[#6D3B9E] hover:text-[#4C2474] font-medium mb-4 transition">
              ${ICON.arrowLeft}<span>Volver al ingreso con DNI</span>
            </button>
            <h2 class="serif text-2xl text-[#2E1A47]">Acceso administración</h2>
            <p class="text-xs text-muted mt-1">Panel exclusivo para Flavia Intorre.</p>
            <form onsubmit="handleAdminLogin(event)" class="mt-5 space-y-4">
              <div>
                <label for="adm-email" class="block text-xs font-medium text-secondary mb-1.5">${ADMIN_DNI ? 'DNI o Mail' : 'Mail'}</label>
                <input id="adm-email" type="${ADMIN_DNI ? 'text' : 'email'}" autocomplete="username" required value="${escHtml(state.adminEmail || '')}" placeholder="${ADMIN_DNI ? 'Ej. 23939605' : 'contacto@consejeriafamiliar.online'}" class="field w-full min-h-[46px] sm:min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm tabular" />
              </div>
              <div>
                <div class="flex items-center justify-between mb-1.5">
                  <label for="adm-pass" class="block text-xs font-medium text-secondary">Contraseña</label>
                  <button type="button" onclick="openAdminRecovery()" class="text-[11px] text-[#6D3B9E] hover:underline font-medium">¿Olvidaste tu contraseña?</button>
                </div>
                <div class="relative">
                  <input id="adm-pass" type="${state.showAdminPass ? 'text' : 'password'}" autocomplete="current-password" minlength="6" required placeholder="••••••••" class="field w-full min-h-[46px] sm:min-h-[44px] pl-3.5 pr-11 py-2.5 rounded-xl text-sm" />
                  <button id="adm-pass-toggle" type="button" onclick="toggleAdminPassVisibility()" aria-label="${state.showAdminPass ? 'Ocultar contraseña' : 'Mostrar contraseña'}" class="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-muted hover:text-[#5B2E87] hover:bg-[#F7F1FC] transition">${state.showAdminPass ? ICON.eyeOff : ICON.eye}</button>
                </div>
              </div>
              <button type="submit" ${state.busy || !state.isOnline ? 'disabled' : ''} class="btn-primary w-full min-h-[46px] py-3 rounded-xl font-medium text-sm mt-1 inline-flex items-center justify-center gap-2 disabled:opacity-60">${state.busy ? `${ICON.spinner}<span>Ingresando...</span>` : 'Ingresar al panel'}</button>
            </form>
          `) : `
            <div role="tablist" aria-label="Tipo de acceso" class="grid grid-cols-2 p-1 rounded-xl bg-[#F6F0FA] border border-[#E8DCF1] mb-6">
              <button type="button" role="tab" aria-selected="${state.authTab === 'login' ? 'true' : 'false'}" onclick="setAuthTab('login')" class="min-h-[40px] sm:min-h-[38px] py-2 text-xs font-medium rounded-lg transition ${state.authTab === 'login' ? 'bg-white text-[#5B2E87] border border-[#E2D3EE] shadow-[0_1px_3px_rgba(46,26,71,0.06)]' : 'text-muted hover:text-[#2E1A47] border border-transparent'}">Ingresar</button>
              <button type="button" role="tab" aria-selected="${state.authTab === 'register' ? 'true' : 'false'}" onclick="setAuthTab('register')" class="min-h-[40px] sm:min-h-[38px] py-2 text-xs font-medium rounded-lg transition ${state.authTab === 'register' ? 'bg-white text-[#5B2E87] border border-[#E2D3EE] shadow-[0_1px_3px_rgba(46,26,71,0.06)]' : 'text-muted hover:text-[#2E1A47] border border-transparent'}">Crear usuario</button>
            </div>

            ${state.authTab === 'login' ? `
              <h2 class="serif text-2xl text-[#2E1A47]">Ingresar con tu DNI</h2>
              <p class="text-xs text-muted mt-1 leading-relaxed">Sin contraseñas. Consulta horarios disponibles y gestiona tus sesiones.</p>
              <form onsubmit="handleLogin(event)" class="mt-5 space-y-4">
                <div>
                  <label for="log-dni" class="block text-xs font-medium text-secondary mb-1.5">DNI</label>
                  <input id="log-dni" type="text" inputmode="numeric" autocomplete="off" required value="${escHtml(state.loginDni || '')}" placeholder="Ej. 34567890 (sin puntos)" class="field w-full min-h-[46px] sm:min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm tabular" />
                </div>
                <button type="submit" ${state.busy || !state.isOnline ? 'disabled' : ''} class="btn-primary w-full min-h-[46px] py-3 rounded-xl font-medium text-sm mt-1 inline-flex items-center justify-center gap-2 disabled:opacity-60">${state.busy ? `${ICON.spinner}<span>Ingresando...</span>` : 'Ingresar'}</button>
              </form>
              <p class="text-[11px] text-muted mt-4 text-center">
                ¿Es tu primera vez?
                <button type="button" onclick="setAuthTab('register')" class="text-[#6D3B9E] hover:underline font-medium ml-0.5 py-1">Crear sesión con tus datos</button>
              </p>
            ` : `
              <h2 class="serif text-2xl text-[#2E1A47]">Crear usuario</h2>
              <p class="text-xs text-muted mt-1 leading-relaxed">Completa tus datos una sola vez, sin contraseñas. Luego ingresarás solo con tu DNI.</p>
              <form onsubmit="handleRegister(event)" class="mt-5 space-y-3.5">
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div><label for="reg-name" class="block text-xs font-medium text-secondary mb-1">Nombre</label><input id="reg-name" autocomplete="given-name" required value="${escHtml(draft.firstName || '')}" placeholder="Tu nombre" class="field w-full min-h-[46px] sm:min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm" /></div>
                  <div><label for="reg-last" class="block text-xs font-medium text-secondary mb-1">Apellido</label><input id="reg-last" autocomplete="family-name" required value="${escHtml(draft.lastName || '')}" placeholder="Tu apellido" class="field w-full min-h-[46px] sm:min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm" /></div>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label for="reg-dni" class="block text-xs font-medium text-secondary mb-1">DNI</label>
                    <input id="reg-dni" type="text" inputmode="numeric" required value="${escHtml(draft.dni || '')}" placeholder="Sin puntos" class="field w-full min-h-[46px] sm:min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm tabular" />
                  </div>
                  <div><label for="reg-birth" class="block text-xs font-medium text-secondary mb-1">Fecha de nacimiento</label><input id="reg-birth" type="date" max="${todayDateStr}" required value="${escHtml(draft.birthDate || '')}" class="field field-date w-full min-h-[46px] sm:min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm tabular" /></div>
                </div>
                <div><label for="reg-email" class="block text-xs font-medium text-secondary mb-1">Mail</label><input id="reg-email" type="email" autocomplete="email" required value="${escHtml(draft.email || '')}" placeholder="tu@email.com" class="field w-full min-h-[46px] sm:min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm" /></div>
                <div>
                  <label for="reg-tz-search" class="block text-xs font-medium text-secondary mb-1">País donde resides</label>
                  ${renderCountrySearchPickerHTML({
        id: 'reg-tz',
        selectedTz: defaultRegTz,
        placeholder: 'Buscar país... (ej. Argentina, España)',
        inputClass: 'field w-full min-h-[46px] sm:min-h-[44px] pl-9 pr-10 py-2.5 rounded-xl text-sm',
        syncRegDraft: true
      })}
                </div>
                <button type="submit" ${state.busy || !state.isOnline ? 'disabled' : ''} class="btn-primary w-full min-h-[46px] py-3 rounded-xl font-medium text-sm mt-1 inline-flex items-center justify-center gap-2 disabled:opacity-60">${state.busy ? `${ICON.spinner}<span>Creando sesión...</span>` : 'Crear sesión e ingresar'}</button>
              </form>
            `}

            <div class="mt-6 pt-4 border-t border-hairline flex items-center justify-end gap-2 text-[11px] text-muted">
              <button type="button" onclick="${HAS_DEV_QUICK_ADMIN ? 'handleDevQuickAdminLogin()' : 'toggleAdminLogin(true)'}" ${state.busy ? 'disabled' : ''} title="${HAS_DEV_QUICK_ADMIN ? 'Ingreso directo a administración (DEV)' : 'Acceso administración'}" class="inline-flex items-center gap-1.5 min-h-[34px] sm:min-h-0 text-muted hover:text-[#5B2E87] transition shrink-0 disabled:opacity-50">
                ${ICON.lock}<span>${HAS_DEV_QUICK_ADMIN && state.busy ? 'Ingresando...' : 'Administración'}</span>
              </button>
            </div>
          `}
        </aside>
      </div>
    </main>`;
}

function getStudentHTML() {
  const st = currentStudent();
  const effectiveViewTz = state.viewTz || st.residenceTz || ARG_TZ;
  const resMeta = countryMeta(st.residenceTz), viewMeta = countryMeta(effectiveViewTz);
  const isDiff = effectiveViewTz !== st.residenceTz;
  const allSlots = state.rulesLoadedFromDb ? getFreeSlots(effectiveViewTz, null, true) : [];
  const byDate = {};
  allSlots.forEach(s => { (byDate[s.cliDate] = byDate[s.cliDate] || []).push(s); });
  const availableDates = Object.keys(byDate);
  const todayView = parts(new Date(), effectiveViewTz).date;
  const maxDaysWindow = Math.max(0, Number(state.rules.maxDays) || 0);
  const windowDatesSet = new Set(availableDates);
  if (state.rulesLoadedFromDb && maxDaysWindow > 0) {
    for (let i = 0; i <= maxDaysWindow; i++) {
      windowDatesSet.add(addDays(todayView, i, effectiveViewTz));
    }
  }
  const allWindowDates = [...windowDatesSet].sort();
  if (!state.selectedDate || !windowDatesSet.has(state.selectedDate)) {
    state.selectedDate = availableDates[0] || allWindowDates[0] || null;
  }
  const daySlots = state.selectedDate ? (byDate[state.selectedDate] || []) : [];

  const allMy = state.appts.filter(a => a.studentId === st.id).sort((a, b) => new Date(a.start) - new Date(b.start));
  const futureMy = allMy.filter(isFutureActive);
  const myBookedDates = new Set(futureMy.map(a => parts(a.start, effectiveViewTz).date));

  if (state.receipt) {
    const a = state.receipt, cm = countryMeta(a.tz), pC = parts(a.start, a.tz), pA = parts(a.start, ARG_TZ);
    const seriesCount = getSeriesActiveCount(a);
    const showArgRef = a.tz !== ARG_TZ;
    return `
      <div class="max-w-lg mx-auto surface rounded-2xl sm:rounded-3xl p-6 sm:p-8 text-center${viewAnimClass()}">
        <div class="w-11 h-11 rounded-full monogram flex items-center justify-center mx-auto">
          ${ICON.check}
        </div>
        <h2 class="serif text-2xl sm:text-3xl mt-4 text-[#2E1A47]">Turno confirmado</h2>
        <p class="text-xs text-muted mt-1">${a.modality === 'fija' ? `Sesión fija ${a.recurrence}${seriesCount > 1 ? ` · ${seriesCount} encuentros` : ''}` : 'Sesión suelta'} · ${state.rules.duration} min</p>

        <div class="mt-6 p-5 rounded-2xl bg-[#FAF7FC] border border-[#E8DDF1] text-left">
          <div class="text-[11px] font-medium uppercase tracking-[0.08em] text-[#7D4EB0]">Tu horario · ${cm.short}</div>
          <div class="text-2xl font-semibold text-[#2E1A47] tabular mt-1">${pC.time} hs</div>
          <div class="text-sm text-secondary mt-0.5">${fmtDate(pC.date, a.tz, true)}</div>
          ${showArgRef ? `<div class="pt-3 mt-3 border-t border-[#E8DDF1] text-xs text-muted tabular">Referencia Argentina: <span class="text-[#2E1A47] font-medium">${pA.time} hs</span> (${fmtDate(pA.date, ARG_TZ)})</div>` : ''}
        </div>

        ${getRemindersPanelHTML(a)}

        <div class="flex flex-col-reverse sm:flex-row gap-2.5 mt-6">
          <button onclick="openCambiarTurno('${a.id}','student')" class="btn-ghost bg-white w-full sm:flex-1 min-h-[44px] py-2.5 rounded-xl text-xs font-medium">Cambiar turno</button>
          <button onclick="clearReceipt()" class="btn-primary w-full sm:flex-1 min-h-[44px] py-2.5 rounded-xl text-xs font-medium">Volver a la agenda</button>
        </div>
        <button type="button" onclick="setStudentTab('my')" class="mt-3.5 inline-flex items-center gap-1 text-xs font-medium text-[#6D3B9E] hover:text-[#4C2474] hover:underline transition">
          <span>Ver todos mis turnos</span>${ICON.chevronRight}
        </button>
      </div>`;
  }

  const nav = `
    <nav aria-label="Secciones" class="hidden sm:grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#F5EFF9] border border-[#E7DAF0] mb-8 max-w-md mx-auto">
      <button onclick="setStudentTab('book')" class="min-h-[38px] px-2 py-2 rounded-xl text-xs font-medium transition text-center ${state.studentTab === 'book' ? 'bg-white text-[#5B2E87] border border-[#E1D1EE] shadow-[0_1px_3px_rgba(46,26,71,0.06)]' : 'text-muted hover:text-[#2E1A47] border border-transparent'}">Reservar</button>
      <button onclick="setStudentTab('my')" class="min-h-[38px] px-2 py-2 rounded-xl text-xs font-medium transition text-center inline-flex items-center justify-center gap-1.5 ${state.studentTab === 'my' ? 'bg-white text-[#5B2E87] border border-[#E1D1EE] shadow-[0_1px_3px_rgba(46,26,71,0.06)]' : 'text-muted hover:text-[#2E1A47] border border-transparent'}">
        <span>Mis turnos</span>
        <span class="tabular text-[10px] px-1.5 py-0.5 rounded-full ${state.studentTab === 'my' ? 'bg-[#FFF2EE] text-[#C8533F]' : 'bg-white/70 text-muted'}">${futureMy.length}</span>
      </button>
      <button onclick="setStudentTab('profile')" class="min-h-[38px] px-2 py-2 rounded-xl text-xs font-medium transition text-center ${state.studentTab === 'profile' ? 'bg-white text-[#5B2E87] border border-[#E1D1EE] shadow-[0_1px_3px_rgba(46,26,71,0.06)]' : 'text-muted hover:text-[#2E1A47] border border-transparent'}">Mi perfil</button>
    </nav>`;

  if (state.studentTab === 'profile') {
    return nav + `
      <div class="max-w-lg mx-auto surface rounded-2xl sm:rounded-3xl p-6 sm:p-8${viewAnimClass()}">
        <div class="flex items-start justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-11 h-11 rounded-full monogram flex items-center justify-center text-sm font-semibold shrink-0">${escHtml(initialsOf(st))}</div>
            <div class="min-w-0">
              <h2 class="serif text-2xl text-[#2E1A47] leading-tight">Mi perfil</h2>
              <p class="text-xs text-muted mt-0.5">Tu país de residencia ajusta automáticamente la agenda.</p>
            </div>
          </div>
          <span class="shrink-0 inline-flex items-center gap-1.5 text-[11px] px-2.5 py-0.5 rounded-full border ${st.processStatus === 'Alta' ? 'tint-clay' : 'tint-plum'}">
            <span class="w-1.5 h-1.5 rounded-full ${st.processStatus === 'Alta' ? 'bg-[#E26D5A]' : 'bg-[#7A49AC]'}"></span>${escHtml(st.processStatus || 'Activo')}
          </span>
        </div>

        <div class="mt-5 p-4 rounded-2xl bg-[#FAF7FC] border border-hairline grid grid-cols-2 sm:grid-cols-3 gap-y-3 gap-x-4 text-xs">
          <div class="col-span-2 sm:col-span-1"><div class="text-[11px] text-muted">Nombre y apellido</div><div class="font-medium text-[#2E1A47] mt-0.5">${escHtml(fullName(st))}</div></div>
          <div><div class="text-[11px] text-muted">DNI</div><div class="font-medium text-[#2E1A47] mt-0.5 tabular">${escHtml(st.dni)}</div></div>
          <div><div class="text-[11px] text-muted">Nacimiento</div><div class="font-medium text-[#2E1A47] mt-0.5 tabular">${escHtml(formatBirthDateEs(st.birthDate))}</div></div>
        </div>

        <form onsubmit="saveStudentProfile(event)" class="mt-5 space-y-4">
          <div>
            <label for="prof-email" class="block text-xs font-medium text-secondary mb-1.5">Mail</label>
            <input id="prof-email" type="email" required value="${escHtml(st.email)}" class="field w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm" />
          </div>
          <div>
            <label for="prof-tz-search" class="block text-xs font-medium text-secondary mb-1.5">País donde resides</label>
            ${renderCountrySearchPickerHTML({
      id: 'prof-tz',
      selectedTz: st.residenceTz,
      placeholder: 'Buscar país... (ej. Argentina, España)',
      inputClass: 'field w-full min-h-[44px] pl-9 pr-10 py-2.5 rounded-xl text-sm'
    })}
            <p class="text-[11px] text-muted mt-1.5">Los cambios se aplican de inmediato a tu disponibilidad y recordatorios.</p>
          </div>
          <button type="submit" ${state.busy || !state.isOnline ? 'disabled' : ''} class="btn-primary w-full min-h-[46px] py-3 rounded-xl text-sm font-medium mt-1 inline-flex items-center justify-center gap-2 disabled:opacity-60">${state.busy ? `${ICON.spinner}<span>Guardando...</span>` : 'Guardar cambios'}</button>
        </form>

        <div class="mt-6 pt-4 border-t border-hairline text-center text-[11px] text-muted tabular">
          Versión ${APP_VERSION}
        </div>
      </div>`;
  }

  if (state.studentTab === 'my') {
    const visibleMy = allMy.filter(a => isInCurrentWeek(a.start, effectiveViewTz) || isFutureActive(a));
    const activeUpcomingMy = visibleMy.filter(a => a.status !== 'Cancelado' && new Date(a.end).getTime() > Date.now());
    const historyWeekMy = visibleMy.filter(a => a.status === 'Cancelado' || new Date(a.end).getTime() <= Date.now());
    const hasMinHours = state.rulesLoadedFromDb && Number.isFinite(state.rules.minHours);
    const hasWa = Boolean(getWhatsAppNumber());
    const renderCard = a => {
      const pC = parts(a.start, effectiveViewTz), pA = parts(a.start, ARG_TZ);
      const isCancelled = a.status === 'Cancelado';
      const isPast = new Date(a.end).getTime() <= Date.now();
      const isMuted = isCancelled || isPast;
      const modCheck = hasMinHours
        ? canStudentModifyAppointment(a, state.rules.minHours)
        : { allowed: !isCancelled, reason: isCancelled ? 'cancelled' : null };
      const canModify = !isPast && modCheck.allowed;
      const isLockedSoon = !isCancelled && !isPast && hasMinHours && modCheck.reason === 'too_soon';
      const relDay = !isMuted ? relativeDayLabel(pC.date, effectiveViewTz) : '';
      const argDiffBadge = effectiveViewTz !== ARG_TZ ? formatDayOffsetBadge(calendarDayDiff(pC.date, pA.date)) : '';

      return `
        <div class="${isMuted ? 'bg-[#F6F4F8] border border-[#E7E2EC] text-[#847494]' : 'surface'} rounded-2xl p-5 sm:p-6">
          <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-1.5">
                ${isCancelled
          ? '<span class="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-full border bg-[#EFEBF2] border-[#DFD8E6] text-[#7A6B88] font-medium">Cancelado</span>'
          : isPast
            ? '<span class="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-full border bg-[#EFEBF2] border-[#DFD8E6] text-[#7A6B88] font-medium">Finalizada</span>'
            : '<span class="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-0.5 rounded-full border tint-sage font-medium"><span class="w-1.5 h-1.5 rounded-full bg-[#3C8A63]"></span>Confirmado</span>'}
                ${relDay ? `<span class="text-[11px] px-2.5 py-0.5 rounded-full border tint-clay font-medium">${relDay}</span>` : ''}
                <span class="text-[11px] px-2.5 py-0.5 rounded-full border ${isMuted ? 'bg-[#EFEBF2] border-[#DFD8E6] text-[#847494]' : 'tint-neutral'}">${a.modality === 'fija' ? `Fija · ${a.recurrence}` : 'Suelta'}</span>
                ${a.isLastSession ? `<span class="text-[11px] px-2.5 py-0.5 rounded-full border ${isMuted ? 'bg-[#EFEBF2] border-[#DFD8E6] text-[#847494]' : 'tint-plum'}">Última sesión</span>` : ''}
              </div>
              <div class="text-xl font-semibold mt-3 tabular ${isMuted ? 'text-[#847494]' : 'text-[#2E1A47]'}">${pC.time} hs <span class="text-xs font-normal ${isMuted ? 'text-[#9D90AA]' : 'text-muted'}">· ${viewMeta.short}</span></div>
              <div class="text-sm mt-0.5 ${isMuted ? 'text-[#847494]' : 'text-secondary'}">${fmtDate(pC.date, effectiveViewTz, true)}</div>
              ${effectiveViewTz !== ARG_TZ ? `<div class="text-xs mt-1.5 tabular ${isMuted ? 'text-[#9D90AA]' : 'text-muted'}">Argentina: ${pA.time} hs (${fmtDate(pA.date, ARG_TZ)})${argDiffBadge ? ` · ${argDiffBadge}` : ''}</div>` : ''}
            </div>

            ${!isCancelled && !isPast ? `
              <div class="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto shrink-0">
                <button ${!canModify ? 'disabled' : ''} onclick="openCambiarTurno('${a.id}','student')" class="min-h-[38px] px-3.5 py-2 rounded-xl border text-xs font-medium text-center transition ${canModify ? 'border-[#E2D3EE] bg-white hover:bg-[#FAF6FD] hover:border-[#B895DA] text-[#5B2E87]' : 'border-[#E6E0EC] bg-[#F6F4F8] text-[#A295AE] cursor-not-allowed'}">Cambiar</button>
                <button ${!canModify ? 'disabled' : ''} onclick="openCancelFlow('${a.id}','student')" class="min-h-[38px] px-3.5 py-2 rounded-xl border text-xs font-medium text-center transition ${canModify ? 'border-[#F2CAC2] bg-white text-[#B84747] hover:bg-[#FFF5F4] hover:border-[#E28D80]' : 'border-[#E6E0EC] bg-[#F6F4F8] text-[#A295AE] cursor-not-allowed'}">Cancelar</button>
              </div>` : ''}
          </div>

          ${!isCancelled && !isPast ? `
            <div class="mt-4 pt-3.5 border-t border-hairline flex flex-wrap items-center gap-2">
              ${hasWa ? `
              <a href="${escHtml(buildWhatsAppReminderUrl(a.id))}" target="_blank" rel="noopener noreferrer" onclick="toast('Abriendo WhatsApp con tu recordatorio para Flavia')" class="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-[#F4FBF6] hover:bg-[#E7F6EC] border border-[#CBEBD6] text-xs font-medium text-[#1D7A41] transition">
                <span class="text-[#25D366]">${ICON.whatsapp}</span><span>Enviar por WhatsApp</span>
              </a>` : ''}
              <a href="${escHtml(buildGoogleCalendarUrl(a.id))}" target="_blank" rel="noopener noreferrer" onclick="toast('Abriendo Google Calendar con fecha y hora')" class="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-white hover:bg-[#FAF6FD] border border-[#E5D7EF] hover:border-[#C3A6DF] text-xs font-medium text-[#5B2E87] transition">
                <span>${ICON.calendar}</span><span>Google Calendar</span>
              </a>
            </div>` : ''}

          ${isLockedSoon ? `
            <div class="mt-3 px-3 py-2 rounded-xl tint-clay border flex items-center gap-2 text-xs font-medium text-[#B54D3B]">
              ${ICON.clock}
              <span>Faltan menos de ${state.rules.minHours} hs para la sesión · Los cambios y cancelaciones online ya no están disponibles.</span>
            </div>` : ''}
        </div>`;
    };

    return nav + `
      <div class="max-w-2xl mx-auto space-y-5${viewAnimClass()}">
        <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 class="serif text-2xl sm:text-[1.75rem] text-[#2E1A47]">Mis turnos</h2>
            <p class="text-xs text-muted mt-0.5">Semana en curso y próximos encuentros${hasMinHours ? ` · Cambios y cancelaciones hasta ${state.rules.minHours} hs antes.` : '.'}</p>
          </div>
          <select onchange="changeAgendaCountry(this.value)" class="field field-select w-full sm:w-auto min-h-[40px] text-xs px-3 py-2 rounded-xl font-medium">
            ${renderCountryOptionsHTML(effectiveViewTz)}
          </select>
        </div>
        ${visibleMy.length === 0
        ? `<div class="surface rounded-2xl p-10 text-center">
              <div class="w-11 h-11 rounded-full monogram flex items-center justify-center mx-auto mb-3">${ICON.calendar}</div>
              <p class="serif text-lg text-[#2E1A47]">Sin sesiones registradas</p>
              <p class="text-xs text-muted mt-1 max-w-xs mx-auto leading-relaxed">Cuando quieras coordinar un encuentro, elige un día y horario desde Reservar.</p>
              <button onclick="setStudentTab('book')" class="btn-primary mt-5 px-5 py-2.5 rounded-xl text-xs font-medium">Ver disponibilidad</button>
            </div>`
        : `<div class="space-y-6">
            ${activeUpcomingMy.length > 0 ? `
              <div class="space-y-3">
                ${historyWeekMy.length > 0 ? `<div class="text-[11px] font-medium uppercase tracking-[0.08em] text-[#5B2E87] px-1">Próximos encuentros (${activeUpcomingMy.length})</div>` : ''}
                ${activeUpcomingMy.map(a => renderCard(a)).join('')}
              </div>` : ''}
            ${historyWeekMy.length > 0 ? `
              <div class="space-y-3">
                <div class="text-[11px] font-medium uppercase tracking-[0.08em] text-muted px-1">Esta semana · finalizadas o canceladas (${historyWeekMy.length})</div>
                ${historyWeekMy.map(a => renderCard(a)).join('')}
              </div>` : ''}
          </div>`}
      </div>`;
  }

  if (!state.rulesLoadedFromDb) {
    return nav + `
      <div class="max-w-xl mx-auto surface rounded-2xl sm:rounded-3xl p-8 text-center${viewAnimClass()}">
        <p class="serif text-xl text-[#2E1A47]">${_rulesServerChecked ? 'Agenda sin horarios configurados' : 'Cargando disponibilidad...'}</p>
        <p class="text-xs text-muted mt-2 leading-relaxed">${_rulesServerChecked ? 'Todavía no se configuraron horarios de atención disponibles. Vuelve a intentar más tarde.' : 'Obteniendo los horarios actualizados.'}</p>
      </div>`;
  }

  return nav + `
    <div class="surface rounded-2xl sm:rounded-3xl overflow-hidden grid grid-cols-1 lg:grid-cols-12${viewAnimClass()}">
      <div class="min-w-0 lg:col-span-4 bg-gradient-to-b from-[#FBF7FC] to-[#FFF9F7] p-4 sm:p-6 lg:p-7 border-b lg:border-b-0 lg:border-r border-hairline grid grid-cols-1 sm:grid-cols-2 sm:items-center lg:flex lg:flex-col lg:items-stretch lg:justify-between gap-4 sm:gap-6 lg:gap-5">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <span class="text-[11px] font-medium uppercase tracking-[0.12em] text-[#D46250]">Sesión Online</span>
            <span class="sm:hidden text-[11px] text-muted tabular shrink-0">${state.rules.duration} min</span>
          </div>
          <h2 class="serif text-2xl sm:text-[1.7rem] mt-1.5 text-[#2E1A47] leading-tight">Reservar turno</h2>

          <div class="mt-3.5 sm:mt-4 space-y-2 text-xs text-secondary">
            <div class="hidden sm:flex items-start gap-2 text-muted"><span class="mt-0.5 shrink-0">${ICON.clock}</span><span class="leading-snug">Duración: ${state.rules.duration} minutos</span></div>
            <div class="flex items-start gap-2 text-muted"><span class="mt-0.5 shrink-0">${ICON.info}</span><span class="leading-snug">Cambios y cancelaciones hasta ${state.rules.minHours} hs antes</span></div>
          </div>
        </div>

        <div class="min-w-0 p-3.5 sm:p-4 rounded-2xl bg-white border border-hairline">
          <div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-2">
            <label for="agenda-country-select" class="text-[11px] font-medium text-[#5B2E87] flex items-center gap-1.5 shrink-0">${ICON.globe}<span>Tu horario</span></label>
            <span class="text-[11px] text-muted tabular shrink-0">Ahora ${nowTimeInTz(effectiveViewTz)}</span>
          </div>
          <select id="agenda-country-select" onchange="changeAgendaCountry(this.value)" class="field field-select w-full min-w-0 min-h-[40px] px-3 py-2 rounded-xl text-xs font-medium">
            ${renderCountryOptionsHTML(effectiveViewTz)}
          </select>
          ${isDiff
      ? `<div class="mt-2.5 text-[11px] tint-clay border px-3 py-2 rounded-xl leading-relaxed break-words">Tu residencia es <strong>${resMeta.short}</strong>. <button onclick="changeAgendaCountry('${st.residenceTz}')" class="underline font-medium ml-0.5">Volver</button></div>`
      : `<p class="text-[11px] text-muted mt-2 leading-relaxed break-words">Según tu residencia (${resMeta.short}). Cámbialo si estás de viaje.</p>`}
        </div>
      </div>

      <div class="lg:col-span-8 p-4 sm:p-6 lg:p-8 min-w-0">
        ${state.bookingSlot ? (() => {
      const pC = parts(state.bookingSlot.start, effectiveViewTz), pA = parts(state.bookingSlot.start, ARG_TZ);
      const selMod = state.bookingMod || 'suelta';
      const modOptions = [
        { id: 'suelta', title: 'Sesión suelta', sub: 'Encuentro único' },
        { id: 'semanal', title: 'Fija semanal', sub: `${state.rules.defaultFixedCount} encuentros` },
        { id: 'quincenal', title: 'Fija quincenal', sub: `${state.rules.defaultFixedCount} encuentros` }
      ];
      const seriesPreview = (state.rules.allowStudentFixed && selMod !== 'suelta')
        ? buildSeriesOccurrences(state.bookingSlot.start, selMod, state.rules.defaultFixedCount, state.busySlots, effectiveViewTz)
        : [];
      const availableSeriesCount = seriesPreview.filter(o => !o.conflict && !o.blocked).length;
      return `
            <button onclick="clearBookingSlot()" class="inline-flex items-center gap-1.5 min-h-[34px] text-xs text-[#6D3B9E] hover:text-[#4C2474] font-medium mb-4 transition">
              ${ICON.arrowLeft}<span>Cambiar horario</span>
            </button>
            <h2 class="serif text-2xl text-[#2E1A47]">Confirmar reserva</h2>

            <div class="mt-4 p-4 rounded-2xl bg-[#FAF7FC] border border-[#E7DAF0] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div class="text-base font-semibold text-[#2E1A47] tabular">${fmtDate(pC.date, effectiveViewTz, true)} · ${pC.time} hs</div>
                <div class="text-xs text-muted mt-0.5 tabular">${effectiveViewTz === ARG_TZ ? `Hora en ${viewMeta.short}` : `Hora en ${viewMeta.short} · Argentina: ${pA.time} hs (${fmtDate(pA.date, ARG_TZ)})`}</div>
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
                  ${seriesPreview.length > 0 ? `
                    <div class="mt-3 p-3.5 rounded-xl tint-neutral border space-y-1.5 text-xs">
                      <div class="flex items-center justify-between gap-2">
                        <span class="font-medium text-[#2E1A47]">Vista previa de encuentros (${viewMeta.short})</span>
                        <span class="text-[11px] tabular ${availableSeriesCount === 0 ? 'text-[#B84747] font-medium' : 'text-muted'}">${availableSeriesCount} de ${seriesPreview.length} disponibles</span>
                      </div>
                      <div class="space-y-1 pt-1 max-h-36 overflow-y-auto thin-scroll">
                        ${seriesPreview.map(o => `
                          <div class="flex items-center justify-between gap-2 tabular ${o.conflict || o.blocked ? 'text-[#B24C4C] line-through' : 'text-secondary'}">
                            <span>${fmtDate(o.cliDateStr, effectiveViewTz)} · ${o.cliTime} hs</span>
                            <span class="text-[11px] shrink-0">${o.blocked ? 'Feriado' : o.conflict ? 'Ocupado' : 'Disponible'}</span>
                          </div>`).join('')}
                      </div>
                      ${availableSeriesCount > 0 && availableSeriesCount < seriesPreview.length
              ? `<p class="text-[11px] text-muted pt-1.5 border-t border-hairline leading-relaxed">Se reservarán los ${availableSeriesCount} encuentros disponibles; las fechas bloqueadas u ocupadas se omiten automáticamente.</p>`
              : ''}
                    </div>` : ''}
                </div>` : ''}

              <div>
                <label for="f-note" class="block text-xs font-medium text-secondary mb-1.5">Nota breve <span class="text-muted font-normal">(opcional)</span></label>
                <input id="f-note" value="${escHtml(state.bookingNote || '')}" placeholder="Motivo o comentario breve" class="field w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm" />
              </div>

              <p class="text-[11px] text-muted leading-relaxed">${getWhatsAppNumber() ? 'Al confirmar se abrirá WhatsApp automáticamente con el aviso listo para enviar a Flavia y podrás guardarlo en Google Calendar.' : 'Al confirmar recibirás el comprobante con los horarios y acceso directo para guardarlo en Google Calendar.'}</p>

              <button type="submit" ${state.busy || !state.isOnline || (state.rules.allowStudentFixed && selMod !== 'suelta' && availableSeriesCount === 0) ? 'disabled' : ''} class="btn-primary w-full min-h-[46px] py-3 rounded-xl font-medium text-sm inline-flex items-center justify-center gap-2 disabled:opacity-60">${!state.isOnline ? 'Sin conexión para confirmar' : state.busy ? `${ICON.spinner}<span>Confirmando...</span>` : (state.rules.allowStudentFixed && selMod !== 'suelta' && availableSeriesCount > 1 ? `Confirmar serie (${availableSeriesCount} encuentros)` : 'Confirmar turno')}</button>
            </form>`;
    })() : `
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="text-xs font-medium text-[#2E1A47]"><span class="text-[#D46250] mr-1.5 tabular">01</span>Elige un día <span class="text-muted font-normal tabular">(${availableDates.length} con turnos)</span></div>
            ${allWindowDates.length > 0 ? `
              <button type="button" onclick="toggleShowAllDates()" class="inline-flex items-center gap-1.5 min-h-[32px] px-2.5 py-1 rounded-xl border text-[11px] font-medium shrink-0 transition ${state.showAllDates ? 'btn-subtle' : 'bg-white border-[#E5D7EF] text-[#5B2E87] hover:border-[#B997DC] hover:bg-[#FAF6FD]'}">
                ${ICON.calendar}
                <span>${state.showAllDates ? 'Ver franja' : 'Ver calendario'}</span>
              </button>` : ''}
          </div>

          ${allWindowDates.length === 0 ? `
            <div class="py-8 px-4 text-center">
              <div class="w-10 h-10 rounded-full monogram flex items-center justify-center mx-auto mb-3">${ICON.calendar}</div>
              <p class="serif text-lg text-[#2E1A47]">No hay días disponibles por el momento</p>
              <p class="text-xs text-muted mt-1 max-w-xs mx-auto leading-relaxed">Vuelve a consultar pronto o escríbenos si necesitas coordinar un horario especial.</p>
              ${getWhatsAppNumber() ? `<a href="https://wa.me/${escHtml(getWhatsAppNumber())}?text=${encodeURIComponent('Hola Flavia, no encuentro horarios disponibles en la agenda online y quisiera consultar por un turno.')}" target="_blank" rel="noopener noreferrer" class="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#F4FBF6] hover:bg-[#E7F6EC] border border-[#CBEBD6] text-xs font-medium text-[#1D7A41] transition"><span class="text-[#25D366]">${ICON.whatsapp}</span><span>Consultar por WhatsApp</span></a>` : ''}
            </div>
          ` : state.showAllDates ? (() => {
      const todayStr = todayView;
      const minDateStr = allWindowDates[0];
      const maxDateStr = allWindowDates[allWindowDates.length - 1];
      const minMonth = minDateStr.slice(0, 7);
      const maxMonth = maxDateStr.slice(0, 7);
      const fallbackMonth = (state.selectedDate || availableDates[0] || minDateStr).slice(0, 7);
      const monthKey = (state.calendarMonth && state.calendarMonth >= minMonth && state.calendarMonth <= maxMonth)
        ? state.calendarMonth
        : fallbackMonth;
      state.calendarMonth = monthKey;
      return buildCalendarMonthHTML({
        monthKey,
        minMonth,
        maxMonth,
        minDateStr,
        maxDateStr,
        byDate,
        myBookedDates,
        selectedDate: state.selectedDate,
        todayStr,
        tz: effectiveViewTz
      });
    })() : `
            <div class="relative flex items-center gap-1.5 sm:gap-2 mt-1">
              <button type="button" data-strip-prev="student-date-strip" onclick="scrollDateStrip('student-date-strip', -1)" aria-label="Ver días anteriores"
                class="flex shrink-0 w-8 h-8 sm:w-9 sm:h-9 rounded-xl btn-ghost bg-white items-center justify-center disabled:opacity-30 disabled:cursor-not-allowed">${ICON.arrowLeft}</button>
              <div id="student-date-strip" onscroll="syncDateStripArrows('student-date-strip')" class="flex-1 min-w-0 flex gap-2 overflow-x-auto no-scrollbar snap-x snap-mandatory py-2">
                ${allWindowDates.map(d => {
      const active = d === state.selectedDate;
      const ch = fmtDayChip(d, effectiveViewTz);
      const hasSlots = (byDate[d]?.length || 0) > 0;
      const hasMyAppt = myBookedDates.has(d);
      const chipStyle = active
        ? (hasSlots
          ? 'btn-primary border-transparent shadow-[0_8px_18px_-10px_rgba(109,59,158,0.65)]'
          : 'bg-[#EDE4F6] border-[#9B6BCE] text-[#4C2474]')
        : (hasSlots
          ? 'bg-white border-[#E8DDF0] hover:border-[#9B6BCE] hover:bg-[#FAF6FD] text-[#2E1A47]'
          : 'bg-[#FAF7FC] border-[#EFE7F4] hover:border-[#D9C6E4] text-[#9A8BA8]');
      const wkColor = active ? (hasSlots ? 'text-white/75' : 'text-[#6D3B9E]') : (hasSlots ? 'text-muted' : 'text-[#B2A5BE]');
      const monColor = active ? (hasSlots ? 'text-white/80' : 'text-[#6D3B9E]') : (hasSlots ? 'text-muted' : 'text-[#B2A5BE]');
      return `
                    <button type="button" data-strip-date="${d}" data-has-slots="${hasSlots ? 'true' : 'false'}" ${active ? 'data-date-chip-active="true"' : ''} ${hasMyAppt ? 'title="Tienes un turno reservado este día"' : (!hasSlots ? 'title="Sin turnos disponibles este día"' : '')} onclick="setSelectedDate('${d}')" class="relative snap-start shrink-0 min-w-[74px] px-3 py-2.5 rounded-2xl border text-center transition active:scale-[0.97] ${chipStyle}">
                      ${hasMyAppt ? `<span class="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full ${active && hasSlots ? 'bg-white/95' : 'bg-[#D46250]'}" aria-hidden="true"></span>` : ''}
                      <div class="text-[10px] uppercase tracking-wider ${wkColor}">${ch.wk}</div>
                      <div class="text-base font-semibold tabular leading-tight mt-0.5">${ch.day}</div>
                      <div class="text-[10px] ${monColor} mt-0.5">${ch.mon}</div>
                    </button>`;
    }).join('')}
              </div>
              <button type="button" data-strip-next="student-date-strip" onclick="scrollDateStrip('student-date-strip', 1)" aria-label="Ver días próximos"
                class="flex shrink-0 w-8 h-8 sm:w-9 sm:h-9 rounded-xl btn-ghost bg-white items-center justify-center disabled:opacity-30 disabled:cursor-not-allowed">${ICON.arrowRight}</button>
            </div>
          `}

          <div id="student-day-slots" class="mt-4 pt-4 border-t border-hairline scroll-mt-24">
            <div class="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 mb-3.5">
              <div class="text-xs font-medium text-[#2E1A47]"><span class="text-[#7D4EB0] mr-1.5 tabular">02</span>Elige un horario <span class="text-muted font-normal">(${viewMeta.short})</span></div>
              ${state.selectedDate ? `<span class="text-[11px] font-medium text-[#5B2E87] bg-[#FAF6FD] border border-[#E8DDF1] px-2.5 py-0.5 rounded-full tabular">${fmtDate(state.selectedDate, effectiveViewTz, true)} · ${daySlots.length === 0 ? 'Sin turnos' : `${daySlots.length} ${daySlots.length === 1 ? 'turno' : 'turnos'}`}</span>` : ''}
            </div>

            ${daySlots.length === 0 ? (() => {
      const nextAvail = availableDates.find(d => state.selectedDate && d > state.selectedDate) || availableDates[0] || null;
      return `
              <div class="py-8 px-4 rounded-2xl bg-[#FAF7FC] border border-hairline text-center">
                <p class="text-sm font-medium text-[#2E1A47]">No hay turnos disponibles para este día.</p>
                <p class="text-xs text-muted mt-1 leading-relaxed">${nextAvail ? 'Puedes elegir otra fecha o ir directamente al próximo día con horarios libres.' : 'Vuelve a consultar más adelante para ver nuevos horarios disponibles.'}</p>
                ${nextAvail ? `<button type="button" onclick="selectCalendarDate('${nextAvail}')" class="btn-subtle mt-4 min-h-[38px] px-4 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5"><span>Ir al ${fmtDate(nextAvail, effectiveViewTz)}</span>${ICON.arrowRight}</button>` : ''}
              </div>`;
    })() : `
              <div class="grid grid-cols-2 min-[400px]:grid-cols-3 sm:grid-cols-4 gap-2">${daySlots.map(s => slotBtn(s, effectiveViewTz)).join('')}</div>
            `}
          </div>
        `}
      </div>
    </div>`;
}
const slotBtn = (s, viewTz = state.viewTz) => {
  const showArgRef = (viewTz || state.viewTz) !== ARG_TZ;
  const dayBadge = formatDayOffsetBadge(s.argVsCliDiff);
  return `
    <button onclick="selectBookingSlot('${s.start}','${s.end}')" class="slot-pill group min-h-[54px] py-2.5 px-2 rounded-xl text-center flex flex-col items-center justify-center">
      <div class="text-sm font-semibold text-[#2E1A47] group-hover:text-[#5B2E87] tabular transition-colors">${s.cliTime} <span class="text-[11px] font-normal text-muted">hs</span></div>
      ${showArgRef ? `<div class="text-[10px] text-muted mt-0.5 tabular leading-tight">${s.argTime} Arg${dayBadge ? ` <span class="text-[#B54D3B] font-medium">· ${dayBadge}</span>` : ''}</div>` : ''}
    </button>`;
};

function renderAdminPatientsCardsHTML(studentsList) {
  if (studentsList.length === 0) {
    return `<div class="sm:col-span-2 lg:col-span-3 surface rounded-2xl p-8 text-center">
      <p class="serif text-lg text-[#2E1A47]">Sin coincidencias</p>
      <p class="text-xs text-muted mt-1">Prueba con otro nombre, DNI, correo o país.</p>
    </div>`;
  }
  return studentsList.map(p => {
    const m = countryMeta(p.residenceTz);
    const futureList = state.appts
      .filter(a => a.studentId === p.id && isFutureActive(a))
      .sort((a, b) => new Date(a.start) - new Date(b.start));
    const next = futureList[0];
    const nextLabel = next ? `${fmtDate(parts(next.start, ARG_TZ).date, ARG_TZ)} · ${parts(next.start, ARG_TZ).time} Arg` : 'Sin próximo turno';
    return `
      <div class="surface card-interactive rounded-2xl p-5 flex flex-col justify-between gap-4">
        <div>
          <div class="flex items-start justify-between gap-2.5">
            <div class="flex items-center gap-2.5 min-w-0">
              <div class="w-9 h-9 rounded-full monogram flex items-center justify-center text-xs font-semibold shrink-0">${escHtml(initialsOf(p))}</div>
              <div class="min-w-0">
                <h3 class="font-semibold text-sm text-[#2E1A47] truncate">${escHtml(fullName(p))}</h3>
                <p class="text-[11px] text-muted truncate mt-0.5">${escHtml(m.short)} · <span class="tabular">${futureList.length} ${futureList.length === 1 ? 'activa' : 'activas'}</span></p>
              </div>
            </div>
            <span class="shrink-0 inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full border ${p.processStatus === 'Alta' ? 'tint-clay' : 'tint-plum'}">
              <span class="w-1.5 h-1.5 rounded-full ${p.processStatus === 'Alta' ? 'bg-[#E26D5A]' : 'bg-[#7A49AC]'}"></span>${p.processStatus}
            </span>
          </div>
          <p class="text-[11px] text-muted mt-3 truncate tabular">DNI ${escHtml(p.dni)} · ${escHtml(p.email)}</p>
          <p class="text-[11px] text-[#5B2E87] mt-1.5 tabular">Próxima: <span class="font-medium">${nextLabel}</span></p>
          <p class="text-xs text-secondary mt-3 bg-[#FAF7FC] border border-hairline p-3 rounded-xl leading-relaxed line-clamp-2">${escHtml(p.notes) || 'Sin notas privadas'}</p>
        </div>
        <button onclick="openFicha('${p.id}')" class="btn-ghost bg-white w-full min-h-[38px] py-2 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5"><span>Ver ficha y editar</span>${ICON.chevronRight}</button>
      </div>`;
  }).join('');
}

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

    const nonCompliant = findAffectedAppointmentsForRulesChange({
      currentRules: null,
      nextRules: state.rules,
      appts: state.appts,
      students: state.students
    });
    const affectedDatesList = nonCompliant.allNonCompliantDates;
    const showAffectedDatesBar =
      affectedDatesList.length > 1 ||
      (affectedDatesList.length === 1 && affectedDatesList[0].dateStr !== state.adminDay);

    const dayDow = getDowInTz(state.adminDay, ARG_TZ);
    const dayRule = state.rules.weekly?.[dayDow] || state.rules.weekly?.[String(dayDow)];
    const isDayBlocked = Array.isArray(state.rules.blocked) && state.rules.blocked.includes(state.adminDay);
    const isDayDisabled = !dayRule || !dayRule.on;
    const dayFutureBusyCount = dayBusy.filter(a => isFutureActive(a)).length;
    const dayWarningMsg = dayFutureBusyCount > 0 && (isDayBlocked || isDayDisabled)
      ? (isDayBlocked
        ? `Este día está bloqueado para nuevas reservas, pero conserva ${dayFutureBusyCount} turno${dayFutureBusyCount === 1 ? '' : 's'} activo${dayFutureBusyCount === 1 ? '' : 's'}.`
        : `${DAYS_NAME[dayDow]} figura sin atención para nuevas reservas, pero conserva ${dayFutureBusyCount} turno${dayFutureBusyCount === 1 ? '' : 's'} activo${dayFutureBusyCount === 1 ? '' : 's'}.`)
      : '';

    const affectedDatesBarHTML = showAffectedDatesBar ? `
      <div class="mb-4 p-4 rounded-2xl tint-clay border space-y-2.5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <div class="text-xs font-semibold text-[#2E1A47] tabular">
            Turnos fuera de tu horario actual: ${nonCompliant.count} en ${affectedDatesList.length} fecha${affectedDatesList.length === 1 ? '' : 's'}
          </div>
          <span class="text-[11px] text-[#8F3A2B]">Tocá una fecha para revisar, reprogramar o cancelar</span>
        </div>
        <div class="flex flex-wrap gap-1.5">
          ${affectedDatesList.map(d => {
      const isActiveDate = d.dateStr === state.adminDay;
      return `
              <button type="button" onclick="setAdminDay('${d.dateStr}')" class="min-h-[34px] px-3 py-1 rounded-xl text-xs font-medium tabular inline-flex items-center gap-1.5 transition ${isActiveDate ? 'btn-salmon shadow-sm' : 'bg-white border border-[#F3CBBF] text-[#2E1A47] hover:border-[#D46250] hover:bg-[#FFF8F5]'}">
                <span>${fmtDate(d.dateStr, ARG_TZ)}</span>
                <span class="text-[10px] px-1.5 py-0.5 rounded-full ${isActiveDate ? 'bg-white/20 text-white' : 'bg-[#FFF2EE] text-[#B54D3B]'}">${d.count}</span>
              </button>`;
    }).join('')}
        </div>
      </div>` : '';

    const unconfiguredBannerHTML = !state.rulesLoadedFromDb ? `
      <div class="mb-4 p-4 rounded-2xl tint-plum border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div class="text-xs leading-relaxed">
          <div class="font-semibold text-[#2E1A47]">Configuración inicial pendiente</div>
          <p class="text-secondary mt-0.5">Aún no hay reglas ni horarios guardados. Configura duración, WhatsApp, países y bloques de atención para abrir la agenda.</p>
        </div>
        <button type="button" onclick="setAdminTab('settings')" class="btn-primary min-h-[38px] px-4 py-2 rounded-xl text-xs font-medium shrink-0">Configurar horarios</button>
      </div>` : '';

    body = `
      ${unconfiguredBannerHTML}
      ${affectedDatesBarHTML}
      <div class="surface rounded-2xl sm:rounded-3xl p-5 sm:p-6">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-hairline">
          <div class="space-y-1.5">
            <div class="flex items-center gap-1.5 sm:gap-2">
              <button onclick="shiftAdminDay(-1)" aria-label="Día anterior" class="btn-ghost bg-white w-10 h-10 rounded-xl flex items-center justify-center shrink-0">${ICON.arrowLeft}</button>
              <input type="date" value="${state.adminDay}" onchange="setAdminDay(this.value)" class="field field-date flex-1 sm:flex-none min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-medium tabular min-w-0" />
              <button onclick="shiftAdminDay(1)" aria-label="Día siguiente" class="btn-ghost bg-white w-10 h-10 rounded-xl flex items-center justify-center shrink-0">${ICON.arrowRight}</button>
              <button onclick="goToTodayAdmin()" class="${isToday ? 'btn-primary' : 'btn-ghost bg-white'} min-h-[40px] px-3 rounded-xl text-xs font-medium shrink-0">Hoy</button>
            </div>
            <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted pl-0.5">
              <span class="font-medium text-[#2E1A47]">${fmtDate(state.adminDay, ARG_TZ, true)}</span>
              <span>·</span>
              <span class="tabular">${dayBusy.length} ${dayBusy.length === 1 ? 'sesión' : 'sesiones'}</span>
              ${dayFree.length > 0 ? `<span>·</span><span class="tabular text-[#6D3B9E] font-medium">${dayFree.length} ${dayFree.length === 1 ? 'libre' : 'libres'}</span>` : ''}
            </div>
          </div>

          <div class="flex flex-col sm:flex-row sm:items-center gap-2 text-xs w-full lg:w-auto">
            <div class="flex items-center gap-1.5 flex-1 sm:flex-none">
              <span class="text-muted shrink-0">Comparar con:</span>
              <select onchange="setCompareTz(this.value)" class="field field-select w-full sm:w-auto min-h-[40px] px-3 py-2 rounded-xl text-xs font-medium">
                <option value="">Solo Argentina</option>
                ${renderCountryOptionsHTML(state.compareTz, { excludeArg: true })}
              </select>
            </div>
            <button type="button" onclick="copyAdminDaySummary()" title="Copiar agenda del día como texto" class="btn-ghost bg-white min-h-[40px] px-3 py-2 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 shrink-0">
              ${ICON.copy}<span>Copiar día</span>
            </button>
          </div>
        </div>

        ${dayWarningMsg ? `
          <div class="mt-4 px-3.5 py-2.5 rounded-xl tint-clay border text-xs leading-relaxed flex items-center gap-2">
            ${ICON.info}
            <span>${escHtml(dayWarningMsg)}</span>
          </div>` : ''}

        <div class="mt-5 space-y-2.5">
          ${timeline.length === 0 ? `
            <div class="py-12 px-4 text-center">
              <div class="w-10 h-10 rounded-full monogram flex items-center justify-center mx-auto mb-3">${ICON.calendar}</div>
              <p class="serif text-lg text-[#2E1A47]">${isDayBlocked ? 'Día bloqueado (feriado / libre)' : `${DAYS_NAME[dayDow]} sin atención configurada`}</p>
              <p class="text-xs text-muted mt-1 max-w-xs mx-auto leading-relaxed">${isDayBlocked ? 'Este día figura bloqueado para reservas.' : 'No hay franjas horarias habilitadas para este día de la semana.'}</p>
              <div class="mt-4 flex flex-wrap items-center justify-center gap-2">
                <button type="button" onclick="shiftAdminDay(1)" class="btn-ghost bg-white min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5"><span>Ver día siguiente</span>${ICON.arrowRight}</button>
                <button type="button" onclick="setAdminTab('settings')" class="btn-subtle min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-medium">Ajustar horarios</button>
              </div>
            </div>` : timeline.map(item => {
      if (item.type === 'c') {
        const a = item.a, p = state.students.find(x => x.id === a.studentId) || { id: a.studentId, firstName: 'Consultante', lastName: '' };
        const m = countryMeta(a.tz), pA = parts(a.start, ARG_TZ), pC = parts(a.start, a.tz), diffD = pA.date !== pC.date;
        return `
                <div class="p-4 rounded-2xl bg-[#F6F4F8] border border-[#E7E2EC] flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-[#847494]">
                  <div class="flex items-start sm:items-center gap-3.5 sm:gap-4 min-w-0">
                    <div class="text-center min-w-[54px] sm:min-w-[66px] shrink-0 pt-0.5 sm:pt-0">
                      <div class="text-base font-semibold tabular line-through decoration-[#B6A9C2]">${pA.time}</div>
                      <div class="text-[10px] uppercase tracking-wider">Arg</div>
                    </div>
                    <div class="self-stretch w-px bg-[#E2DCE8] shrink-0"></div>
                    <div class="min-w-0">
                      <div class="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <button onclick="openFicha('${p.id}')" class="font-medium text-sm text-left hover:underline">${escHtml(fullName(p))}</button>
                        <span class="text-[10px] px-2 py-0.5 rounded-full bg-[#EFEBF2] border border-[#DFD8E6] text-[#7A6B88] font-medium">Cancelado</span>
                        <span class="text-[10px] px-2 py-0.5 rounded-full bg-[#EFEBF2] border border-[#DFD8E6] text-[#847494]">${a.modality === 'fija' ? `Fija ${a.recurrence}` : 'Suelta'}</span>
                      </div>
                      <div class="text-xs mt-1 leading-relaxed tabular">
                        ${a.tz === ARG_TZ ? `Argentina${a.note ? ` · ${escHtml(a.note)}` : ''}` : `${pC.time} hs en ${m.short}${diffD ? ` (${fmtDate(pC.date, a.tz)})` : ''}${a.note ? ` · ${escHtml(a.note)}` : ''}`}
                      </div>
                    </div>
                  </div>
                </div>`;
      }
      if (item.type === 'b') {
        const a = item.a, p = state.students.find(x => x.id === a.studentId) || { id: a.studentId, firstName: 'Consultante', lastName: '' };
        const m = countryMeta(a.tz), pA = parts(a.start, ARG_TZ), pC = parts(a.start, a.tz), diffD = pA.date !== pC.date;
        const cliDiffBadge = diffD ? formatDayOffsetBadge(calendarDayDiff(pA.date, pC.date)) : '';
        const isPast = new Date(a.end).getTime() <= Date.now();
        const ruleCheck = !isPast ? evaluateAppointmentAgainstRules(a, state.rules) : null;
        const outOfSchedule = Boolean(ruleCheck && !ruleCheck.compliant);
        const cardStyle = isPast
          ? 'bg-[#F6F4F8] border border-[#E7E2EC] text-[#847494]'
          : outOfSchedule
            ? 'bg-[#FFF9F7] border border-[#F3CBBF] border-l-[3px] border-l-[#D46250]'
            : 'bg-[#FFFDFC] border border-[#EFE2EC] border-l-[2.5px] border-l-[#E26D5A]/75 hover:border-[#DFCCE9] hover:border-l-[#E26D5A]';
        return `
                <div class="p-4 rounded-2xl ${cardStyle} flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 transition">
                  <div class="flex items-start sm:items-center gap-3.5 sm:gap-4 min-w-0">
                    <div class="text-center min-w-[54px] sm:min-w-[66px] shrink-0 pt-0.5 sm:pt-0">
                      <div class="text-base font-semibold ${isPast ? 'text-[#847494]' : 'text-[#2E1A47]'} tabular">${pA.time}</div>
                      <div class="text-[10px] ${isPast ? 'text-[#9D90AA]' : 'text-muted'} uppercase tracking-wider">Arg</div>
                    </div>
                    <div class="self-stretch w-px ${isPast ? 'bg-[#E2DCE8]' : 'bg-[#EFE4EE]'} shrink-0"></div>
                    <div class="min-w-0">
                      <div class="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <button onclick="openFicha('${p.id}')" class="group/name inline-flex items-center gap-1 font-semibold text-sm text-left ${isPast ? 'text-[#847494] hover:underline' : 'text-[#2E1A47] hover:text-[#6D3B9E] hover:underline'}">
                          <span>${escHtml(fullName(p))}</span>
                          <span class="opacity-45 group-hover/name:opacity-100 transition">${ICON.chevronRight}</span>
                        </button>
                        ${isPast ? '<span class="text-[10px] px-2 py-0.5 rounded-full bg-[#EFEBF2] border border-[#DFD8E6] text-[#7A6B88] font-medium">Finalizada</span>' : ''}
                        <span class="text-[10px] px-2 py-0.5 rounded-full ${isPast ? 'bg-[#EFEBF2] border border-[#DFD8E6] text-[#847494]' : 'bg-white border border-hairline text-muted'}">${a.modality === 'fija' ? `Fija ${a.recurrence}` : 'Suelta'}</span>
                        ${outOfSchedule ? `<span title="Este turno quedó fuera de tus reglas actuales de disponibilidad" class="text-[10px] px-2 py-0.5 rounded-full tint-clay border font-medium">${escHtml(ruleCheck.label)}</span>` : ''}
                        ${a.isLastSession ? `<span class="text-[10px] px-2 py-0.5 rounded-full ${isPast ? 'bg-[#EFEBF2] border border-[#DFD8E6] text-[#847494]' : 'tint-plum border'}">Última sesión</span>` : ''}
                      </div>
                      <div class="text-xs ${isPast ? 'text-[#847494]' : 'text-muted'} mt-1 leading-relaxed tabular">
                        ${a.tz === ARG_TZ
            ? `Argentina${a.note ? ` · ${escHtml(a.note)}` : ''}`
            : `<span class="${isPast ? 'text-[#847494]' : 'text-[#2E1A47]'} font-medium">${pC.time} hs</span> en ${m.short}${diffD ? ` (${fmtDate(pC.date, a.tz)}${cliDiffBadge ? ` · ${cliDiffBadge}` : ''})` : ''}${a.note ? ` · ${escHtml(a.note)}` : ''}`}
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
      const s = item.s, cm = state.compareTz ? countryMeta(state.compareTz) : null;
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
    const filteredStudents = filterStudentsList(state.students, {
      query: state.patientSearch,
      countries: getActiveCountries()
    });
    const hasSearch = Boolean(String(state.patientSearch || '').trim());
    body = state.students.length === 0
      ? `<div class="surface rounded-2xl p-10 text-center">
          <div class="w-11 h-11 rounded-full monogram flex items-center justify-center mx-auto mb-3">${ICON.navUsers}</div>
          <p class="serif text-lg text-[#2E1A47]">Todavía no hay consultantes registrados</p>
          <p class="text-xs text-muted mt-1 max-w-sm mx-auto leading-relaxed">Cuando los consultantes creen su usuario en la página principal o los registres desde aquí, aparecerán automáticamente.</p>
          <button type="button" onclick="openAdminCreateStudent()" class="btn-primary mt-5 min-h-[40px] px-5 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5">${ICON.plus}<span>Crear usuario</span></button>
        </div>`
      : `
      <div class="space-y-4">
        <div class="surface rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="relative flex-1 min-w-0">
            <span class="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none">${ICON.search}</span>
            <input id="admin-patients-search" type="search" value="${escHtml(state.patientSearch)}" oninput="setPatientSearch(this.value)" placeholder="Buscar por nombre, DNI, correo o país..." class="field w-full min-h-[40px] pl-9 pr-9 py-2 rounded-xl text-xs sm:text-sm" />
            <button id="admin-patients-clear" type="button" onclick="clearPatientSearch()" aria-label="Limpiar búsqueda" class="${hasSearch ? 'flex' : 'hidden'} absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full items-center justify-center text-muted hover:text-[#5B2E87] hover:bg-[#F7F1FC] transition">${ICON.x}</button>
          </div>
          <div class="flex items-center justify-between sm:justify-end gap-3 shrink-0">
            <span id="admin-patients-count" class="text-[11px] text-muted tabular">${filteredStudents.length} de ${state.students.length}</span>
            <button type="button" onclick="openAdminCreateStudent()" class="btn-primary min-h-[40px] px-4 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 shrink-0">${ICON.plus}<span>Crear usuario</span></button>
          </div>
        </div>
        <div id="admin-patients-grid" class="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          ${renderAdminPatientsCardsHTML(filteredStudents)}
        </div>
      </div>`;
  } else {
    const r = getEditableRules();
    const isInitialSetup = !state.rulesLoadedFromDb;
    const todayArg = parts(new Date(), ARG_TZ).date;
    body = `
      ${isInitialSetup ? `
        <div class="mb-5 p-4 sm:p-5 rounded-2xl tint-plum border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="text-xs leading-relaxed">
            <div class="font-semibold text-[#2E1A47]">Configuración inicial sin datos guardados</div>
            <p class="text-secondary mt-0.5">Completa las reglas y tus horarios (y opcionalmente los países habilitados). Luego pulsa <strong>Guardar configuración</strong> para confirmar el guardado.</p>
          </div>
          <button type="button" onclick="saveInitialRulesConfig()" ${state.busy ? 'disabled' : ''} class="btn-primary min-h-[42px] px-5 py-2.5 rounded-xl text-xs font-medium shrink-0 disabled:opacity-60">${state.busy ? 'Guardando...' : 'Guardar configuración'}</button>
        </div>` : ''}
      <div class="grid lg:grid-cols-3 gap-5 sm:gap-6">
        <div class="space-y-4 text-xs">
          <div class="surface rounded-2xl p-5 space-y-4">
            <h3 class="text-sm font-semibold text-[#2E1A47]">Reglas y sesiones fijas</h3>
            <div class="grid grid-cols-2 gap-3">
              <div><label class="text-[11px] text-muted">Duración (min)</label><input type="number" inputmode="numeric" placeholder="Ej. 50" value="${r.duration ?? ''}" onchange="updateRule('duration',this.value,15,180,'Duración')" class="field w-full min-h-[40px] mt-1 px-3 py-1.5 rounded-xl tabular" /></div>
              <div><label class="text-[11px] text-muted">Descanso (min)</label><input type="number" inputmode="numeric" placeholder="Ej. 10" value="${r.buffer ?? ''}" onchange="updateRule('buffer',this.value,0,60,'Descanso')" class="field w-full min-h-[40px] mt-1 px-3 py-1.5 rounded-xl tabular" /></div>
            </div>
            <div class="space-y-3">
              <div>
                <label class="text-[11px] font-medium text-secondary block">Anticipación mínima (hs)</label>
                <p class="text-[11px] text-muted mt-0.5 leading-snug">Horas mínimas antes para reservar, cambiar o cancelar.</p>
                <input type="number" inputmode="numeric" placeholder="Ej. 12" value="${r.minHours ?? ''}" onchange="updateRule('minHours',this.value,0,168,'Anticipación mínima')" class="field w-full min-h-[40px] mt-1.5 px-3 py-1.5 rounded-xl tabular" />
              </div>
              <div>
                <label class="text-[11px] font-medium text-secondary block">Días habilitados a futuro</label>
                <p class="text-[11px] text-muted mt-0.5 leading-snug">Cuántos días hacia adelante se abre la agenda.</p>
                <input type="number" inputmode="numeric" placeholder="Ej. 45" value="${r.maxDays ?? ''}" onchange="updateRule('maxDays',this.value,1,365,'Días habilitados a futuro')" class="field w-full min-h-[40px] mt-1.5 px-3 py-1.5 rounded-xl tabular" />
              </div>
            </div>
            <div class="pt-3.5 border-t border-hairline space-y-3.5">
              <div><label class="text-[11px] text-muted">Sesiones por defecto en serie fija</label><input type="number" inputmode="numeric" min="2" max="24" placeholder="Ej. 4" value="${r.defaultFixedCount ?? ''}" onchange="updateRule('defaultFixedCount',this.value,2,24,'Cantidad de sesiones fijas')" class="field w-full min-h-[40px] mt-1 px-3 py-1.5 rounded-xl tabular" /></div>
              <label class="flex items-center justify-between gap-3 cursor-pointer">
                <span class="text-secondary leading-snug">Permitir elegir sesión fija</span>
                <span class="toggle"><input type="checkbox" ${r.allowStudentFixed ? 'checked' : ''} onchange="toggleAllowStudentFixed(this.checked)" /><span class="toggle-track"></span></span>
              </label>
            </div>
          </div>

          <div class="surface rounded-2xl p-5">
            <label for="b-d" class="font-semibold text-sm text-[#2E1A47] block">Bloquear día libre o feriado</label>
            <div class="flex flex-col min-[380px]:flex-row gap-2 mt-3">
              <input id="b-d" type="date" min="${todayArg}" class="field field-date flex-1 min-w-0 min-h-[40px] px-3 py-2 rounded-xl tabular" />
              <button onclick="blockDate()" class="btn-subtle min-h-[40px] px-4 py-2 rounded-xl font-medium shrink-0">Bloquear</button>
            </div>
            ${r.blocked.length ? `
              <div class="flex flex-wrap gap-1.5 mt-3">
                ${r.blocked.map(d => `<span title="${d}" class="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg tint-clay border tabular">${fmtDate(d, ARG_TZ)} <button onclick="unblockDate('${d}')" aria-label="Quitar bloqueo ${d}" class="w-5 h-5 rounded-full inline-flex items-center justify-center text-[#B54D3B] hover:text-[#2E1A47] hover:bg-white/60 font-semibold transition">×</button></span>`).join('')}
              </div>` : ''}
          </div>
          ${!isInitialSetup ? '<p class="text-[11px] text-muted px-1 leading-relaxed">Los cambios en reglas, feriados y horarios se guardan automáticamente al confirmar cada ajuste.</p>' : ''}
        </div>

        <div class="lg:col-span-2 space-y-5 sm:space-y-6">
          <div class="surface rounded-2xl p-5 sm:p-6">
            <div class="flex items-baseline justify-between gap-2 mb-3">
              <div>
                <h3 class="text-sm font-semibold text-[#2E1A47]">Días y horarios de atención</h3>
                <p class="text-[11px] text-muted mt-0.5 leading-relaxed">Los días u horarios nuevos quedan disponibles a partir del momento en que se agregan.</p>
              </div>
              <span class="text-[11px] text-[#D46250] font-medium shrink-0">Hora Argentina</span>
            </div>
            <div class="divide-y divide-[#F1E7F4]">
              ${[1, 2, 3, 4, 5, 6, 0].map(d => {
      const dr = r.weekly[d] || { on: false, blocks: [] };
      return `
                  <div class="py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 sm:gap-4">
                    <label class="inline-flex items-center gap-3 sm:min-w-[138px] sm:pt-2 text-xs cursor-pointer">
                      <span class="toggle"><input type="checkbox" ${dr.on ? 'checked' : ''} onchange="toggleWeeklyDay(${d}, this.checked)" /><span class="toggle-track"></span></span>
                      <span class="${dr.on ? 'font-medium text-[#2E1A47]' : 'text-muted'}">${DAYS_NAME[d]}</span>
                    </label>
                    <div class="flex-1 space-y-2 min-w-0">
                      ${dr.on ? dr.blocks.map((b, i) => {
        const draft = _weeklyBlockDrafts.get(`${d}:${i}`);
        const curStart = draft ? draft.start : b.start;
        const curEnd = draft ? draft.end : b.end;
        const isDirty = Boolean(draft && (draft.start !== b.start || draft.end !== b.end));
        return `
                        <div id="block-row-${d}-${i}" class="flex flex-wrap sm:flex-nowrap items-center gap-2 text-xs rounded-xl transition ${isDirty ? 'p-1.5 -mx-1.5 bg-[#FAF7FC] border border-[#DECBE9]' : ''}">
                          <div class="grid grid-cols-[1fr_auto_1fr] sm:flex items-center gap-2 flex-1 sm:flex-initial min-w-[200px]">
                            <input id="block-start-${d}-${i}" type="time" value="${curStart}" aria-label="Hora de inicio de franja ${i + 1} del ${DAYS_NAME[d]}" oninput="onWeeklyBlockDraftChange(${d},${i})" onchange="onWeeklyBlockDraftChange(${d},${i})" onkeydown="onWeeklyBlockKeydown(event,${d},${i})" class="field min-w-0 w-full sm:w-auto min-h-[38px] px-2.5 py-1.5 rounded-xl tabular" />
                            <span class="text-muted text-center">a</span>
                            <input id="block-end-${d}-${i}" type="time" value="${curEnd}" aria-label="Hora de fin de franja ${i + 1} del ${DAYS_NAME[d]}" oninput="onWeeklyBlockDraftChange(${d},${i})" onchange="onWeeklyBlockDraftChange(${d},${i})" onkeydown="onWeeklyBlockKeydown(event,${d},${i})" class="field min-w-0 w-full sm:w-auto min-h-[38px] px-2.5 py-1.5 rounded-xl tabular" />
                          </div>
                          <div class="flex items-center gap-1.5 shrink-0 ml-auto sm:ml-0">
                            <button id="block-save-${d}-${i}" type="button" onclick="saveWeeklyBlock(${d},${i})" class="${isDirty ? '' : 'hidden'} btn-primary min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-medium shrink-0">Guardar</button>
                            <button id="block-cancel-${d}-${i}" type="button" onclick="cancelWeeklyBlockEdit(${d},${i})" aria-label="Cancelar cambios de franja" class="${isDirty ? '' : 'hidden'} btn-ghost min-h-[36px] px-2.5 py-1.5 rounded-xl text-xs font-medium shrink-0">Cancelar</button>
                            <button id="block-remove-${d}-${i}" type="button" onclick="removeWeeklyBlock(${d},${i})" aria-label="Quitar bloque" class="${isDirty ? 'hidden' : ''} min-h-[38px] text-muted hover:text-[#B84747] px-2 rounded-lg hover:bg-[#FFF5F4] transition">Quitar</button>
                          </div>
                        </div>`;
      }).join('') + `
                        <div class="p-2 rounded-xl bg-[#FAF7FC]/85 border border-dashed border-[#E3D5EE]">
                          <div class="text-[10px] font-medium uppercase tracking-wider text-muted mb-1.5">Nueva franja</div>
                          <div class="grid grid-cols-[1fr_auto_1fr_auto] sm:flex items-center gap-2 text-xs">
                            <input id="new-block-start-${d}" type="time" aria-label="Hora de inicio para ${DAYS_NAME[d]}" class="field min-w-0 w-full sm:w-auto min-h-[38px] px-2.5 py-1.5 rounded-xl tabular" />
                            <span class="text-muted text-center">a</span>
                            <input id="new-block-end-${d}" type="time" aria-label="Hora de fin para ${DAYS_NAME[d]}" class="field min-w-0 w-full sm:w-auto min-h-[38px] px-2.5 py-1.5 rounded-xl tabular" />
                            <button type="button" onclick="addWeeklyBlock(${d})" class="btn-subtle inline-flex items-center gap-1 min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium shrink-0">${ICON.plus}<span>Agregar</span></button>
                          </div>
                        </div>`
          : '<span class="text-xs text-muted block sm:pt-2">Sin atención</span>'}
                    </div>
                  </div>`;
    }).join('')}
            </div>
          </div>

          ${(() => {
        const activeCountries = normalizeCountriesList(r.countries, MAX_COUNTRIES);
        const availableToAdd = COUNTRY_CATALOG.filter(c => !findCountryDuplicate(activeCountries, c));
        return `
            <div class="surface rounded-2xl p-5 sm:p-6">
              <div class="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h3 class="text-sm font-semibold text-[#2E1A47]">Países habilitados</h3>
                  <p class="text-[11px] text-muted mt-0.5 leading-relaxed">Los consultantes eligen su lugar por país. No se permiten países ni zonas horarias duplicadas.</p>
                </div>
                <span class="text-[11px] text-muted tabular shrink-0">${activeCountries.length} ${activeCountries.length === 1 ? 'país' : 'países'}</span>
              </div>

              ${availableToAdd.length > 0 ? `
                <div class="flex flex-col sm:flex-row gap-2 mt-4">
                  <select id="admin-country-select" class="field field-select flex-1 min-w-0 min-h-[40px] px-3 py-2 rounded-xl text-xs font-medium">
                    <option value="">Seleccionar país para agregar...</option>
                    ${availableToAdd.map(c => `<option value="${escHtml(c.tz)}">${escHtml(c.name)}</option>`).join('')}
                  </select>
                  <button type="button" onclick="addAdminCountry()" class="btn-subtle min-h-[40px] px-4 py-2 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 shrink-0">${ICON.plus}<span>Agregar país</span></button>
                </div>` : '<p class="text-xs text-muted mt-3">Todos los países del catálogo ya están habilitados.</p>'}

              <div class="flex flex-wrap gap-2 mt-4">
                ${activeCountries.length === 0
            ? '<span class="text-xs text-muted">Todavía no hay países agregados.</span>'
            : activeCountries.map(c => `<span class="inline-flex items-center gap-1.5 pl-3 pr-2 py-1.5 rounded-xl bg-[#FAF7FC] border border-hairline text-xs text-[#2E1A47] font-medium">${escHtml(c.name)} <button type="button" onclick="removeAdminCountry('${escHtml(c.tz)}')" aria-label="Quitar ${escHtml(c.name)}" class="w-5 h-5 rounded-full inline-flex items-center justify-center text-muted hover:text-[#B84747] hover:bg-[#FFF5F4] transition">×</button></span>`).join('')}
              </div>
            </div>`;
      })()}

          ${isInitialSetup ? `
            <div class="flex justify-end">
              <button type="button" onclick="saveInitialRulesConfig()" ${state.busy ? 'disabled' : ''} class="btn-primary w-full sm:w-auto min-h-[44px] px-6 py-2.5 rounded-xl text-xs font-medium disabled:opacity-60">${state.busy ? 'Guardando...' : 'Guardar configuración'}</button>
            </div>` : ''}
        </div>
      </div>`;
  }

  const summary = computeAdminSummary({ students: state.students, appts: state.appts });
  const todayArgDate = parts(new Date(), ARG_TZ).date;
  const nextApptDate = summary.nextAppt ? parts(summary.nextAppt.start, ARG_TZ).date : null;
  const nextApptLabel = summary.nextAppt
    ? `${fmtDate(nextApptDate, ARG_TZ)} · ${parts(summary.nextAppt.start, ARG_TZ).time}`
    : 'Sin pendientes';
  const nextStudentLabel = summary.nextStudent ? fullName(summary.nextStudent) : 'Agenda libre';

  const adminSectionTitle = state.adminTab === 'patients'
    ? 'Consultantes'
    : state.adminTab === 'settings'
      ? 'Mis horarios'
      : 'Agenda del día';

  return `
    <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-5">
      <div>
        <h1 class="serif text-2xl sm:text-3xl leading-tight text-[#2E1A47]">${adminSectionTitle}</h1>
        <p class="text-xs text-muted mt-1">Hora base Argentina con referencia automática del país de cada consultante.</p>
      </div>
      <nav aria-label="Secciones" class="hidden sm:flex gap-1 p-1 rounded-2xl bg-[#F5EFF9] border border-[#E7DAF0] w-auto shrink-0">${nav('agenda', 'Agenda', 'Agenda del día')}${nav('patients', 'Consultantes', 'Consultantes')}${nav('settings', 'Horarios', 'Mis horarios')}</nav>
    </div>
    <div class="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-6">
      <button type="button" onclick="jumpToAdminDate('${todayArgDate}')" class="surface-flat card-interactive rounded-2xl px-4 py-3 text-left">
        <div class="text-[11px] text-muted">Sesiones hoy</div>
        <div id="admin-summary-today" class="text-xl font-semibold text-[#2E1A47] tabular mt-0.5">${summary.todayCount}</div>
      </button>
      <div class="surface-flat rounded-2xl px-4 py-3">
        <div class="text-[11px] text-muted">Esta semana</div>
        <div id="admin-summary-week" class="text-xl font-semibold text-[#2E1A47] tabular mt-0.5">${summary.weekCount}</div>
      </div>
      ${nextApptDate ? `
        <button type="button" onclick="jumpToAdminDate('${nextApptDate}')" class="surface-flat card-interactive rounded-2xl px-4 py-3 min-w-0 col-span-2 sm:col-span-1 text-left group">
          <div class="flex items-center justify-between gap-1 text-[11px] text-muted">
            <span>Próxima sesión</span>
            <span class="opacity-50 group-hover:opacity-100 text-[#5B2E87] transition">${ICON.chevronRight}</span>
          </div>
          <div id="admin-summary-next" class="text-xs font-semibold text-[#5B2E87] tabular truncate mt-1">${nextApptLabel}</div>
          <div id="admin-summary-next-student" class="text-[11px] text-muted truncate">${escHtml(nextStudentLabel)}</div>
        </button>` : `
        <div class="surface-flat rounded-2xl px-4 py-3 min-w-0 col-span-2 sm:col-span-1">
          <div class="text-[11px] text-muted">Próxima sesión</div>
          <div id="admin-summary-next" class="text-xs font-semibold text-[#5B2E87] tabular truncate mt-1">${nextApptLabel}</div>
          <div id="admin-summary-next-student" class="text-[11px] text-muted truncate">${escHtml(nextStudentLabel)}</div>
        </div>`}
    </div>${body}`;
}

// Exponer handlers globales para atributos inline en HTML
Object.assign(window, {
  toast,
  closeModal,
  runConfirmedAction,
  handleLogin,
  handleAdminLogin,
  handleDevQuickAdminLogin,
  toggleAdminLogin,
  toggleAdminPassVisibility,
  toggleAdminRecovery,
  openAdminRecovery,
  setAdminRecoveryEmail,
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
  saveInitialRulesConfig,
  cancelRulesImpactModal,
  confirmRulesImpactSave,
  blockDate,
  unblockDate,
  updateRule,
  toggleAllowStudentFixed,
  toggleWeeklyDay,
  onWeeklyBlockDraftChange,
  onWeeklyBlockKeydown,
  cancelWeeklyBlockEdit,
  saveWeeklyBlock,
  updateWeeklyBlockTime,
  removeWeeklyBlock,
  addWeeklyBlock,
  addAdminCountry,
  removeAdminCountry,
  openCountryPicker,
  toggleCountryPicker,
  onCountryPickerInput,
  selectCountryPicker,
  clearCountryPicker,
  onCountryPickerKeydown,
  closeCountryPicker,
  closeCountryPickerDeferred,
  openAdminCreateStudent,
  handleAdminCreateStudent,
  openFicha,
  saveAdminNotes,
  saveAdminStudentData,
  toggleAltaAlumno,
  setAuthTab,
  openMobileAuthPanel,
  closeMobileAuthPanel,
  toggleMobileAuthPanel,
  setStudentTab,
  setAdminTab,
  setSelectedDate,
  toggleShowAllDates,
  shiftCalendarMonth,
  selectCalendarDate,
  scrollDateStrip,
  syncDateStripArrows,
  selectBookingSlot,
  clearBookingSlot,
  clearReceipt,
  setAdminDay,
  jumpToAdminDate,
  shiftAdminDay,
  goToTodayAdmin,
  setCompareTz,
  setPatientSearch,
  clearPatientSearch,
  copyAdminDaySummary,
  goToAuth,
  reconcileUncertainBooking,
  checkForBuildUpdate,
  applyPendingBuildUpdateIfSafe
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
  bar.innerHTML = `<span class="inline-block w-1.5 h-1.5 rounded-full bg-[#ED8977]"></span><span class="font-semibold uppercase">Entorno Desarrollo</span>`;
  document.body.prepend(bar);
}

// Aplicar actualizaciones diferidas en cuanto el usuario deja de editar un campo
document.getElementById('app').addEventListener('focusout', () => {
  if (!_deferredLiveRender) return;
  setTimeout(() => {
    if (!_deferredLiveRender) return;
    const reasons = [..._deferredReasons];
    _deferredLiveRender = false;
    _deferredReasons.clear();
    reasons.forEach(r => _liveRenderReasons.add(r));
    scheduleLiveRender('deferred-flush');
  }, 0);
});

// Mantener horarios, versión de build y reloj local al día al volver a la pestaña o pasar el minuto
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !state.loading) {
    invalidateSlotsCache();
    scheduleLiveRender('visibility');
    if (BUILD_ID !== 'dev') {
      checkForBuildUpdate();
    }
  }
});

setInterval(() => {
  if (document.visibilityState === 'visible' && state.session && !state.loading) {
    invalidateSlotsCache();
    scheduleLiveRender('clock');
  }
}, 60000);

setInterval(() => {
  if (document.visibilityState === 'visible' && BUILD_ID !== 'dev') {
    checkForBuildUpdate();
  }
}, BUILD_CHECK_INTERVAL_MS);

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('resize', () => {
    syncDateStripArrows('student-date-strip');
    syncDateStripArrows('reschedule-date-strip');
  }, { passive: true });
  window.addEventListener('offline', () => {
    state.isOnline = false;
    render({ silent: true });
    toast('Sin conexión a internet. Las confirmaciones están pausadas hasta recuperar red.', 'error');
  });
  window.addEventListener('online', () => {
    state.isOnline = true;
    invalidateSlotsCache();
    render({ silent: true });
    if (state.uncertainBooking) {
      reconcileUncertainBooking();
    }
    syncRulesFromDb(true);
    if (BUILD_ID !== 'dev') {
      checkForBuildUpdate();
    }
  });
}

// Pintar interfaz de inmediato y cargar el backend en segundo plano
mountDevEnvironmentBanner();
render();
if (BUILD_ID !== 'dev') {
  checkForBuildUpdate();
}
getBackend()
  .then((fb) => {
    ensureRulesSubscription(fb);
    fb.subscribeAuth((user) => {
      if (_registering) return;
      if (user && (_hydratingUid === user.uid || state.session?.uid === user.uid)) return;
      hydrateSessionForUser(user);
    });
  })
  .catch(() => {
    if (state.loading) {
      state.loading = false;
      render();
    }
    toast('No se pudo establecer conexión. Recarga la página para intentar nuevamente.', 'error');
  });

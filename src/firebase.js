import { initializeApp } from 'firebase/app';
import {
  getAuth,
  connectAuthEmulator,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  deleteUser
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  connectFirestoreEmulator,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  writeBatch,
  runTransaction,
  serverTimestamp,
  collection,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  query,
  where,
  orderBy
} from 'firebase/firestore';
import {
  ARG_TZ,
  MAX_WEEKLY_BLOCKS,
  MAX_BLOCKED_DATES,
  MAX_COUNTRIES,
  MAX_IMMEDIATE_WINDOWS,
  parts,
  toM,
  purgePastBlockedDates,
  normalizeCountriesList,
  normalizeImmediateWindows
} from './domain.js';

export const APP_ENV = import.meta.env.VITE_APP_ENV || import.meta.env.MODE || 'production';
export const IS_DEV_ENV = APP_ENV !== 'production';
export const USE_EMULATORS = String(import.meta.env.VITE_USE_EMULATORS || '').toLowerCase() === 'true';
export const DEV_ADMIN_EMAIL = IS_DEV_ENV
  ? String(import.meta.env.VITE_DEV_ADMIN_EMAIL || '').trim().toLowerCase()
  : '';
export const DEV_ADMIN_PASSWORD = IS_DEV_ENV
  ? String(import.meta.env.VITE_DEV_ADMIN_PASSWORD || '')
  : '';
export const HAS_DEV_QUICK_ADMIN = Boolean(IS_DEV_ENV && DEV_ADMIN_EMAIL && DEV_ADMIN_PASSWORD);
export const ADMIN_DNI = String(import.meta.env.VITE_ADMIN_DNI || '').replace(/\D/g, '').replace(/^0+/, '');
export const ADMIN_EMAIL = String(import.meta.env.VITE_ADMIN_EMAIL || '').trim().toLowerCase();

// Configuración de la app web cargada desde variables de entorno (.env.development / .env.production)
export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};

if (!firebaseConfig.apiKey || !firebaseConfig.projectId || !firebaseConfig.appId) {
  throw new Error(
    `Faltan variables de entorno de configuración para el entorno "${APP_ENV}". Revisá .env.${APP_ENV} o .env.example.`
  );
}

export const DATABASE_ID = import.meta.env.VITE_FIREBASE_DATABASE_ID || 'lic-flavia-db';

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
auth.languageCode = 'es';

const isLocalEmulator =
  USE_EMULATORS &&
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

let dbInstance;
if (isLocalEmulator) {
  dbInstance = getFirestore(app, DATABASE_ID);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(dbInstance, '127.0.0.1', 8080);
} else {
  try {
    dbInstance = initializeFirestore(
      app,
      {
        localCache: memoryLocalCache(),
        experimentalAutoDetectLongPolling: true
      },
      DATABASE_ID
    );
  } catch {
    dbInstance = getFirestore(app, DATABASE_ID);
  }
}

export const db = dbInstance;

const DNI_AUTH_DOMAIN = 'alumnos.licflavia.app';

function cleanDniDigits(dni) {
  return String(dni || '').replace(/\D/g, '').replace(/^0+/, '');
}

function dniToAuthEmail(dni) {
  return `dni.${cleanDniDigits(dni)}@${DNI_AUTH_DOMAIN}`;
}

function dniToInternalKey(dni) {
  return `FlaviaOnline#DNI#${cleanDniDigits(dni)}#v1!`;
}

export function isSyntheticDniEmail(email) {
  return typeof email === 'string' && email.endsWith(`@${DNI_AUTH_DOMAIN}`);
}

const envWriteTimeout = Number(import.meta.env.VITE_WRITE_TIMEOUT_MS);
const envVerifyTimeout = Number(import.meta.env.VITE_VERIFY_TIMEOUT_MS);
export const DEFAULT_WRITE_TIMEOUT_MS = Number.isFinite(envWriteTimeout) && envWriteTimeout > 0 ? envWriteTimeout : 12000;
export const DEFAULT_VERIFY_TIMEOUT_MS = Number.isFinite(envVerifyTimeout) && envVerifyTimeout > 0 ? envVerifyTimeout : 8000;

export function isBrowserOnline() {
  if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
    return navigator.onLine;
  }
  return true;
}

export function createAppError(code, message = code) {
  const err = new Error(message);
  err.code = code;
  return err;
}

export function assertOnline() {
  if (!isBrowserOnline()) {
    throw createAppError('NETWORK_OFFLINE', 'Sin conexión a internet.');
  }
}

export function withTimeout(promise, ms = DEFAULT_WRITE_TIMEOUT_MS, code = 'REQUEST_TIMEOUT') {
  if (!Number.isFinite(ms) || ms <= 0) return promise;
  let timer = null;
  return new Promise((resolve, reject) => {
    timer = setTimeout(() => {
      reject(createAppError(code, 'Tiempo de espera agotado al conectar con el servidor.'));
    }, ms);
    if (typeof timer?.unref === 'function') timer.unref();
    Promise.resolve(promise).then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export function isUncertainNetworkError(err) {
  const code = String(err?.code || '').toLowerCase();
  const msg = String(err?.message || '').toLowerCase();
  return (
    code === 'request_timeout' ||
    code === 'network_offline' ||
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'aborted' ||
    code === 'auth/network-request-failed' ||
    msg.includes('network') ||
    msg.includes('offline') ||
    msg.includes('timeout') ||
    msg.includes('unavailable') ||
    msg.includes('failed to fetch')
  );
}

// Traducción amigable de errores de autenticación y red
export function formatFirebaseError(err, fallback = 'Ocurrió un error de conexión. Intenta nuevamente.') {
  const code = err?.code || err?.message || '';
  switch (code) {
    case 'DNI_NOT_FOUND':
      return 'No encontramos una sesión registrada con ese DNI. Creá tu usuario primero con tus datos.';
    case 'DNI_EXISTS':
      return 'Ese DNI ya está registrado. Ingresá directamente con tu DNI desde la pestaña Ingresar.';
    case 'NETWORK_OFFLINE':
      return 'Sin conexión a internet. Necesitas conexión activa para confirmar esta acción.';
    case 'REQUEST_TIMEOUT':
    case 'deadline-exceeded':
      return 'Sin conexión estable: el servidor tardó demasiado en responder. Verifica tu red antes de reintentar.';
    case 'BOOKING_STATE_UNCERTAIN':
      return 'Se cortó la conexión al confirmar. Cuando recuperes red verificaremos el estado de tu turno automáticamente.';
    case 'unavailable':
    case 'aborted':
      return 'Sin conexión con el servidor. Verifica tu red e intenta nuevamente.';
    case 'auth/email-already-in-use':
      return 'Ya existe una cuenta registrada con ese correo electrónico.';
    case 'auth/invalid-email':
      return 'Ingresa un correo electrónico válido.';
    case 'auth/weak-password':
      return 'La contraseña debe tener al menos 6 caracteres.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Correo o contraseña incorrectos.';
    case 'auth/too-many-requests':
      return 'Demasiados intentos. Espera unos minutos e intenta nuevamente.';
    case 'auth/network-request-failed':
      return 'Sin conexión a internet. Verifica tu red e intenta nuevamente.';
    case 'permission-denied':
      return 'No tienes permisos para realizar esta acción.';
    default:
      return fallback;
  }
}

export function subscribeAuth(callback) {
  return onAuthStateChanged(auth, callback);
}

// Ingreso de alumnos solo con DNI (sin contraseña)
export async function signInStudentByDni(dni) {
  const cleanDni = cleanDniDigits(dni);
  try {
    const cred = await signInWithEmailAndPassword(
      auth,
      dniToAuthEmail(cleanDni),
      dniToInternalKey(cleanDni)
    );
    return cred.user;
  } catch (err) {
    if (
      err?.code === 'auth/invalid-credential' ||
      err?.code === 'auth/user-not-found' ||
      err?.code === 'auth/wrong-password'
    ) {
      const notFound = new Error('DNI_NOT_FOUND');
      notFound.code = 'DNI_NOT_FOUND';
      throw notFound;
    }
    throw err;
  }
}

// Ingreso de administración con correo y contraseña
export async function signInAccount(email, password) {
  const cred = await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
  return cred.user;
}

// Resuelve DNI o correo ingresado en el acceso de administración al correo de Auth
export function resolveAdminEmail(identifier) {
  const raw = String(identifier || '').trim();
  if (!raw) return null;
  if (raw.includes('@')) {
    return raw.toLowerCase();
  }
  const cleanDni = cleanDniDigits(raw);
  if (ADMIN_DNI && ADMIN_EMAIL && cleanDni && cleanDni === ADMIN_DNI) {
    return ADMIN_EMAIL;
  }
  return null;
}

// Reconoce al usuario admin de desarrollo sin exigir ficha previa en /admins
export function isDevQuickAdminUser(user) {
  return Boolean(
    HAS_DEV_QUICK_ADMIN &&
    user?.email &&
    user.email.trim().toLowerCase() === DEV_ADMIN_EMAIL
  );
}

// Acceso directo a administración en un clic (solo entorno dev)
export async function signInDevAdmin() {
  if (!HAS_DEV_QUICK_ADMIN) {
    throw new Error('DEV_QUICK_ADMIN_DISABLED');
  }
  try {
    const cred = await signInWithEmailAndPassword(auth, DEV_ADMIN_EMAIL, DEV_ADMIN_PASSWORD);
    return cred.user;
  } catch (err) {
    if (err?.code === 'auth/user-not-found' || err?.code === 'auth/invalid-credential') {
      try {
        const cred = await createUserWithEmailAndPassword(auth, DEV_ADMIN_EMAIL, DEV_ADMIN_PASSWORD);
        return cred.user;
      } catch {
        throw err;
      }
    }
    throw err;
  }
}

export async function resetAccountPassword(email) {
  await sendPasswordResetEmail(auth, email.trim().toLowerCase());
}

export async function signOutAccount() {
  await signOut(auth);
}

// Verifica si el usuario autenticado tiene rol de administración en /admins/{uid} (priorizando servidor)
export async function checkIsAdmin(uid) {
  if (!uid) return false;
  try {
    const snap = await getFreshDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

// Normaliza objeto de reglas antes de guardar en /config/rules
function sanitizeRulesForFirestore(rules) {
  const weekly = {};
  const timeStartRe = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
  const timeEndRe = /^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$/;
  for (const k of ['0', '1', '2', '3', '4', '5', '6']) {
    const src = rules.weekly?.[k] || rules.weekly?.[Number(k)] || { on: false, blocks: [] };
    const cleanBlocks = (Array.isArray(src.blocks) ? src.blocks : [])
      .map(b => ({ start: String(b?.start || ''), end: String(b?.end || '') }))
      .filter(b => timeStartRe.test(b.start) && timeEndRe.test(b.end) && toM(b.start) < toM(b.end))
      .sort((a, b) => toM(a.start) - toM(b.start))
      .slice(0, MAX_WEEKLY_BLOCKS);
    weekly[k] = {
      on: Boolean(src.on),
      blocks: cleanBlocks
    };
  }
  const todayArg = parts(new Date(), ARG_TZ).date;
  const countries = normalizeCountriesList(rules.countries, MAX_COUNTRIES).map((c) => ({
    name: c.name,
    tz: c.tz
  }));
  const immediateWindows = normalizeImmediateWindows(
    rules.immediateWindows,
    new Date(),
    MAX_IMMEDIATE_WINDOWS
  );
  const payload = {
    duration: Math.round(Number(rules.duration)),
    buffer: Math.round(Number(rules.buffer)),
    minHours: Math.round(Number(rules.minHours)),
    maxDays: Math.round(Number(rules.maxDays)),
    defaultFixedCount: Math.round(Number(rules.defaultFixedCount)),
    allowStudentFixed: Boolean(rules.allowStudentFixed),
    whatsappNumber: String(rules.whatsappNumber || '').replace(/\D/g, ''),
    blocked: purgePastBlockedDates(rules.blocked, todayArg, MAX_BLOCKED_DATES),
    weekly,
    updatedAt: serverTimestamp()
  };
  if (countries.length > 0) {
    payload.countries = countries;
  }
  if (immediateWindows.length > 0) {
    payload.immediateWindows = immediateWindows;
  }
  return payload;
}

function sortAppointmentsByStart(list) {
  return list.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
}

function sortStudentsByName(list) {
  return list.sort((a, b) =>
    `${a.lastName || ''} ${a.firstName || ''}`.localeCompare(`${b.lastName || ''} ${b.firstName || ''}`, 'es')
  );
}

async function getFreshDoc(ref) {
  try {
    return await getDocFromServer(ref);
  } catch {
    return await getDoc(ref);
  }
}

async function getFreshDocs(q) {
  try {
    return await getDocsFromServer(q);
  } catch {
    return await getDocs(q);
  }
}

function normalizeClinicRulesDoc(snap) {
  if (!snap.exists()) return null;
  const data = snap.data();
  const weekly = {};
  for (let d = 0; d <= 6; d++) {
    const entry = data.weekly?.[String(d)] || { on: false, blocks: [] };
    weekly[d] = {
      on: Boolean(entry.on),
      blocks: Array.isArray(entry.blocks) ? entry.blocks.map(b => ({ start: b.start, end: b.end })) : []
    };
  }
  const toFiniteOrNull = (v) => (v === null || v === undefined || v === '' ? null : (Number.isFinite(Number(v)) ? Number(v) : null));
  return {
    duration: toFiniteOrNull(data.duration),
    buffer: toFiniteOrNull(data.buffer),
    minHours: toFiniteOrNull(data.minHours),
    maxDays: toFiniteOrNull(data.maxDays),
    defaultFixedCount: toFiniteOrNull(data.defaultFixedCount),
    allowStudentFixed: Boolean(data.allowStudentFixed),
    whatsappNumber: String(data.whatsappNumber || '').replace(/\D/g, ''),
    blocked: Array.isArray(data.blocked) ? [...data.blocked] : [],
    countries: normalizeCountriesList(data.countries, MAX_COUNTRIES),
    immediateWindows: normalizeImmediateWindows(data.immediateWindows, null, MAX_IMMEDIATE_WINDOWS),
    weekly
  };
}

export async function loadClinicRules(forceServer = true) {
  const ref = doc(db, 'config', 'rules');
  const snap = forceServer ? await getFreshDoc(ref) : await getDoc(ref);
  return normalizeClinicRulesDoc(snap);
}

export function subscribeClinicRules(onData, onError) {
  return onSnapshot(
    doc(db, 'config', 'rules'),
    { includeMetadataChanges: true },
    (snap) => {
      onData?.(normalizeClinicRulesDoc(snap), {
        fromCache: snap.metadata.fromCache,
        hasPendingWrites: snap.metadata.hasPendingWrites
      });
    },
    (err) => {
      onError?.(err);
    }
  );
}

export async function saveClinicRules(rules, { timeoutMs = DEFAULT_WRITE_TIMEOUT_MS } = {}) {
  assertOnline();
  const sanitized = sanitizeRulesForFirestore(rules);
  await withTimeout(setDoc(doc(db, 'config', 'rules'), sanitized), timeoutMs, 'REQUEST_TIMEOUT');
  return normalizeClinicRulesDoc({ exists: () => true, data: () => sanitized });
}

let _secondaryAuth = null;
function getSecondaryAuth() {
  if (_secondaryAuth) return _secondaryAuth;
  const secondaryApp = initializeApp(firebaseConfig, 'admin-student-creator');
  _secondaryAuth = getAuth(secondaryApp);
  _secondaryAuth.languageCode = 'es';
  if (isLocalEmulator) {
    try {
      connectAuthEmulator(_secondaryAuth, 'http://127.0.0.1:9099', { disableWarnings: true });
    } catch {
      // Ya conectado en esta sesión
    }
  }
  return _secondaryAuth;
}

// Registro atómico de alumno creado por administración (usa Auth secundario para no cerrar sesión del admin)
export async function createStudentAccountByAdmin({
  email,
  dni,
  firstName,
  lastName,
  birthDate,
  residenceTz
}) {
  assertOnline();
  const cleanEmail = email.trim().toLowerCase();
  const cleanDni = cleanDniDigits(dni);
  const secondaryAuth = getSecondaryAuth();
  let cred;
  try {
    cred = await createUserWithEmailAndPassword(
      secondaryAuth,
      dniToAuthEmail(cleanDni),
      dniToInternalKey(cleanDni)
    );
  } catch (err) {
    if (err?.code === 'auth/email-already-in-use') {
      const dupErr = new Error('DNI_EXISTS');
      dupErr.code = 'DNI_EXISTS';
      throw dupErr;
    }
    throw err;
  }
  const uid = cred.user.uid;

  try {
    await runTransaction(db, async (tx) => {
      const dniRef = doc(db, 'dniIndex', cleanDni);
      const dniSnap = await tx.get(dniRef);
      if (dniSnap.exists()) {
        const dupErr = new Error('DNI_EXISTS');
        dupErr.code = 'DNI_EXISTS';
        throw dupErr;
      }

      const studentRef = doc(db, 'students', uid);
      tx.set(dniRef, { uid });
      tx.set(studentRef, {
        uid,
        dni: cleanDni,
        firstName,
        lastName,
        email: cleanEmail,
        birthDate,
        residenceTz,
        processStatus: 'Activo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    });

    try {
      await signOut(secondaryAuth);
    } catch {
      // Ignorar error de cierre de sesión secundario
    }

    return {
      id: uid,
      uid,
      dni: cleanDni,
      firstName,
      lastName,
      email: cleanEmail,
      birthDate,
      residenceTz,
      processStatus: 'Activo',
      notes: ''
    };
  } catch (err) {
    try {
      await deleteUser(cred.user);
    } catch {
      // Ignorar si no pudo eliminarse
    }
    try {
      await signOut(secondaryAuth);
    } catch {
      // Ignorar
    }
    throw err;
  }
}

// Registro atómico de alumno sin contraseña: Auth (por DNI) + dniIndex/{dni} + students/{uid}
export async function registerStudentAccount({
  email,
  dni,
  firstName,
  lastName,
  birthDate,
  residenceTz
}) {
  const cleanEmail = email.trim().toLowerCase();
  const cleanDni = cleanDniDigits(dni);
  let cred;
  try {
    cred = await createUserWithEmailAndPassword(
      auth,
      dniToAuthEmail(cleanDni),
      dniToInternalKey(cleanDni)
    );
  } catch (err) {
    if (err?.code === 'auth/email-already-in-use') {
      const dupErr = new Error('DNI_EXISTS');
      dupErr.code = 'DNI_EXISTS';
      throw dupErr;
    }
    throw err;
  }
  const uid = cred.user.uid;

  try {
    await runTransaction(db, async (tx) => {
      const dniRef = doc(db, 'dniIndex', cleanDni);
      const dniSnap = await tx.get(dniRef);
      if (dniSnap.exists()) {
        const dupErr = new Error('DNI_EXISTS');
        dupErr.code = 'DNI_EXISTS';
        throw dupErr;
      }

      const studentRef = doc(db, 'students', uid);
      tx.set(dniRef, { uid });
      tx.set(studentRef, {
        uid,
        dni: cleanDni,
        firstName,
        lastName,
        email: cleanEmail,
        birthDate,
        residenceTz,
        processStatus: 'Activo',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    });

    return {
      id: uid,
      uid,
      dni: cleanDni,
      firstName,
      lastName,
      email: cleanEmail,
      birthDate,
      residenceTz,
      processStatus: 'Activo',
      notes: ''
    };
  } catch (err) {
    // Si falló la reserva de DNI o el perfil, revertir el usuario recién creado en Auth
    try {
      await deleteUser(cred.user);
    } catch {
      // Ignorar si no pudo eliminarse
    }
    throw err;
  }
}

// Suscripción en tiempo real para el espacio de un alumno
export function subscribeStudentWorkspace(uid, { onProfile, onAppointments, onBusySlots, onError } = {}) {
  const cutoffIso = new Date(Date.now() - 3600000).toISOString();
  const unsubs = [
    onSnapshot(
      doc(db, 'students', uid),
      { includeMetadataChanges: true },
      (snap) => {
        const student = snap.exists() ? { id: snap.id, notes: '', ...snap.data() } : null;
        onProfile?.(student, {
          fromCache: snap.metadata.fromCache,
          hasPendingWrites: snap.metadata.hasPendingWrites
        });
      },
      (err) => onError?.(err, 'profile')
    ),
    onSnapshot(
      query(collection(db, 'appointments'), where('studentId', '==', uid), orderBy('start', 'asc')),
      { includeMetadataChanges: true },
      (snap) => {
        const appts = sortAppointmentsByStart(snap.docs.map(d => ({ id: d.id, ...d.data() })));
        onAppointments?.(appts, {
          fromCache: snap.metadata.fromCache,
          hasPendingWrites: snap.metadata.hasPendingWrites
        });
      },
      (err) => onError?.(err, 'appointments')
    ),
    onSnapshot(
      query(collection(db, 'bookedSlots'), where('status', '==', 'Confirmado'), where('end', '>', cutoffIso)),
      { includeMetadataChanges: true },
      (snap) => {
        const slots = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        onBusySlots?.(slots, {
          fromCache: snap.metadata.fromCache,
          hasPendingWrites: snap.metadata.hasPendingWrites
        });
      },
      (err) => onError?.(err, 'busySlots')
    )
  ];
  return () => {
    for (const unsub of unsubs) {
      try {
        unsub();
      } catch {
        // Ignorar errores al cerrar listeners
      }
    }
  };
}

// Suscripción en tiempo real para el panel de administración
export function subscribeAdminWorkspace({ onStudents, onStudentNotes, onAppointments, onError } = {}) {
  const unsubs = [
    onSnapshot(
      collection(db, 'students'),
      { includeMetadataChanges: true },
      (snap) => {
        const students = sortStudentsByName(snap.docs.map(d => ({ id: d.id, ...d.data() })));
        onStudents?.(students, {
          fromCache: snap.metadata.fromCache,
          hasPendingWrites: snap.metadata.hasPendingWrites
        });
      },
      (err) => onError?.(err, 'students')
    ),
    onSnapshot(
      collection(db, 'studentNotes'),
      { includeMetadataChanges: true },
      (snap) => {
        const notesMap = new Map(snap.docs.map(d => [d.id, d.data().notes || '']));
        onStudentNotes?.(notesMap, {
          fromCache: snap.metadata.fromCache,
          hasPendingWrites: snap.metadata.hasPendingWrites
        });
      },
      (err) => onError?.(err, 'studentNotes')
    ),
    onSnapshot(
      collection(db, 'appointments'),
      { includeMetadataChanges: true },
      (snap) => {
        const appts = sortAppointmentsByStart(snap.docs.map(d => ({ id: d.id, ...d.data() })));
        const busySlots = appts
          .filter(a => a.status === 'Confirmado')
          .map(a => ({ id: a.id, start: a.start, end: a.end, status: a.status, ownerUid: a.studentId }));
        onAppointments?.(appts, busySlots, {
          fromCache: snap.metadata.fromCache,
          hasPendingWrites: snap.metadata.hasPendingWrites
        });
      },
      (err) => onError?.(err, 'appointments')
    )
  ];
  return () => {
    for (const unsub of unsubs) {
      try {
        unsub();
      } catch {
        // Ignorar errores al cerrar listeners
      }
    }
  };
}

// Carga directa de datos frescos para un alumno (usada en actualización manual)
export async function loadStudentWorkspace(uid) {
  const cutoffIso = new Date(Date.now() - 3600000).toISOString();
  const [profileSnap, apptsSnap, slotsSnap] = await Promise.all([
    getFreshDoc(doc(db, 'students', uid)),
    getFreshDocs(query(collection(db, 'appointments'), where('studentId', '==', uid), orderBy('start', 'asc'))),
    getFreshDocs(query(collection(db, 'bookedSlots'), where('status', '==', 'Confirmado'), where('end', '>', cutoffIso)))
  ]);

  const student = profileSnap.exists()
    ? { id: profileSnap.id, notes: '', ...profileSnap.data() }
    : null;
  const appts = sortAppointmentsByStart(apptsSnap.docs.map(d => ({ id: d.id, ...d.data() })));
  const busySlots = slotsSnap.docs.map(d => ({ id: d.id, ...d.data() }));

  return { student, appts, busySlots };
}

// Carga directa de datos frescos para administración (usada en actualización manual)
export async function loadAdminWorkspace() {
  const [studentsSnap, notesSnap, apptsSnap] = await Promise.all([
    getFreshDocs(collection(db, 'students')),
    getFreshDocs(collection(db, 'studentNotes')),
    getFreshDocs(collection(db, 'appointments'))
  ]);

  const notesMap = new Map(notesSnap.docs.map(d => [d.id, d.data().notes || '']));
  const students = sortStudentsByName(
    studentsSnap.docs.map(d => ({ id: d.id, ...d.data(), notes: notesMap.get(d.id) || '' }))
  );
  const appts = sortAppointmentsByStart(apptsSnap.docs.map(d => ({ id: d.id, ...d.data() })));
  const busySlots = appts
    .filter(a => a.status === 'Confirmado')
    .map(a => ({ id: a.id, start: a.start, end: a.end, status: a.status, ownerUid: a.studentId }));

  return { students, appts, busySlots };
}

// Consulta estricta al servidor (sin caché offline) de horarios ocupados futuros antes de confirmar o reprogramar un turno
export async function fetchActiveBusySlots({ timeoutMs = DEFAULT_WRITE_TIMEOUT_MS } = {}) {
  assertOnline();
  const cutoffIso = new Date(Date.now() - 3600000).toISOString();
  const snap = await withTimeout(
    getDocsFromServer(
      query(collection(db, 'bookedSlots'), where('status', '==', 'Confirmado'), where('end', '>', cutoffIso))
    ),
    timeoutMs,
    'REQUEST_TIMEOUT'
  );
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

// Re-consulta directa al servidor para reconciliar estado incierto tras corte de red o timeout
export async function verifyAppointmentsOnServer(apptIds, { timeoutMs = DEFAULT_VERIFY_TIMEOUT_MS } = {}) {
  assertOnline();
  const ids = Array.isArray(apptIds) ? apptIds.filter(Boolean) : [];
  if (ids.length === 0) return { confirmed: [], missingIds: [] };
  const snaps = await withTimeout(
    Promise.all(ids.map((id) => getDocFromServer(doc(db, 'appointments', id)))),
    timeoutMs,
    'REQUEST_TIMEOUT'
  );
  const confirmed = [];
  const missingIds = [];
  for (let i = 0; i < ids.length; i++) {
    const snap = snaps[i];
    if (snap && snap.exists()) {
      confirmed.push({ id: snap.id, ...snap.data() });
    } else {
      missingIds.push(ids[i]);
    }
  }
  return { confirmed: sortAppointmentsByStart(confirmed), missingIds };
}

// Consulta fresca al servidor de turnos futuros activos para administración (antes de guardar cambios de reglas)
export async function fetchFutureActiveAppointments() {
  const nowIso = new Date().toISOString();
  const snap = await getFreshDocs(
    query(collection(db, 'appointments'), where('end', '>', nowIso), orderBy('end', 'asc'))
  );
  const list = sortAppointmentsByStart(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  return list.filter(a => a.status !== 'Cancelado' && a.status !== 'Asistió');
}

export async function updateStudentProfileDoc(uid, { email, residenceTz }, { timeoutMs = DEFAULT_WRITE_TIMEOUT_MS } = {}) {
  assertOnline();
  await withTimeout(
    updateDoc(doc(db, 'students', uid), {
      email: email.trim().toLowerCase(),
      residenceTz,
      updatedAt: serverTimestamp()
    }),
    timeoutMs,
    'REQUEST_TIMEOUT'
  );
}

export async function updateStudentStatusDoc(uid, processStatus, { timeoutMs = DEFAULT_WRITE_TIMEOUT_MS } = {}) {
  assertOnline();
  await withTimeout(
    updateDoc(doc(db, 'students', uid), {
      processStatus,
      updatedAt: serverTimestamp()
    }),
    timeoutMs,
    'REQUEST_TIMEOUT'
  );
}

export async function saveStudentPrivateNotesDoc(uid, notes, { timeoutMs = DEFAULT_WRITE_TIMEOUT_MS } = {}) {
  assertOnline();
  await withTimeout(
    setDoc(doc(db, 'studentNotes', uid), {
      notes: String(notes || '').slice(0, 10000),
      updatedAt: serverTimestamp()
    }),
    timeoutMs,
    'REQUEST_TIMEOUT'
  );
}

// Crea uno o varios turnos + sus espejos en bookedSlots en una escritura atómica (online-only, sin cola offline)
export async function createAppointmentsBatch(
  appts,
  studentUid,
  nextProcessStatus = null,
  { timeoutMs = DEFAULT_WRITE_TIMEOUT_MS, idempotencyKey = null } = {}
) {
  assertOnline();
  void idempotencyKey;
  const batch = writeBatch(db);
  for (const appt of appts) {
    const apptRef = doc(db, 'appointments', appt.id);
    const slotRef = doc(db, 'bookedSlots', appt.id);
    batch.set(apptRef, {
      studentId: appt.studentId,
      start: appt.start,
      end: appt.end,
      tz: appt.tz,
      status: 'Confirmado',
      modality: appt.modality,
      recurrence: appt.modality === 'suelta' ? null : (appt.recurrence || null),
      seriesId: appt.modality === 'suelta' ? null : (appt.seriesId || null),
      isLastSession: Boolean(appt.isLastSession),
      note: String(appt.note || '').slice(0, 500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    batch.set(slotRef, {
      start: appt.start,
      end: appt.end,
      status: 'Confirmado',
      ownerUid: appt.studentId
    });
  }
  if (studentUid && nextProcessStatus) {
    batch.update(doc(db, 'students', studentUid), {
      processStatus: nextProcessStatus,
      updatedAt: serverTimestamp()
    });
  }
  await withTimeout(batch.commit(), timeoutMs, 'REQUEST_TIMEOUT');
}

// Reprograma un turno + su espejo en bookedSlots en una escritura atómica (online-only)
export async function rescheduleAppointmentDoc(
  apptId,
  { start, end, tz },
  { timeoutMs = DEFAULT_WRITE_TIMEOUT_MS } = {}
) {
  assertOnline();
  const batch = writeBatch(db);
  batch.update(doc(db, 'appointments', apptId), {
    start,
    end,
    tz,
    status: 'Confirmado',
    updatedAt: serverTimestamp()
  });
  batch.update(doc(db, 'bookedSlots', apptId), {
    start,
    end,
    status: 'Confirmado'
  });
  await withTimeout(batch.commit(), timeoutMs, 'REQUEST_TIMEOUT');
}

// Cancela uno o varios turnos + libera sus bookedSlots + opcionalmente actualiza processStatus (online-only)
export async function cancelAppointmentsBatch(
  { items, studentUid, nextProcessStatus = null },
  { timeoutMs = DEFAULT_WRITE_TIMEOUT_MS } = {}
) {
  assertOnline();
  const batch = writeBatch(db);
  for (const item of items) {
    const patch = {
      status: 'Cancelado',
      updatedAt: serverTimestamp()
    };
    if (typeof item.note === 'string') patch.note = item.note.slice(0, 500);
    if (typeof item.isLastSession === 'boolean') patch.isLastSession = item.isLastSession;
    batch.update(doc(db, 'appointments', item.id), patch);
    batch.update(doc(db, 'bookedSlots', item.id), {
      status: 'Cancelado'
    });
  }
  if (studentUid && nextProcessStatus) {
    batch.update(doc(db, 'students', studentUid), {
      processStatus: nextProcessStatus,
      updatedAt: serverTimestamp()
    });
  }
  await withTimeout(batch.commit(), timeoutMs, 'REQUEST_TIMEOUT');
}

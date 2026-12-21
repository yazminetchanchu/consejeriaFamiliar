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
  connectFirestoreEmulator,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  writeBatch,
  runTransaction,
  serverTimestamp,
  collection,
  getDocs,
  query,
  where,
  orderBy
} from 'firebase/firestore';
import {
  execute,
  field,
  variable,
  ascending
} from 'firebase/firestore/pipelines';

export const APP_ENV = import.meta.env.VITE_APP_ENV || import.meta.env.MODE || 'production';
export const IS_DEV_ENV = APP_ENV !== 'production';
export const USE_EMULATORS = String(import.meta.env.VITE_USE_EMULATORS || '').toLowerCase() === 'true';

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
    `Faltan variables de entorno de Firebase para el entorno "${APP_ENV}". Revisá .env.${APP_ENV} o .env.example.`
  );
}

export const DATABASE_ID = import.meta.env.VITE_FIREBASE_DATABASE_ID || 'lic-flavia-db';

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, DATABASE_ID);

if (
  USE_EMULATORS &&
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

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

// Traducción amigable de errores de Firebase Auth / Firestore
export function formatFirebaseError(err, fallback = 'Ocurrió un error al conectar con Firebase.') {
  const code = err?.code || err?.message || '';
  switch (code) {
    case 'DNI_NOT_FOUND':
      return 'No encontramos una sesión registrada con ese DNI. Creá tu usuario primero con tus datos.';
    case 'DNI_EXISTS':
      return 'Ese DNI ya está registrado. Ingresá directamente con tu DNI desde la pestaña Ingresar.';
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

export async function resetAccountPassword(email) {
  await sendPasswordResetEmail(auth, email.trim().toLowerCase());
}

export async function signOutAccount() {
  await signOut(auth);
}

// Verifica si el usuario autenticado tiene rol de administración en /admins/{uid}
export async function checkIsAdmin(uid) {
  if (!uid) return false;
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

// Normaliza objeto de reglas antes de guardar en /config/rules
function sanitizeRulesForFirestore(rules) {
  const weekly = {};
  for (const k of ['0', '1', '2', '3', '4', '5', '6']) {
    const src = rules.weekly?.[k] || rules.weekly?.[Number(k)] || { on: false, blocks: [] };
    weekly[k] = {
      on: Boolean(src.on),
      blocks: (Array.isArray(src.blocks) ? src.blocks : []).map(b => ({
        start: String(b.start),
        end: String(b.end)
      }))
    };
  }
  return {
    duration: Math.round(Number(rules.duration)),
    buffer: Math.round(Number(rules.buffer)),
    minHours: Math.round(Number(rules.minHours)),
    maxDays: Math.round(Number(rules.maxDays)),
    defaultFixedCount: Math.round(Number(rules.defaultFixedCount)),
    allowStudentFixed: Boolean(rules.allowStudentFixed),
    whatsappNumber: String(rules.whatsappNumber || '').replace(/\D/g, ''),
    blocked: (Array.isArray(rules.blocked) ? [...rules.blocked] : []).sort(),
    weekly,
    updatedAt: serverTimestamp()
  };
}

export async function loadClinicRules() {
  const snap = await getDoc(doc(db, 'config', 'rules'));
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
  return {
    duration: Number(data.duration),
    buffer: Number(data.buffer),
    minHours: Number(data.minHours),
    maxDays: Number(data.maxDays),
    defaultFixedCount: Number(data.defaultFixedCount),
    allowStudentFixed: Boolean(data.allowStudentFixed),
    whatsappNumber: String(data.whatsappNumber || '5491100000000'),
    blocked: Array.isArray(data.blocked) ? [...data.blocked] : [],
    weekly
  };
}

export async function saveClinicRules(rules) {
  await setDoc(doc(db, 'config', 'rules'), sanitizeRulesForFirestore(rules));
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

// Carga de datos para un alumno usando Firestore Enterprise Pipelines
export async function loadStudentWorkspace(uid) {
  const profileSnap = await getDoc(doc(db, 'students', uid));
  const student = profileSnap.exists()
    ? { id: profileSnap.id, notes: '', ...profileSnap.data() }
    : null;

  let appts = [];
  let busySlots = [];

  try {
    const [apptsSnap, slotsSnap] = await Promise.all([
      execute(
        db.pipeline()
          .collection('appointments')
          .where(field('studentId').equal(uid))
          .sort(ascending('start'))
      ),
      execute(
        db.pipeline()
          .collection('bookedSlots')
          .where(field('status').equal('Confirmado'))
      )
    ]);

    appts = apptsSnap.results.map(r => ({ id: r.id, ...r.data() }));
    busySlots = slotsSnap.results.map(r => ({ id: r.id, ...r.data() }));
  } catch {
    // Fallback a consultas estándar si las reglas o índices requieren consulta directa
    const [apptsSnap, slotsSnap] = await Promise.all([
      getDocs(query(collection(db, 'appointments'), where('studentId', '==', uid), orderBy('start', 'asc'))),
      getDocs(query(collection(db, 'bookedSlots'), where('status', '==', 'Confirmado')))
    ]);
    appts = apptsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    busySlots = slotsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
  }

  return { student, appts, busySlots };
}

// Carga de datos para administración usando Enterprise Pipelines (incluye join con studentNotes)
export async function loadAdminWorkspace() {
  let students = [];
  let appts = [];

  try {
    const studentsPipeline = db.pipeline()
      .collection('students')
      .define(field('uid').as('student_uid'))
      .addFields(
        db.pipeline()
          .collection('studentNotes')
          .where(field('__name__').documentId().equal(variable('student_uid')))
          .select(field('notes'))
          .toScalarExpression()
          .as('privateNotes')
      )
      .sort(ascending('lastName'), ascending('firstName'));

    const apptsPipeline = db.pipeline()
      .collection('appointments')
      .sort(ascending('start'));

    const [studentsSnap, apptsSnap] = await Promise.all([
      execute(studentsPipeline),
      execute(apptsPipeline)
    ]);

    students = studentsSnap.results.map(r => {
      const data = r.data();
      const notesVal = typeof data.privateNotes === 'string'
        ? data.privateNotes
        : (data.privateNotes?.notes || '');
      const { privateNotes, ...rest } = data;
      return { id: r.id || rest.uid, ...rest, notes: notesVal };
    });

    appts = apptsSnap.results.map(r => ({ id: r.id, ...r.data() }));
  } catch {
    const [studentsSnap, notesSnap, apptsSnap] = await Promise.all([
      getDocs(collection(db, 'students')),
      getDocs(collection(db, 'studentNotes')),
      getDocs(query(collection(db, 'appointments'), orderBy('start', 'asc')))
    ]);
    const notesMap = new Map(notesSnap.docs.map(d => [d.id, d.data().notes || '']));
    students = studentsSnap.docs
      .map(d => ({ id: d.id, ...d.data(), notes: notesMap.get(d.id) || '' }))
      .sort((a, b) => `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`, 'es'));
    appts = apptsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
  }

  const busySlots = appts
    .filter(a => a.status === 'Confirmado')
    .map(a => ({ id: a.id, start: a.start, end: a.end, status: a.status, ownerUid: a.studentId }));

  return { students, appts, busySlots };
}

// Consulta fresca de horarios ocupados antes de confirmar o reprogramar un turno
export async function fetchActiveBusySlots() {
  try {
    const snap = await execute(
      db.pipeline()
        .collection('bookedSlots')
        .where(field('status').equal('Confirmado'))
    );
    return snap.results.map(r => ({ id: r.id, ...r.data() }));
  } catch {
    const snap = await getDocs(query(collection(db, 'bookedSlots'), where('status', '==', 'Confirmado')));
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
  }
}

export async function updateStudentProfileDoc(uid, { email, residenceTz }) {
  await updateDoc(doc(db, 'students', uid), {
    email: email.trim().toLowerCase(),
    residenceTz,
    updatedAt: serverTimestamp()
  });
}

export async function updateStudentStatusDoc(uid, processStatus) {
  await updateDoc(doc(db, 'students', uid), {
    processStatus,
    updatedAt: serverTimestamp()
  });
}

export async function saveStudentPrivateNotesDoc(uid, notes) {
  await setDoc(doc(db, 'studentNotes', uid), {
    notes: String(notes || '').slice(0, 10000),
    updatedAt: serverTimestamp()
  });
}

// Crea uno o varios turnos + sus espejos en bookedSlots en una escritura atómica
export async function createAppointmentsBatch(appts, studentUid, nextProcessStatus = null) {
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
  await batch.commit();
}

// Reprograma un turno + su espejo en bookedSlots en una escritura atómica
export async function rescheduleAppointmentDoc(apptId, { start, end, tz }) {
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
  await batch.commit();
}

// Cancela uno o varios turnos + libera sus bookedSlots + opcionalmente actualiza processStatus
export async function cancelAppointmentsBatch({ items, studentUid, nextProcessStatus = null }) {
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
  await batch.commit();
}

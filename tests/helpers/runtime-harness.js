import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const domainUrl = pathToFileURL(path.join(rootDir, 'src', 'domain.js')).href;

let _instanceSeq = 0;

if (!globalThis.__TEST_FB__) globalThis.__TEST_FB__ = Object.create(null);
if (!globalThis.__TEST_APP__) globalThis.__TEST_APP__ = Object.create(null);

export function createDeferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function deepClone(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  if (obj instanceof Date) return new Date(obj.getTime());
  if (Array.isArray(obj)) return obj.map(deepClone);
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = deepClone(v);
  }
  return out;
}

function compareValues(a, b) {
  if (a === b) return 0;
  if (a === undefined || a === null) return -1;
  if (b === undefined || b === null) return 1;
  return a < b ? -1 : 1;
}

function matchesFilter(docData, filter) {
  const val = docData?.[filter.field];
  switch (filter.op) {
    case '==':
      return val === filter.value;
    case '!=':
      return val !== filter.value;
    case '>':
      return val !== undefined && val !== null && val > filter.value;
    case '>=':
      return val !== undefined && val !== null && val >= filter.value;
    case '<':
      return val !== undefined && val !== null && val < filter.value;
    case '<=':
      return val !== undefined && val !== null && val <= filter.value;
    default:
      throw new Error(`Unsupported mock filter op: ${filter.op}`);
  }
}

/**
 * High-fidelity in-memory Firebase Auth + Firestore mock engine with read/write/listener
 * telemetry and programmable latency / fault hooks.
 */
export function createMockFirebaseEngine({ initialData = {}, initialUsers = [] } = {}) {
  const store = new Map();
  for (const [col, docs] of Object.entries(initialData)) {
    const colMap = new Map();
    for (const [id, data] of Object.entries(docs)) {
      colMap.set(id, deepClone(data));
    }
    store.set(col, colMap);
  }

  const usersByEmail = new Map();
  const usersByUid = new Map();
  let uidSeq = 1;
  for (const u of initialUsers) {
    const record = {
      uid: u.uid || `uid_${uidSeq++}`,
      email: String(u.email).toLowerCase(),
      password: String(u.password || '')
    };
    usersByEmail.set(record.email, record);
    usersByUid.set(record.uid, record);
  }

  let currentUser = null;
  const authListeners = new Set();
  const listeners = new Map();
  let listenerSeq = 1;

  const metrics = {
    reads: {
      getDoc: 0,
      getDocFromServer: 0,
      getDocs: 0,
      getDocsFromServer: 0,
      txGet: 0,
      onSnapshotSubscriptions: 0,
      onSnapshotDeliveries: 0,
      docsReturnedByGet: 0
    },
    writes: {
      setDoc: 0,
      updateDoc: 0,
      batchCommits: 0,
      batchOps: 0,
      txRuns: 0,
      txSets: 0,
      createUser: 0,
      signIn: 0,
      deleteUser: 0,
      signOut: 0,
      resetPassword: 0
    },
    queries: []
  };

  const hooks = {};

  function getColMap(name) {
    let m = store.get(name);
    if (!m) {
      m = new Map();
      store.set(name, m);
    }
    return m;
  }

  function setStoredDoc(col, id, data) {
    getColMap(col).set(id, deepClone(data));
  }

  function getStoredDoc(col, id) {
    const m = store.get(col);
    return m && m.has(id) ? deepClone(m.get(id)) : null;
  }

  function makeDocSnap(col, id, meta = { fromCache: false, hasPendingWrites: false }) {
    const data = getStoredDoc(col, id);
    return {
      id,
      exists: () => data !== null,
      data: () => (data !== null ? deepClone(data) : undefined),
      metadata: { ...meta }
    };
  }

  function evaluateQuery(target, meta = { fromCache: false, hasPendingWrites: false }) {
    const colName = target.col;
    const colMap = store.get(colName) || new Map();
    let docs = [];
    for (const [id, data] of colMap.entries()) {
      const cloned = deepClone(data);
      const filters = target.filters || [];
      if (filters.every((f) => matchesFilter(cloned, f))) {
        docs.push({ id, data: cloned });
      }
    }
    for (const ob of [...(target.orderBys || [])].reverse()) {
      docs.sort((a, b) => {
        const cmp = compareValues(a.data[ob.field], b.data[ob.field]);
        return ob.dir === 'desc' ? -cmp : cmp;
      });
    }
    return {
      docs: docs.map((d) => ({
        id: d.id,
        exists: () => true,
        data: () => deepClone(d.data)
      })),
      size: docs.length,
      metadata: { ...meta }
    };
  }

  function describeTarget(target) {
    if (target.kind === 'doc') return `${target.col}/${target.id}`;
    return target.col;
  }

  function activeListeners() {
    return [...listeners.values()].filter((l) => l.active);
  }

  function emitSnapshotForListener(listener, meta = { fromCache: false, hasPendingWrites: false }, { metadataOnly = false } = {}) {
    if (!listener.active) return;
    // Simular comportamiento real de Firestore SDK: cambios solo de metadatos (ej. fromCache true->false sin cambios de datos)
    // únicamente disparan onSnapshot si el listener se suscribió con { includeMetadataChanges: true }.
    if (metadataOnly && !listener.options?.includeMetadataChanges) return;
    metrics.reads.onSnapshotDeliveries += 1;
    const snap =
      listener.target.kind === 'doc'
        ? makeDocSnap(listener.target.col, listener.target.id, meta)
        : evaluateQuery(listener.target, meta);
    listener.onNext?.(snap);
  }

  function emitCollectionChange(colName, docId = null, meta = { fromCache: false, hasPendingWrites: false }) {
    for (const l of activeListeners()) {
      if (l.target.col !== colName) continue;
      if (l.target.kind === 'doc' && docId && l.target.id !== docId) continue;
      emitSnapshotForListener(l, meta);
    }
  }

  function emitAuth(user) {
    currentUser = user;
    for (const cb of [...authListeners]) {
      cb(user);
    }
  }

  function createClientAuth() {
    let clientUser = null;
    const clientAuthListeners = new Set();
    const emitClientAuth = (user) => {
      clientUser = user;
      for (const cb of [...clientAuthListeners]) {
        cb(user);
      }
    };
    return {
      getAuth: (appObj) => ({ app: appObj, currentUser: null }),
      connectAuthEmulator: () => { },
      onAuthStateChanged: (_authObj, cb) => {
        clientAuthListeners.add(cb);
        return () => clientAuthListeners.delete(cb);
      },
      signInWithEmailAndPassword: async (_authObj, email, password) => {
        metrics.writes.signIn += 1;
        const cleanEmail = String(email).toLowerCase();
        if (hooks.beforeSignIn) await hooks.beforeSignIn({ email: cleanEmail, password });
        const rec = usersByEmail.get(cleanEmail);
        if (!rec) {
          const err = new Error('auth/user-not-found');
          err.code = 'auth/user-not-found';
          throw err;
        }
        if (rec.password !== password) {
          const err = new Error('auth/wrong-password');
          err.code = 'auth/wrong-password';
          throw err;
        }
        const user = { uid: rec.uid, email: rec.email };
        emitClientAuth(user);
        return { user };
      },
      createUserWithEmailAndPassword: async (_authObj, email, password) => {
        metrics.writes.createUser += 1;
        const cleanEmail = String(email).toLowerCase();
        if (hooks.beforeCreateUser) await hooks.beforeCreateUser({ email: cleanEmail, password });
        if (usersByEmail.has(cleanEmail)) {
          const err = new Error('auth/email-already-in-use');
          err.code = 'auth/email-already-in-use';
          throw err;
        }
        const rec = { uid: `uid_${uidSeq++}`, email: cleanEmail, password };
        usersByEmail.set(cleanEmail, rec);
        usersByUid.set(rec.uid, rec);
        const user = { uid: rec.uid, email: rec.email };
        if (!_authObj?.app?.name || _authObj.app.name === '[DEFAULT]') {
          emitClientAuth(user);
        }
        return { user };
      },
      sendPasswordResetEmail: async (_authObj, email) => {
        metrics.writes.resetPassword += 1;
        if (hooks.beforeResetPassword) await hooks.beforeResetPassword({ email });
      },
      signOut: async (_authObj) => {
        metrics.writes.signOut += 1;
        if (hooks.beforeSignOut) await hooks.beforeSignOut();
        if (!_authObj?.app?.name || _authObj.app.name === '[DEFAULT]') {
          emitClientAuth(null);
        }
      },
      deleteUser: async (user) => {
        metrics.writes.deleteUser += 1;
        if (hooks.beforeDeleteUser) await hooks.beforeDeleteUser({ user });
        const rec = usersByUid.get(user?.uid);
        if (rec) {
          usersByEmail.delete(rec.email);
          usersByUid.delete(rec.uid);
        }
        if (clientUser?.uid === user?.uid) {
          clientUser = null;
        }
      },
      emitAuth: emitClientAuth,
      clearAuthListeners() {
        clientAuthListeners.clear();
      }
    };
  }

  const appApi = {
    initializeApp: (config, name) => ({ name: name || '[DEFAULT]', options: config })
  };

  const authApi = {
    getAuth: (appObj) => ({ app: appObj, currentUser: null }),
    connectAuthEmulator: () => { },
    onAuthStateChanged: (_authObj, cb) => {
      authListeners.add(cb);
      return () => authListeners.delete(cb);
    },
    signInWithEmailAndPassword: async (_authObj, email, password) => {
      metrics.writes.signIn += 1;
      const cleanEmail = String(email).toLowerCase();
      if (hooks.beforeSignIn) await hooks.beforeSignIn({ email: cleanEmail, password });
      const rec = usersByEmail.get(cleanEmail);
      if (!rec) {
        const err = new Error('auth/user-not-found');
        err.code = 'auth/user-not-found';
        throw err;
      }
      if (rec.password !== password) {
        const err = new Error('auth/wrong-password');
        err.code = 'auth/wrong-password';
        throw err;
      }
      const user = { uid: rec.uid, email: rec.email };
      emitAuth(user);
      return { user };
    },
    createUserWithEmailAndPassword: async (_authObj, email, password) => {
      metrics.writes.createUser += 1;
      const cleanEmail = String(email).toLowerCase();
      if (hooks.beforeCreateUser) await hooks.beforeCreateUser({ email: cleanEmail, password });
      if (usersByEmail.has(cleanEmail)) {
        const err = new Error('auth/email-already-in-use');
        err.code = 'auth/email-already-in-use';
        throw err;
      }
      const rec = { uid: `uid_${uidSeq++}`, email: cleanEmail, password };
      usersByEmail.set(cleanEmail, rec);
      usersByUid.set(rec.uid, rec);
      const user = { uid: rec.uid, email: rec.email };
      if (!_authObj?.app?.name || _authObj.app.name === '[DEFAULT]') {
        emitAuth(user);
      }
      return { user };
    },
    sendPasswordResetEmail: async (_authObj, email) => {
      metrics.writes.resetPassword += 1;
      if (hooks.beforeResetPassword) await hooks.beforeResetPassword({ email });
    },
    signOut: async (_authObj) => {
      metrics.writes.signOut += 1;
      if (hooks.beforeSignOut) await hooks.beforeSignOut();
      if (!_authObj?.app?.name || _authObj.app.name === '[DEFAULT]') {
        emitAuth(null);
      }
    },
    deleteUser: async (user) => {
      metrics.writes.deleteUser += 1;
      if (hooks.beforeDeleteUser) await hooks.beforeDeleteUser({ user });
      const rec = usersByUid.get(user?.uid);
      if (rec) {
        usersByEmail.delete(rec.email);
        usersByUid.delete(rec.uid);
      }
      if (currentUser?.uid === user?.uid) {
        currentUser = null;
      }
    }
  };

  const firestoreApi = {
    getFirestore: (_app, dbId) => ({ dbId }),
    initializeFirestore: (_app, opts, dbId) => ({ dbId, opts }),
    persistentLocalCache: (opts) => ({ type: 'persistent', ...opts }),
    persistentMultipleTabManager: () => ({ type: 'multi-tab' }),
    memoryLocalCache: () => ({ type: 'memory' }),
    connectFirestoreEmulator: () => { },
    serverTimestamp: () => new Date().toISOString(),
    doc: (_db, col, id) => ({ kind: 'doc', col, id }),
    collection: (_db, col) => ({ kind: 'collection', col, filters: [], orderBys: [] }),
    where: (field, op, value) => ({ kind: 'where', field, op, value }),
    orderBy: (field, dir = 'asc') => ({ kind: 'orderBy', field, dir }),
    query: (base, ...constraints) => {
      const filters = [...(base.filters || [])];
      const orderBys = [...(base.orderBys || [])];
      for (const c of constraints) {
        if (c.kind === 'where') filters.push(c);
        else if (c.kind === 'orderBy') orderBys.push(c);
      }
      return { kind: 'query', col: base.col, filters, orderBys };
    },
    getDoc: async (ref) => {
      metrics.reads.getDoc += 1;
      metrics.queries.push({ op: 'getDoc', target: describeTarget(ref), filters: [], orderBys: [] });
      if (hooks.beforeGetDoc) await hooks.beforeGetDoc({ ref });
      const snap = makeDocSnap(ref.col, ref.id);
      if (snap.exists()) metrics.reads.docsReturnedByGet += 1;
      return snap;
    },
    getDocFromServer: async (ref) => {
      metrics.reads.getDocFromServer += 1;
      metrics.queries.push({ op: 'getDocFromServer', target: describeTarget(ref), filters: [], orderBys: [] });
      if (hooks.beforeGetDocFromServer) await hooks.beforeGetDocFromServer({ ref });
      const snap = makeDocSnap(ref.col, ref.id);
      if (snap.exists()) metrics.reads.docsReturnedByGet += 1;
      return snap;
    },
    getDocs: async (target) => {
      metrics.reads.getDocs += 1;
      metrics.queries.push({
        op: 'getDocs',
        target: describeTarget(target),
        filters: target.filters || [],
        orderBys: target.orderBys || []
      });
      if (hooks.beforeGetDocs) await hooks.beforeGetDocs({ target });
      const snap = evaluateQuery(target);
      metrics.reads.docsReturnedByGet += snap.size;
      return snap;
    },
    getDocsFromServer: async (target) => {
      metrics.reads.getDocsFromServer += 1;
      metrics.queries.push({
        op: 'getDocsFromServer',
        target: describeTarget(target),
        filters: target.filters || [],
        orderBys: target.orderBys || []
      });
      if (hooks.beforeGetDocsFromServer) await hooks.beforeGetDocsFromServer({ target });
      const snap = evaluateQuery(target);
      metrics.reads.docsReturnedByGet += snap.size;
      return snap;
    },
    setDoc: async (ref, data) => {
      metrics.writes.setDoc += 1;
      if (hooks.beforeSetDoc) await hooks.beforeSetDoc({ ref, data });
      setStoredDoc(ref.col, ref.id, data);
      emitCollectionChange(ref.col, ref.id);
    },
    updateDoc: async (ref, patch) => {
      metrics.writes.updateDoc += 1;
      if (hooks.beforeUpdateDoc) await hooks.beforeUpdateDoc({ ref, patch });
      const existing = getStoredDoc(ref.col, ref.id);
      if (!existing) {
        const err = new Error(`not-found: ${ref.col}/${ref.id}`);
        err.code = 'not-found';
        throw err;
      }
      setStoredDoc(ref.col, ref.id, { ...existing, ...patch });
      emitCollectionChange(ref.col, ref.id);
    },
    writeBatch: () => {
      const ops = [];
      return {
        set: (ref, data) => ops.push({ type: 'set', ref, data: deepClone(data) }),
        update: (ref, patch) => ops.push({ type: 'update', ref, patch: deepClone(patch) }),
        commit: async () => {
          metrics.writes.batchCommits += 1;
          metrics.writes.batchOps += ops.length;
          if (hooks.beforeBatchCommit) await hooks.beforeBatchCommit({ ops });
          // Validate all updates exist before mutating (atomic semantics)
          for (const op of ops) {
            if (op.type === 'update' && !getStoredDoc(op.ref.col, op.ref.id)) {
              const err = new Error(`not-found: ${op.ref.col}/${op.ref.id}`);
              err.code = 'not-found';
              throw err;
            }
          }
          const touched = new Set();
          for (const op of ops) {
            if (op.type === 'set') {
              setStoredDoc(op.ref.col, op.ref.id, op.data);
            } else {
              const cur = getStoredDoc(op.ref.col, op.ref.id);
              setStoredDoc(op.ref.col, op.ref.id, { ...cur, ...op.patch });
            }
            touched.add(`${op.ref.col}::${op.ref.id}`);
          }
          for (const key of touched) {
            const [col, id] = key.split('::');
            emitCollectionChange(col, id);
          }
        }
      };
    },
    runTransaction: async (_db, updateFn) => {
      metrics.writes.txRuns += 1;
      const staged = [];
      const tx = {
        get: async (ref) => {
          metrics.reads.txGet += 1;
          if (hooks.beforeTxGet) await hooks.beforeTxGet({ ref });
          return makeDocSnap(ref.col, ref.id);
        },
        set: (ref, data) => {
          metrics.writes.txSets += 1;
          staged.push({ ref, data: deepClone(data) });
        }
      };
      if (hooks.beforeRunTransaction) await hooks.beforeRunTransaction({ staged });
      const result = await updateFn(tx);
      if (hooks.beforeTransactionCommit) await hooks.beforeTransactionCommit({ staged });
      for (const s of staged) {
        setStoredDoc(s.ref.col, s.ref.id, s.data);
      }
      for (const s of staged) {
        emitCollectionChange(s.ref.col, s.ref.id);
      }
      return result;
    },
    onSnapshot: (target, onNextOrOptions, onErrorOrNext, maybeOnError) => {
      let options = {};
      let onNext = onNextOrOptions;
      let onError = onErrorOrNext;
      if (typeof onNextOrOptions === 'object' && onNextOrOptions !== null) {
        options = onNextOrOptions;
        onNext = onErrorOrNext;
        onError = maybeOnError;
      }
      metrics.reads.onSnapshotSubscriptions += 1;
      metrics.queries.push({
        op: 'onSnapshot',
        target: describeTarget(target),
        filters: target.filters || [],
        orderBys: target.orderBys || [],
        includeMetadataChanges: Boolean(options.includeMetadataChanges)
      });
      const id = listenerSeq++;
      const listener = {
        id,
        target,
        targetKey: describeTarget(target),
        options: { includeMetadataChanges: Boolean(options.includeMetadataChanges) },
        onNext,
        onError,
        active: true,
        unsubCount: 0
      };
      listeners.set(id, listener);

      const hookResult = hooks.onSnapshotSubscribe ? hooks.onSnapshotSubscribe(listener) : null;
      if (!hookResult?.deferInitial) {
        const meta = hookResult?.meta || { fromCache: false, hasPendingWrites: false };
        queueMicrotask(() => {
          if (!listener.active) return;
          if (hookResult?.initialError) {
            listener.onError?.(hookResult.initialError);
            return;
          }
          emitSnapshotForListener(listener, meta);
        });
      }

      return () => {
        listener.unsubCount += 1;
        listener.active = false;
        if (hooks.onUnsubscribe) hooks.onUnsubscribe(listener);
      };
    }
  };

  return {
    appApi,
    authApi,
    createClientAuth,
    firestoreApi,
    store,
    usersByEmail,
    usersByUid,
    metrics,
    hooks,
    listeners,
    setStoredDoc,
    getStoredDoc,
    activeListeners,
    emitSnapshotForListener,
    emitCollectionChange,
    emitAuth,
    clearAuthListeners() {
      authListeners.clear();
    },
    resetMetrics() {
      for (const k of Object.keys(metrics.reads)) metrics.reads[k] = 0;
      for (const k of Object.keys(metrics.writes)) metrics.writes[k] = 0;
      metrics.queries.length = 0;
    }
  };
}

/**
 * Loads a fresh isolated instance of src/firebase.js wired to the provided mock engine.
 * Compatible with Node 20+ and Node 24+ (no registerHooks required).
 */
export async function loadFirebaseModule({ engine, env = {}, authApi = null, navigatorMock = null } = {}) {
  const id = `fb_${++_instanceSeq}`;
  const fullEnv = {
    VITE_APP_ENV: 'production',
    MODE: 'production',
    VITE_FIREBASE_API_KEY: 'test-api-key',
    VITE_FIREBASE_AUTH_DOMAIN: 'test.firebaseapp.com',
    VITE_FIREBASE_PROJECT_ID: 'test-project',
    VITE_FIREBASE_STORAGE_BUCKET: 'test.appspot.com',
    VITE_FIREBASE_MESSAGING_SENDER_ID: '123456',
    VITE_FIREBASE_APP_ID: '1:123456:web:abcdef',
    VITE_FIREBASE_DATABASE_ID: 'lic-flavia-db',
    VITE_USE_EMULATORS: 'false',
    ...env
  };

  const navObj = navigatorMock || { onLine: true };

  globalThis.__TEST_FB__[id] = {
    app: engine.appApi,
    auth: authApi || engine.authApi,
    firestore: engine.firestoreApi,
    env: fullEnv,
    navigator: navObj
  };

  let src = fs.readFileSync(path.join(rootDir, 'src', 'firebase.js'), 'utf8');
  src = src.replace(
    /import\s*\{([\s\S]*?)\}\s*from\s*['"]firebase\/app['"];/,
    `const {$1} = globalThis.__TEST_FB__['${id}'].app;\nconst navigator = globalThis.__TEST_FB__['${id}'].navigator;`
  );
  src = src.replace(
    /import\s*\{([\s\S]*?)\}\s*from\s*['"]firebase\/auth['"];/,
    `const {$1} = globalThis.__TEST_FB__['${id}'].auth;`
  );
  src = src.replace(
    /import\s*\{([\s\S]*?)\}\s*from\s*['"]firebase\/firestore['"];/,
    `const {$1} = globalThis.__TEST_FB__['${id}'].firestore;`
  );
  src = src.replace(/from\s*['"]\.\/domain\.js['"]/g, `from '${domainUrl}'`);
  src = src.replace(/import\.meta\.env/g, `globalThis.__TEST_FB__['${id}'].env`);
  src += `\nexport const __fbTest = { sanitizeRulesForFirestore, normalizeClinicRulesDoc, dniToAuthEmail, cleanDniDigits };\n// instance=${id}\n`;

  const mod = await import(`data:text/javascript;base64,${Buffer.from(src, 'utf8').toString('base64')}`);
  return {
    mod,
    cleanup() {
      delete globalThis.__TEST_FB__[id];
    }
  };
}

class MockClassList {
  constructor(initial = []) {
    this._set = new Set(initial);
  }
  add(...names) {
    names.forEach((n) => this._set.add(n));
  }
  remove(...names) {
    names.forEach((n) => this._set.delete(n));
  }
  toggle(name, force) {
    if (force === undefined) {
      if (this._set.has(name)) {
        this._set.delete(name);
        return false;
      }
      this._set.add(name);
      return true;
    }
    if (force) this._set.add(name);
    else this._set.delete(name);
    return Boolean(force);
  }
  contains(name) {
    return this._set.has(name);
  }
}

export function createMockElement(id = '', tagName = 'DIV') {
  const attrs = new Map();
  const listeners = new Map();
  const el = {
    id,
    tagName: tagName.toUpperCase(),
    innerHTML: '',
    textContent: '',
    value: '',
    checked: false,
    href: '',
    scrollTop: 0,
    selectionStart: 0,
    selectionEnd: 0,
    style: {},
    classList: new MockClassList(),
    setAttribute: (k, v) => attrs.set(k, String(v)),
    getAttribute: (k) => attrs.get(k) ?? null,
    addEventListener: (ev, fn) => {
      if (!listeners.has(ev)) listeners.set(ev, new Set());
      listeners.get(ev).add(fn);
    },
    dispatchEvent: (ev) => {
      const fns = listeners.get(ev.type || ev);
      if (fns) fns.forEach((fn) => fn(ev));
    },
    focus() {
      if (el._doc) el._doc.activeElement = el;
    },
    setSelectionRange(start, end) {
      el.selectionStart = start;
      el.selectionEnd = end;
    },
    contains(other) {
      if (!other) return false;
      if (other === el) return true;
      return Boolean(other._parent === el);
    },
    scrollIntoView() { },
    prepend() { }
  };
  return el;
}

/**
 * Installs a lightweight browser/DOM environment on globalThis and loads a fresh
 * isolated instance of src/app.js connected to a mock backend (or real loaded firebase.js).
 */
export async function loadAppModule({
  backend = null,
  loadBackendFn = null,
  env = {},
  initialStorage = {},
  initialSessionStorage = {},
  storageThrowOnSet = false,
  storageThrowOnGet = false,
  windowOpenImpl = null,
  manualRaf = false,
  clipboardFails = false,
  initialOnline = true,
  navigatorMock = null,
  fetchImpl = null
} = {}) {
  const id = `app_${++_instanceSeq}`;
  const prevGlobals = {
    window: globalThis.window,
    document: globalThis.document,
    localStorage: globalThis.localStorage,
    sessionStorage: globalThis.sessionStorage,
    requestAnimationFrame: globalThis.requestAnimationFrame
  };

  const elements = new Map();
  const docListeners = new Map();
  const doc = {
    title: 'Flavia Intorre · Terapia Familiar y Consejería Online',
    visibilityState: 'visible',
    activeElement: null,
    body: createMockElement('body', 'BODY'),
    getElementById(elId) {
      return elements.get(elId) || null;
    },
    querySelector(sel) {
      if (sel === 'input[name="cscope"]:checked') {
        return elements.get('__cscope_checked__') || null;
      }
      return null;
    },
    createElement(tag) {
      return createMockElement('', tag);
    },
    addEventListener(ev, fn) {
      if (!docListeners.has(ev)) docListeners.set(ev, new Set());
      docListeners.get(ev).add(fn);
    },
    dispatchEvent(ev) {
      const type = typeof ev === 'string' ? ev : ev.type;
      const fns = docListeners.get(type);
      if (fns) fns.forEach((fn) => fn(ev));
    }
  };

  const registerEl = (elId, tag = 'DIV', parent = null) => {
    const el = createMockElement(elId, tag);
    el._doc = doc;
    el._parent = parent;
    elements.set(elId, el);
    return el;
  };

  const appEl = registerEl('app', 'DIV');
  const modalEl = registerEl('modal', 'DIV');
  modalEl.classList.add('hidden');
  const modalBoxEl = registerEl('modal-box', 'DIV', modalEl);
  const toastEl = registerEl('toast', 'DIV');
  toastEl.classList.add('hidden');
  const toastMsgEl = registerEl('toast-msg', 'SPAN', toastEl);
  const toastDotEl = registerEl('toast-dot', 'SPAN', toastEl);
  const waFloatEl = registerEl('wa-float-btn', 'A');

  // Track innerHTML assignments on #app as render count
  let renderCount = 0;
  let _appHtml = '';
  Object.defineProperty(appEl, 'innerHTML', {
    get() {
      return _appHtml;
    },
    set(val) {
      renderCount += 1;
      _appHtml = String(val);
    }
  });

  // Track toasts via toastMsgEl.textContent
  const toasts = [];
  let _toastText = '';
  Object.defineProperty(toastMsgEl, 'textContent', {
    get() {
      return _toastText;
    },
    set(val) {
      _toastText = String(val);
      toasts.push({ msg: _toastText });
    }
  });

  const storageMap = new Map(Object.entries(initialStorage));
  const localStorageMock = {
    getItem(k) {
      if (storageThrowOnGet) throw new Error('SecurityError');
      return storageMap.has(k) ? storageMap.get(k) : null;
    },
    setItem(k, v) {
      if (storageThrowOnSet) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      storageMap.set(k, String(v));
    },
    removeItem(k) {
      storageMap.delete(k);
    },
    _map: storageMap
  };

  const sessionStorageMap = new Map(Object.entries(initialSessionStorage));
  const sessionStorageMock = {
    getItem(k) {
      return sessionStorageMap.has(k) ? sessionStorageMap.get(k) : null;
    },
    setItem(k, v) {
      sessionStorageMap.set(k, String(v));
    },
    removeItem(k) {
      sessionStorageMap.delete(k);
    },
    _map: sessionStorageMap
  };

  const openedWindows = [];
  const defaultOpen = (url, target) => {
    const win = {
      url,
      target,
      closed: false,
      opener: {},
      document: { title: '', body: { innerHTML: '' } },
      replacedUrls: [],
      location: {
        replace(nextUrl) {
          win.url = nextUrl;
          win.replacedUrls.push(nextUrl);
        }
      },
      close() {
        win.closed = true;
      }
    };
    openedWindows.push(win);
    return win;
  };

  let reloadCount = 0;
  let currentFetchImpl = fetchImpl;
  const winListeners = new Map();
  const win = {
    location: {
      hostname: 'consejeriafamiliar-online.web.app',
      href: 'https://consejeriafamiliar-online.web.app/',
      reload() {
        reloadCount += 1;
      },
      replace() {
        reloadCount += 1;
      }
    },
    sessionStorage: sessionStorageMock,
    fetch: (...args) => {
      if (typeof currentFetchImpl === 'function') return currentFetchImpl(...args);
      return Promise.reject(new Error('fetch-not-mocked'));
    },
    open: windowOpenImpl || defaultOpen,
    addEventListener(ev, fn) {
      if (!winListeners.has(ev)) winListeners.set(ev, new Set());
      winListeners.get(ev).add(fn);
    },
    dispatchEvent(ev) {
      const type = typeof ev === 'string' ? ev : ev.type;
      const fns = winListeners.get(type);
      if (fns) fns.forEach((fn) => fn(ev));
    }
  };

  const rafQueue = [];
  const intervals = [];
  const rafFn = (cb) => {
    if (manualRaf) {
      rafQueue.push(cb);
      return rafQueue.length;
    }
    return setTimeout(cb, 0);
  };

  globalThis.window = win;
  globalThis.document = doc;
  globalThis.localStorage = localStorageMock;
  globalThis.sessionStorage = sessionStorageMock;
  globalThis.requestAnimationFrame = rafFn;

  let backendImportCalls = 0;
  const fullEnv = {
    VITE_APP_ENV: 'production',
    MODE: 'production',
    ...env
  };

  const copiedTexts = [];
  const resolvedNavigator = navigatorMock || { onLine: initialOnline };
  if (typeof resolvedNavigator.onLine !== 'boolean') resolvedNavigator.onLine = initialOnline;
  resolvedNavigator.clipboard = {
    async writeText(text) {
      if (clipboardFails) throw new Error('Clipboard blocked');
      copiedTexts.push(String(text));
    }
  };

  const fetchWrapper = (...args) => {
    if (typeof currentFetchImpl === 'function') return currentFetchImpl(...args);
    return Promise.reject(new Error('fetch-not-mocked'));
  };

  globalThis.__TEST_APP__[id] = {
    env: fullEnv,
    globals: {
      window: win,
      document: doc,
      localStorage: localStorageMock,
      sessionStorage: sessionStorageMock,
      requestAnimationFrame: rafFn,
      navigator: resolvedNavigator,
      fetch: fetchWrapper
    },
    loadBackend: () => {
      backendImportCalls += 1;
      if (loadBackendFn) return loadBackendFn();
      return Promise.resolve(backend);
    },
    setInterval: (fn, ms) => {
      const h = setInterval(fn, ms);
      if (typeof h?.unref === 'function') h.unref();
      intervals.push(h);
      return h;
    }
  };

  let src = fs.readFileSync(path.join(rootDir, 'src', 'app.js'), 'utf8');
  src = src.replace(/import\s+['"]\.\/styles\.css['"];?\r?\n?/, '');
  src = src.replace(
    /from\s*['"]\.\/domain\.js['"];?/,
    `from '${domainUrl}';\nconst { window, document, localStorage, sessionStorage, requestAnimationFrame, navigator, fetch } = globalThis.__TEST_APP__['${id}'].globals;`
  );
  src = src.replace(/import\(['"]\.\/firebase\.js['"]\)/g, `globalThis.__TEST_APP__['${id}'].loadBackend()`);
  src = src.replace(/import\.meta\.env/g, `globalThis.__TEST_APP__['${id}'].env`);
  src = src.replace(/\bsetInterval\(/g, `globalThis.__TEST_APP__['${id}'].setInterval(`);
  src += `
export const __test = {
  state,
  getFreeSlots,
  invalidateSlotsCache,
  getBackend,
  syncRulesFromDb,
  hydrateSessionForUser,
  persistCandidateRules,
  proposeRulesChange,
  confirmRulesImpactSave,
  saveInitialRulesConfig,
  updateRule,
  addWeeklyBlock,
  addAdminCountry,
  removeAdminCountry,
  saveWhatsAppNumber,
  getEditableRules,
  getLatestAdminApptsForImpact,
  applyCancelFlow,
  applyCambiarTurno,
  confirmStudentBooking,
  saveAdminAgendar,
  saveStudentProfile,
  saveAdminNotes,
  saveAdminStudentData,
  toggleAltaAlumno,
  handleLogin,
  handleAdminLogin,
  handleDevQuickAdminLogin,
  handleForgotPassword,
  handleRegister,
  logout,
  refreshWorkspace,
  ensureRulesSubscription,
  stopWorkspaceListeners,
  scheduleLiveRender,
  flushLiveRender,
  openWhatsAppReminderAuto,
  prepareWhatsAppWindow,
  closePreparedWhatsAppWindow,
  openCancelFlow,
  updateCancelAltaHint,
  openCambiarTurno,
  setRescheduleDate,
  confirmCambiarTurno,
  openAdminAgendar,
  setAdmAgField,
  openFicha,
  setAdminTab,
  setStudentTab,
  setSelectedDate,
  toggleShowAllDates,
  shiftCalendarMonth,
  selectCalendarDate,
  setPatientSearch,
  copyAdminDaySummary,
  changeAgendaCountry,
  selectBookingSlot,
  selectBookingMod,
  clearBookingSlot,
  clearReceipt,
  setAdminDay,
  shiftAdminDay,
  goToTodayAdmin,
  setCompareTz,
  blockDate,
  unblockDate,
  toggleAllowStudentFixed,
  toggleWeeklyDay,
  onWeeklyBlockDraftChange,
  onWeeklyBlockKeydown,
  cancelWeeklyBlockEdit,
  saveWeeklyBlock,
  hasDirtyWeeklyBlockDrafts,
  updateWeeklyBlockTime,
  removeWeeklyBlock,
  cancelRulesImpactModal,
  openMobileAuthPanel,
  closeMobileAuthPanel,
  setAuthTab,
  toggleAdminLogin,
  toggleAdminRecovery,
  openAdminRecovery,
  setAdminRecoveryEmail,
  render,
  closeModal,
  openModal,
  confirmAction,
  runConfirmedAction,
  getActiveModal: () => ({ ..._activeModal }),
  getPendingRulesImpact: () => _pendingRulesImpact,
  isDeferredLiveRender: () => _deferredLiveRender,
  getSessionEpoch: () => _sessionEpoch,
  getSlotsMemoSize: () => _slotsMemo.size,
  isRegistering: () => _registering,
  getAdminRawStudents: () => _adminRawStudents,
  getAdminNotesMap: () => _adminNotesMap,
  setRdraft: (next) => { rDraft = next; },
  setCancelCtx: (next) => { cancelCtx = next; },
  setAdmAg: (next) => { admAg = next; },
  BUILD_ID,
  hasActiveHold,
  shouldDeferBuildReload,
  checkForBuildUpdate,
  applyPendingBuildUpdateIfSafe,
  reconcileUncertainBooking,
  syncStoredBuildId,
  createIdempotencyKey,
  buildCalendarMonthHTML
};
// instance=${id}
`;

  const mod = await import(`data:text/javascript;base64,${Buffer.from(src, 'utf8').toString('base64')}`);

  return {
    app: mod.__test,
    window: win,
    document: doc,
    localStorage: localStorageMock,
    sessionStorage: sessionStorageMock,
    navigator: resolvedNavigator,
    elements,
    registerEl,
    appEl,
    modalEl,
    modalBoxEl,
    toastEl,
    toastMsgEl,
    waFloatEl,
    toasts,
    openedWindows,
    copiedTexts,
    getReloadCount: () => reloadCount,
    setFetchImpl: (fn) => {
      currentFetchImpl = fn;
    },
    setOnline(online) {
      resolvedNavigator.onLine = Boolean(online);
      win.dispatchEvent({ type: online ? 'online' : 'offline' });
    },
    getRenderCount: () => renderCount,
    resetRenderCount: () => {
      renderCount = 0;
    },
    getBackendImportCalls: () => backendImportCalls,
    flushRaf() {
      const copy = rafQueue.splice(0, rafQueue.length);
      for (const cb of copy) cb();
    },
    async flushMicrotasks(rounds = 6) {
      for (let i = 0; i < rounds; i++) {
        await Promise.resolve();
      }
    },
    cleanup() {
      try {
        mod.__test.stopWorkspaceListeners();
      } catch {
        // ignore
      }
      clearTimeout(win._t);
      for (const h of intervals) clearInterval(h);
      delete globalThis.__TEST_APP__[id];
      if (globalThis.window === win) globalThis.window = prevGlobals.window;
      if (globalThis.document === doc) globalThis.document = prevGlobals.document;
      if (globalThis.localStorage === localStorageMock) globalThis.localStorage = prevGlobals.localStorage;
      if (globalThis.sessionStorage === sessionStorageMock) globalThis.sessionStorage = prevGlobals.sessionStorage;
      if (globalThis.requestAnimationFrame === rafFn) globalThis.requestAnimationFrame = prevGlobals.requestAnimationFrame;
    }
  };
}

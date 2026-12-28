import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Sincronización en tiempo real: firebase.js usa SDK completo de Firestore priorizando servidor y sin caché persistente', () => {
  const fbSrc = fs.readFileSync(path.join(rootDir, 'src', 'firebase.js'), 'utf8');

  assert.doesNotMatch(
    fbSrc,
    /from\s+['"]firebase\/firestore\/lite/,
    'No debe usar firebase/firestore/lite porque no soporta listeners en tiempo real (onSnapshot)'
  );
  assert.match(fbSrc, /from\s+['"]firebase\/firestore['"]/);
  assert.match(fbSrc, /\bonSnapshot\b/);
  assert.match(fbSrc, /\bmemoryLocalCache\b/);
  assert.doesNotMatch(fbSrc, /\bpersistentLocalCache\b/, 'No debe usar caché persistente en disco que prevalezca sobre la BD');
  assert.match(fbSrc, /export function subscribeClinicRules\(/);
  assert.match(fbSrc, /export function subscribeStudentWorkspace\(/);
  assert.match(fbSrc, /export function subscribeAdminWorkspace\(/);
  assert.match(
    fbSrc,
    /includeMetadataChanges:\s*true/,
    'Los listeners onSnapshot deben habilitar includeMetadataChanges: true para recibir la confirmación del servidor tras un hit de caché'
  );
  assert.match(fbSrc, /\bgetDocFromServer\b/);
  assert.match(fbSrc, /\bgetDocsFromServer\b/);
});

test('Sincronización confirmada en app.js: listeners por rol, prioridad BD y sin actualizaciones optimistas antes de confirmar', () => {
  const appSrc = fs.readFileSync(path.join(rootDir, 'src', 'app.js'), 'utf8');

  assert.match(appSrc, /function ensureRulesSubscription\(/);
  assert.match(appSrc, /function startStudentWorkspaceListeners\(/);
  assert.match(appSrc, /function startAdminWorkspaceListeners\(/);
  assert.match(appSrc, /function stopWorkspaceListeners\(/);
  assert.match(appSrc, /function scheduleLiveRender\(/);
  assert.match(appSrc, /function refreshOpenModalFromLiveState\(/);
  assert.match(appSrc, /render\(\{\s*silent:\s*true\s*\}\)/);

  // Registro de alumno también debe dejar listeners activos inmediatamente
  assert.match(
    appSrc,
    /async function handleRegister\([\s\S]*?startStudentWorkspaceListeners\(/,
    'handleRegister debe iniciar suscripción en tiempo real tras crear el alumno'
  );

  // Guardado confirmado: las escrituras deben esperar a la BD antes de actualizar estado local y UI
  assert.match(
    appSrc,
    /async function persistCandidateRules\([\s\S]*?await fb\.saveClinicRules\(normalized\)[\s\S]*?state\.rules = saved \|\| normalized;/,
    'persistCandidateRules debe esperar confirmación de la BD antes de actualizar state.rules'
  );
  assert.match(
    appSrc,
    /async function applyCancelFlow\([\s\S]*?await fb\.cancelAppointmentsBatch\([\s\S]*?closeModal\(\);/,
    'applyCancelFlow debe esperar confirmación de la BD antes de actualizar y cerrar el modal'
  );
  assert.match(
    appSrc,
    /async function applyCambiarTurno\([\s\S]*?await fb\.rescheduleAppointmentDoc\([\s\S]*?closeModal\(\);/,
    'applyCambiarTurno debe esperar confirmación de la BD antes de actualizar y cerrar el modal'
  );
});

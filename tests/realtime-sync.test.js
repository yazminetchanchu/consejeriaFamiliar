import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Sincronización en tiempo real: firebase.js usa SDK completo de Firestore con onSnapshot y caché multi-pestaña', () => {
  const fbSrc = fs.readFileSync(path.join(rootDir, 'src', 'firebase.js'), 'utf8');

  assert.doesNotMatch(
    fbSrc,
    /from\s+['"]firebase\/firestore\/lite/,
    'No debe usar firebase/firestore/lite porque no soporta listeners en tiempo real (onSnapshot)'
  );
  assert.match(fbSrc, /from\s+['"]firebase\/firestore['"]/);
  assert.match(fbSrc, /\bonSnapshot\b/);
  assert.match(fbSrc, /\bpersistentLocalCache\b/);
  assert.match(fbSrc, /\bpersistentMultipleTabManager\b/);
  assert.match(fbSrc, /export function subscribeClinicRules\(/);
  assert.match(fbSrc, /export function subscribeStudentWorkspace\(/);
  assert.match(fbSrc, /export function subscribeAdminWorkspace\(/);
  assert.match(fbSrc, /\bgetDocsFromServer\b/);
});

test('Sincronización inmediata en app.js: listeners activos por rol, limpieza al cambiar sesión y render silencioso', () => {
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

  // Actualizaciones optimistas antes de esperar red en acciones locales
  assert.match(
    appSrc,
    /async function persistCandidateRules\([\s\S]*?state\.rules = normalized;[\s\S]*?await fb\.saveClinicRules\(normalized\)/,
    'persistCandidateRules debe reflejar los cambios en UI antes de esperar al servidor'
  );
  assert.match(
    appSrc,
    /async function applyCancelFlow\([\s\S]*?closeModal\(\);[\s\S]*?render\(\{\s*silent:\s*true\s*\}\);[\s\S]*?await fb\.cancelAppointmentsBatch\(/,
    'applyCancelFlow debe actualizar visualmente de inmediato antes de esperar la confirmación remota'
  );
});

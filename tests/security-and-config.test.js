import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Objetivo 5: Reglas de Firestore garantizan privacidad clínica, aislamiento de PII y denegación por defecto', () => {
  const rules = fs.readFileSync(path.join(rootDir, 'firestore.rules'), 'utf8');

  // Notas privadas clínicas exclusivamente para administradores
  assert.match(rules, /match \/studentNotes\/\{uid\}\s*\{[\s\S]*?allow read:\s*if isAdmin\(\);/);
  assert.match(rules, /match \/studentNotes\/\{uid\}\s*\{[\s\S]*?allow create, update:\s*if isAdmin\(\)/);

  // Colección /admins/{uid} nunca escribible ni listable desde clientes
  assert.match(rules, /match \/admins\/\{uid\}\s*\{[\s\S]*?allow list, create, update, delete:\s*if false;/);

  // Perfiles /students/{uid} aislados a dueño o admin; listado solo admin
  assert.match(rules, /match \/students\/\{uid\}\s*\{[\s\S]*?allow get:\s*if isOwner\(uid\) \|\| isAdmin\(\);/);
  assert.match(rules, /match \/students\/\{uid\}\s*\{[\s\S]*?allow list:\s*if isAdmin\(\);/);

  // Espejo /bookedSlots/{slotId} restringido a campos sin PII
  assert.match(rules, /function isValidBookedSlot\(data\)[\s\S]*?hasOnlyAllowedFields\(data,\s*\['start', 'end', 'status', 'ownerUid'\]\)/);

  // Regla catch-all de denegación por defecto
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write:\s*if false;\s*\}/);
});

test('Objetivo 5: Validación completa de arrays blocks (0..7) y blocked (0..59) en firestore.rules y firestore.dev.rules', () => {
  for (const filename of ['firestore.rules', 'firestore.dev.rules']) {
    const rules = fs.readFileSync(path.join(rootDir, filename), 'utf8');

    // Sin validación parcial solo del índice [0]
    assert.doesNotMatch(rules, /day\.blocks\.size\(\)\s*==\s*0\s*\|\|\s*isValidTimeBlock\(day\.blocks\[0\]\)/, `${filename} no debe validar solo blocks[0]`);
    assert.doesNotMatch(rules, /data\.blocked\.size\(\)\s*==\s*0\s*\|\|\s*isValidCalendarDate\(data\.blocked\[0\]\)/, `${filename} no debe validar solo blocked[0]`);

    // Validación completa de weekly[d].blocks (máx 8, índices 0..7)
    assert.match(rules, /function isValidTimeBlocksList\(blocks\)[\s\S]*?n <= 8/);
    for (let i = 0; i <= 7; i++) {
      assert.match(rules, new RegExp(`isValidTimeBlock\\(blocks\\[${i}\\]\\)`), `${filename} debe validar blocks[${i}]`);
    }
    assert.match(rules, /function isValidWeeklyDay\(day\)[\s\S]*?isValidTimeBlocksList\(/);

    // Validación completa de data.blocked (máx 60, 6 bloques de 10)
    assert.match(rules, /function isValidBlockedList\(list\)[\s\S]*?n <= 60/);
    for (let i = 0; i <= 9; i++) {
      assert.match(rules, new RegExp(`isValidCalendarDate\\(chunk\\[${i}\\]\\)`), `${filename} debe validar chunk[${i}]`);
    }
    assert.match(rules, /isValidBlockedChunk10\(list\[50 : n\]\)/, `${filename} debe cubrir hasta el índice 59 de blocked`);
    assert.match(rules, /function isValidConfigRules\(data\)[\s\S]*?isValidBlockedList\(data\.blocked\)/);

    // Validación completa de data.countries opcional (1..60, 6 bloques de 10)
    assert.match(rules, /function isValidCountryEntry\(entry\)/);
    assert.match(rules, /function isValidCountriesList\(list\)[\s\S]*?n >= 1\s*&&\s*n <= 60/);
    for (let i = 0; i <= 9; i++) {
      assert.match(rules, new RegExp(`isValidCountryEntry\\(chunk\\[${i}\\]\\)`), `${filename} debe validar countries chunk[${i}]`);
    }
    assert.match(rules, /isValidCountriesChunk10\(list\[50 : n\]\)/, `${filename} debe cubrir hasta el índice 59 de countries`);
    assert.match(rules, /function isValidConfigRules\(data\)[\s\S]*?isValidCountriesList\(data\.countries\)/);
  }
});

test('Objetivo 5: Índices de Firestore coinciden con consultas de turnos y slots ocupados', () => {
  const indexes = JSON.parse(fs.readFileSync(path.join(rootDir, 'firestore.indexes.json'), 'utf8'));
  const groups = indexes.indexes.map((i) => ({
    collectionGroup: i.collectionGroup,
    fields: i.fields.map((f) => f.fieldPath)
  }));

  assert.ok(
    groups.some((g) => g.collectionGroup === 'appointments' && g.fields.join(',') === 'studentId,start'),
    'Falta índice compuesto appointments(studentId, start)'
  );
  assert.ok(
    groups.some((g) => g.collectionGroup === 'bookedSlots' && g.fields.includes('status')),
    'Falta índice en bookedSlots(status)'
  );
});

test('Objetivo 5: Accesibilidad, SEO/Open Graph y puertas de test en CI/CD', () => {
  const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  assert.match(html, /<meta name="description"/);
  assert.match(html, /property="og:title"/);
  assert.match(html, /id="modal"[^>]*role="dialog"[^>]*aria-modal="true"/);
  assert.match(html, /id="toast"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.match(html, /<link[^>]*rel="stylesheet"[^>]*href="\/src\/styles\.css"/);
  assert.match(html, /id="wa-float-btn"[^>]*\bhidden\b/);
  assert.match(html, /id="wa-float-btn"[\s\S]*?<svg[^>]*width="20"[^>]*height="20"/);

  for (const wf of ['deploy-dev.yml', 'deploy-prod.yml', 'pr-preview.yml']) {
    const content = fs.readFileSync(path.join(rootDir, '.github', 'workflows', wf), 'utf8');
    assert.match(content, /run:\s*npm test/, `${wf} debe ejecutar npm test antes del build/deploy`);
  }
});

test('Rendimiento y mensajes limpios: sin Tailwind CDN en tiempo de ejecución ni menciones a Firebase/BD en la UI', () => {
  const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  const appSrc = fs.readFileSync(path.join(rootDir, 'src', 'app.js'), 'utf8');
  const fbSrc = fs.readFileSync(path.join(rootDir, 'src', 'firebase.js'), 'utf8');

  assert.doesNotMatch(html, /cdn\.tailwindcss\.com/i, 'index.html no debe depender de Tailwind CDN en runtime');
  assert.doesNotMatch(
    appSrc,
    /toast\([^)]*(firebase|firestore|base de datos)/i,
    'Los toasts de app.js no deben mencionar Firebase, Firestore ni base de datos'
  );
  assert.doesNotMatch(
    appSrc,
    /(Sincronizando agenda con Firebase|permisos de administración en Firestore|Actualizar desde Firebase|Firestore:\s*\$\{)/i,
    'La interfaz en app.js no debe exponer mensajes de Firebase/Firestore'
  );
  assert.doesNotMatch(
    fbSrc,
    /fallback\s*=\s*['"][^'"]*(firebase|firestore|base de datos)/i,
    'El mensaje de error por defecto no debe mencionar Firebase/Firestore'
  );
});

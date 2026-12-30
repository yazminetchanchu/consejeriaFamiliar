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

test('Objetivo 5: Validación plana O(1) acotada de blocks (<=8), blocked (<=60) y countries (1..60) y permisos admin completos en firestore.rules y firestore.dev.rules', () => {
  for (const filename of ['firestore.rules', 'firestore.dev.rules']) {
    const rules = fs.readFileSync(path.join(rootDir, filename), 'utf8');

    // Sin bucles desenrollados O(N) ni helpers anidados que excedan el límite de 1000 expresiones de Firestore
    assert.doesNotMatch(rules, /isValidBlockedChunk10|isValidCountriesChunk10/, `${filename} no debe desenrollar chunks O(N) que exceden el límite de expresiones`);

    // Validación plana acotada de weekly[d].blocks (máx 8)
    assert.match(rules, /function isValidWeeklyDay\(day\)[\s\S]*?day\.blocks is list[\s\S]*?day\.blocks\.size\(\) <= 8/, `${filename} debe validar límites de weekly[d].blocks`);
    assert.match(rules, /function isValidWeekly\(weekly\)[\s\S]*?weekly\.size\(\) == 7[\s\S]*?isValidWeeklyDay\(weekly\['6'\]\)/, `${filename} debe validar los 7 días de weekly`);

    // Validación plana acotada de data.blocked (máx 60)
    assert.match(rules, /function isValidBlockedList\(list\)[\s\S]*?list\.size\(\) <= 60/, `${filename} debe validar límite de blocked`);
    assert.match(rules, /function isValidConfigRules\(data\)[\s\S]*?isValidBlockedList\(data\.blocked\)/);

    // Validación plana acotada de data.countries opcional (1..60)
    assert.match(rules, /function isValidCountriesList\(list\)[\s\S]*?list\.size\(\) >= 1[\s\S]*?list\.size\(\) <= 60/, `${filename} debe validar límites de countries`);
    assert.match(rules, /function isValidConfigRules\(data\)[\s\S]*?isValidCountriesList\(data\.countries\)/);

    // Validación plana acotada de data.immediateWindows opcional (1..60)
    assert.match(rules, /function isValidImmediateWindowsList\(list\)[\s\S]*?list\.size\(\) >= 1[\s\S]*?list\.size\(\) <= 60/, `${filename} debe validar límites de immediateWindows`);
    assert.match(rules, /function isValidConfigRules\(data\)[\s\S]*?isValidImmediateWindowsList\(data\.immediateWindows\)/);

    // Permisos completos de admin sobre todas las colecciones que impactan en BD
    assert.match(rules, /match \/config\/rules\s*\{[\s\S]*?allow create, update:\s*if isAdmin\(\) && isValidConfigRules\(request\.resource\.data\);/, `${filename} debe habilitar escritura de config/rules para admin`);
    assert.match(rules, /match \/appointments\/\{apptId\}\s*\{[\s\S]*?allow read:\s*if isAdmin\(\)[\s\S]*?allow create:[\s\S]*?isAdmin\(\)[\s\S]*?allow update:[\s\S]*?isAdmin\(\)[\s\S]*?allow delete:\s*if isAdmin\(\);/, `${filename} debe habilitar gestión completa de appointments para admin`);
    assert.match(rules, /match \/bookedSlots\/\{slotId\}\s*\{[\s\S]*?allow create:[\s\S]*?isAdmin\(\)[\s\S]*?allow update:[\s\S]*?isAdmin\(\)[\s\S]*?allow delete:\s*if isAdmin\(\);/, `${filename} debe habilitar gestión completa de bookedSlots para admin`);
    assert.match(rules, /match \/students\/\{uid\}\s*\{[\s\S]*?allow list:\s*if isAdmin\(\);[\s\S]*?allow delete:\s*if isAdmin\(\);/, `${filename} debe habilitar gestión completa de students para admin`);
    assert.match(rules, /match \/studentNotes\/\{uid\}\s*\{[\s\S]*?allow read:\s*if isAdmin\(\);[\s\S]*?allow create, update:\s*if isAdmin\(\)[\s\S]*?allow delete:\s*if isAdmin\(\);/, `${filename} debe habilitar gestión completa de studentNotes para admin`);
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

test('Configuración admin prod: DNI y correo de recuperación configurados sin exponer contraseñas en cliente', () => {
  const prodEnv = fs.readFileSync(path.join(rootDir, '.env.production'), 'utf8');
  assert.match(prodEnv, /^VITE_ADMIN_DNI=23939605$/m);
  assert.match(prodEnv, /^VITE_ADMIN_EMAIL=yazminetchanchu@gmail\.com$/m);
  assert.doesNotMatch(prodEnv, /PASSWORD/i, '.env.production no debe incluir ninguna contraseña');
});

test('Branding limpio y caché estricta no-cache para index.html y version.json', () => {
  const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  const appSrc = fs.readFileSync(path.join(rootDir, 'src', 'app.js'), 'utf8');
  const domainSrc = fs.readFileSync(path.join(rootDir, 'src', 'domain.js'), 'utf8');
  const readme = fs.readFileSync(path.join(rootDir, 'README.md'), 'utf8');
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));

  // Sin referencias residuales a psicología ni Lic. Flavia en artefactos visibles
  for (const [label, content] of [
    ['index.html', html],
    ['src/app.js', appSrc],
    ['src/domain.js', domainSrc],
    ['README.md', readme],
    ['package.json name', pkg.name]
  ]) {
    assert.doesNotMatch(content, /psicolog/i, `${label} no debe contener referencias residuales a psicología`);
    assert.doesNotMatch(content, /Lic\.\s*Flavia/i, `${label} no debe contener referencias residuales a "Lic. Flavia"`);
  }
  assert.doesNotMatch(domainSrc, /@licflavia\.online/i, 'domain.js no debe usar dominio @licflavia.online en .ics');
  assert.doesNotMatch(appSrc, /flavia@email\.com/i, 'app.js no debe usar placeholder flavia@email.com');

  // Meta tags de no-cache y app-build-id en index.html
  assert.match(html, /<meta\s+name="app-build-id"\s+content="__APP_BUILD_ID__"/i);
  assert.match(html, /http-equiv="Cache-Control"\s+content="no-cache,\s*no-store,\s*must-revalidate"/i);

  // Headers no-cache estrictos en firebase.json y firebase.dev.json
  for (const cfgName of ['firebase.json', 'firebase.dev.json']) {
    const cfg = JSON.parse(fs.readFileSync(path.join(rootDir, cfgName), 'utf8'));
    const sites = Array.isArray(cfg.hosting) ? cfg.hosting : [cfg.hosting];
    for (const site of sites) {
      const idxRule = site.headers.find((h) => h.source === '/index.html');
      const rootRule = site.headers.find((h) => h.source === '/');
      const verRule = site.headers.find((h) => h.source === '/version.json');
      assert.ok(idxRule, `${cfgName} (${site.target}) debe definir headers para /index.html`);
      assert.ok(rootRule, `${cfgName} (${site.target}) debe definir headers para /`);
      assert.ok(verRule, `${cfgName} (${site.target}) debe definir headers para /version.json`);
      for (const rule of [idxRule, rootRule, verRule]) {
        const cc = rule.headers.find((x) => x.key === 'Cache-Control')?.value || '';
        assert.match(cc, /no-cache/i);
        assert.match(cc, /no-store/i);
        assert.match(cc, /must-revalidate/i);
      }
    }
  }
});

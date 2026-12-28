import test from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import {
  ARG_TZ,
  toUtc,
  addDays,
  fmtDate,
  fmtDayChip,
  getFreeSlotsFor,
  findAffectedAppointmentsForRulesChange,
  filterStudentsList,
  computeAdminSummary
} from '../src/domain.js';
import { makeTestRules, TEST_COUNTRIES } from './helpers/test-fixtures.js';
import {
  createMockFirebaseEngine,
  loadFirebaseModule,
  loadAppModule,
  createDeferred
} from './helpers/runtime-harness.js';

test('Rendimiento: getFreeSlotsFor en horizonte anual (365 días, 8 bloques/día, 500 turnos ocupados, zona extranjera)', () => {
  const rules = makeTestRules();
  rules.duration = 50;
  rules.buffer = 10;
  rules.minHours = 12;
  rules.maxDays = 365;
  for (let d = 0; d <= 6; d++) {
    rules.weekly[d] = {
      on: true,
      blocks: [
        { start: '08:00', end: '09:00' },
        { start: '09:00', end: '10:00' },
        { start: '10:00', end: '11:00' },
        { start: '11:00', end: '12:00' },
        { start: '14:00', end: '15:00' },
        { start: '15:00', end: '16:00' },
        { start: '16:00', end: '17:00' },
        { start: '17:00', end: '18:00' }
      ]
    };
  }

  const now = toUtc('2026-07-06', '08:00', ARG_TZ);
  const busySlots = [];
  for (let i = 0; i < 500; i++) {
    const dStr = addDays('2026-07-07', i % 360, ARG_TZ);
    const hour = ['08:00', '10:00', '14:00', '16:00'][i % 4];
    const s = toUtc(dStr, hour, ARG_TZ);
    busySlots.push({
      id: `busy_${i}`,
      status: 'Confirmado',
      start: s.toISOString(),
      end: new Date(s.getTime() + 50 * 60000).toISOString()
    });
  }

  // Calentar cachés de Intl.DateTimeFormat
  getFreeSlotsFor({ rules: { ...rules, maxDays: 7 }, busySlots: busySlots.slice(0, 10), targetTz: 'Europe/Madrid', now });

  const t0 = performance.now();
  const slots = getFreeSlotsFor({
    rules,
    busySlots,
    targetTz: 'Europe/Madrid',
    checkMinHours: true,
    now
  });
  const elapsedMs = performance.now() - t0;

  assert.ok(slots.length > 2000, `Se esperaban >2000 slots en 365 días, obtuvo ${slots.length}`);
  assert.ok(elapsedMs < 1500, `Generación anual demasiado lenta: ${elapsedMs.toFixed(1)} ms`);

  // Verificar orden cronológico estricto sin duplicados
  for (let i = 1; i < slots.length; i++) {
    assert.ok(slots[i].start > slots[i - 1].start, 'Los slots deben ser estrictamente crecientes y únicos');
  }
});

test('Rendimiento: cachés de fmtDate (>400 claves) y fmtDayChip (>200 claves) aceleran y evitan crecimiento ilimitado', () => {
  // Evicción acotada: más de 450 entradas únicas en fmtDate y >250 en fmtDayChip
  const t0 = performance.now();
  for (let i = 0; i < 450; i++) {
    const dStr = addDays('2026-01-01', i, ARG_TZ);
    const label = fmtDate(dStr, 'Europe/Madrid', i % 2 === 0);
    assert.ok(label.length > 0);
  }
  for (let i = 0; i < 250; i++) {
    const dStr = addDays('2026-01-01', i, ARG_TZ);
    const chip = fmtDayChip(dStr, 'America/New_York');
    assert.ok(chip.day.length > 0 && chip.wk.length > 0);
  }
  const coldAndEvictMs = performance.now() - t0;
  assert.ok(coldAndEvictMs < 1500, `Formateo con evicción de caché demasiado lento: ${coldAndEvictMs.toFixed(1)} ms`);

  // Hit rate caliente sobre el mismo lote de 60 fechas x 50 repeticiones (3000 llamadas)
  const sampleDates = Array.from({ length: 60 }, (_, i) => addDays('2026-07-01', i, ARG_TZ));
  for (const d of sampleDates) {
    fmtDate(d, ARG_TZ, true);
    fmtDayChip(d, ARG_TZ);
  }
  const tHot = performance.now();
  for (let rep = 0; rep < 50; rep++) {
    for (const d of sampleDates) {
      fmtDate(d, ARG_TZ, true);
      fmtDayChip(d, ARG_TZ);
    }
  }
  const hotMs = performance.now() - tHot;
  assert.ok(hotMs < 200, `6000 lecturas cacheadas de fmtDate/fmtDayChip deberían tomar <200ms, tomó ${hotMs.toFixed(1)}ms`);
});

test('Rendimiento: análisis de impacto, filtrado de 500 alumnos y métricas sobre 1000 turnos escalan en pocos ms', () => {
  const students = Array.from({ length: 500 }, (_, i) => ({
    id: `stu_${i}`,
    firstName: `Nombre${i}`,
    lastName: `Apellido${i}`,
    dni: String(20000000 + i),
    email: `user${i}@example.com`,
    residenceTz: TEST_COUNTRIES[i % TEST_COUNTRIES.length].tz,
    processStatus: i % 5 === 0 ? 'Alta' : 'Activo',
    notes: i % 7 === 0 ? 'Horario nocturno especial' : ''
  }));

  const now = toUtc('2026-07-06', '08:00', ARG_TZ);
  const appts = Array.from({ length: 1000 }, (_, i) => {
    const dStr = addDays('2026-07-06', i % 90, ARG_TZ);
    const hour = ['09:00', '10:00', '11:00', '15:00', '16:00', '18:00'][i % 6];
    const s = toUtc(dStr, hour, ARG_TZ);
    return {
      id: `ap_${i}`,
      studentId: `stu_${i % 500}`,
      start: s.toISOString(),
      end: new Date(s.getTime() + 50 * 60000).toISOString(),
      tz: students[i % 500].residenceTz,
      status: i % 9 === 0 ? 'Cancelado' : 'Confirmado',
      modality: i % 3 === 0 ? 'fija' : 'suelta',
      recurrence: i % 3 === 0 ? 'semanal' : null,
      seriesId: i % 3 === 0 ? `ser_${i % 40}` : null
    };
  });

  const currentRules = makeTestRules();
  const nextRules = makeTestRules();
  nextRules.weekly[1].on = false;

  const t0 = performance.now();
  const impact = findAffectedAppointmentsForRulesChange({ currentRules, nextRules, appts, students, now });
  const filtered = filterStudentsList(students, { query: 'nocturno', status: 'Activo' });
  const summary = computeAdminSummary({ students, appts, now });
  const elapsedMs = performance.now() - t0;

  assert.ok(impact.count > 0);
  assert.ok(filtered.length > 0);
  assert.equal(summary.totalStudentsCount, 500);
  assert.ok(elapsedMs < 500, `Operaciones analíticas sobre 1000 turnos/500 alumnos tardaron ${elapsedMs.toFixed(1)} ms`);
});

test('Rendimiento app.js: memoización de getFreeSlots, invalidación, límite <=24 y batching de scheduleLiveRender', async () => {
  const engine = createMockFirebaseEngine({
    initialData: { config: { rules: makeTestRules() } }
  });
  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks();

    // 1) Memoización exacta: misma referencia devuelta en llamadas repetidas
    const first = h.app.getFreeSlots('Europe/Madrid', null, true);
    const second = h.app.getFreeSlots('Europe/Madrid', null, true);
    assert.strictEqual(first, second, 'getFreeSlots debe devolver el resultado memoizado exacto');

    // 2) Invalidación limpia el caché y recalcula
    h.app.invalidateSlotsCache();
    const afterInvalidate = h.app.getFreeSlots('Europe/Madrid', null, true);
    assert.notStrictEqual(first, afterInvalidate, 'invalidateSlotsCache debe forzar recálculo');

    // 3) Límite acotado de _slotsMemo (<= 25 entradas tras 35 claves distintas)
    for (let i = 0; i < 35; i++) {
      h.app.getFreeSlots(TEST_COUNTRIES[i % TEST_COUNTRIES.length].tz, `ex_${i}`, i % 2 === 0);
    }
    assert.ok(h.app.getSlotsMemoSize() <= 24, `_slotsMemo superó el límite de 24: ${h.app.getSlotsMemoSize()}`);

    // 4) Batching de scheduleLiveRender: 50 actualizaciones rápidas -> 1 solo render al ejecutar el frame
    h.resetRenderCount();
    for (let i = 0; i < 50; i++) {
      h.app.scheduleLiveRender(`burst_${i}`);
    }
    assert.equal(h.getRenderCount(), 0, 'No debe renderizar sincrónicamente antes del rAF');
    h.flushRaf();
    assert.equal(h.getRenderCount(), 1, '50 eventos en ráfaga deben colapsarse en exactamente 1 render');
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('Rendimiento arranque: portada pinta inmediatamente sin esperar backend y getBackend() deduplica cargas concurrentes', async () => {
  const deferredBackend = createDeferred();
  const engine = createMockFirebaseEngine();
  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({
    loadBackendFn: () => deferredBackend.promise,
    manualRaf: true
  });

  try {
    // Antes de que el backend cargue, la portada ya debe haberse pintado (sin loading)
    assert.equal(h.app.state.loading, false);
    assert.equal(h.getRenderCount(), 1, 'Debe pintar la portada inmediatamente en el arranque');
    assert.match(h.appEl.innerHTML, /Ingresar con tu DNI/);

    // 5 llamadas concurrentes a getBackend() deben disparar una única importación dinámica
    const promises = Array.from({ length: 5 }, () => h.app.getBackend());
    assert.equal(h.getBackendImportCalls(), 1, 'getBackend() debe deduplicar llamadas concurrentes en _backendPromise');

    deferredBackend.resolve(fb);
    const resolved = await Promise.all(promises);
    assert.ok(resolved.every((mod) => mod === fb));
    assert.equal(h.getBackendImportCalls(), 1);
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

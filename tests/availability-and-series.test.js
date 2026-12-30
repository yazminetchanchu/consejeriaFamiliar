import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARG_TZ,
  MAX_IMMEDIATE_WINDOWS,
  toUtc,
  parts,
  hasOverlap,
  getFreeSlotsFor,
  buildSeriesOccurrencesFor,
  hasWeeklyBlockOverlap,
  cloneRules,
  normalizeImmediateWindows,
  mergeImmediateWindowsForRulesChange
} from '../src/domain.js';
import { makeTestRules } from './helpers/test-fixtures.js';

test('Objetivo 2: Generación de turnos respeta duración, descanso, anticipación mínima y feriados', () => {
  const rules = makeTestRules();
  rules.duration = 50;
  rules.buffer = 10;
  rules.minHours = 12;
  rules.maxDays = 7;
  // Lunes 2026-07-06 08:00 Argentina
  const now = toUtc('2026-07-06', '08:00', ARG_TZ);
  // Bloqueamos el martes 2026-07-07
  rules.blocked = ['2026-07-07'];

  const slots = getFreeSlotsFor({
    rules,
    busySlots: [],
    targetTz: ARG_TZ,
    checkMinHours: true,
    now
  });

  // Lunes tiene bloques 09-13 y 15-19, pero con minHours=12 desde las 08:00 (20:00) no debe haber turnos lunes
  assert.equal(slots.filter((s) => s.argDate === '2026-07-06').length, 0);
  // Martes está bloqueado por feriado
  assert.equal(slots.filter((s) => s.argDate === '2026-07-07').length, 0);

  // Miércoles 2026-07-08 debe tener 09:00, 10:00, 11:00, 12:00 y 15:00, 16:00, 17:00, 18:00 (8 turnos)
  const wedSlots = slots.filter((s) => s.argDate === '2026-07-08');
  assert.deepEqual(
    wedSlots.map((s) => s.argTime),
    ['09:00', '10:00', '11:00', '12:00', '15:00', '16:00', '17:00', '18:00']
  );

  // Todos los turnos duran exactamente 50 minutos
  for (const s of wedSlots) {
    const diffMins = (new Date(s.end).getTime() - new Date(s.start).getTime()) / 60000;
    assert.equal(diffMins, 50);
  }
});

test('Objetivo 2: Prevención de doble reserva (hasOverlap) y exclusión de turno propio al reprogramar', () => {
  const s1 = toUtc('2026-07-08', '10:00', ARG_TZ).toISOString();
  const e1 = toUtc('2026-07-08', '10:50', ARG_TZ).toISOString();
  const busySlots = [
    { id: 't1', start: s1, end: e1, status: 'Confirmado' },
    {
      id: 't_cancelled',
      start: toUtc('2026-07-08', '11:00', ARG_TZ).toISOString(),
      end: toUtc('2026-07-08', '11:50', ARG_TZ).toISOString(),
      status: 'Cancelado'
    }
  ];

  // Solapamiento exacto y parcial detectados
  assert.equal(hasOverlap(s1, e1, null, busySlots), true);
  assert.equal(
    hasOverlap(
      toUtc('2026-07-08', '10:30', ARG_TZ).toISOString(),
      toUtc('2026-07-08', '11:20', ARG_TZ).toISOString(),
      null,
      busySlots
    ),
    true
  );

  // Turno cancelado NO bloquea el horario
  assert.equal(
    hasOverlap(
      toUtc('2026-07-08', '11:00', ARG_TZ).toISOString(),
      toUtc('2026-07-08', '11:50', ARG_TZ).toISOString(),
      null,
      busySlots
    ),
    false
  );

  // Al reprogramar el mismo turno (excludeId='t1') no choca consigo mismo
  assert.equal(hasOverlap(s1, e1, 't1', busySlots), false);
});

test('Objetivo 2: Deduplicación si hay bloques horarios superpuestos y validación de bloques', () => {
  const rules = makeTestRules();
  rules.minHours = 0;
  rules.maxDays = 2;
  // Configuramos dos bloques solapados para miércoles (día 3)
  rules.weekly[3] = {
    on: true,
    blocks: [
      { start: '09:00', end: '12:00' },
      { start: '10:00', end: '13:00' }
    ]
  };
  const now = toUtc('2026-07-08', '08:00', ARG_TZ);
  const slots = getFreeSlotsFor({
    rules,
    busySlots: [],
    targetTz: ARG_TZ,
    checkMinHours: false,
    now
  });
  const wedTimes = slots.filter((s) => s.argDate === '2026-07-08').map((s) => s.argTime);
  assert.deepEqual(wedTimes, ['09:00', '10:00', '11:00', '12:00']);

  // Validador de superposición para evitar crear bloques solapados desde el panel admin
  assert.equal(hasWeeklyBlockOverlap([{ start: '09:00', end: '13:00' }], { start: '12:00', end: '15:00' }), true);
  assert.equal(hasWeeklyBlockOverlap([{ start: '09:00', end: '13:00' }], { start: '13:00', end: '16:00' }), false);
  assert.equal(hasWeeklyBlockOverlap([{ start: '09:00', end: '13:00' }], { start: '14:00', end: '12:00' }), true);
});

test('Objetivo 2: Series fijas (semanal y quincenal) mantienen hora Argentina incluso cruzando cambio DST europeo y marcan feriados/conflictos', () => {
  const rules = makeTestRules();
  // Cambio de horario en Europa: último domingo de marzo 2026 es 29 de marzo
  // Iniciamos serie semanal el jueves 2026-03-19 a las 18:00 Arg
  const startUtc = toUtc('2026-03-19', '18:00', ARG_TZ).toISOString();
  rules.blocked = ['2026-03-26']; // 2do encuentro es feriado

  const busySlots = [
    {
      id: 'busy_3',
      start: toUtc('2026-04-02', '18:00', ARG_TZ).toISOString(),
      end: toUtc('2026-04-02', '18:50', ARG_TZ).toISOString(),
      status: 'Confirmado'
    }
  ];

  const weeklySeries = buildSeriesOccurrencesFor({
    rules,
    startUtc,
    modality: 'semanal',
    count: 4,
    slotSource: busySlots,
    targetTz: 'Europe/Madrid'
  });

  assert.equal(weeklySeries.length, 4);
  // Todos mantienen 18:00 hora Argentina
  assert.deepEqual(
    weeklySeries.map((o) => parts(o.start, ARG_TZ).time),
    ['18:00', '18:00', '18:00', '18:00']
  );
  // En Madrid pasa de 22:00 (CET antes del 29/03) a 23:00 (CEST después del 29/03)
  assert.deepEqual(
    weeklySeries.map((o) => o.cliTime),
    ['22:00', '22:00', '23:00', '23:00']
  );
  // Estado de disponibilidad en la vista previa
  assert.equal(weeklySeries[0].blocked, false);
  assert.equal(weeklySeries[0].conflict, false);
  assert.equal(weeklySeries[1].blocked, true);
  assert.equal(weeklySeries[2].conflict, true);
  assert.equal(weeklySeries[3].blocked, false);
  assert.equal(weeklySeries[3].conflict, false);

  // Serie quincenal avanza de a 14 días
  const biweekly = buildSeriesOccurrencesFor({
    rules,
    startUtc,
    modality: 'quincenal',
    count: 3,
    slotSource: [],
    targetTz: ARG_TZ
  });
  assert.deepEqual(
    biweekly.map((o) => o.dateStr),
    ['2026-03-19', '2026-04-02', '2026-04-16']
  );
});

test('Objetivo 2: Los slots con cruce de día reportan signo correcto (+1d / -1d) según dirección horaria', () => {
  const rules = makeTestRules();
  rules.minHours = 0;
  rules.maxDays = 2;
  // Jueves 2026-07-09 tiene bloque 18:00-23:00 Arg
  const now = toUtc('2026-07-09', '08:00', ARG_TZ);
  const madridSlots = getFreeSlotsFor({
    rules,
    busySlots: [],
    targetTz: 'Europe/Madrid',
    checkMinHours: false,
    now
  });
  // 20:00 Arg (UTC-3) = 01:00 +1d en Madrid (UTC+2)
  const slot20 = madridSlots.find((s) => s.argDate === '2026-07-09' && s.argTime === '20:00');
  assert.ok(slot20);
  assert.equal(slot20.cliTime, '01:00');
  assert.equal(slot20.cliDate, '2026-07-10');
  assert.equal(slot20.cliVsArgDiff, 1);
  assert.equal(slot20.argVsCliDiff, -1);
});

test('Objetivo 2: Días y horarios recién agregados quedan disponibles desde el momento en que se agregan sin aplicar minHours ni generar pasado', () => {
  // Escenario: Martes 2026-07-07 a las 14:00 Arg, con minHours=12
  const now = toUtc('2026-07-07', '14:00', ARG_TZ);
  const prevRules = makeTestRules({ minHours: 12, maxDays: 14 });
  // Martes tenía solo 09:00-15:00; Sábado y Miércoles existían previamente
  prevRules.weekly[2] = { on: true, blocks: [{ start: '09:00', end: '15:00' }] };
  prevRules.weekly[3] = { on: false, blocks: [{ start: '09:00', end: '13:00' }] };

  // 1) Admin agrega una nueva franja hoy martes 16:00-19:00
  const nextWithBlock = cloneRules(prevRules);
  nextWithBlock.weekly[2].blocks.push({ start: '16:00', end: '19:00' });
  nextWithBlock.immediateWindows = mergeImmediateWindowsForRulesChange({
    prevRules,
    nextRules: nextWithBlock,
    now
  });

  const stuSlots = getFreeSlotsFor({
    rules: nextWithBlock,
    busySlots: [],
    targetTz: ARG_TZ,
    checkMinHours: true,
    now
  });
  // El bloque preexistente (14:00 dentro de 09:00-15:00) sigue respetando minHours=12,
  // pero la nueva franja 16:00-19:00 queda disponible hoy de inmediato (16:00, 17:00, 18:00)
  assert.deepEqual(
    stuSlots.filter((s) => s.argDate === '2026-07-07').map((s) => s.argTime),
    ['16:00', '17:00', '18:00']
  );

  // Al avanzar el reloj a 16:30 hoy, 16:00 ya pasó (nunca aparece en pasado) y 17:00/18:00 siguen disponibles
  const laterToday = toUtc('2026-07-07', '16:30', ARG_TZ);
  const stuSlotsLater = getFreeSlotsFor({
    rules: nextWithBlock,
    busySlots: [],
    targetTz: ARG_TZ,
    checkMinHours: true,
    now: laterToday
  });
  assert.deepEqual(
    stuSlotsLater.filter((s) => s.argDate === '2026-07-07').map((s) => s.argTime),
    ['17:00', '18:00']
  );

  // La semana siguiente (martes 2026-07-14 a las 14:00) vuelve a respetar minHours=12 normalmente
  const nextWeekNow = toUtc('2026-07-14', '14:00', ARG_TZ);
  const nextWeekSlots = getFreeSlotsFor({
    rules: nextWithBlock,
    busySlots: [],
    targetTz: ARG_TZ,
    checkMinHours: true,
    now: nextWeekNow
  });
  assert.deepEqual(
    nextWeekSlots.filter((s) => s.argDate === '2026-07-14').map((s) => s.argTime),
    []
  );

  // 2) Admin agrega bloque que empieza antes de "ahora" (13:00-19:00 agregado a las 14:15)
  // Solo se habilitan turnos >= 14:15 (15:00, 16:00, 17:00, 18:00), nunca 13:00 ni 14:00
  const baseNoTue = cloneRules(prevRules);
  baseNoTue.weekly[2] = { on: true, blocks: [] };
  const addedOverlapNow = cloneRules(baseNoTue);
  addedOverlapNow.weekly[2].blocks = [{ start: '13:00', end: '19:00' }];
  const now1415 = toUtc('2026-07-07', '14:15', ARG_TZ);
  addedOverlapNow.immediateWindows = mergeImmediateWindowsForRulesChange({
    prevRules: baseNoTue,
    nextRules: addedOverlapNow,
    now: now1415
  });
  const slotsFrom1415 = getFreeSlotsFor({
    rules: addedOverlapNow,
    busySlots: [],
    targetTz: ARG_TZ,
    checkMinHours: true,
    now: now1415
  });
  assert.deepEqual(
    slotsFrom1415.filter((s) => s.argDate === '2026-07-07').map((s) => s.argTime),
    ['15:00', '16:00', '17:00', '18:00']
  );

  // También para Admin (checkMinHours=false), un turno recién agregado dentro de los próximos 30 min aparece de inmediato
  const addedSoon = cloneRules(baseNoTue);
  addedSoon.weekly[2].blocks = [{ start: '14:25', end: '16:25' }];
  addedSoon.immediateWindows = mergeImmediateWindowsForRulesChange({
    prevRules: baseNoTue,
    nextRules: addedSoon,
    now: now1415
  });
  const adminImmediateSlots = getFreeSlotsFor({
    rules: addedSoon,
    busySlots: [],
    targetTz: ARG_TZ,
    checkMinHours: false,
    now: now1415
  });
  assert.deepEqual(
    adminImmediateSlots.filter((s) => s.argDate === '2026-07-07').map((s) => s.argTime),
    ['14:25', '15:25']
  );
});

test('Objetivo 2: Activar día, ampliar franja, desbloquear fecha y recortar franja actualizan immediateWindows con precisión', () => {
  // Martes 2026-07-07 14:00 Arg con minHours=24
  const now = toUtc('2026-07-07', '14:00', ARG_TZ);
  const prev = makeTestRules({ minHours: 24, maxDays: 14 });
  prev.weekly[2] = { on: true, blocks: [{ start: '09:00', end: '16:00' }] };
  prev.weekly[3] = { on: false, blocks: [{ start: '09:00', end: '13:00' }] };
  prev.blocked = ['2026-07-08'];

  // 1) Activar miércoles (on=true) y quitar bloqueo de 2026-07-08 -> miércoles 09:00-13:00 queda disponible hoy mismo (aunque falten < 24h)
  const nextEnabled = cloneRules(prev);
  nextEnabled.weekly[3].on = true;
  nextEnabled.blocked = [];
  nextEnabled.immediateWindows = mergeImmediateWindowsForRulesChange({
    prevRules: prev,
    nextRules: nextEnabled,
    now
  });
  const wedSlots = getFreeSlotsFor({
    rules: nextEnabled,
    busySlots: [],
    targetTz: 'Europe/Madrid',
    checkMinHours: true,
    now
  }).filter((s) => s.argDate === '2026-07-08');
  assert.deepEqual(
    wedSlots.map((s) => s.argTime),
    ['09:00', '10:00', '11:00', '12:00']
  );

  // 2) Ampliar franja existente del martes de 09:00-16:00 a 09:00-19:00 -> solo lo nuevo (16:00, 17:00, 18:00) queda inmediato; 15:00 sigue bajo minHours
  const nextExpanded = cloneRules(nextEnabled);
  nextExpanded.weekly[2].blocks = [{ start: '09:00', end: '19:00' }];
  nextExpanded.immediateWindows = mergeImmediateWindowsForRulesChange({
    prevRules: nextEnabled,
    nextRules: nextExpanded,
    now
  });
  const tueSlots = getFreeSlotsFor({
    rules: nextExpanded,
    busySlots: [],
    targetTz: ARG_TZ,
    checkMinHours: true,
    now
  }).filter((s) => s.argDate === '2026-07-07');
  assert.deepEqual(
    tueSlots.map((s) => s.argTime),
    ['16:00', '17:00', '18:00']
  );

  // 3) Recortar la franja a 09:00-17:00 -> recorta immediateWindows y deja solo 16:00
  const nextShrunk = cloneRules(nextExpanded);
  nextShrunk.weekly[2].blocks = [{ start: '09:00', end: '17:00' }];
  nextShrunk.immediateWindows = mergeImmediateWindowsForRulesChange({
    prevRules: nextExpanded,
    nextRules: nextShrunk,
    now
  });
  const tueShrunkSlots = getFreeSlotsFor({
    rules: nextShrunk,
    busySlots: [],
    targetTz: ARG_TZ,
    checkMinHours: true,
    now
  }).filter((s) => s.argDate === '2026-07-07');
  assert.deepEqual(
    tueShrunkSlots.map((s) => s.argTime),
    ['16:00']
  );

  // 4) normalizeImmediateWindows purga expirados, fusiona solapados/adyacentes y acota al máximo
  const normalized = normalizeImmediateWindows(
    [
      { start: '2020-01-01T10:00:00.000Z', end: '2020-01-01T12:00:00.000Z' },
      { start: '2026-07-07T19:00:00.000Z', end: '2026-07-07T20:00:00.000Z' },
      { start: '2026-07-07T18:00:00.000Z', end: '2026-07-07T19:00:00.000Z' },
      { start: 'bad', end: '2026-07-07T21:00:00.000Z' }
    ],
    now,
    MAX_IMMEDIATE_WINDOWS
  );
  assert.deepEqual(normalized, [
    { start: '2026-07-07T18:00:00.000Z', end: '2026-07-07T20:00:00.000Z' }
  ]);
});

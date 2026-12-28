import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARG_TZ,
  toUtc,
  parts,
  addDays,
  calendarDayDiff,
  formatDayOffsetBadge,
  meta,
  fmtDate,
  fmtDayChip
} from '../src/domain.js';

test('Objetivo 1: Conversión exacta Argentina -> España en invierno y verano europeo (DST)', () => {
  // 15 de enero: Argentina UTC-3, Madrid CET (UTC+1) => +4 horas de diferencia
  const winterUtc = toUtc('2026-01-15', '18:00', ARG_TZ);
  const madridWinter = parts(winterUtc, 'Europe/Madrid');
  assert.equal(madridWinter.date, '2026-01-15');
  assert.equal(madridWinter.time, '22:00');

  // 15 de julio: Argentina UTC-3, Madrid CEST (UTC+2) => +5 horas de diferencia
  const summerUtc = toUtc('2026-07-15', '18:00', ARG_TZ);
  const madridSummer = parts(summerUtc, 'Europe/Madrid');
  assert.equal(madridSummer.date, '2026-07-15');
  assert.equal(madridSummer.time, '23:00');
});

test('Objetivo 1: Conversión exacta con cruce de día hacia adelante (+1d) y hacia atrás (-1d)', () => {
  // 22:00 Argentina (UTC-3) = 01:00 UTC del día siguiente = 03:00 en Madrid (verano UTC+2)
  const lateArgUtc = toUtc('2026-07-15', '22:00', ARG_TZ);
  const pArg = parts(lateArgUtc, ARG_TZ);
  const pMad = parts(lateArgUtc, 'Europe/Madrid');
  assert.equal(pArg.date, '2026-07-15');
  assert.equal(pMad.date, '2026-07-16');
  assert.equal(pMad.time, '03:00');

  // Desde perspectiva Argentina -> Madrid es +1d; desde perspectiva Madrid -> Argentina es -1d
  assert.equal(calendarDayDiff(pArg.date, pMad.date), 1);
  assert.equal(formatDayOffsetBadge(calendarDayDiff(pArg.date, pMad.date)), '+1d');
  assert.equal(calendarDayDiff(pMad.date, pArg.date), -1);
  assert.equal(formatDayOffsetBadge(calendarDayDiff(pMad.date, pArg.date)), '-1d');

  // 01:00 Argentina (UTC-3) = 20:00 día anterior en Los Ángeles (invierno PST UTC-8)
  const earlyArgUtc = toUtc('2026-01-15', '01:00', ARG_TZ);
  const pLA = parts(earlyArgUtc, 'America/Los_Angeles');
  assert.equal(pLA.date, '2026-01-14');
  assert.equal(pLA.time, '20:00');
  assert.equal(calendarDayDiff('2026-01-15', pLA.date), -1);
  assert.equal(formatDayOffsetBadge(calendarDayDiff('2026-01-15', pLA.date)), '-1d');
  assert.equal(formatDayOffsetBadge(0), '');
});

test('Objetivo 1: Conversión hacia Oceanía (Sídney) y Norteamérica (Miami/NY)', () => {
  // 10:00 Argentina en enero (UTC-3) -> 13:00 UTC -> 00:00 +1d en Sídney (AEDT UTC+11)
  const morningArg = toUtc('2026-01-15', '10:00', ARG_TZ);
  const sydney = parts(morningArg, 'Australia/Sydney');
  assert.equal(sydney.date, '2026-01-16');
  assert.equal(sydney.time, '00:00');

  // Miami/NY en enero es EST (UTC-5) => -2h respecto a Argentina
  const nyWinter = parts(morningArg, 'America/New_York');
  assert.equal(nyWinter.date, '2026-01-15');
  assert.equal(nyWinter.time, '08:00');
});

test('Objetivo 1: addDays respeta cambios de mes, año y metadatos de país', () => {
  assert.equal(addDays('2026-01-31', 1, ARG_TZ), '2026-02-01');
  assert.equal(addDays('2026-12-31', 1, ARG_TZ), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1, ARG_TZ), '2026-02-28');

  assert.equal(meta('Europe/Madrid').short, 'España');
  assert.equal(meta('Asia/Tokyo').short, 'Japón');
  assert.equal(meta('Pacific/Fiji').short, 'Fiji');

  const chip = fmtDayChip('2026-07-15', ARG_TZ);
  assert.equal(chip.day, '15');
  assert.ok(chip.wk.length > 0 && chip.mon.length > 0);
  assert.match(fmtDate('2026-07-15', ARG_TZ, true), /15/);
});

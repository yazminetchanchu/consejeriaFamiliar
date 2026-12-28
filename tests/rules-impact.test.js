import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARG_TZ,
  MAX_BLOCKED_DATES,
  toUtc,
  cloneRules,
  purgePastBlockedDates,
  evaluateAppointmentAgainstRules,
  findAffectedAppointmentsForRulesChange
} from '../src/domain.js';
import { makeTestRules } from './helpers/test-fixtures.js';

const mkAppt = (id, dateStr, startTime, durationMin, extra = {}) => {
  const s = toUtc(dateStr, startTime, ARG_TZ);
  const e = new Date(s.getTime() + durationMin * 60000);
  return {
    id,
    studentId: 'stu_1',
    start: s.toISOString(),
    end: e.toISOString(),
    tz: 'Europe/Madrid',
    status: 'Confirmado',
    modality: 'suelta',
    recurrence: null,
    seriesId: null,
    ...extra
  };
};

const STUDENTS = [
  { id: 'stu_1', firstName: 'Lucía', lastName: 'Gómez', residenceTz: 'Europe/Madrid' },
  { id: 'stu_2', firstName: 'Mateo', lastName: 'Silva', residenceTz: ARG_TZ }
];

test('Escenario 1: Bloquear un día detecta futuros activos (sueltos + serie fija) y excluye pasados/cancelados/asistidos', () => {
  const currentRules = makeTestRules();
  const nextRules = cloneRules(currentRules);
  nextRules.blocked.push('2026-07-08'); // Miércoles

  // Miércoles 2026-07-08 11:00 Arg
  const now = toUtc('2026-07-08', '11:00', ARG_TZ);
  const appts = [
    mkAppt('past_today', '2026-07-08', '09:00', 50), // ya terminó (09:50 <= 11:00)
    mkAppt('in_progress', '2026-07-08', '10:30', 50), // en curso (11:20 > 11:00) -> activo
    mkAppt('future_single', '2026-07-08', '15:00', 50, { studentId: 'stu_2', tz: ARG_TZ }),
    mkAppt('future_series', '2026-07-08', '17:00', 50, { modality: 'fija', recurrence: 'semanal', seriesId: 'ser_1' }),
    mkAppt('cancelled', '2026-07-08', '16:00', 50, { status: 'Cancelado' }),
    mkAppt('attended', '2026-07-08', '18:00', 50, { status: 'Asistió' }),
    mkAppt('other_day', '2026-07-09', '10:00', 50)
  ];

  const res = findAffectedAppointmentsForRulesChange({ currentRules, nextRules, appts, students: STUDENTS, now });
  assert.deepEqual(res.affected.map((x) => x.id), ['in_progress', 'future_single', 'future_series']);
  assert.equal(res.count, 3);
  assert.equal(res.singleCount, 2);
  assert.equal(res.seriesOccurrencesCount, 1);
  assert.equal(res.uniqueSeriesCount, 1);
  assert.equal(res.affected[0].reason, 'blocked_day');
  assert.equal(res.affected[0].label, 'Día bloqueado');
  assert.equal(res.affected[0].studentName, 'Lucía Gómez');
  assert.equal(res.affected[0].countryShort, 'España');
  assert.equal(res.firstAffectedDate, '2026-07-08');
  assert.deepEqual(
    res.affectedDates.map((d) => ({ dateStr: d.dateStr, count: d.count })),
    [{ dateStr: '2026-07-08', count: 3 }]
  );
});

test('Escenario 2: Desactivar un día semanal detecta múltiples fechas futuras y ocurrencias de series fijas de ese dow', () => {
  const currentRules = makeTestRules();
  const nextRules = cloneRules(currentRules);
  nextRules.weekly[1].on = false; // Desactivar Lunes

  const now = toUtc('2026-07-06', '08:00', ARG_TZ); // Lunes
  const appts = [
    mkAppt('mon_s1', '2026-07-06', '10:00', 50, { modality: 'fija', recurrence: 'semanal', seriesId: 'ser_mon' }),
    mkAppt('mon_s2', '2026-07-13', '10:00', 50, { modality: 'fija', recurrence: 'semanal', seriesId: 'ser_mon' }),
    mkAppt('mon_pending', '2026-07-20', '16:00', 50, { status: 'Pendiente' }),
    mkAppt('tue_ok', '2026-07-07', '10:00', 50)
  ];

  const res = findAffectedAppointmentsForRulesChange({ currentRules, nextRules, appts, students: STUDENTS, now });
  assert.deepEqual(res.affected.map((x) => x.id), ['mon_s1', 'mon_s2', 'mon_pending']);
  assert.equal(res.uniqueSeriesCount, 1);
  assert.equal(res.seriesOccurrencesCount, 2);
  assert.equal(res.firstAffectedDate, '2026-07-06');
  assert.deepEqual(
    res.affectedDates.map((d) => d.dateStr),
    ['2026-07-06', '2026-07-13', '2026-07-20']
  );
  assert.ok(res.affected.every((x) => x.reason === 'day_disabled' && x.label === 'Día sin atención'));
});

test('Escenario 3: Achicar franja 09:00-19:00 a 09:00-17:00 detecta exceso de fin y respeta turnos dentro del nuevo rango', () => {
  const currentRules = makeTestRules();
  currentRules.weekly[3] = { on: true, blocks: [{ start: '09:00', end: '19:00' }] };

  const nextRules = cloneRules(currentRules);
  nextRules.weekly[3] = { on: true, blocks: [{ start: '09:00', end: '17:00' }] };

  const now = toUtc('2026-07-07', '08:00', ARG_TZ);
  const appts = [
    mkAppt('inside_ok', '2026-07-08', '16:00', 50), // 16:00-16:50 <= 17:00 -> cumple
    mkAppt('overflow_end', '2026-07-08', '16:30', 50), // 16:30-17:20 > 17:00 -> afectado
    mkAppt('outside_full', '2026-07-08', '17:00', 50, { status: 'Reprogramado' }), // afectado
    mkAppt('series_out', '2026-07-15', '18:00', 50, { modality: 'fija', recurrence: 'semanal', seriesId: 'ser_wed' })
  ];

  const res = findAffectedAppointmentsForRulesChange({ currentRules, nextRules, appts, students: STUDENTS, now });
  assert.deepEqual(res.affected.map((x) => x.id), ['overflow_end', 'outside_full', 'series_out']);
  assert.deepEqual(
    res.affectedDates.map((d) => ({ dateStr: d.dateStr, count: d.count })),
    [
      { dateStr: '2026-07-08', count: 2 },
      { dateStr: '2026-07-15', count: 1 }
    ]
  );
  assert.ok(res.affected.every((x) => x.reason === 'outside_hours' && x.label === 'Fuera de horario actual'));
});

test('Escenario 3b: Eliminar un bloque horario completo detecta todos los turnos futuros de esa franja', () => {
  const currentRules = makeTestRules();
  // Lunes tiene 09:00-13:00 y 15:00-19:00
  const nextRules = cloneRules(currentRules);
  nextRules.weekly[1].blocks.splice(1, 1); // Quitamos 15:00-19:00

  const now = toUtc('2026-07-06', '08:00', ARG_TZ);
  const appts = [
    mkAppt('morning_ok', '2026-07-06', '10:00', 50),
    mkAppt('afternoon_affected', '2026-07-06', '16:00', 50),
    mkAppt('next_mon_afternoon', '2026-07-13', '17:00', 50)
  ];

  const res = findAffectedAppointmentsForRulesChange({ currentRules, nextRules, appts, students: STUDENTS, now });
  assert.deepEqual(res.affected.map((x) => x.id), ['afternoon_affected', 'next_mon_afternoon']);
  assert.equal(res.firstAffectedDate, '2026-07-06');
});

test('Delta incremental: un turno ya fuera de horario en otro día no genera falso positivo, pero sí reaparece si cambia de motivo', () => {
  const currentRules = makeTestRules();
  currentRules.weekly[1] = { on: true, blocks: [{ start: '09:00', end: '17:00' }] };
  const now = toUtc('2026-07-06', '08:00', ARG_TZ);

  const alreadyOut = mkAppt('mon_18', '2026-07-06', '18:00', 50);

  // Cambio no relacionado: bloquear el viernes 2026-07-10
  const blockFri = cloneRules(currentRules);
  blockFri.blocked.push('2026-07-10');
  const resUnrelated = findAffectedAppointmentsForRulesChange({
    currentRules,
    nextRules: blockFri,
    appts: [alreadyOut],
    students: STUDENTS,
    now
  });
  assert.equal(resUnrelated.count, 0);
  assert.equal(resUnrelated.allNonCompliant.length, 1);

  // Cambio que sí afecta al lunes: bloquear 2026-07-06 (pasa de outside_hours -> blocked_day)
  const blockMon = cloneRules(currentRules);
  blockMon.blocked.push('2026-07-06');
  const resEscalated = findAffectedAppointmentsForRulesChange({
    currentRules,
    nextRules: blockMon,
    appts: [alreadyOut],
    students: STUDENTS,
    now
  });
  assert.equal(resEscalated.count, 1);
  assert.equal(resEscalated.affected[0].reason, 'blocked_day');
});

test('Cruce de día en zona extranjera y sesión que termina exactamente a las 24:00 Argentina', () => {
  const rules = makeTestRules();
  rules.weekly[4] = { on: true, blocks: [{ start: '18:00', end: '24:00' }] }; // Jueves
  // Jueves 23:10-00:00 Arg = Viernes 04:10-05:00 Madrid (verano UTC+2)
  const lateAppt = mkAppt('late_thu', '2026-07-09', '23:10', 50, { tz: 'Europe/Madrid' });
  const evalOk = evaluateAppointmentAgainstRules(lateAppt, rules);
  assert.equal(evalOk.compliant, true);
  assert.equal(evalOk.argDate, '2026-07-09');
  assert.equal(evalOk.argEnd, '24:00');
});

test('purgePastBlockedDates purga fechas pasadas, invalidadas, duplicadas, ordena y acota a 60 fechas futuras', () => {
  const todayArg = '2026-07-08';
  const manyFuture = [];
  for (let i = 0; i < 75; i++) {
    const day = String((i % 28) + 1).padStart(2, '0');
    const month = String(8 + Math.floor(i / 28)).padStart(2, '0');
    manyFuture.push(`2026-${month}-${day}`);
  }
  const input = [
    '2026-07-07', // pasada -> purgada
    '2025-12-31', // pasada -> purgada
    '2026-07-08', // hoy -> conservada
    '2026-07-08', // duplicada -> deduplicada
    'invalid-date', // inválida -> descartada
    null,
    ...manyFuture
  ];

  const cleaned = purgePastBlockedDates(input, todayArg);
  assert.equal(cleaned.length, MAX_BLOCKED_DATES);
  assert.equal(cleaned[0], '2026-07-08');
  assert.ok(cleaned.every((d) => d >= todayArg));
  assert.equal(new Set(cleaned).size, cleaned.length);
  assert.deepEqual(cleaned, [...cleaned].sort());
});

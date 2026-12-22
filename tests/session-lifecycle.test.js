import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARG_TZ,
  toUtc,
  canStudentModifyAppointment,
  evaluateCancellationPlan,
  visibleApptsList,
  getCurrentWeekBounds
} from '../src/domain.js';

test('Objetivo 3: Regla de anticipación mínima (minHours) para cancelar o cambiar turno', () => {
  const nowMs = toUtc('2026-07-08', '10:00', ARG_TZ).getTime();

  const soonAppt = {
    id: 'a1',
    start: toUtc('2026-07-08', '18:00', ARG_TZ).toISOString(), // 8 hs después
    end: toUtc('2026-07-08', '18:50', ARG_TZ).toISOString(),
    status: 'Confirmado'
  };
  const laterAppt = {
    id: 'a2',
    start: toUtc('2026-07-09', '10:00', ARG_TZ).toISOString(), // 24 hs después
    end: toUtc('2026-07-09', '10:50', ARG_TZ).toISOString(),
    status: 'Confirmado'
  };
  const cancelledAppt = { ...laterAppt, id: 'a3', status: 'Cancelado' };

  assert.equal(canStudentModifyAppointment(soonAppt, 12, nowMs).allowed, false);
  assert.equal(canStudentModifyAppointment(soonAppt, 12, nowMs).reason, 'too_soon');
  assert.equal(canStudentModifyAppointment(laterAppt, 12, nowMs).allowed, true);
  assert.equal(canStudentModifyAppointment(cancelledAppt, 12, nowMs).allowed, false);
  assert.equal(canStudentModifyAppointment(cancelledAppt, 12, nowMs).reason, 'cancelled');
});

test('Objetivo 3: Cancelación de turno único vs serie futura y transición de estado Activo -> Alta', () => {
  const nowMs = toUtc('2026-07-06', '08:00', ARG_TZ).getTime();
  const appts = [
    {
      id: 's1',
      studentId: 'stu_1',
      seriesId: 'ser_1',
      modality: 'fija',
      status: 'Confirmado',
      start: toUtc('2026-07-07', '10:00', ARG_TZ).toISOString(),
      end: toUtc('2026-07-07', '10:50', ARG_TZ).toISOString()
    },
    {
      id: 's2',
      studentId: 'stu_1',
      seriesId: 'ser_1',
      modality: 'fija',
      status: 'Confirmado',
      start: toUtc('2026-07-14', '10:00', ARG_TZ).toISOString(),
      end: toUtc('2026-07-14', '10:50', ARG_TZ).toISOString()
    },
    {
      id: 's3',
      studentId: 'stu_1',
      seriesId: 'ser_1',
      modality: 'fija',
      status: 'Confirmado',
      start: toUtc('2026-07-21', '10:00', ARG_TZ).toISOString(),
      end: toUtc('2026-07-21', '10:50', ARG_TZ).toISOString()
    }
  ];

  // 1) Cancelar solo un día con isLast=true: quedan 2 futuros -> NO pasa a Alta todavía
  const oneWithLast = evaluateCancellationPlan({
    appts,
    targetAppt: appts[0],
    scope: 'one',
    isLast: true,
    nowMs
  });
  assert.deepEqual(oneWithLast.affected.map((x) => x.id), ['s1']);
  assert.equal(oneWithLast.remainingFutureCount, 2);
  assert.equal(oneWithLast.nextProcessStatus, null);

  // 2) Cancelar serie desde el 2do encuentro: afecta s2 y s3, deja s1 activo
  const seriesFromSecond = evaluateCancellationPlan({
    appts,
    targetAppt: appts[1],
    scope: 'series',
    isLast: true,
    nowMs
  });
  assert.deepEqual(seriesFromSecond.affected.map((x) => x.id), ['s2', 's3']);
  assert.equal(seriesFromSecond.remainingFutureCount, 1);
  assert.equal(seriesFromSecond.nextProcessStatus, null);

  // 3) Cancelar toda la serie desde el 1er encuentro con isLast=true: 0 restantes -> pasa a Alta
  const fullSeriesWithLast = evaluateCancellationPlan({
    appts,
    targetAppt: appts[0],
    scope: 'series',
    isLast: true,
    nowMs
  });
  assert.deepEqual(fullSeriesWithLast.affected.map((x) => x.id), ['s1', 's2', 's3']);
  assert.equal(fullSeriesWithLast.remainingFutureCount, 0);
  assert.equal(fullSeriesWithLast.nextProcessStatus, 'Alta');

  // 4) Cancelar toda la serie SIN marcar última sesión -> permanece sin cambio de estado
  const fullSeriesNoLast = evaluateCancellationPlan({
    appts,
    targetAppt: appts[0],
    scope: 'series',
    isLast: false,
    nowMs
  });
  assert.equal(fullSeriesNoLast.nextProcessStatus, null);
});

test('Objetivo 3: Visibilidad semanal conserva semana en curso y futuros activos, ocultando semanas pasadas', () => {
  // Miércoles 2026-07-08 12:00 Arg -> semana Lun 2026-07-06 a Dom 2026-07-12
  const now = toUtc('2026-07-08', '12:00', ARG_TZ);
  const bounds = getCurrentWeekBounds(ARG_TZ, now);
  assert.equal(bounds.startDate, '2026-07-06');
  assert.equal(bounds.endDate, '2026-07-12');

  const appts = [
    {
      id: 'past_prev_week',
      status: 'Confirmado',
      start: toUtc('2026-07-03', '10:00', ARG_TZ).toISOString(),
      end: toUtc('2026-07-03', '10:50', ARG_TZ).toISOString()
    },
    {
      id: 'cancelled_this_week',
      status: 'Cancelado',
      start: toUtc('2026-07-07', '10:00', ARG_TZ).toISOString(),
      end: toUtc('2026-07-07', '10:50', ARG_TZ).toISOString()
    },
    {
      id: 'future_next_week_active',
      status: 'Confirmado',
      start: toUtc('2026-07-15', '10:00', ARG_TZ).toISOString(),
      end: toUtc('2026-07-15', '10:50', ARG_TZ).toISOString()
    },
    {
      id: 'future_next_week_cancelled',
      status: 'Cancelado',
      start: toUtc('2026-07-16', '10:00', ARG_TZ).toISOString(),
      end: toUtc('2026-07-16', '10:50', ARG_TZ).toISOString()
    }
  ];

  const visible = visibleApptsList(appts, now);
  assert.deepEqual(
    visible.map((a) => a.id),
    ['cancelled_this_week', 'future_next_week_active']
  );
});

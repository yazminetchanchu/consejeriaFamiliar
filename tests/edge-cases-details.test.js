import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARG_TZ,
  MAX_WEEKLY_BLOCKS,
  MAX_BLOCKED_DATES,
  MAX_COUNTRIES,
  COUNTRY_CATALOG,
  getAllCountriesCatalog,
  filterCountriesCatalog,
  findCountryInCatalogByName,
  resolveCountryByTz,
  normalizeCountryKey,
  isValidIanaTz,
  normalizeCountriesList,
  addCountryToList,
  removeCountryFromList,
  emptyRules,
  validateRulesForSave,
  toUtc,
  parts,
  addDays,
  toM,
  toH,
  calendarDayDiff,
  formatDayOffsetBadge,
  getDowInTz,
  getCurrentWeekBounds,
  isInCurrentWeek,
  isActiveAppointmentStatus,
  isFutureActive,
  visibleApptsList,
  hasOverlap,
  getFreeSlotsFor,
  buildSeriesOccurrencesFor,
  canStudentModifyAppointment,
  evaluateCancellationPlan,
  getCleanWhatsAppNumber,
  buildWhatsAppReminderTextFor,
  buildWhatsAppReminderUrlFor,
  buildGoogleCalendarUrlFor,
  buildIcsContent,
  filterStudentsList,
  computeAdminSummary,
  buildDailyAgendaSummaryText,
  hasWeeklyBlockOverlap,
  cloneRules,
  purgePastBlockedDates,
  evaluateAppointmentAgainstRules,
  findAffectedAppointmentsForRulesChange,
  normalizeDni,
  isValidDni,
  isValidEmail,
  fullName,
  escHtml,
  meta
} from '../src/domain.js';
import { makeTestRules, TEST_COUNTRIES } from './helpers/test-fixtures.js';
import { createMockFirebaseEngine, loadFirebaseModule } from './helpers/runtime-harness.js';

test('Detalles DST: transiciones de otoño/primavera en Madrid, Nueva York y Sídney y años bisiestos', () => {
  // Europa otoño: 2026-10-25 03:00 CEST -> 02:00 CET
  const preFallMadrid = parts(toUtc('2026-10-24', '18:00', ARG_TZ), 'Europe/Madrid');
  const postFallMadrid = parts(toUtc('2026-10-26', '18:00', ARG_TZ), 'Europe/Madrid');
  assert.equal(preFallMadrid.time, '23:00'); // UTC+2
  assert.equal(postFallMadrid.time, '22:00'); // UTC+1

  // Estados Unidos (Nueva York): primavera 2026-03-08 (EST UTC-5 -> EDT UTC-4)
  const preSpringNY = parts(toUtc('2026-03-07', '15:00', ARG_TZ), 'America/New_York');
  const postSpringNY = parts(toUtc('2026-03-09', '15:00', ARG_TZ), 'America/New_York');
  assert.equal(preSpringNY.time, '13:00');
  assert.equal(postSpringNY.time, '14:00');

  // Hemisferio sur (Sídney): termina DST el 2026-04-05 (AEDT UTC+11 -> AEST UTC+10)
  const preSyd = parts(toUtc('2026-04-04', '10:00', ARG_TZ), 'Australia/Sydney');
  const postSyd = parts(toUtc('2026-04-06', '10:00', ARG_TZ), 'Australia/Sydney');
  assert.equal(preSyd.date, '2026-04-05');
  assert.equal(preSyd.time, '00:00'); // +14h
  assert.equal(postSyd.date, '2026-04-06');
  assert.equal(postSyd.time, '23:00'); // +13h

  // Años bisiestos vs no bisiestos
  assert.equal(addDays('2028-02-28', 1, ARG_TZ), '2028-02-29');
  assert.equal(addDays('2028-02-29', 1, ARG_TZ), '2028-03-01');
  assert.equal(addDays('2028-03-01', -1, ARG_TZ), '2028-02-29');
  assert.equal(addDays('2026-02-28', 1, ARG_TZ), '2026-03-01');
});

test('Detalles de límites semanales: domingo, cambio de año y bordes exactos [startMs, endMs)', () => {
  // Domingo 2026-12-27 -> la semana debe empezar el lunes 2026-12-21 y terminar el domingo 2026-12-27
  const sunNow = toUtc('2026-12-27', '23:59', ARG_TZ);
  const sunBounds = getCurrentWeekBounds(ARG_TZ, sunNow);
  assert.equal(sunBounds.startDate, '2026-12-21');
  assert.equal(sunBounds.endDate, '2026-12-27');

  // Semana que cruza año nuevo: jueves 2026-12-31 -> Lun 2026-12-28 a Dom 2027-01-03
  const nyeNow = toUtc('2026-12-31', '15:00', ARG_TZ);
  const nyeBounds = getCurrentWeekBounds(ARG_TZ, nyeNow);
  assert.equal(nyeBounds.startDate, '2026-12-28');
  assert.equal(nyeBounds.endDate, '2027-01-03');
  assert.equal(isInCurrentWeek(toUtc('2026-12-28', '00:00', ARG_TZ).toISOString(), ARG_TZ, nyeNow), true);
  assert.equal(isInCurrentWeek(toUtc('2027-01-04', '00:00', ARG_TZ).toISOString(), ARG_TZ, nyeNow), false);
  assert.equal(getDowInTz('2026-12-27', ARG_TZ), 0);
  assert.equal(getDowInTz('2026-12-28', ARG_TZ), 1);
});

test('Detalles de generación de slots: duration<=0, buffer=0, bloques malformados, límites exactos minMs/maxMs', () => {
  const now = toUtc('2026-07-06', '08:00', ARG_TZ); // Lunes

  // duration <= 0 o step <= 0 nunca debe entrar en bucle infinito
  const zeroDur = makeTestRules();
  zeroDur.duration = 0;
  assert.deepEqual(getFreeSlotsFor({ rules: zeroDur, busySlots: [], targetTz: ARG_TZ, now }), []);

  const negStep = makeTestRules();
  negStep.duration = 30;
  negStep.buffer = -30;
  assert.deepEqual(getFreeSlotsFor({ rules: negStep, busySlots: [], targetTz: ARG_TZ, now }), []);

  // buffer = 0: sesiones pegadas [09:00-09:50) y [09:50-10:40) no colisionan
  const backToBack = makeTestRules();
  backToBack.duration = 50;
  backToBack.buffer = 0;
  backToBack.minHours = 0;
  backToBack.maxDays = 1;
  backToBack.weekly[1] = {
    on: true,
    blocks: [
      { start: '09:00', end: '11:30' },
      { start: '12:00', end: '12:40' }, // menor a duration (50) -> 0 slots
      { start: '15:00', end: '14:00' }, // invertido -> ignorado
      { start: null, end: '16:00' } // malformado -> ignorado
    ]
  };
  const busyAdjacent = [
    {
      id: 'b1',
      status: 'Confirmado',
      start: toUtc('2026-07-06', '09:50', ARG_TZ).toISOString(),
      end: toUtc('2026-07-06', '10:40', ARG_TZ).toISOString()
    }
  ];
  const slots = getFreeSlotsFor({
    rules: backToBack,
    busySlots: busyAdjacent,
    targetTz: ARG_TZ,
    checkMinHours: false,
    now
  }).filter((s) => s.argDate === '2026-07-06');

  // 09:00-09:50 libre, 09:50-10:40 ocupado, 10:40-11:30 libre
  assert.deepEqual(slots.map((s) => s.argTime), ['09:00', '10:40']);

  // Borde exacto minMs: con minHours=2 desde 08:00 -> minMs=10:00 (10:00 incluido, 09:00 excluido)
  const exactMin = makeTestRules();
  exactMin.minHours = 2;
  exactMin.maxDays = 1;
  exactMin.weekly[1] = { on: true, blocks: [{ start: '09:00', end: '12:00' }] };
  const exactSlots = getFreeSlotsFor({
    rules: exactMin,
    busySlots: [],
    targetTz: ARG_TZ,
    checkMinHours: true,
    now
  }).filter((s) => s.argDate === '2026-07-06');
  assert.deepEqual(exactSlots.map((s) => s.argTime), ['10:00', '11:00']);

  // checkMinHours=false acota el aviso a 30 min incluso si minHours=24
  exactMin.minHours = 24;
  const adminSlots = getFreeSlotsFor({
    rules: exactMin,
    busySlots: [],
    targetTz: ARG_TZ,
    checkMinHours: false,
    now
  }).filter((s) => s.argDate === '2026-07-06');
  assert.deepEqual(adminSlots.map((s) => s.argTime), ['09:00', '10:00', '11:00']);
});

test('Detalles de medianoche: sesión que termina a 24:00 cumple, pero sesión que desborda a 00:20 no cumple', () => {
  const rules = makeTestRules();
  rules.weekly[4] = { on: true, blocks: [{ start: '18:00', end: '24:00' }] }; // Jueves

  // 23:10 a 00:00 (+50m) -> endMin = 1440 -> cumple
  const exactMidnight = {
    id: 'ok_24',
    start: toUtc('2026-07-09', '23:10', ARG_TZ).toISOString(),
    end: toUtc('2026-07-10', '00:00', ARG_TZ).toISOString(),
    tz: ARG_TZ,
    status: 'Confirmado'
  };
  const rOk = evaluateAppointmentAgainstRules(exactMidnight, rules);
  assert.equal(rOk.compliant, true);
  assert.equal(rOk.argEnd, '24:00');

  // 23:30 a 00:20 (+50m) -> cruza medianoche -> endMin = 1460 -> fuera de horario
  const pastMidnight = {
    id: 'overflow_0020',
    start: toUtc('2026-07-09', '23:30', ARG_TZ).toISOString(),
    end: toUtc('2026-07-10', '00:20', ARG_TZ).toISOString(),
    tz: ARG_TZ,
    status: 'Confirmado'
  };
  const rOver = evaluateAppointmentAgainstRules(pastMidnight, rules);
  assert.equal(rOver.compliant, false);
  assert.equal(rOver.reason, 'outside_hours');
});

test('Detalles de prioridad de conflictos e inmutabilidad en findAffectedAppointmentsForRulesChange', () => {
  const baseRules = makeTestRules();
  const nextRules = cloneRules(baseRules);
  nextRules.blocked = ['2026-07-06']; // Lunes bloqueado
  nextRules.weekly[1] = { on: false, blocks: [] }; // Y además desactivado y sin bloques

  const now = toUtc('2026-07-06', '08:00', ARG_TZ);
  const appt = {
    id: 'a1',
    studentId: 'missing_stu',
    start: toUtc('2026-07-06', '10:00', ARG_TZ).toISOString(),
    end: toUtc('2026-07-06', '10:50', ARG_TZ).toISOString(),
    tz: 'Europe/Madrid',
    status: 'Confirmado',
    modality: 'suelta'
  };

  const baseSnapshot = JSON.stringify(baseRules);
  const apptSnapshot = JSON.stringify(appt);

  // Prioridad de motivo: blocked_day gana sobre day_disabled y outside_hours
  const res = findAffectedAppointmentsForRulesChange({
    currentRules: baseRules,
    nextRules,
    appts: [appt],
    students: [],
    now
  });
  assert.equal(res.count, 1);
  assert.equal(res.affected[0].reason, 'blocked_day');
  assert.equal(res.affected[0].studentName, 'Consultante');
  assert.equal(res.affected[0].countryShort, 'España');

  // Inmutabilidad garantizada
  assert.equal(JSON.stringify(baseRules), baseSnapshot);
  assert.equal(JSON.stringify(appt), apptSnapshot);

  // cloneRules desacopla profundamente bloques y blocked
  const cloned = cloneRules(baseRules);
  cloned.blocked.push('2026-09-01');
  cloned.weekly[1].blocks[0].start = '08:00';
  assert.equal(baseRules.blocked.length, 0);
  assert.equal(baseRules.weekly[1].blocks[0].start, '09:00');
});

test('Detalles de validación, formato, escapes, ICS, WhatsApp y cancelaciones límite', () => {
  // DNI y límites de longitud
  assert.equal(normalizeDni('000000'), '');
  assert.equal(isValidDni('000000'), false);
  assert.equal(isValidDni('123456'), true);
  assert.equal(isValidDni('123456789012345'), true);
  assert.equal(isValidDni('1234567890123456'), false);
  assert.equal(isValidDni('34-567.890 '), true);

  // Email y nombres
  assert.equal(isValidEmail(''), false);
  assert.equal(isValidEmail('con espacio@mail.com'), false);
  assert.equal(isValidEmail('  ana.perez+1@dominio.co  '), true);
  assert.equal(fullName(null), 'Consultante');
  assert.equal(fullName({ firstName: '   ', lastName: '' }), 'Consultante');
  assert.equal(fullName({ firstName: 'Flavia' }), 'Flavia');

  // Escape HTML con nulos y números
  assert.equal(escHtml(null), '');
  assert.equal(escHtml(undefined), '');
  assert.equal(escHtml(0), '0');

  // Helpers de calendario / hora / WhatsApp con entradas vacías
  assert.equal(toM('00:00'), 0);
  assert.equal(toM('24:00'), 1440);
  assert.equal(toH(0), '00:00');
  assert.equal(toH(545), '09:05');
  assert.equal(calendarDayDiff('', '2026-07-08'), 0);
  assert.equal(formatDayOffsetBadge(2), '+2d');
  assert.equal(formatDayOffsetBadge(-2), '-2d');
  assert.equal(meta('').short, '');

  assert.equal(getCleanWhatsAppNumber(null), '');
  assert.equal(getCleanWhatsAppNumber({ whatsappNumber: '---' }), '');
  assert.equal(getCleanWhatsAppNumber({ whatsappNumber: '+54 9 11 5555-4444' }), '5491155554444');
  assert.equal(buildWhatsAppReminderUrlFor({ appt: null }), '#');
  assert.equal(buildWhatsAppReminderUrlFor({ appt: { start: '2026-07-15T18:00:00.000Z', tz: ARG_TZ }, rules: emptyRules() }), '#');
  assert.equal(buildGoogleCalendarUrlFor({ appt: null }), '#');
  assert.equal(buildIcsContent({ appt: null }), '');

  // ICS con backslashes, saltos de línea CRLF/LF y sin student
  const start = toUtc('2026-07-15', '15:00', ARG_TZ).toISOString();
  const end = toUtc('2026-07-15', '15:50', ARG_TZ).toISOString();
  const ics = buildIcsContent({
    appt: { id: 'x1', start, end, tz: ARG_TZ, modality: 'suelta', note: 'Ruta C:\\test\r\nLínea 2; fin, ok' },
    student: null,
    now: new Date('2026-07-01T00:00:00Z')
  });
  assert.match(ics, /Ruta C:\\\\test\\nLínea 2\\; fin\\, ok/);
  assert.doesNotMatch(ics, /Consultante:/);

  // Cancelación límite: targetAppt nulo, serie sobre suelta, otros alumnos y estado Asistió
  assert.deepEqual(evaluateCancellationPlan({ appts: [], targetAppt: null }), {
    affected: [],
    remainingFutureCount: 0,
    nextProcessStatus: null
  });

  const nowMs = toUtc('2026-07-06', '08:00', ARG_TZ).getTime();
  const target = {
    id: 'suelta_1',
    studentId: 'stu_a',
    modality: 'suelta',
    seriesId: null,
    status: 'Confirmado',
    start: toUtc('2026-07-08', '10:00', ARG_TZ).toISOString(),
    end: toUtc('2026-07-08', '10:50', ARG_TZ).toISOString()
  };
  const otherStudentFuture = {
    id: 'other_1',
    studentId: 'stu_b',
    status: 'Confirmado',
    start: toUtc('2026-07-09', '10:00', ARG_TZ).toISOString(),
    end: toUtc('2026-07-09', '10:50', ARG_TZ).toISOString()
  };
  const attendedSameStudent = {
    id: 'att_1',
    studentId: 'stu_a',
    status: 'Asistió',
    start: toUtc('2026-07-10', '10:00', ARG_TZ).toISOString(),
    end: toUtc('2026-07-10', '10:50', ARG_TZ).toISOString()
  };
  const plan = evaluateCancellationPlan({
    appts: [target, otherStudentFuture, attendedSameStudent],
    targetAppt: target,
    scope: 'series',
    isLast: true,
    nowMs
  });
  assert.deepEqual(plan.affected.map((x) => x.id), ['suelta_1']);
  assert.equal(plan.remainingFutureCount, 0);
  assert.equal(plan.nextProcessStatus, 'Alta');
  assert.equal(isActiveAppointmentStatus('Asistió'), false);
  assert.equal(isActiveAppointmentStatus('Cancelado'), false);
  assert.equal(isActiveAppointmentStatus('Confirmado'), true);
  assert.equal(isFutureActive(null, nowMs), false);
});

test('Detalles de resumen admin, filtros vacíos y agenda sin sesiones', () => {
  const now = toUtc('2026-07-08', '11:00', ARG_TZ);
  const emptySummary = computeAdminSummary({ students: [], appts: [], now });
  assert.equal(emptySummary.todayCount, 0);
  assert.equal(emptySummary.weekCount, 0);
  assert.equal(emptySummary.nextAppt, null);
  assert.equal(emptySummary.nextStudent, null);

  // Sesión en curso (comenzó 10:30, termina 11:20 > 11:00) cuenta como próxima activa
  const inProgress = {
    id: 'live_1',
    studentId: 's1',
    status: 'Confirmado',
    start: toUtc('2026-07-08', '10:30', ARG_TZ).toISOString(),
    end: toUtc('2026-07-08', '11:20', ARG_TZ).toISOString()
  };
  const summaryLive = computeAdminSummary({
    students: [{ id: 's1', firstName: 'Ana', lastName: 'López', processStatus: 'Activo', residenceTz: ARG_TZ }],
    appts: [inProgress],
    now
  });
  assert.equal(summaryLive.nextAppt?.id, 'live_1');

  const emptyDay = buildDailyAgendaSummaryText({ dateStr: '2026-07-08', appts: [], students: [] });
  assert.match(emptyDay, /Sin sesiones agendadas\./);

  // Filtro por nota privada y por estado
  const list = [
    { id: '1', firstName: 'A', lastName: 'B', dni: '111111', email: 'a@b.com', residenceTz: ARG_TZ, processStatus: 'Activo', notes: 'Prefiere horario matutino' }
  ];
  assert.equal(filterStudentsList(list, { query: 'matutino', status: 'Activo' }).length, 1);
  assert.equal(filterStudentsList(list, { query: 'matutino', status: 'Alta' }).length, 0);
});

test('Detalles de firebase.js: sanitizeRulesForFirestore y formatFirebaseError cubren límites y códigos', async () => {
  const engine = createMockFirebaseEngine();
  const { mod: fb, cleanup } = await loadFirebaseModule({ engine });
  try {
    // Todos los códigos de error conocidos y fallback
    assert.match(fb.formatFirebaseError({ code: 'DNI_NOT_FOUND' }), /DNI/);
    assert.match(fb.formatFirebaseError({ code: 'DNI_EXISTS' }), /ya está registrado/i);
    assert.match(fb.formatFirebaseError({ code: 'auth/email-already-in-use' }), /correo/i);
    assert.match(fb.formatFirebaseError({ code: 'auth/invalid-email' }), /válido/i);
    assert.match(fb.formatFirebaseError({ code: 'auth/weak-password' }), /6 caracteres/i);
    assert.match(fb.formatFirebaseError({ code: 'auth/invalid-credential' }), /incorrectos/i);
    assert.match(fb.formatFirebaseError({ code: 'auth/too-many-requests' }), /Demasiados intentos/i);
    assert.match(fb.formatFirebaseError({ code: 'auth/network-request-failed' }), /Sin conexión/i);
    assert.match(fb.formatFirebaseError({ code: 'permission-denied' }), /permisos/i);
    assert.equal(fb.formatFirebaseError({ code: 'unknown/xyz' }, 'Fallback limpio'), 'Fallback limpio');
    assert.equal(fb.isSyntheticDniEmail('dni.12345678@alumnos.licflavia.app'), true);
    assert.equal(fb.isSyntheticDniEmail('real@mail.com'), false);

    // sanitizeRulesForFirestore filtra bloques inválidos, ordena, recorta a MAX_WEEKLY_BLOCKS y limpia blocked/whatsapp
    const messyRules = makeTestRules();
    messyRules.duration = 49.7;
    messyRules.whatsappNumber = '+54 (9) 11-2233-4455';
    messyRules.weekly[1] = {
      on: true,
      blocks: [
        { start: '20:00', end: '21:00' },
        { start: '09:00', end: '09:00' }, // inválido: start == end
        { start: '25:00', end: '26:00' }, // inválido: regex
        { start: '19:00', end: '24:00' }, // válido: 24:00 permitido en end
        { start: '08:00', end: '09:00' },
        { start: '10:00', end: '11:00' },
        { start: '11:00', end: '12:00' },
        { start: '12:00', end: '13:00' },
        { start: '13:00', end: '14:00' },
        { start: '14:00', end: '15:00' },
        { start: '15:00', end: '16:00' },
        { start: '16:00', end: '17:00' }
      ]
    };
    messyRules.blocked = ['2020-01-01', 'bad', '2099-05-01', '2099-05-01'];

    const sanitized = fb.__fbTest.sanitizeRulesForFirestore(messyRules);
    assert.equal(sanitized.duration, 50);
    assert.equal(sanitized.whatsappNumber, '5491122334455');
    assert.equal(sanitized.weekly['1'].blocks.length, MAX_WEEKLY_BLOCKS);
    assert.equal(sanitized.weekly['1'].blocks[0].start, '08:00');
    assert.deepEqual(sanitized.blocked, ['2099-05-01']);
    assert.equal(Object.keys(sanitized.weekly).length, 7);

    // También acota a MAX_BLOCKED_DATES
    const manyBlocked = Array.from({ length: 80 }, (_, i) => {
      const m = String(1 + Math.floor(i / 28)).padStart(2, '0');
      const d = String(1 + (i % 28)).padStart(2, '0');
      return `2099-${m}-${d}`;
    });
    const sanitizedCap = fb.__fbTest.sanitizeRulesForFirestore({ ...makeTestRules(), blocked: manyBlocked });
    assert.equal(sanitizedCap.blocked.length, MAX_BLOCKED_DATES);

    // sanitizeRulesForFirestore deduplica países por nombre normalizado y zona horaria
    const sanitizedCountries = fb.__fbTest.sanitizeRulesForFirestore({
      ...makeTestRules(),
      countries: [
        { name: 'Argentina', tz: ARG_TZ },
        { name: 'argentina', tz: 'America/Cordoba' }, // duplicado por nombre
        { name: 'España', tz: 'Europe/Madrid' },
        { name: 'ESPANA', tz: 'Atlantic/Canary' }, // duplicado sin tilde
        { name: 'Andorra', tz: 'Europe/Madrid' }, // duplicado por tz
        { name: 'Italia', tz: 'Europe/Rome' },
        { name: 'Invalido', tz: 'Fake/Zone' } // tz inválida
      ]
    });
    assert.deepEqual(sanitizedCountries.countries, [
      { name: 'Argentina', tz: ARG_TZ },
      { name: 'España', tz: 'Europe/Madrid' },
      { name: 'Italia', tz: 'Europe/Rome' }
    ]);

    // sanitizeRulesForFirestore omite immediateWindows si está vacío/expirado y fusiona ventanas futuras válidas
    assert.equal('immediateWindows' in sanitized, false);
    const sanitizedImmediate = fb.__fbTest.sanitizeRulesForFirestore({
      ...makeTestRules(),
      immediateWindows: [
        { start: '2020-01-01T10:00:00.000Z', end: '2020-01-01T12:00:00.000Z' },
        { start: '2099-05-01T15:00:00.000Z', end: '2099-05-01T17:00:00.000Z' },
        { start: '2099-05-01T16:30:00.000Z', end: '2099-05-01T19:00:00.000Z' }
      ]
    });
    assert.deepEqual(sanitizedImmediate.immediateWindows, [
      { start: '2099-05-01T15:00:00.000Z', end: '2099-05-01T19:00:00.000Z' }
    ]);
  } finally {
    cleanup();
  }
});

test('Países: sin datos preestablecidos, catálogo válido y sin duplicados', () => {
  // normalizeCountriesList vacío NO inyecta países preestablecidos ni Argentina
  assert.deepEqual(normalizeCountriesList([]), []);
  assert.deepEqual(normalizeCountriesList(null), []);
  assert.deepEqual(emptyRules().countries, []);
  assert.equal(validateRulesForSave(emptyRules()).ok, false);

  // Todo el catálogo maestro tiene nombres únicos y zonas IANA válidas
  const catNames = new Set();
  const catTzs = new Set();
  for (const c of COUNTRY_CATALOG) {
    assert.ok(!c.name.includes(' - '), `No debe incluir ciudad: ${c.name}`);
    assert.ok(isValidIanaTz(c.tz), `TZ inválida en catálogo: ${c.name} -> ${c.tz}`);
    const nk = normalizeCountryKey(c.name);
    assert.ok(!catNames.has(nk), `País duplicado en catálogo: ${c.name}`);
    assert.ok(!catTzs.has(c.tz.toLowerCase()), `TZ duplicada en catálogo: ${c.tz}`);
    catNames.add(nk);
    catTzs.add(c.tz.toLowerCase());
  }

  // Alta y baja con prevención de duplicados
  const added = addCountryToList(TEST_COUNTRIES, { name: 'Italia', tz: 'Europe/Rome' });
  assert.equal(added.ok, true);
  assert.equal(meta('Europe/Rome', added.countries).short, 'Italia');

  const dupName = addCountryToList(added.countries, { name: '  espana ', tz: 'Atlantic/Canary' });
  assert.equal(dupName.ok, false);
  assert.equal(dupName.duplicate?.reason, 'name');

  const dupTz = addCountryToList(added.countries, { name: 'San Marino', tz: 'Europe/Rome' });
  assert.equal(dupTz.ok, false);
  assert.equal(dupTz.duplicate?.reason, 'tz');

  // Cualquier país puede quitarse de la lista sin forzar Argentina
  const removedArg = removeCountryFromList(added.countries, ARG_TZ);
  assert.equal(removedArg.ok, true);
  assert.ok(!removedArg.countries.some((c) => c.tz === ARG_TZ));
  const removed = removeCountryFromList(added.countries, 'Europe/Rome');
  assert.equal(removed.ok, true);
  assert.ok(!removed.countries.some((c) => c.tz === 'Europe/Rome'));

  // normalizeCountriesList conserva solo los países provistos sin inyectar Argentina
  const onlySpain = normalizeCountriesList([{ name: 'España', tz: 'Europe/Madrid' }]);
  assert.deepEqual(onlySpain, [{ name: 'España', short: 'España', tz: 'Europe/Madrid' }]);
  assert.ok(onlySpain.length <= MAX_COUNTRIES);

  // Catálogo mundial completo y búsqueda sin acentos ni distinción de mayúsculas
  assert.ok(COUNTRY_CATALOG.length >= 195, `El catálogo debe incluir todos los países del mundo (tiene ${COUNTRY_CATALOG.length})`);
  const all = getAllCountriesCatalog([{ name: 'Argentina', tz: ARG_TZ }]);
  assert.equal(all.length, COUNTRY_CATALOG.length);
  assert.ok(all.some((c) => c.name === 'Marruecos' && c.tz === 'Africa/Casablanca'));
  assert.ok(all.some((c) => c.name === 'Egipto' && c.tz === 'Africa/Cairo'));
  assert.ok(all.some((c) => c.name === 'Ucrania' && c.tz === 'Europe/Kyiv'));

  // Búsqueda prioriza coincidencias al inicio e ignora tildes
  const espanaMatches = filterCountriesCatalog('espana', all);
  assert.equal(espanaMatches[0]?.name, 'España');
  const peruMatches = filterCountriesCatalog('PERU', all);
  assert.equal(peruMatches[0]?.name, 'Perú');
  const arMatches = filterCountriesCatalog('ar', all);
  assert.ok(arMatches.length >= 5);
  assert.ok(normalizeCountryKey(arMatches[0].name).startsWith('ar'));
  assert.deepEqual(filterCountriesCatalog('pais-inexistente-xyz', all), []);

  // Coincidencia exacta por nombre y resolución de alias/subzonas IANA
  assert.equal(findCountryInCatalogByName('  japon ', all)?.tz, 'Asia/Tokyo');
  assert.equal(findCountryInCatalogByName('jap', all), null);
  assert.equal(resolveCountryByTz('America/Buenos_Aires', all)?.tz, ARG_TZ);
  assert.equal(resolveCountryByTz('America/Argentina/Cordoba', all)?.tz, ARG_TZ);
  assert.equal(resolveCountryByTz('America/Los_Angeles', all)?.tz, 'America/New_York');
  assert.equal(resolveCountryByTz('Europe/Kiev', all)?.tz, 'Europe/Kyiv');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { ARG_TZ, toUtc, addDays, parts, buildGoogleCalendarUrlFor, buildIcsContent } from '../src/domain.js';
import { makeTestRules } from './helpers/test-fixtures.js';
import {
  createMockFirebaseEngine,
  loadFirebaseModule,
  loadAppModule,
  createDeferred
} from './helpers/runtime-harness.js';

function futureIso(daysAhead, hour = '10:00', durationMin = 50) {
  const todayArg = parts(new Date(), ARG_TZ).date;
  const dateStr = addDays(todayArg, daysAhead, ARG_TZ);
  const s = toUtc(dateStr, hour, ARG_TZ);
  const e = new Date(s.getTime() + durationMin * 60000);
  return { dateStr, start: s.toISOString(), end: e.toISOString() };
}

test('Calendario: días disponibles limpios sin punto, punto solo en días con turno propio y leyenda actualizada', async () => {
  // Jueves 20:00 Arg -> Viernes 00:00/01:00 España (valida también cruce de medianoche multi-TZ en calendario)
  const todayArg = parts(new Date(), ARG_TZ).date;
  let thuDate = null;
  for (let i = 3; i <= 12; i++) {
    const d = addDays(todayArg, i, ARG_TZ);
    if (new Date(toUtc(d, '12:00', ARG_TZ).getTime() - 3 * 3600000).getUTCDay() === 4) {
      thuDate = d;
      break;
    }
  }
  assert.ok(thuDate, 'Debe encontrar un jueves futuro');
  const bookedStart = toUtc(thuDate, '20:00', ARG_TZ).toISOString();
  const bookedEnd = new Date(new Date(bookedStart).getTime() + 50 * 60000).toISOString();
  const bookedDateInMadrid = parts(bookedStart, 'Europe/Madrid').date;
  assert.notEqual(bookedDateInMadrid, thuDate, 'El turno 20:00 Arg debe cruzar al día siguiente en España');

  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules() },
      students: {
        stu_es: {
          uid: 'stu_es',
          dni: '36111222',
          firstName: 'Sofía',
          lastName: 'Martín',
          email: 'sofia@mail.com',
          birthDate: '1991-03-15',
          residenceTz: 'Europe/Madrid',
          processStatus: 'Activo'
        }
      },
      appointments: {
        my_appt_1: {
          studentId: 'stu_es',
          start: bookedStart,
          end: bookedEnd,
          tz: 'Europe/Madrid',
          status: 'Confirmado',
          modality: 'suelta',
          recurrence: null,
          seriesId: null,
          isLastSession: false,
          note: ''
        },
        my_cancelled: {
          studentId: 'stu_es',
          start: futureIso(5, '11:00').start,
          end: futureIso(5, '11:00').end,
          tz: 'Europe/Madrid',
          status: 'Cancelado',
          modality: 'suelta',
          recurrence: null,
          seriesId: null,
          isLastSession: false,
          note: ''
        }
      },
      bookedSlots: {
        my_appt_1: { start: bookedStart, end: bookedEnd, status: 'Confirmado', ownerUid: 'stu_es' }
      }
    }
  });

  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks(8);
    await h.app.hydrateSessionForUser({ uid: 'stu_es', email: 'dni.36111222@alumnos.licflavia.app' });
    await h.flushMicrotasks(8);

    // Abrir calendario mensual en el mes del turno propio
    h.app.toggleShowAllDates();
    h.app.state.calendarMonth = bookedDateInMadrid.slice(0, 7);
    h.app.render({ silent: true });

    const html = h.appEl.innerHTML;

    // Exactamente 1 punto en todo el mes: únicamente en el día del turno propio (en zona España)
    const dotMatches = html.match(/data-my-appt-dot="true"/g) || [];
    assert.equal(dotMatches.length, 1, 'Debe haber punto únicamente en el día con turno propio del usuario');

    // Verificar que el día con turno propio tiene data-has-my-appt y punto
    const bookedCellRe = new RegExp(`data-calendar-date="${bookedDateInMadrid}"[^>]*data-has-my-appt="true"[\\s\\S]*?data-my-appt-dot="true"`);
    assert.match(html, bookedCellRe);

    // Los demás días disponibles del mes NO deben tener punto
    const availButtons = [...html.matchAll(/<button[^>]*data-calendar-date="(\d{4}-\d{2}-\d{2})"[^>]*data-available="true"[\s\S]*?<\/button>/g)];
    assert.ok(availButtons.length >= 2, 'Debe haber varios días disponibles en el calendario');
    for (const m of availButtons) {
      const dateStr = m[1];
      const cellHtml = m[0];
      if (dateStr === bookedDateInMadrid) {
        assert.match(cellHtml, /data-my-appt-dot="true"/);
      } else {
        assert.doesNotMatch(cellHtml, /data-my-appt-dot="true"/, `El día disponible ${dateStr} no debe mostrar punto si el usuario no tiene turno ese día`);
      }
    }

    // Leyenda inferior actualizada: Disponible (cuadro limpio sin punto), Seleccionado y Tu turno (con punto)
    const legendMatch = html.match(/data-calendar-legend="true"[\s\S]*?<\/div>\s*<\/div>/);
    assert.ok(legendMatch, 'Debe renderizar la leyenda inferior del calendario');
    const legendHtml = legendMatch[0];
    assert.match(legendHtml, /rounded-\[4px\] bg-white[^>]*><\/span>Disponible/);
    assert.match(legendHtml, /rounded-\[4px\] bg-\[#6D3B9E\][^>]*><\/span>Seleccionado/);
    assert.match(legendHtml, /rounded-full bg-\[#D46250\][^>]*><\/span>Tu turno/);
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('Branding limpio en Google Calendar e ICS: sin psicología ni Lic. Flavia', () => {
  const f = futureIso(4, '14:00');
  const student = { id: 's1', firstName: 'Ana', lastName: 'López', residenceTz: 'Europe/Madrid' };
  const appt = { id: 't_brand', studentId: 's1', start: f.start, end: f.end, tz: 'Europe/Madrid', modality: 'suelta', note: '' };

  const calUrl = buildGoogleCalendarUrlFor({ appt });
  const calParams = new URL(calUrl).searchParams;
  const calText = `${calParams.get('text') || ''} ${calParams.get('details') || ''}`;
  assert.doesNotMatch(calText, /Lic\.\s*Flavia|psicolog/i);
  assert.match(calText, /Flavia Intorre/);

  const ics = buildIcsContent({ appt, student });
  assert.doesNotMatch(ics, /Lic\.\s*Flavia|psicolog|@licflavia\.online/i);
  assert.match(ics, /Flavia Intorre/);
  assert.match(ics, /@consejeriafamiliar\.online/);
});

test('Guardia de BUILD_ID: recarga segura preserva auth y viewTz, difiere durante hold activo y evita bucles', async () => {
  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules() },
      students: {
        stu_1: {
          uid: 'stu_1',
          dni: '33111222',
          firstName: 'Lucía',
          lastName: 'Gómez',
          email: 'lucia@mail.com',
          birthDate: '1990-01-01',
          residenceTz: 'Europe/Madrid',
          processStatus: 'Activo'
        }
      }
    }
  });

  let remoteBuildId = 'build-v1';
  const fetchCalls = [];
  const fetchMock = async (url, init) => {
    fetchCalls.push({ url, init });
    return {
      ok: true,
      async text() {
        return JSON.stringify({ buildId: remoteBuildId });
      }
    };
  };

  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({
    backend: fb,
    manualRaf: true,
    env: { VITE_BUILD_ID: 'build-v1' },
    initialStorage: {
      'firebase:authUser:test': JSON.stringify({ uid: 'stu_1', stsTokenManager: { accessToken: 'tok_123' } }),
      flavia_ui_v1: JSON.stringify({ viewTz: 'Europe/Madrid', studentTab: 'book', lastRole: 'student' })
    },
    fetchImpl: fetchMock
  });

  try {
    await h.flushMicrotasks(8);
    await h.app.hydrateSessionForUser({ uid: 'stu_1', email: 'dni.33111222@alumnos.licflavia.app' });
    await h.flushMicrotasks(8);

    assert.equal(h.app.BUILD_ID, 'build-v1');
    assert.equal(h.getReloadCount(), 0);
    assert.ok(fetchCalls.some((c) => c.init?.cache === 'no-store'), 'La consulta de BUILD_ID debe usar cache: no-store');

    // 1) Con hold activo (slot seleccionado): cambio de BUILD_ID NO debe cortar el hold ni recargar todavía
    const slot = h.app.getFreeSlots('Europe/Madrid')[0];
    h.app.selectBookingSlot(slot.start, slot.end);
    assert.equal(h.app.hasActiveHold(), true);

    remoteBuildId = 'build-v2';
    const deferredRes = await h.app.checkForBuildUpdate();
    assert.equal(deferredRes.action, 'deferred', 'Debe diferir la recarga mientras hay un hold activo');
    assert.equal(h.getReloadCount(), 0, 'No debe recargar durante un hold activo');
    assert.equal(h.app.state.pendingBuildUpdate, 'build-v2');
    assert.deepEqual(h.app.state.bookingSlot, { start: slot.start, end: slot.end }, 'El hold activo debe seguir intacto');

    // 2) Al liberar el hold (clearBookingSlot): debe ejecutar recarga segura preservando auth y viewTz
    h.app.clearBookingSlot();
    assert.equal(h.getReloadCount(), 1, 'Debe recargar de forma segura al terminar el hold');

    // Verificar que auth y viewTz se preservaron intactos en localStorage
    assert.ok(h.localStorage.getItem('firebase:authUser:test'), 'No debe borrar credenciales de auth al recargar');
    const savedUi = JSON.parse(h.localStorage.getItem('flavia_ui_v1'));
    assert.equal(savedUi.viewTz, 'Europe/Madrid', 'Debe preservar viewTz al recargar');
    assert.equal(h.localStorage.getItem('app_build_id_v1'), 'build-v2');

    // 3) Protección anti-bucle: si en la misma sesión sigue llegando el mismo build-v2 ya recargado, no recarga de nuevo
    const loopRes = await h.app.checkForBuildUpdate();
    assert.equal(loopRes.action, 'skipped_loop', 'Debe evitar recargas infinitas para el mismo BUILD_ID');
    assert.equal(h.getReloadCount(), 1);
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('Online-only: bloquea confirmaciones sin red y sin cola offline para turnos/holds', async () => {
  const nav = { onLine: true };
  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules() },
      students: {
        stu_1: {
          uid: 'stu_1',
          dni: '33111222',
          firstName: 'Lucía',
          lastName: 'Gómez',
          email: 'lucia@mail.com',
          birthDate: '1990-01-01',
          residenceTz: ARG_TZ,
          processStatus: 'Activo'
        }
      }
    }
  });

  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine, navigatorMock: nav });
  const h = await loadAppModule({ backend: fb, manualRaf: true, navigatorMock: nav });

  try {
    await h.flushMicrotasks(8);
    await h.app.hydrateSessionForUser({ uid: 'stu_1', email: 'dni.33111222@alumnos.licflavia.app' });
    await h.flushMicrotasks(8);

    const slot = h.app.getFreeSlots(ARG_TZ)[0];
    h.app.selectBookingSlot(slot.start, slot.end);
    h.registerEl('f-note', 'INPUT', h.appEl).value = 'Intento sin red';

    // Simular pérdida de conexión antes de confirmar
    h.setOnline(false);
    assert.equal(h.app.state.isOnline, false);
    assert.match(h.appEl.innerHTML, /id="offline-banner"/);
    assert.match(h.appEl.innerHTML, /Sin conexión para confirmar/);

    engine.resetMetrics();
    h.openedWindows.length = 0;
    h.toasts.length = 0;

    await h.app.confirmStudentBooking({ preventDefault() {} });

    // No debe encolar ni intentar escribir en Firestore ni abrir WhatsApp
    assert.equal(engine.metrics.writes.batchCommits, 0, 'No debe enviar escrituras cuando está offline');
    assert.equal(engine.metrics.reads.getDocsFromServer, 0, 'No debe consultar ni caer a caché cuando está offline');
    assert.equal(h.openedWindows.length, 0, 'No debe abrir ventana de WhatsApp si ya está offline');
    assert.equal(h.app.state.receipt, null);
    assert.equal(h.app.state.appts.length, 0);
    assert.ok(h.toasts.some((t) => /Sin conexión/i.test(t.msg)));

    // Verificar ausencia total de cola offline en localStorage/sessionStorage
    for (const [k, v] of h.localStorage._map.entries()) {
      assert.doesNotMatch(`${k}:${v}`, /queue|pendingAppt|offlineHold|Intento sin red/i, 'No debe persistir cola offline de turnos/holds');
    }

    // Incluso llamando directamente al módulo firebase offline, debe rechazar con NETWORK_OFFLINE
    await assert.rejects(() => fb.fetchActiveBusySlots(), (err) => err.code === 'NETWORK_OFFLINE');
    await assert.rejects(
      () => fb.createAppointmentsBatch([{ id: 't_off', studentId: 'stu_1', start: slot.start, end: slot.end, tz: ARG_TZ, modality: 'suelta', note: '' }], 'stu_1'),
      (err) => err.code === 'NETWORK_OFFLINE'
    );
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('Corte de red / timeout en reserva: usa idempotencyKey y re-consulta al servidor (recupera si se guardó, reconcilia si queda incierto)', async () => {
  const nav = { onLine: true };
  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules() },
      students: {
        stu_1: {
          uid: 'stu_1',
          dni: '33111222',
          firstName: 'Lucía',
          lastName: 'Gómez',
          email: 'lucia@mail.com',
          birthDate: '1990-01-01',
          residenceTz: 'Europe/Madrid',
          processStatus: 'Activo'
        }
      }
    }
  });

  // Timeout corto (35ms) para probar expiración real en test sin esperas largas
  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({
    engine,
    navigatorMock: nav,
    env: { VITE_WRITE_TIMEOUT_MS: '35', VITE_VERIFY_TIMEOUT_MS: '35' }
  });
  const h = await loadAppModule({ backend: fb, manualRaf: true, navigatorMock: nav });

  try {
    await h.flushMicrotasks(8);
    await h.app.hydrateSessionForUser({ uid: 'stu_1', email: 'dni.33111222@alumnos.licflavia.app' });
    await h.flushMicrotasks(8);

    const [slot1, slot2] = h.app.getFreeSlots('Europe/Madrid');

    // === ESCENARIO A: El commit excede el timeout PERO el servidor sí llegó a persistir el turno ===
    // La re-consulta inmediata por idempotencyKey debe recuperarlo y confirmarlo SIN duplicar.
    h.app.selectBookingSlot(slot1.start, slot1.end);
    const keyA = h.app.state.bookingIdempotencyKey;
    assert.ok(keyA, 'Debe generar idempotencyKey al seleccionar el turno');
    h.registerEl('f-note', 'INPUT', h.appEl).value = 'Corte tras commit';

    const hangGate = createDeferred();
    engine.hooks.beforeBatchCommit = async ({ ops }) => {
      // Simular que el servidor sí grabó los docs, pero la respuesta al cliente nunca llegó (timeout)
      for (const op of ops) {
        if (op.type === 'set') {
          engine.setStoredDoc(op.ref.col, op.ref.id, op.data);
        }
      }
      await hangGate.promise;
    };

    h.toasts.length = 0;
    await h.app.confirmStudentBooking({ preventDefault() {} });
    delete engine.hooks.beforeBatchCommit;
    hangGate.resolve();

    // Debe haber re-consultado al servidor y confirmado el mismo documento determinístico sin duplicar
    assert.ok(h.app.state.receipt, 'Debe recuperar el turno confirmado tras re-consulta al servidor');
    assert.equal(h.app.state.receipt.id, `t_${keyA}_stu_1`, 'El ID debe derivar determinísticamente del idempotencyKey');
    assert.equal(h.app.state.appts.length, 1);
    assert.equal(h.app.state.uncertainBooking, null);
    assert.ok(h.toasts.some((t) => /verificar con el servidor/i.test(t.msg)));

    // === ESCENARIO B: Corte total en reserva Y en re-consulta -> estado incierto (no confirma, no encola) ===
    // Al volver online, reconcilia automáticamente consultando el servidor y permite reintentar con la MISMA idempotencyKey
    h.app.clearReceipt();
    h.app.selectBookingSlot(slot2.start, slot2.end);
    const keyB = h.app.state.bookingIdempotencyKey;
    assert.ok(keyB && keyB !== keyA);
    h.registerEl('f-note', 'INPUT', h.appEl).value = 'Corte total';

    engine.hooks.beforeBatchCommit = async () => {
      const err = new Error('unavailable');
      err.code = 'unavailable';
      throw err;
    };
    engine.hooks.beforeGetDocFromServer = async () => {
      const err = new Error('unavailable');
      err.code = 'unavailable';
      throw err;
    };

    h.toasts.length = 0;
    await h.app.confirmStudentBooking({ preventDefault() {} });

    // No confirmó, no duplicó, quedó marcado como estado incierto en memoria (sin cola offline en storage)
    assert.equal(h.app.state.receipt, null);
    assert.equal(h.app.state.appts.length, 1, 'No debe agregar el turno incierto a state.appts');
    assert.ok(h.app.state.uncertainBooking, 'Debe registrar estado incierto para re-consulta posterior');
    assert.equal(h.app.state.uncertainBooking.idempotencyKey, keyB);
    assert.equal(h.app.state.bookingIdempotencyKey, keyB, 'Debe conservar el mismo idempotencyKey para reintento seguro');
    assert.match(h.appEl.innerHTML, /id="uncertain-booking-banner"/);

    // Recuperar red: disparar evento online -> reconcilia automáticamente contra el servidor (constata que NO se guardó)
    delete engine.hooks.beforeBatchCommit;
    delete engine.hooks.beforeGetDocFromServer;
    h.setOnline(true);
    await h.flushMicrotasks(12);

    assert.equal(h.app.state.uncertainBooking, null, 'Al reconectar debe resolver el estado incierto vía re-consulta');
    assert.equal(h.app.state.bookingIdempotencyKey, keyB, 'Al confirmar que no existía, conserva el mismo idempotencyKey para reintento manual');

    // Reintento manual ahora con red activa -> confirma con el mismo ID idempotente
    await h.app.confirmStudentBooking({ preventDefault() {} });
    assert.ok(h.app.state.receipt);
    assert.equal(h.app.state.receipt.id, `t_${keyB}_stu_1`);
    assert.equal(h.app.state.appts.length, 2);
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

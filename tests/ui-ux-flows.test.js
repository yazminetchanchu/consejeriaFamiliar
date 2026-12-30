import test from 'node:test';
import assert from 'node:assert/strict';
import { ARG_TZ, toUtc, addDays, parts } from '../src/domain.js';
import { makeTestRules } from './helpers/test-fixtures.js';
import {
  createMockFirebaseEngine,
  loadFirebaseModule,
  loadAppModule
} from './helpers/runtime-harness.js';

test('UX Portada: traspasa DNI de Ingresar a Crear usuario y alterna visibilidad de contraseña admin', async () => {
  const engine = createMockFirebaseEngine({
    initialData: { config: { rules: makeTestRules() } }
  });
  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks(8);

    // Portada limpia: sin subtítulo eliminado ni información duplicada en pies de foto o pie de acceso
    assert.doesNotMatch(h.appEl.innerHTML, /Consejería familiar y acompañamiento online/i);
    assert.doesNotMatch(h.appEl.innerHTML, /Consejería familiar online/i);
    assert.doesNotMatch(h.appEl.innerHTML, /A tu ritmo/i);
    assert.doesNotMatch(h.appEl.innerHTML, /Acceso simple solo con DNI/i);

    // Escribir DNI en Ingresar y cambiar a Crear usuario -> lo conserva en el borrador
    h.registerEl('log-dni', 'INPUT', h.appEl).value = '38444555';
    h.app.setAuthTab('register');
    assert.equal(h.app.state.authTab, 'register');
    assert.equal(h.app.state.regDraft?.dni, '38444555');
    assert.match(h.appEl.innerHTML, /value="38444555"/);

    // Acceso admin -> alternar visibilidad de contraseña
    h.app.toggleAdminLogin(true);
    assert.equal(h.app.state.showAdminPass, false);
    assert.match(h.appEl.innerHTML, /id="adm-pass"[^>]*type="password"/);

    const passInput = h.registerEl('adm-pass', 'INPUT', h.appEl);
    passInput.type = 'password';
    h.registerEl('adm-pass-toggle', 'BUTTON', h.appEl);
    h.window.toggleAdminPassVisibility();
    assert.equal(h.app.state.showAdminPass, true);
    assert.equal(passInput.type, 'text');

    h.window.toggleAdminPassVisibility();
    assert.equal(h.app.state.showAdminPass, false);
    assert.equal(passInput.type, 'password');
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('UX Alumno: sin duplicar horario Argentina ni modalidad, sin dividir mañana/tarde y mostrando todos los días', async () => {
  const nowMs = Date.now();
  const futureStart = new Date(nowMs + 48 * 3600000).toISOString();
  const futureEnd = new Date(nowMs + 48 * 3600000 + 50 * 60000).toISOString();
  const cancelledStart = new Date(nowMs + 72 * 3600000).toISOString();
  const cancelledEnd = new Date(nowMs + 72 * 3600000 + 50 * 60000).toISOString();
  const blockedDate = addDays(parts(new Date(), ARG_TZ).date, 3, ARG_TZ);

  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules({ whatsappNumber: '', blocked: [blockedDate], maxDays: 10 }) },
      students: {
        stu_1: {
          uid: 'stu_1',
          dni: '34555666',
          firstName: 'Clara',
          lastName: 'Méndez',
          email: 'clara@mail.com',
          birthDate: '1990-08-22',
          residenceTz: ARG_TZ,
          processStatus: 'Activo'
        }
      },
      appointments: {
        a_active: {
          studentId: 'stu_1',
          start: futureStart,
          end: futureEnd,
          tz: ARG_TZ,
          status: 'Confirmado',
          modality: 'fija',
          recurrence: 'semanal',
          seriesId: 'ser_1',
          isLastSession: false,
          note: 'Sesión fija semanal'
        },
        a_cancel: {
          studentId: 'stu_1',
          start: cancelledStart,
          end: cancelledEnd,
          tz: ARG_TZ,
          status: 'Cancelado',
          modality: 'suelta',
          recurrence: null,
          seriesId: null,
          isLastSession: false,
          note: ''
        }
      },
      bookedSlots: {
        a_active: { start: futureStart, end: futureEnd, status: 'Confirmado', ownerUid: 'stu_1' }
      }
    }
  });
  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks(8);
    await h.app.hydrateSessionForUser({ uid: 'stu_1', email: 'dni.34555666@alumnos.licflavia.app' });
    await h.flushMicrotasks(8);

    // En Mis turnos (zona Argentina): no duplica "Argentina: HH:MM" ni segunda línea de modalidad
    h.app.setStudentTab('my');
    const myHtml = h.appEl.innerHTML;
    assert.match(myHtml, /Próximos encuentros \(1\)/);
    assert.match(myHtml, /Confirmado/);
    assert.match(myHtml, /Cancelado/);
    assert.doesNotMatch(myHtml, /Argentina:\s*\d{2}:\d{2}\s*hs/);
    assert.doesNotMatch(myHtml, /Sesión fija semanal/);

    // En Mi perfil: fecha formateada DD/MM/YYYY y estado del proceso sin duplicar "Zona actual"
    h.app.setStudentTab('profile');
    assert.match(h.appEl.innerHTML, /22\/08\/1990/);
    assert.match(h.appEl.innerHTML, /Activo/);
    assert.doesNotMatch(h.appEl.innerHTML, /Zona actual/);

    // En Reservar: no divide en Mañana / Tarde, no duplica el nombre dentro del cuerpo y muestra TODOS los días
    h.app.setStudentTab('book');
    const bookHtml = h.appEl.innerHTML;
    assert.doesNotMatch(bookHtml, /<span>Mañana<\/span>/);
    assert.doesNotMatch(bookHtml, /Tarde \/ Noche/);
    assert.equal((bookHtml.match(/Clara Méndez/g) || []).length, 1);
    assert.match(bookHtml, new RegExp(`data-strip-date="${blockedDate}"`));

    // Al hacer clic en un día sin turnos disponibles, se queda en ese día y avisa claramente
    h.app.setSelectedDate(blockedDate);
    assert.equal(h.app.state.selectedDate, blockedDate);
    assert.match(h.appEl.innerHTML, /No hay turnos disponibles para este día/);

    // Al confirmar reserva en Argentina: no duplica "· Argentina: HH:MM" y adapta aviso sin WhatsApp
    const slot = h.app.getFreeSlots(ARG_TZ)[0];
    h.app.selectBookingSlot(slot.start, slot.end);
    assert.doesNotMatch(h.appEl.innerHTML, /· Argentina:\s*\d{2}:\d{2}/);
    assert.doesNotMatch(h.appEl.innerHTML, /se abrirá WhatsApp automáticamente/i);
    assert.match(h.appEl.innerHTML, /Google Calendar/);
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('UX Admin: sin Consultorio, sin opción de teléfono, solo búsqueda en Consultantes y alta de usuario sin cerrar sesión', async () => {
  const futureDate = addDays(parts(new Date(), ARG_TZ).date, 4, ARG_TZ);
  const futureStart = toUtc(futureDate, '11:00', ARG_TZ).toISOString();
  const futureEnd = new Date(new Date(futureStart).getTime() + 50 * 60000).toISOString();

  const engine = createMockFirebaseEngine({
    initialData: {
      config: { rules: makeTestRules() },
      admins: { adm_1: { active: true } },
      students: {
        stu_1: {
          uid: 'stu_1',
          dni: '31111222',
          firstName: 'Ana',
          lastName: 'López',
          email: 'ana@mail.com',
          birthDate: '1991-02-14',
          residenceTz: ARG_TZ,
          processStatus: 'Activo'
        }
      },
      appointments: {
        a_next: {
          studentId: 'stu_1',
          start: futureStart,
          end: futureEnd,
          tz: ARG_TZ,
          status: 'Confirmado',
          modality: 'suelta',
          recurrence: null,
          seriesId: null,
          isLastSession: false,
          note: ''
        }
      },
      bookedSlots: {
        a_next: { start: futureStart, end: futureEnd, status: 'Confirmado', ownerUid: 'stu_1' }
      }
    }
  });
  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks(8);
    await h.app.hydrateSessionForUser({ uid: 'adm_1', email: 'admin@mail.com' });
    await h.flushMicrotasks(8);

    // Encabezado admin: solo Panel de Administración (sin "Consultorio")
    assert.match(h.appEl.innerHTML, /Panel de Administración/);
    assert.doesNotMatch(h.appEl.innerHTML, />Consultorio</);

    // Mis horarios: no muestra opción de número de teléfono / WhatsApp
    h.app.setAdminTab('settings');
    assert.doesNotMatch(h.appEl.innerHTML, /wa-num-input/);
    assert.doesNotMatch(h.appEl.innerHTML, /WhatsApp para recordatorios/);

    // Consultantes: solo búsqueda (sin filtros Todos/Activos/Alta) y botón Crear usuario
    h.app.setAdminTab('patients');
    assert.doesNotMatch(h.appEl.innerHTML, /Filtrar por estado/);
    assert.match(h.appEl.innerHTML, /openAdminCreateStudent\(\)/);

    // Limpiar búsqueda
    h.app.setPatientSearch('Ana');
    assert.equal(h.app.state.patientSearch, 'Ana');
    h.window.clearPatientSearch();
    assert.equal(h.app.state.patientSearch, '');

    // Crear nuevo consultante desde administración con los mismos campos que en portada
    h.window.openAdminCreateStudent();
    assert.equal(h.app.getActiveModal().type, 'adminCreateStudent');
    assert.match(h.modalBoxEl.innerHTML, /id="adm-reg-name"/);
    assert.match(h.modalBoxEl.innerHTML, /id="adm-reg-last"/);
    assert.match(h.modalBoxEl.innerHTML, /id="adm-reg-dni"/);
    assert.match(h.modalBoxEl.innerHTML, /id="adm-reg-birth"/);
    assert.match(h.modalBoxEl.innerHTML, /id="adm-reg-email"/);
    assert.match(h.modalBoxEl.innerHTML, /id="adm-reg-tz"/);

    h.registerEl('adm-reg-name', 'INPUT', h.modalBoxEl).value = 'Mateo';
    h.registerEl('adm-reg-last', 'INPUT', h.modalBoxEl).value = 'Suárez';
    h.registerEl('adm-reg-dni', 'INPUT', h.modalBoxEl).value = '40.123.456';
    h.registerEl('adm-reg-birth', 'INPUT', h.modalBoxEl).value = '1995-03-19';
    h.registerEl('adm-reg-email', 'INPUT', h.modalBoxEl).value = 'mateo@mail.com';
    h.registerEl('adm-reg-tz', 'SELECT', h.modalBoxEl).value = 'Europe/Madrid';

    await h.window.handleAdminCreateStudent({ preventDefault() { } });
    await h.flushMicrotasks(8);

    // El admin sigue autenticado, el modal se cerró y el consultante aparece en la lista y en dniIndex
    assert.equal(h.app.state.session?.role, 'admin');
    assert.equal(h.app.getActiveModal().type, null);
    assert.ok(engine.getStoredDoc('dniIndex', '40123456')?.uid);
    assert.ok(h.app.state.students.some((s) => s.dni === '40123456' && s.firstName === 'Mateo'));

    // En Ficha del Consultante: el estado del proceso aparece una sola vez (sin duplicar badge)
    h.app.openFicha('stu_1');
    assert.equal((h.modalBoxEl.innerHTML.match(/\bActivo\b/g) || []).length, 1);
    h.window.closeModal();

    // En Agendar sesión: no duplica horario de Argentina si el consultante reside en Argentina, sí lo muestra si reside en otro país
    const freeSlot = h.app.getFreeSlots(ARG_TZ, null, false)[0];
    h.window.openAdminAgendar(freeSlot.start, freeSlot.end);
    assert.doesNotMatch(h.modalBoxEl.innerHTML, /Para <strong[^>]*>Ana López<\/strong> en Argentina/);
    const mateo = h.app.state.students.find((s) => s.dni === '40123456');
    h.window.setAdmAgField('studentId', mateo.id);
    assert.match(h.modalBoxEl.innerHTML, /Para <strong[^>]*>Mateo Suárez<\/strong> en España/);
    h.window.closeModal();

    // Salto rápido desde Próxima sesión lleva directo a Agenda en la fecha de la próxima sesión
    h.window.jumpToAdminDate(futureDate);
    assert.equal(h.app.state.adminTab, 'agenda');
    assert.equal(h.app.state.adminDay, futureDate);
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('UX Admin Horarios: editar hora de fin de franja no falla al instante al escribir dígitos intermedios y confirma al guardar', async () => {
  const engine = createMockFirebaseEngine({
    initialData: {
      config: {
        rules: makeTestRules({
          weekly: {
            0: { on: false, blocks: [] },
            1: {
              on: true,
              blocks: [
                { start: '09:00', end: '13:00' },
                { start: '15:00', end: '19:00' }
              ]
            },
            2: { on: false, blocks: [] },
            3: { on: false, blocks: [] },
            4: { on: false, blocks: [] },
            5: { on: false, blocks: [] },
            6: { on: false, blocks: [] }
          }
        })
      },
      admins: { adm_1: { active: true } }
    }
  });
  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks(8);
    await h.app.hydrateSessionForUser({ uid: 'adm_1', email: 'admin@mail.com' });
    await h.flushMicrotasks(8);

    h.app.setAdminTab('settings');
    assert.match(h.appEl.innerHTML, /id="block-start-1-1"/);
    assert.match(h.appEl.innerHTML, /id="block-end-1-1"/);
    assert.match(h.appEl.innerHTML, /oninput="onWeeklyBlockDraftChange\(1,1\)"/);
    assert.doesNotMatch(h.appEl.innerHTML, /onchange="updateWeeklyBlockTime/);

    const rowEl = h.registerEl('block-row-1-1', 'DIV', h.appEl);
    const startEl = h.registerEl('block-start-1-1', 'INPUT', rowEl);
    const endEl = h.registerEl('block-end-1-1', 'INPUT', rowEl);
    const saveEl = h.registerEl('block-save-1-1', 'BUTTON', rowEl);
    const cancelEl = h.registerEl('block-cancel-1-1', 'BUTTON', rowEl);
    const removeEl = h.registerEl('block-remove-1-1', 'BUTTON', rowEl);
    saveEl.classList.add('hidden');
    cancelEl.classList.add('hidden');
    startEl.value = '15:00';
    endEl.value = '19:00';

    const rendersBefore = h.getRenderCount();
    const toastsBefore = h.toasts.length;
    const writesBefore = engine.metrics.writes.setDoc;

    // 1) Simular primer dígito "2" al intentar escribir "21:00" en hora de fin -> el navegador emite "02:00" (< 15:00)
    endEl.value = '02:00';
    h.window.onWeeklyBlockDraftChange(1, 1);

    // No debe rechazar al instante, ni re-renderizar, ni escribir en BD; debe mostrar Guardar y Cancelar
    assert.equal(h.getRenderCount(), rendersBefore);
    assert.equal(h.toasts.length, toastsBefore);
    assert.equal(engine.metrics.writes.setDoc, writesBefore);
    assert.equal(h.app.hasDirtyWeeklyBlockDrafts(), true);
    assert.equal(saveEl.classList.contains('hidden'), false);
    assert.equal(cancelEl.classList.contains('hidden'), false);
    assert.equal(removeEl.classList.contains('hidden'), true);

    // Un render en vivo en segundo plano se difiere para no borrar la edición en curso
    h.app.scheduleLiveRender('clock');
    h.flushRaf();
    assert.equal(h.getRenderCount(), rendersBefore);
    assert.equal(h.app.isDeferredLiveRender(), true);

    // 2) Intentar guardar con un rango efectivamente inválido (15:00 a 14:00) -> avisa error y conserva el borrador
    endEl.value = '14:00';
    h.window.onWeeklyBlockDraftChange(1, 1);
    await h.window.saveWeeklyBlock(1, 1);
    assert.ok(h.toasts.some((t) => /anterior a la hora de fin/i.test(t.msg)));
    assert.equal(engine.metrics.writes.setDoc, writesBefore);
    assert.equal(h.app.hasDirtyWeeklyBlockDrafts(), true);

    // 3) Completar la edición a "21:00" y confirmar con Enter -> guarda y limpia el borrador
    endEl.value = '21:00';
    h.window.onWeeklyBlockDraftChange(1, 1);
    h.window.onWeeklyBlockKeydown({ key: 'Enter', preventDefault() { } }, 1, 1);
    await h.flushMicrotasks(10);

    assert.equal(engine.metrics.writes.setDoc, writesBefore + 1);
    assert.equal(engine.getStoredDoc('config', 'rules').weekly['1'].blocks[1].end, '21:00');
    assert.equal(h.app.hasDirtyWeeklyBlockDrafts(), false);

    // 4) Editar inicio y fin en conjunto moviendo la franja más allá de su fin anterior (15:00-21:00 -> 21:30-23:00)
    startEl.value = '21:30';
    endEl.value = '21:00';
    h.window.onWeeklyBlockDraftChange(1, 1);
    assert.equal(h.app.hasDirtyWeeklyBlockDrafts(), true);
    endEl.value = '23:00';
    h.window.onWeeklyBlockDraftChange(1, 1);
    await h.window.saveWeeklyBlock(1, 1);
    await h.flushMicrotasks(10);

    assert.deepEqual(engine.getStoredDoc('config', 'rules').weekly['1'].blocks[1], {
      start: '21:30',
      end: '23:00'
    });

    // 5) Cancelar edición con Escape restaura los valores originales y oculta Guardar/Cancelar
    endEl.value = '02:00';
    h.window.onWeeklyBlockDraftChange(1, 1);
    assert.equal(h.app.hasDirtyWeeklyBlockDrafts(), true);
    h.window.onWeeklyBlockKeydown({ key: 'Escape', preventDefault() { } }, 1, 1);
    assert.equal(endEl.value, '23:00');
    assert.equal(h.app.hasDirtyWeeklyBlockDrafts(), false);
    assert.equal(saveEl.classList.contains('hidden'), true);
    assert.equal(removeEl.classList.contains('hidden'), false);
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('UX Admin Horarios: configuración inicial incluye borradores pendientes de franjas al guardar configuración', async () => {
  const engine = createMockFirebaseEngine({
    initialData: {
      admins: { adm_1: { active: true } }
    }
  });
  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks(8);
    await h.app.hydrateSessionForUser({ uid: 'adm_1', email: 'admin@mail.com' });
    await h.flushMicrotasks(8);

    h.app.setAdminTab('settings');
    await h.app.updateRule('duration', '50', 15, 180, 'Duración');
    await h.app.updateRule('buffer', '10', 0, 60, 'Descanso');
    await h.app.updateRule('minHours', '12', 0, 168, 'Anticipación mínima');
    await h.app.updateRule('maxDays', '30', 1, 365, 'Días habilitados a futuro');
    await h.app.updateRule('defaultFixedCount', '4', 2, 24, 'Cantidad de sesiones fijas');
    h.app.state.rulesDraft.whatsappNumber = '5491122334455';

    await h.app.toggleWeeklyDay(1, true);
    await h.app.addWeeklyBlock(1, '09:00', '13:00');

    // Editar la hora de fin en borrador sin pulsar el botón Guardar de la fila
    const startEl = h.registerEl('block-start-1-0', 'INPUT', h.appEl);
    const endEl = h.registerEl('block-end-1-0', 'INPUT', h.appEl);
    startEl.value = '09:00';
    endEl.value = '17:00';
    h.window.onWeeklyBlockDraftChange(1, 0);
    assert.equal(h.app.hasDirtyWeeklyBlockDrafts(), true);

    await h.app.saveInitialRulesConfig();
    await h.flushMicrotasks(10);

    assert.deepEqual(engine.getStoredDoc('config', 'rules').weekly['1'].blocks, [
      { start: '09:00', end: '17:00' }
    ]);
    assert.equal(h.app.hasDirtyWeeklyBlockDrafts(), false);
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('UX Registro: buscador de países muestra todos los países del mundo aunque el admin solo haya agregado uno o ninguno', async () => {
  const engine = createMockFirebaseEngine({
    initialData: {
      // El admin solo configuró Argentina (sin Japón, Marruecos ni Egipto)
      config: { rules: makeTestRules({ countries: [{ name: 'Argentina', tz: ARG_TZ }] }) }
    }
  });
  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks(8);
    h.app.setAuthTab('register');

    // Renderiza el buscador combobox y el input oculto #reg-tz
    assert.match(h.appEl.innerHTML, /id="reg-tz-search"[^>]*role="combobox"/);
    assert.match(h.appEl.innerHTML, /id="reg-tz-listbox"[^>]*role="listbox"/);
    assert.match(h.appEl.innerHTML, /id="reg-tz"[^>]*type="hidden"/);

    const hiddenTz = h.registerEl('reg-tz', 'INPUT', h.appEl);
    const searchInput = h.registerEl('reg-tz-search', 'INPUT', h.appEl);
    const listbox = h.registerEl('reg-tz-listbox', 'DIV', h.appEl);
    h.registerEl('reg-tz-clear', 'BUTTON', h.appEl);
    h.registerEl('reg-tz-toggle', 'BUTTON', h.appEl);

    // Abrir la lista sin filtro muestra países que NO agregó el admin (Marruecos, Japón, Egipto, etc.)
    h.window.openCountryPicker('reg-tz', true);
    assert.equal(listbox.hidden, false);
    assert.match(listbox.innerHTML, /Marruecos/);
    assert.match(listbox.innerHTML, /Japón/);
    assert.match(listbox.innerHTML, /Egipto/);

    // Buscar sin tildes ("marruecos") filtra y permite seleccionar por teclado (Enter)
    searchInput.value = 'marruecos';
    h.window.onCountryPickerInput('reg-tz', 'marruecos', true);
    assert.match(listbox.innerHTML, /Africa\/Casablanca/);
    assert.doesNotMatch(listbox.innerHTML, /Argentina/);

    let prevented = false;
    h.window.onCountryPickerKeydown({ key: 'Enter', preventDefault() { prevented = true; } }, 'reg-tz', true);
    assert.equal(prevented, true);
    assert.equal(hiddenTz.value, 'Africa/Casablanca');
    assert.equal(searchInput.value, 'Marruecos');
    assert.equal(h.app.state.regDraft?.residenceTz, 'Africa/Casablanca');
    assert.equal(listbox.hidden, true);

    // Limpiar búsqueda reinicia la selección y vuelve a mostrar todos los países
    h.window.clearCountryPicker('reg-tz', true);
    assert.equal(hiddenTz.value, '');
    assert.equal(searchInput.value, '');
    assert.equal(listbox.hidden, false);
    assert.match(listbox.innerHTML, /Ucrania/);

    // Seleccionar Japón (no configurado por el admin) y crear la sesión completa
    h.window.onCountryPickerInput('reg-tz', 'japon', true);
    assert.match(listbox.innerHTML, /Asia\/Tokyo/);
    h.window.selectCountryPicker('reg-tz', 'Asia/Tokyo', true);
    assert.equal(hiddenTz.value, 'Asia/Tokyo');
    assert.equal(searchInput.value, 'Japón');

    h.registerEl('reg-name', 'INPUT', h.appEl).value = 'Sofía';
    h.registerEl('reg-last', 'INPUT', h.appEl).value = 'Kato';
    h.registerEl('reg-dni', 'INPUT', h.appEl).value = '39888777';
    h.registerEl('reg-birth', 'INPUT', h.appEl).value = '1993-05-12';
    h.registerEl('reg-email', 'INPUT', h.appEl).value = 'sofia@mail.com';

    await h.window.handleRegister({ preventDefault() { } });
    await h.flushMicrotasks(10);

    assert.equal(h.app.state.session?.role, 'student');
    assert.equal(h.app.state.viewTz, 'Asia/Tokyo');
    assert.equal(h.app.state.students[0]?.residenceTz, 'Asia/Tokyo');
    assert.ok(h.toasts.some((t) => t.msg.includes('Japón')));

    // En Mi perfil también puede buscar y cambiar a otro país que el admin no agregó (ej. Canadá)
    h.app.setStudentTab('profile');
    assert.match(h.appEl.innerHTML, /id="prof-tz-search"[^>]*role="combobox"/);
    assert.match(h.appEl.innerHTML, /value="Japón"/);
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

test('UX Registro: país inexistente rechaza alta y escritura exacta sin clic resuelve el país', async () => {
  const engine = createMockFirebaseEngine({
    initialData: {
      // Incluso con 0 países configurados por el admin, el registro dispone de todos
      config: { rules: makeTestRules({ countries: [] }) }
    }
  });
  const { mod: fb, cleanup: cleanupFb } = await loadFirebaseModule({ engine });
  const h = await loadAppModule({ backend: fb, manualRaf: true });

  try {
    await h.flushMicrotasks(8);
    h.app.setAuthTab('register');

    h.registerEl('reg-name', 'INPUT', h.appEl).value = 'Lucas';
    h.registerEl('reg-last', 'INPUT', h.appEl).value = 'Paz';
    h.registerEl('reg-dni', 'INPUT', h.appEl).value = '41222333';
    h.registerEl('reg-birth', 'INPUT', h.appEl).value = '1996-09-01';
    h.registerEl('reg-email', 'INPUT', h.appEl).value = 'lucas@mail.com';
    const hiddenTz = h.registerEl('reg-tz', 'INPUT', h.appEl);
    const searchInput = h.registerEl('reg-tz-search', 'INPUT', h.appEl);

    // Texto inexistente -> error de validación sin crear usuario
    hiddenTz.value = '';
    searchInput.value = 'País Inventado';
    await h.window.handleRegister({ preventDefault() { } });
    assert.equal(h.app.state.session, null);
    assert.ok(h.toasts.some((t) => t.msg.includes('país')));

    // Escribir nombre exacto sin tildes ("peru") y enviar directamente -> resuelve Perú (America/Lima)
    hiddenTz.value = '';
    searchInput.value = 'peru';
    await h.window.handleRegister({ preventDefault() { } });
    await h.flushMicrotasks(10);

    assert.equal(h.app.state.session?.role, 'student');
    assert.equal(h.app.state.students[0]?.residenceTz, 'America/Lima');
    assert.equal(h.app.state.viewTz, 'America/Lima');
  } finally {
    h.cleanup();
    cleanupFb();
  }
});

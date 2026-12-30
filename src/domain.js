export const ARG_TZ = 'America/Argentina/Buenos_Aires';
export const MAX_WEEKLY_BLOCKS = 8;
export const MAX_BLOCKED_DATES = 60;
export const MAX_COUNTRIES = 60;
export const MAX_IMMEDIATE_WINDOWS = 60;

const INACTIVE_APPT_STATUSES = new Set(['Cancelado', 'Asistió']);

export const RULE_CONFLICT_LABELS = {
  blocked_day: 'Día bloqueado',
  day_disabled: 'Día sin atención',
  outside_hours: 'Fuera de horario actual'
};

// Catálogo maestro de países del mundo (referencia ISO/IANA para selección; no son datos preestablecidos)
export const COUNTRY_CATALOG = [
  { name: 'Afganistán', tz: 'Asia/Kabul' },
  { name: 'Albania', tz: 'Europe/Tirane' },
  { name: 'Alemania', tz: 'Europe/Berlin' },
  { name: 'Andorra', tz: 'Europe/Andorra' },
  { name: 'Angola', tz: 'Africa/Luanda' },
  { name: 'Antigua y Barbuda', tz: 'America/Antigua' },
  { name: 'Arabia Saudita', tz: 'Asia/Riyadh' },
  { name: 'Argelia', tz: 'Africa/Algiers' },
  { name: 'Argentina', tz: 'America/Argentina/Buenos_Aires' },
  { name: 'Armenia', tz: 'Asia/Yerevan' },
  { name: 'Aruba', tz: 'America/Aruba' },
  { name: 'Australia', tz: 'Australia/Sydney' },
  { name: 'Austria', tz: 'Europe/Vienna' },
  { name: 'Azerbaiyán', tz: 'Asia/Baku' },
  { name: 'Bahamas', tz: 'America/Nassau' },
  { name: 'Bangladés', tz: 'Asia/Dhaka' },
  { name: 'Barbados', tz: 'America/Barbados' },
  { name: 'Baréin', tz: 'Asia/Bahrain' },
  { name: 'Bélgica', tz: 'Europe/Brussels' },
  { name: 'Belice', tz: 'America/Belize' },
  { name: 'Benín', tz: 'Africa/Porto-Novo' },
  { name: 'Bielorrusia', tz: 'Europe/Minsk' },
  { name: 'Birmania (Myanmar)', tz: 'Asia/Yangon' },
  { name: 'Bolivia', tz: 'America/La_Paz' },
  { name: 'Bosnia y Herzegovina', tz: 'Europe/Sarajevo' },
  { name: 'Botsuana', tz: 'Africa/Gaborone' },
  { name: 'Brasil', tz: 'America/Sao_Paulo' },
  { name: 'Brunéi', tz: 'Asia/Brunei' },
  { name: 'Bulgaria', tz: 'Europe/Sofia' },
  { name: 'Burkina Faso', tz: 'Africa/Ouagadougou' },
  { name: 'Burundi', tz: 'Africa/Bujumbura' },
  { name: 'Bután', tz: 'Asia/Thimphu' },
  { name: 'Cabo Verde', tz: 'Atlantic/Cape_Verde' },
  { name: 'Camboya', tz: 'Asia/Phnom_Penh' },
  { name: 'Camerún', tz: 'Africa/Douala' },
  { name: 'Canadá', tz: 'America/Toronto' },
  { name: 'Catar', tz: 'Asia/Qatar' },
  { name: 'Chad', tz: 'Africa/Ndjamena' },
  { name: 'Chile', tz: 'America/Santiago' },
  { name: 'China', tz: 'Asia/Shanghai' },
  { name: 'Chipre', tz: 'Asia/Nicosia' },
  { name: 'Ciudad del Vaticano', tz: 'Europe/Vatican' },
  { name: 'Colombia', tz: 'America/Bogota' },
  { name: 'Comoras', tz: 'Indian/Comoro' },
  { name: 'Congo', tz: 'Africa/Brazzaville' },
  { name: 'Corea del Norte', tz: 'Asia/Pyongyang' },
  { name: 'Corea del Sur', tz: 'Asia/Seoul' },
  { name: 'Costa de Marfil', tz: 'Africa/Abidjan' },
  { name: 'Costa Rica', tz: 'America/Costa_Rica' },
  { name: 'Croacia', tz: 'Europe/Zagreb' },
  { name: 'Cuba', tz: 'America/Havana' },
  { name: 'Curazao', tz: 'America/Curacao' },
  { name: 'Dinamarca', tz: 'Europe/Copenhagen' },
  { name: 'Dominica', tz: 'America/Dominica' },
  { name: 'Ecuador', tz: 'America/Guayaquil' },
  { name: 'Egipto', tz: 'Africa/Cairo' },
  { name: 'El Salvador', tz: 'America/El_Salvador' },
  { name: 'Emiratos Árabes Unidos', tz: 'Asia/Dubai' },
  { name: 'Eritrea', tz: 'Africa/Asmara' },
  { name: 'Eslovaquia', tz: 'Europe/Bratislava' },
  { name: 'Eslovenia', tz: 'Europe/Ljubljana' },
  { name: 'España', tz: 'Europe/Madrid' },
  { name: 'Estados Unidos', tz: 'America/New_York' },
  { name: 'Estonia', tz: 'Europe/Tallinn' },
  { name: 'Esuatini', tz: 'Africa/Mbabane' },
  { name: 'Etiopía', tz: 'Africa/Addis_Ababa' },
  { name: 'Fiji', tz: 'Pacific/Fiji' },
  { name: 'Filipinas', tz: 'Asia/Manila' },
  { name: 'Finlandia', tz: 'Europe/Helsinki' },
  { name: 'Francia', tz: 'Europe/Paris' },
  { name: 'Gabón', tz: 'Africa/Libreville' },
  { name: 'Gambia', tz: 'Africa/Banjul' },
  { name: 'Georgia', tz: 'Asia/Tbilisi' },
  { name: 'Ghana', tz: 'Africa/Accra' },
  { name: 'Granada', tz: 'America/Grenada' },
  { name: 'Grecia', tz: 'Europe/Athens' },
  { name: 'Groenlandia', tz: 'America/Nuuk' },
  { name: 'Guatemala', tz: 'America/Guatemala' },
  { name: 'Guinea', tz: 'Africa/Conakry' },
  { name: 'Guinea Ecuatorial', tz: 'Africa/Malabo' },
  { name: 'Guinea-Bisáu', tz: 'Africa/Bissau' },
  { name: 'Guyana', tz: 'America/Guyana' },
  { name: 'Haití', tz: 'America/Port-au-Prince' },
  { name: 'Honduras', tz: 'America/Tegucigalpa' },
  { name: 'Hong Kong', tz: 'Asia/Hong_Kong' },
  { name: 'Hungría', tz: 'Europe/Budapest' },
  { name: 'India', tz: 'Asia/Kolkata' },
  { name: 'Indonesia', tz: 'Asia/Jakarta' },
  { name: 'Irak', tz: 'Asia/Baghdad' },
  { name: 'Irán', tz: 'Asia/Tehran' },
  { name: 'Irlanda', tz: 'Europe/Dublin' },
  { name: 'Islandia', tz: 'Atlantic/Reykjavik' },
  { name: 'Islas Marshall', tz: 'Pacific/Majuro' },
  { name: 'Islas Salomón', tz: 'Pacific/Guadalcanal' },
  { name: 'Israel', tz: 'Asia/Jerusalem' },
  { name: 'Italia', tz: 'Europe/Rome' },
  { name: 'Jamaica', tz: 'America/Jamaica' },
  { name: 'Japón', tz: 'Asia/Tokyo' },
  { name: 'Jordania', tz: 'Asia/Amman' },
  { name: 'Kazajistán', tz: 'Asia/Almaty' },
  { name: 'Kenia', tz: 'Africa/Nairobi' },
  { name: 'Kirguistán', tz: 'Asia/Bishkek' },
  { name: 'Kiribati', tz: 'Pacific/Tarawa' },
  { name: 'Kuwait', tz: 'Asia/Kuwait' },
  { name: 'Laos', tz: 'Asia/Vientiane' },
  { name: 'Lesoto', tz: 'Africa/Maseru' },
  { name: 'Letonia', tz: 'Europe/Riga' },
  { name: 'Líbano', tz: 'Asia/Beirut' },
  { name: 'Liberia', tz: 'Africa/Monrovia' },
  { name: 'Libia', tz: 'Africa/Tripoli' },
  { name: 'Liechtenstein', tz: 'Europe/Vaduz' },
  { name: 'Lituania', tz: 'Europe/Vilnius' },
  { name: 'Luxemburgo', tz: 'Europe/Luxembourg' },
  { name: 'Macao', tz: 'Asia/Macau' },
  { name: 'Macedonia del Norte', tz: 'Europe/Skopje' },
  { name: 'Madagascar', tz: 'Indian/Antananarivo' },
  { name: 'Malasia', tz: 'Asia/Kuala_Lumpur' },
  { name: 'Malaui', tz: 'Africa/Blantyre' },
  { name: 'Maldivas', tz: 'Indian/Maldives' },
  { name: 'Malí', tz: 'Africa/Bamako' },
  { name: 'Malta', tz: 'Europe/Malta' },
  { name: 'Marruecos', tz: 'Africa/Casablanca' },
  { name: 'Mauricio', tz: 'Indian/Mauritius' },
  { name: 'Mauritania', tz: 'Africa/Nouakchott' },
  { name: 'México', tz: 'America/Mexico_City' },
  { name: 'Micronesia', tz: 'Pacific/Pohnpei' },
  { name: 'Moldavia', tz: 'Europe/Chisinau' },
  { name: 'Mónaco', tz: 'Europe/Monaco' },
  { name: 'Mongolia', tz: 'Asia/Ulaanbaatar' },
  { name: 'Montenegro', tz: 'Europe/Podgorica' },
  { name: 'Mozambique', tz: 'Africa/Maputo' },
  { name: 'Namibia', tz: 'Africa/Windhoek' },
  { name: 'Nauru', tz: 'Pacific/Nauru' },
  { name: 'Nepal', tz: 'Asia/Kathmandu' },
  { name: 'Nicaragua', tz: 'America/Managua' },
  { name: 'Níger', tz: 'Africa/Niamey' },
  { name: 'Nigeria', tz: 'Africa/Lagos' },
  { name: 'Noruega', tz: 'Europe/Oslo' },
  { name: 'Nueva Zelanda', tz: 'Pacific/Auckland' },
  { name: 'Omán', tz: 'Asia/Muscat' },
  { name: 'Países Bajos', tz: 'Europe/Amsterdam' },
  { name: 'Pakistán', tz: 'Asia/Karachi' },
  { name: 'Palaos', tz: 'Pacific/Palau' },
  { name: 'Palestina', tz: 'Asia/Hebron' },
  { name: 'Panamá', tz: 'America/Panama' },
  { name: 'Papúa Nueva Guinea', tz: 'Pacific/Port_Moresby' },
  { name: 'Paraguay', tz: 'America/Asuncion' },
  { name: 'Perú', tz: 'America/Lima' },
  { name: 'Polonia', tz: 'Europe/Warsaw' },
  { name: 'Portugal', tz: 'Europe/Lisbon' },
  { name: 'Puerto Rico', tz: 'America/Puerto_Rico' },
  { name: 'Reino Unido', tz: 'Europe/London' },
  { name: 'República Centroafricana', tz: 'Africa/Bangui' },
  { name: 'República Checa', tz: 'Europe/Prague' },
  { name: 'República Democrática del Congo', tz: 'Africa/Kinshasa' },
  { name: 'República Dominicana', tz: 'America/Santo_Domingo' },
  { name: 'Ruanda', tz: 'Africa/Kigali' },
  { name: 'Rumania', tz: 'Europe/Bucharest' },
  { name: 'Rusia', tz: 'Europe/Moscow' },
  { name: 'Samoa', tz: 'Pacific/Apia' },
  { name: 'San Cristóbal y Nieves', tz: 'America/St_Kitts' },
  { name: 'San Marino', tz: 'Europe/San_Marino' },
  { name: 'San Vicente y las Granadinas', tz: 'America/St_Vincent' },
  { name: 'Santa Lucía', tz: 'America/St_Lucia' },
  { name: 'Santo Tomé y Príncipe', tz: 'Africa/Sao_Tome' },
  { name: 'Senegal', tz: 'Africa/Dakar' },
  { name: 'Serbia', tz: 'Europe/Belgrade' },
  { name: 'Seychelles', tz: 'Indian/Mahe' },
  { name: 'Sierra Leona', tz: 'Africa/Freetown' },
  { name: 'Singapur', tz: 'Asia/Singapore' },
  { name: 'Siria', tz: 'Asia/Damascus' },
  { name: 'Somalia', tz: 'Africa/Mogadishu' },
  { name: 'Sri Lanka', tz: 'Asia/Colombo' },
  { name: 'Sudáfrica', tz: 'Africa/Johannesburg' },
  { name: 'Sudán', tz: 'Africa/Khartoum' },
  { name: 'Sudán del Sur', tz: 'Africa/Juba' },
  { name: 'Suecia', tz: 'Europe/Stockholm' },
  { name: 'Suiza', tz: 'Europe/Zurich' },
  { name: 'Surinam', tz: 'America/Paramaribo' },
  { name: 'Tailandia', tz: 'Asia/Bangkok' },
  { name: 'Taiwán', tz: 'Asia/Taipei' },
  { name: 'Tanzania', tz: 'Africa/Dar_es_Salaam' },
  { name: 'Tayikistán', tz: 'Asia/Dushanbe' },
  { name: 'Timor Oriental', tz: 'Asia/Dili' },
  { name: 'Togo', tz: 'Africa/Lome' },
  { name: 'Tonga', tz: 'Pacific/Tongatapu' },
  { name: 'Trinidad y Tobago', tz: 'America/Port_of_Spain' },
  { name: 'Túnez', tz: 'Africa/Tunis' },
  { name: 'Turkmenistán', tz: 'Asia/Ashgabat' },
  { name: 'Turquía', tz: 'Europe/Istanbul' },
  { name: 'Tuvalu', tz: 'Pacific/Funafuti' },
  { name: 'Ucrania', tz: 'Europe/Kyiv' },
  { name: 'Uganda', tz: 'Africa/Kampala' },
  { name: 'Uruguay', tz: 'America/Montevideo' },
  { name: 'Uzbekistán', tz: 'Asia/Tashkent' },
  { name: 'Vanuatu', tz: 'Pacific/Efate' },
  { name: 'Venezuela', tz: 'America/Caracas' },
  { name: 'Vietnam', tz: 'Asia/Ho_Chi_Minh' },
  { name: 'Yemen', tz: 'Asia/Aden' },
  { name: 'Yibuti', tz: 'Africa/Djibouti' },
  { name: 'Zambia', tz: 'Africa/Lusaka' },
  { name: 'Zimbabue', tz: 'Africa/Harare' }
];

const TZ_ALIAS_TO_CATALOG = {
  'America/Buenos_Aires': 'America/Argentina/Buenos_Aires',
  'America/Los_Angeles': 'America/New_York',
  'America/Chicago': 'America/New_York',
  'America/Denver': 'America/New_York',
  'America/Phoenix': 'America/New_York',
  'America/Anchorage': 'America/New_York',
  'Pacific/Honolulu': 'America/New_York',
  'America/Detroit': 'America/New_York',
  'America/Vancouver': 'America/Toronto',
  'America/Edmonton': 'America/Toronto',
  'America/Winnipeg': 'America/Toronto',
  'America/Halifax': 'America/Toronto',
  'America/St_Johns': 'America/Toronto',
  'America/Monterrey': 'America/Mexico_City',
  'America/Cancun': 'America/Mexico_City',
  'America/Tijuana': 'America/Mexico_City',
  'America/Hermosillo': 'America/Mexico_City',
  'America/Mazatlan': 'America/Mexico_City',
  'America/Merida': 'America/Mexico_City',
  'America/Chihuahua': 'America/Mexico_City',
  'Atlantic/Canary': 'Europe/Madrid',
  'America/Fortaleza': 'America/Sao_Paulo',
  'America/Recife': 'America/Sao_Paulo',
  'America/Manaus': 'America/Sao_Paulo',
  'America/Belem': 'America/Sao_Paulo',
  'America/Bahia': 'America/Sao_Paulo',
  'America/Cuiaba': 'America/Sao_Paulo',
  'America/Campo_Grande': 'America/Sao_Paulo',
  'Europe/Kiev': 'Europe/Kyiv',
  'Asia/Calcutta': 'Asia/Kolkata',
  'Asia/Saigon': 'Asia/Ho_Chi_Minh',
  'Asia/Rangoon': 'Asia/Yangon',
  'America/Godthab': 'America/Nuuk'
};

export function getAllCountriesCatalog(extraCountries = []) {
  const seenNames = new Set();
  const seenTzs = new Set();
  const out = [];

  const pushEntry = (item) => {
    const name = String(item?.name || '').trim().replace(/\s+/g, ' ');
    const tz = String(item?.tz || '').trim();
    if (name.length < 2 || name.length > 60 || !isValidIanaTz(tz)) return;
    const nk = normalizeCountryKey(name);
    const tk = tz.toLowerCase();
    if (seenNames.has(nk) || seenTzs.has(tk)) return;
    seenNames.add(nk);
    seenTzs.add(tk);
    out.push({ name, short: name, tz });
  };

  if (Array.isArray(extraCountries)) {
    for (const c of extraCountries) pushEntry(c);
  }
  for (const c of COUNTRY_CATALOG) pushEntry(c);

  return out.sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

export function filterCountriesCatalog(query, countries = COUNTRY_CATALOG) {
  const list = Array.isArray(countries) ? countries : COUNTRY_CATALOG;
  const q = normalizeCountryKey(query);
  if (!q) return [...list];

  const starts = [];
  const contains = [];
  for (const c of list) {
    const key = normalizeCountryKey(c.name);
    if (key.startsWith(q)) {
      starts.push(c);
    } else if (key.includes(q)) {
      contains.push(c);
    }
  }
  return [...starts, ...contains];
}

export function findCountryInCatalogByName(name, countries = COUNTRY_CATALOG) {
  const list = Array.isArray(countries) ? countries : COUNTRY_CATALOG;
  const key = normalizeCountryKey(name);
  if (!key) return null;
  return list.find((c) => normalizeCountryKey(c.name) === key) || null;
}

export function resolveCountryByTz(tz, countries = COUNTRY_CATALOG) {
  const clean = String(tz || '').trim();
  if (!clean) return null;
  const list = Array.isArray(countries) ? countries : COUNTRY_CATALOG;

  const exact = list.find((c) => c.tz === clean);
  if (exact) return exact;

  const aliased = TZ_ALIAS_TO_CATALOG[clean];
  if (aliased) {
    const foundAlias = list.find((c) => c.tz === aliased);
    if (foundAlias) return foundAlias;
  }

  if (clean.startsWith('America/Argentina/')) {
    const arg = list.find((c) => c.tz === ARG_TZ);
    if (arg) return arg;
  }
  if (clean.startsWith('Australia/')) {
    const aus = list.find((c) => c.tz === 'Australia/Sydney');
    if (aus) return aus;
  }

  try {
    const resolved = new Intl.DateTimeFormat('en-US', { timeZone: clean }).resolvedOptions().timeZone;
    if (resolved) {
      const byResolved = list.find((c) => {
        if (c.tz === resolved) return true;
        try {
          return new Intl.DateTimeFormat('en-US', { timeZone: c.tz }).resolvedOptions().timeZone === resolved;
        } catch {
          return false;
        }
      });
      if (byResolved) return byResolved;
    }
  } catch {
    // Zona no válida
  }

  return null;
}

const IANA_TZ_RE = /^[A-Za-z0-9_+-]+(\/[A-Za-z0-9_+-]+){1,2}$/;

export function normalizeCountryKey(name) {
  return String(name || '')
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function isValidIanaTz(tz) {
  const clean = String(tz || '').trim();
  if (!clean || clean.length < 3 || clean.length > 64 || !IANA_TZ_RE.test(clean)) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: clean });
    return true;
  } catch {
    return false;
  }
}

export function normalizeCountriesList(list, maxCount = MAX_COUNTRIES) {
  if (!Array.isArray(list) || list.length === 0) return [];
  const seenNames = new Set();
  const seenTzs = new Set();
  const out = [];

  for (const item of list) {
    const rawName = String(item?.name || '').trim().replace(/\s+/g, ' ');
    const tz = String(item?.tz || '').trim();
    if (rawName.length < 2 || rawName.length > 60) continue;
    if (!isValidIanaTz(tz)) continue;
    const nameKey = normalizeCountryKey(rawName);
    const tzKey = tz.toLowerCase();
    if (seenNames.has(nameKey) || seenTzs.has(tzKey)) continue;
    seenNames.add(nameKey);
    seenTzs.add(tzKey);
    out.push({ name: rawName, short: rawName, tz });
    if (out.length >= maxCount) break;
  }

  return out;
}

export function findCountryDuplicate(list, candidate) {
  const cleanName = String(candidate?.name || '').trim().replace(/\s+/g, ' ');
  const cleanTz = String(candidate?.tz || '').trim();
  const nameKey = normalizeCountryKey(cleanName);
  const tzKey = cleanTz.toLowerCase();
  const normalized = normalizeCountriesList(list);
  const byName = normalized.find((c) => normalizeCountryKey(c.name) === nameKey);
  if (byName) return { reason: 'name', existing: byName };
  const byTz = normalized.find((c) => c.tz.toLowerCase() === tzKey);
  if (byTz) return { reason: 'tz', existing: byTz };
  return null;
}

export function addCountryToList(list, candidate, maxCount = MAX_COUNTRIES) {
  const cleanName = String(candidate?.name || '').trim().replace(/\s+/g, ' ');
  const cleanTz = String(candidate?.tz || '').trim();
  if (cleanName.length < 2 || cleanName.length > 60) {
    return { ok: false, error: 'Ingresa un nombre de país válido (2 a 60 caracteres).' };
  }
  if (!isValidIanaTz(cleanTz)) {
    return { ok: false, error: 'Selecciona una zona horaria válida.' };
  }
  const current = normalizeCountriesList(list, maxCount);
  if (current.length >= maxCount) {
    return { ok: false, error: `Puedes configurar hasta ${maxCount} países.` };
  }
  const dup = findCountryDuplicate(current, { name: cleanName, tz: cleanTz });
  if (dup) {
    return {
      ok: false,
      duplicate: dup,
      error: dup.reason === 'name'
        ? `${dup.existing.name} ya está en la lista de países.`
        : `Esa zona horaria ya está asignada a ${dup.existing.name}.`
    };
  }
  return {
    ok: true,
    countries: [...current, { name: cleanName, short: cleanName, tz: cleanTz }]
  };
}

export function removeCountryFromList(list, tz) {
  const cleanTz = String(tz || '').trim();
  const current = normalizeCountriesList(list);
  const next = current.filter((c) => c.tz !== cleanTz);
  if (next.length === current.length) {
    return { ok: false, error: 'No se encontró ese país en la lista.' };
  }
  return { ok: true, countries: next };
}

export const DAYS_NAME = {
  1: 'Lunes',
  2: 'Martes',
  3: 'Miércoles',
  4: 'Jueves',
  5: 'Viernes',
  6: 'Sábado',
  0: 'Domingo'
};

export const meta = (tz, countries = []) => {
  const list = Array.isArray(countries) ? countries : [];
  const found = list.find((c) => c.tz === tz);
  if (found) return { name: found.name, short: found.short || found.name, tz: found.tz };
  const catalogFound = COUNTRY_CATALOG.find((c) => c.tz === tz);
  if (catalogFound) return { name: catalogFound.name, short: catalogFound.name, tz: catalogFound.tz };
  const fallbackShort = String(tz || '').split('/').pop() || tz;
  return { name: fallbackShort || tz, short: fallbackShort, tz };
};

export const escHtml = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export const normalizeDni = (val) => String(val || '').replace(/\D/g, '').replace(/^0+/, '');
export const isValidDni = (val) => {
  const dni = normalizeDni(val);
  return dni.length >= 6 && dni.length <= 15;
};
export const isValidEmail = (em) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(em || '').trim());
export const fullName = (s) => (s ? `${s.firstName || ''} ${s.lastName || ''}`.trim() || 'Consultante' : 'Consultante');

export function emptyRules() {
  return {
    duration: null,
    buffer: null,
    minHours: null,
    maxDays: null,
    defaultFixedCount: null,
    allowStudentFixed: false,
    whatsappNumber: '',
    blocked: [],
    countries: [],
    immediateWindows: [],
    weekly: {
      0: { on: false, blocks: [] },
      1: { on: false, blocks: [] },
      2: { on: false, blocks: [] },
      3: { on: false, blocks: [] },
      4: { on: false, blocks: [] },
      5: { on: false, blocks: [] },
      6: { on: false, blocks: [] }
    }
  };
}

export function validateRulesForSave(rules) {
  if (!rules || typeof rules !== 'object') {
    return { ok: false, missing: ['configuración'], error: 'Completa la configuración antes de guardar.' };
  }
  const missing = [];
  const dur = rules.duration === null || rules.duration === '' ? NaN : Number(rules.duration);
  if (!Number.isFinite(dur) || Math.round(dur) < 15 || Math.round(dur) > 180) {
    missing.push('duración (15 a 180 min)');
  }
  const buf = rules.buffer === null || rules.buffer === '' ? NaN : Number(rules.buffer);
  if (!Number.isFinite(buf) || Math.round(buf) < 0 || Math.round(buf) > 60) {
    missing.push('descanso (0 a 60 min)');
  }
  const minH = rules.minHours === null || rules.minHours === '' ? NaN : Number(rules.minHours);
  if (!Number.isFinite(minH) || Math.round(minH) < 0 || Math.round(minH) > 168) {
    missing.push('anticipación mínima (0 a 168 hs)');
  }
  const maxD = rules.maxDays === null || rules.maxDays === '' ? NaN : Number(rules.maxDays);
  if (!Number.isFinite(maxD) || Math.round(maxD) < 1 || Math.round(maxD) > 365) {
    missing.push('días habilitados a futuro (1 a 365)');
  }
  const fixedCnt = rules.defaultFixedCount === null || rules.defaultFixedCount === '' ? NaN : Number(rules.defaultFixedCount);
  if (!Number.isFinite(fixedCnt) || Math.round(fixedCnt) < 2 || Math.round(fixedCnt) > 24) {
    missing.push('sesiones en serie fija (2 a 24)');
  }
  const wa = String(rules.whatsappNumber || '').replace(/\D/g, '');
  if (wa.length < 8 || wa.length > 15) {
    missing.push('número de WhatsApp (8 a 15 dígitos)');
  }
  if (missing.length > 0) {
    return {
      ok: false,
      missing,
      error: `Completa antes de guardar: ${missing.join(', ')}.`
    };
  }
  return { ok: true, missing: [], error: null };
}

// --- Cachés de Intl.DateTimeFormat para evitar instanciaciones costosas ---
const _offsetFmtCache = new Map();
const _partsFmtCache = new Map();
const _dateFmtCache = new Map();
const _chipFmtCache = new Map();
const _fmtDateResultCache = new Map();
const _fmtDayChipResultCache = new Map();

function getOffsetFormatter(tz) {
  let fmt = _offsetFmtCache.get(tz);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23'
    });
    _offsetFmtCache.set(tz, fmt);
  }
  return fmt;
}

function getPartsFormatter(tz) {
  let fmt = _partsFmtCache.get(tz);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    });
    _partsFmtCache.set(tz, fmt);
  }
  return fmt;
}

function getDateFormatter(tz, long) {
  const key = `${tz}|${long ? 1 : 0}`;
  let fmt = _dateFmtCache.get(key);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('es-ES', {
      timeZone: tz,
      ...(long
        ? { weekday: 'long', day: 'numeric', month: 'long' }
        : { weekday: 'short', day: 'numeric', month: 'short' })
    });
    _dateFmtCache.set(key, fmt);
  }
  return fmt;
}

function getChipFormatter(tz) {
  let fmt = _chipFmtCache.get(tz);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('es-ES', {
      timeZone: tz,
      weekday: 'short',
      day: 'numeric',
      month: 'short'
    });
    _chipFmtCache.set(tz, fmt);
  }
  return fmt;
}

// --- Conversión UTC <-> IANA en fecha exacta ---
export function tzOffset(utc, tz) {
  let year = 0, month = 0, day = 0, hour = 0, minute = 0, second = 0;
  const list = getOffsetFormatter(tz).formatToParts(utc);
  for (let i = 0; i < list.length; i++) {
    const x = list[i];
    switch (x.type) {
      case 'year': year = +x.value; break;
      case 'month': month = +x.value; break;
      case 'day': day = +x.value; break;
      case 'hour': hour = x.value === '24' ? 0 : +x.value; break;
      case 'minute': minute = +x.value; break;
      case 'second': second = +x.value; break;
    }
  }
  return Date.UTC(year, month - 1, day, hour, minute, second) - utc.getTime();
}

export function toUtc(dateStr, timeStr, tz) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  const g = new Date(Date.UTC(y, m - 1, d, hh, mm, 0));
  const a = new Date(g.getTime() - tzOffset(g, tz));
  return new Date(g.getTime() - tzOffset(a, tz));
}

export function parts(utc, tz) {
  const d = typeof utc === 'string' ? new Date(utc) : utc;
  let year = '', month = '', day = '', hour = '00', minute = '00';
  const list = getPartsFormatter(tz).formatToParts(d);
  for (let i = 0; i < list.length; i++) {
    const x = list[i];
    switch (x.type) {
      case 'year': year = x.value; break;
      case 'month': month = x.value; break;
      case 'day': day = x.value; break;
      case 'hour': hour = x.value === '24' ? '00' : x.value; break;
      case 'minute': minute = x.value; break;
    }
  }
  return { date: `${year}-${month}-${day}`, time: `${hour}:${minute}`, mins: +hour * 60 + +minute };
}

export function fmtDate(dateStr, tz, long = false) {
  const cacheKey = `${tz}|${long ? 1 : 0}|${dateStr}`;
  const cached = _fmtDateResultCache.get(cacheKey);
  if (cached !== undefined) return cached;
  const u = toUtc(dateStr, '12:00', tz);
  const s = getDateFormatter(tz, long).format(u);
  const out = s.charAt(0).toUpperCase() + s.slice(1).replace('.', '');
  if (_fmtDateResultCache.size > 400) _fmtDateResultCache.clear();
  _fmtDateResultCache.set(cacheKey, out);
  return out;
}

export function fmtDayChip(dateStr, tz) {
  const cacheKey = `${tz}|${dateStr}`;
  const cached = _fmtDayChipResultCache.get(cacheKey);
  if (cached !== undefined) return cached;
  const u = toUtc(dateStr, '12:00', tz);
  let wk = '', day = '', mon = '';
  const list = getChipFormatter(tz).formatToParts(u);
  for (let i = 0; i < list.length; i++) {
    const x = list[i];
    if (x.type === 'weekday') wk = x.value.replace('.', '');
    else if (x.type === 'day') day = x.value;
    else if (x.type === 'month') mon = x.value.replace('.', '');
  }
  const out = {
    wk: wk.charAt(0).toUpperCase() + wk.slice(1),
    day,
    mon: mon.charAt(0).toUpperCase() + mon.slice(1)
  };
  if (_fmtDayChipResultCache.size > 200) _fmtDayChipResultCache.clear();
  _fmtDayChipResultCache.set(cacheKey, out);
  return out;
}

export const nowTimeInTz = (tz, now = new Date()) => parts(now, tz).time;
export const addDays = (dStr, n, tz) => parts(new Date(toUtc(dStr, '12:00', tz).getTime() + n * 86400000), tz).date;
export const toM = (s) => {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + m;
};
export const toH = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/**
 * Computes signed calendar day difference between targetDate and baseDate (target - base).
 * Returns +1 when targetDate is the next day, -1 when previous day, 0 when same day.
 */
export function calendarDayDiff(baseDateStr, targetDateStr) {
  if (!baseDateStr || !targetDateStr || baseDateStr === targetDateStr) return 0;
  const [by, bm, bd] = baseDateStr.split('-').map(Number);
  const [ty, tm, td] = targetDateStr.split('-').map(Number);
  const bMs = Date.UTC(by, bm - 1, bd);
  const tMs = Date.UTC(ty, tm - 1, td);
  return Math.round((tMs - bMs) / 86400000);
}

export function formatDayOffsetBadge(dayDiff) {
  if (!dayDiff) return '';
  return dayDiff > 0 ? `+${dayDiff}d` : `${dayDiff}d`;
}

export function getDowInTz(dateStr, tz = ARG_TZ) {
  const noon = toUtc(dateStr, '12:00', tz);
  return new Date(noon.getTime() + tzOffset(noon, tz)).getUTCDay();
}

export function getCurrentWeekBounds(tz = ARG_TZ, now = new Date()) {
  const todayStr = parts(now, tz).date;
  const dow = getDowInTz(todayStr, tz);
  const daysSinceMon = (dow + 6) % 7;
  const monStr = addDays(todayStr, -daysSinceMon, tz);
  const nextMonStr = addDays(monStr, 7, tz);
  return {
    startDate: monStr,
    endDate: addDays(monStr, 6, tz),
    startMs: toUtc(monStr, '00:00', tz).getTime(),
    endMs: toUtc(nextMonStr, '00:00', tz).getTime()
  };
}

export function isInCurrentWeek(iso, tz = ARG_TZ, now = new Date()) {
  const ms = new Date(iso).getTime();
  const wk = getCurrentWeekBounds(tz, now);
  return ms >= wk.startMs && ms < wk.endMs;
}

export function isActiveAppointmentStatus(status) {
  return !INACTIVE_APPT_STATUSES.has(status);
}

export function isFutureActive(a, nowMs = Date.now()) {
  return Boolean(a && isActiveAppointmentStatus(a.status) && new Date(a.end).getTime() > nowMs);
}

export function visibleApptsList(appts, now = new Date()) {
  const wk = getCurrentWeekBounds(ARG_TZ, now);
  const nowMs = now.getTime();
  return appts.filter((a) => {
    const startMs = new Date(a.start).getTime();
    const endMs = new Date(a.end).getTime();
    if (startMs >= wk.startMs && startMs < wk.endMs) return true;
    if (endMs > nowMs && a.status !== 'Cancelado') return true;
    return false;
  });
}

export function hasOverlap(startIso, endIso, excludeId = null, sourceList = []) {
  const s = new Date(startIso).getTime();
  const e = new Date(endIso).getTime();
  return sourceList.some(
    (a) =>
      a.status !== 'Cancelado' &&
      a.id !== excludeId &&
      s < new Date(a.end).getTime() &&
      e > new Date(a.start).getTime()
  );
}

/**
 * Generates available booking slots for `targetTz`, sorted chronologically and deduplicated
 * even if weekly schedule blocks overlap.
 */
export function getFreeSlotsFor({
  rules,
  busySlots,
  targetTz,
  excludeId = null,
  checkMinHours = true,
  now = new Date()
}) {
  const r = rules;
  if (!r || !r.weekly || !targetTz) return [];
  const duration = Number(r.duration);
  const buffer = Number(r.buffer);
  const minHours = Number(r.minHours);
  const maxDays = Number(r.maxDays);
  if (
    !Number.isFinite(duration) ||
    !Number.isFinite(buffer) ||
    !Number.isFinite(minHours) ||
    !Number.isFinite(maxDays) ||
    duration <= 0 ||
    maxDays <= 0
  ) {
    return [];
  }
  const step = duration + buffer;
  if (step <= 0) return [];
  const nowMs = now.getTime();
  const noticeMs = checkMinHours ? minHours * 3600000 : Math.min(minHours * 3600000, 1800000);
  const minMs = nowMs + noticeMs;
  const maxMs = nowMs + maxDays * 86400000;
  const durMs = duration * 60000;
  const today = parts(now, ARG_TZ).date;
  const blockedSet = new Set(r.blocked || []);
  const sameTz = targetTz === ARG_TZ;

  // Pre-parse active immediate availability windows (newly added days/blocks bypass minHours from now onward)
  const activeImmediateWindows = [];
  if (noticeMs > 0 && Array.isArray(r.immediateWindows) && r.immediateWindows.length > 0) {
    for (let i = 0; i < r.immediateWindows.length; i++) {
      const w = r.immediateWindows[i];
      if (!w?.start || !w?.end) continue;
      const ws = Date.parse(w.start);
      const we = Date.parse(w.end);
      if (Number.isFinite(ws) && Number.isFinite(we) && ws < we && we > nowMs && ws < maxMs + durMs) {
        activeImmediateWindows.push({ startMs: ws, endMs: we });
      }
    }
  }

  // Pre-parse active busy ranges once for O(1) numeric comparison inside the loop
  const activeBusy = [];
  if (Array.isArray(busySlots)) {
    for (let i = 0; i < busySlots.length; i++) {
      const a = busySlots[i];
      if (!a || a.status === 'Cancelado' || a.id === excludeId) continue;
      const bs = new Date(a.start).getTime();
      const be = new Date(a.end).getTime();
      if (be > minMs && bs < maxMs + durMs) {
        activeBusy.push({ startMs: bs, endMs: be });
      }
    }
  }

  const list = [];
  const seenStarts = new Set();

  for (let i = 0; i <= maxDays + 1; i++) {
    const dStr = addDays(today, i, ARG_TZ);
    if (blockedSet.has(dStr)) continue;
    const dow = getDowInTz(dStr, ARG_TZ);
    const dayR = r.weekly[dow] || r.weekly[String(dow)];
    if (!dayR || !dayR.on) continue;

    const sortedBlocks = (dayR.blocks || [])
      .filter((b) => b?.start && b?.end)
      .sort((a, b) => toM(a.start) - toM(b.start));
    for (const b of sortedBlocks) {
      const startMin = toM(b.start);
      const endMin = toM(b.end);
      if (startMin >= endMin) continue;
      for (let m = startMin; m + duration <= endMin; m += step) {
        const sUtc = toUtc(dStr, toH(m), ARG_TZ);
        const sMs = sUtc.getTime();
        if (sMs > maxMs) continue;
        const eMs = sMs + durMs;
        if (sMs < minMs) {
          if (sMs < nowMs || activeImmediateWindows.length === 0) continue;
          let inImmediate = false;
          for (let k = 0; k < activeImmediateWindows.length; k++) {
            if (sMs < activeImmediateWindows[k].endMs && eMs > activeImmediateWindows[k].startMs) {
              inImmediate = true;
              break;
            }
          }
          if (!inImmediate) continue;
        }
        if (seenStarts.has(sMs)) continue;

        let overlaps = false;
        for (let j = 0; j < activeBusy.length; j++) {
          if (sMs < activeBusy[j].endMs && eMs > activeBusy[j].startMs) {
            overlaps = true;
            break;
          }
        }
        if (overlaps) continue;

        seenStarts.add(sMs);
        const startIso = sUtc.toISOString();
        const endIso = new Date(eMs).toISOString();
        const pA = parts(sUtc, ARG_TZ);
        const pC = sameTz ? pA : parts(sUtc, targetTz);
        const cliVsArgDiff = sameTz ? 0 : calendarDayDiff(pA.date, pC.date);
        const argVsCliDiff = sameTz ? 0 : -cliVsArgDiff;
        list.push({
          start: startIso,
          end: endIso,
          argDate: pA.date,
          argTime: pA.time,
          cliDate: pC.date,
          cliTime: pC.time,
          cliMins: pC.mins,
          diffDay: !sameTz && pA.date !== pC.date,
          cliVsArgDiff,
          argVsCliDiff
        });
      }
    }
  }
  return list.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
}

/**
 * Builds candidate occurrences for a single or recurring (weekly/biweekly) session series.
 */
export function buildSeriesOccurrencesFor({ rules, startUtc, modality, count, slotSource = [], targetTz = ARG_TZ }) {
  const duration = Number(rules?.duration);
  if (!Number.isFinite(duration) || duration <= 0) return [];
  const blockedList = Array.isArray(rules?.blocked) ? rules.blocked : [];
  if (modality === 'suelta') {
    const endIso = new Date(new Date(startUtc).getTime() + duration * 60000).toISOString();
    const pA = parts(startUtc, ARG_TZ);
    const pC = parts(startUtc, targetTz);
    return [
      {
        dateStr: pA.date,
        cliDateStr: pC.date,
        cliTime: pC.time,
        argTime: pA.time,
        start: startUtc,
        end: endIso,
        conflict: hasOverlap(startUtc, endIso, null, slotSource),
        blocked: blockedList.includes(pA.date)
      }
    ];
  }
  const stepDays = modality === 'quincenal' ? 14 : 7;
  const pArg = parts(startUtc, ARG_TZ);
  const res = [];
  for (let i = 0; i < count; i++) {
    const dStr = addDays(pArg.date, i * stepDays, ARG_TZ);
    const sUtc = toUtc(dStr, pArg.time, ARG_TZ);
    const eUtc = new Date(sUtc.getTime() + duration * 60000);
    const pC = parts(sUtc, targetTz);
    res.push({
      dateStr: dStr,
      cliDateStr: pC.date,
      cliTime: pC.time,
      argTime: pArg.time,
      start: sUtc.toISOString(),
      end: eUtc.toISOString(),
      blocked: blockedList.includes(dStr),
      conflict: hasOverlap(sUtc.toISOString(), eUtc.toISOString(), null, slotSource)
    });
  }
  return res;
}

/**
 * Evaluates whether a student can cancel or reschedule a given appointment under `minHours`.
 */
export function canStudentModifyAppointment(appt, minHours, nowMs = Date.now()) {
  if (!appt || appt.status === 'Cancelado') return { allowed: false, reason: 'cancelled', hoursUntil: 0 };
  const hoursUntil = (new Date(appt.start).getTime() - nowMs) / 3600000;
  if (hoursUntil < minHours) {
    return { allowed: false, reason: 'too_soon', hoursUntil };
  }
  return { allowed: true, reason: null, hoursUntil };
}

/**
 * Computes which appointments are affected by a cancellation and whether the student's
 * processStatus should transition to 'Alta'.
 */
export function evaluateCancellationPlan({ appts, targetAppt, scope = 'one', isLast = false, nowMs = Date.now() }) {
  if (!targetAppt) return { affected: [], remainingFutureCount: 0, nextProcessStatus: null };
  let affected = [];
  if (scope === 'series' && targetAppt.seriesId) {
    const tMs = new Date(targetAppt.start).getTime();
    affected = appts.filter(
      (x) =>
        x.seriesId === targetAppt.seriesId &&
        new Date(x.start).getTime() >= tMs &&
        x.status !== 'Cancelado'
    );
  } else {
    affected = [targetAppt];
  }

  const affectedIds = new Set(affected.map((x) => x.id));
  const remainingFutureCount = appts.filter(
    (x) => x.studentId === targetAppt.studentId && !affectedIds.has(x.id) && isFutureActive(x, nowMs)
  ).length;

  const nextProcessStatus = isLast && remainingFutureCount === 0 ? 'Alta' : null;
  return { affected, remainingFutureCount, nextProcessStatus };
}

// --- WhatsApp, Google Calendar e ICS ---
export function getCleanWhatsAppNumber(rules) {
  const digits = String(rules?.whatsappNumber || '').replace(/\D/g, '');
  return digits.length >= 8 && digits.length <= 15 ? digits : '';
}

export function buildWhatsAppReminderTextFor({ appt, student, fallbackTz = ARG_TZ }) {
  const tz = appt.tz || fallbackTz;
  const pC = parts(appt.start, tz);
  const pA = parts(appt.start, ARG_TZ);
  const nombre = student ? fullName(student) : '';
  const fecha = fmtDate(pC.date, tz, true).toLowerCase().replace(',', '');
  const fechaArg = fmtDate(pA.date, ARG_TZ, true).toLowerCase().replace(',', '');
  const refArg = tz !== ARG_TZ
    ? (pA.date !== pC.date ? ` (${fechaArg} a las ${pA.time} hs Argentina)` : ` (${pA.time} hs Argentina)`)
    : '';
  return `Hola Flavia, soy ${nombre}, reservé un turno para el ${fecha} a las ${pC.time} hs${refArg}.`;
}

export function buildWhatsAppReminderUrlFor({ appt, student, rules, fallbackTz = ARG_TZ }) {
  const cleanNum = getCleanWhatsAppNumber(rules);
  if (!appt || !cleanNum) return '#';
  const text = buildWhatsAppReminderTextFor({ appt, student, fallbackTz });
  return `https://wa.me/${cleanNum}?text=${encodeURIComponent(text)}`;
}

export function toCalUtc(iso) {
  return new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

export function buildGoogleCalendarUrlFor({ appt, fallbackTz = ARG_TZ }) {
  if (!appt) return '#';
  const tz = appt.tz || fallbackTz;
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: 'Sesión de Terapia Familiar y Consejería · Flavia Intorre',
    dates: `${toCalUtc(appt.start)}/${toCalUtc(appt.end)}`,
    ctz: tz,
    details: appt.note ? `Nota: ${appt.note}` : 'Sesión online con Flavia Intorre.'
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function escapeIcsText(str) {
  return String(str || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

/**
 * Generates an RFC 5545 .ics calendar file for Apple Calendar, Outlook, and mobile calendars.
 */
export function buildIcsContent({ appt, student, now = new Date(), countries = [] }) {
  if (!appt) return '';
  const tz = appt.tz || ARG_TZ;
  const pA = parts(appt.start, ARG_TZ);
  const pC = parts(appt.start, tz);
  const uid = `${appt.id || 'turno'}@consejeriafamiliar.online`;
  const summary = 'Sesión de Terapia Familiar y Consejería · Flavia Intorre';
  const detailsParts = [
    student ? `Consultante: ${fullName(student)}` : null,
    `Horario local (${meta(tz, countries).short}): ${pC.time} hs`,
    tz !== ARG_TZ ? `Referencia Argentina: ${pA.time} hs${pA.date !== pC.date ? ` (${fmtDate(pA.date, ARG_TZ)})` : ''}` : null,
    appt.modality === 'fija' ? `Modalidad: Fija ${appt.recurrence || ''}`.trim() : 'Modalidad: Sesión suelta',
    appt.note ? `Nota: ${appt.note}` : null
  ].filter(Boolean);

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Flavia Intorre//Terapia Familiar y Consejeria Online//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${escapeIcsText(uid)}`,
    `DTSTAMP:${toCalUtc(now.toISOString())}`,
    `DTSTART:${toCalUtc(appt.start)}`,
    `DTEND:${toCalUtc(appt.end)}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(detailsParts.join('\n'))}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT30M',
    'ACTION:DISPLAY',
    'DESCRIPTION:Recordatorio de sesión online en 30 minutos',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n');
}

// --- Nuevas funciones analíticas y de filtrado para Admin ---

/**
 * Filters students by search query (name, DNI, email, country) and process status ('all' | 'Activo' | 'Alta').
 */
export function filterStudentsList(students, { query = '', status = 'all', countries = [] } = {}) {
  const q = String(query || '').trim().toLowerCase();
  return students.filter((s) => {
    if (status && status !== 'all' && s.processStatus !== status) return false;
    if (!q) return true;
    const country = meta(s.residenceTz, countries);
    const haystack = [
      fullName(s),
      s.dni,
      s.email,
      country.name,
      country.short,
      s.notes || ''
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

/**
 * Computes real-time clinical dashboard summary metrics for the admin panel.
 */
export function computeAdminSummary({ students = [], appts = [], now = new Date() }) {
  const todayArg = parts(now, ARG_TZ).date;
  const nowMs = now.getTime();
  const activeAppts = appts.filter((a) => a.status !== 'Cancelado');
  const todayCount = activeAppts.filter((a) => parts(a.start, ARG_TZ).date === todayArg).length;
  const weekCount = activeAppts.filter((a) => isInCurrentWeek(a.start, ARG_TZ, now)).length;
  const activeStudentsCount = students.filter((s) => s.processStatus === 'Activo').length;
  const upcoming = activeAppts
    .filter((a) => new Date(a.end).getTime() > nowMs)
    .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());
  const nextAppt = upcoming[0] || null;
  const nextStudent = nextAppt ? students.find((s) => s.id === nextAppt.studentId) || null : null;

  return {
    todayCount,
    weekCount,
    activeStudentsCount,
    totalStudentsCount: students.length,
    nextAppt,
    nextStudent
  };
}

/**
 * Builds a clean plain-text daily agenda summary for copying or sending to WhatsApp.
 */
export function buildDailyAgendaSummaryText({ dateStr, appts = [], students = [], countries = [] }) {
  const dayActive = appts
    .filter((a) => a.status !== 'Cancelado' && parts(a.start, ARG_TZ).date === dateStr)
    .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());
  const header = `Agenda ${fmtDate(dateStr, ARG_TZ, true)} (Hora Argentina):`;
  if (dayActive.length === 0) return `${header}\nSin sesiones agendadas.`;
  const lines = dayActive.map((a) => {
    const st = students.find((s) => s.id === a.studentId);
    const pA = parts(a.start, ARG_TZ);
    const pC = parts(a.start, a.tz || ARG_TZ);
    const loc = a.tz && a.tz !== ARG_TZ
      ? ` · ${pC.time} hs ${meta(a.tz, countries).short}${pC.date !== pA.date ? ` (${fmtDate(pC.date, a.tz)})` : ''}`
      : '';
    const mod = a.modality === 'fija' ? `Fija ${a.recurrence}` : 'Suelta';
    return `- ${pA.time} hs · ${fullName(st)} (${mod}${loc})`;
  });
  return `${header}\n${lines.join('\n')}`;
}

/**
 * Checks whether a proposed weekly block overlaps any other existing block on the same day.
 */
export function hasWeeklyBlockOverlap(blocks, candidate, ignoreIdx = -1) {
  const cStart = toM(candidate.start);
  const cEnd = toM(candidate.end);
  if (cStart >= cEnd) return true;
  return (blocks || []).some((b, idx) => {
    if (idx === ignoreIdx) return false;
    return cStart < toM(b.end) && cEnd > toM(b.start);
  });
}

/**
 * Returns a deep clone of a clinic rules object so proposed edits can be evaluated
 * without mutating live state.
 */
export function cloneRules(rules) {
  if (!rules || typeof rules !== 'object') return emptyRules();
  const weekly = {};
  for (let d = 0; d <= 6; d++) {
    const src = rules?.weekly?.[d] || rules?.weekly?.[String(d)] || { on: false, blocks: [] };
    weekly[d] = {
      on: Boolean(src.on),
      blocks: Array.isArray(src.blocks)
        ? src.blocks.map((b) => ({ start: String(b.start), end: String(b.end) }))
        : []
    };
  }
  return {
    ...emptyRules(),
    ...rules,
    blocked: Array.isArray(rules?.blocked) ? [...rules.blocked] : [],
    countries: normalizeCountriesList(rules?.countries, MAX_COUNTRIES),
    immediateWindows: Array.isArray(rules?.immediateWindows)
      ? rules.immediateWindows
        .filter((w) => w && typeof w.start === 'string' && typeof w.end === 'string')
        .map((w) => ({ start: String(w.start), end: String(w.end) }))
      : [],
    weekly
  };
}

function mergeIntervalsMs(intervals) {
  if (!Array.isArray(intervals) || intervals.length === 0) return [];
  const sorted = intervals
    .filter((iv) => Number.isFinite(iv.startMs) && Number.isFinite(iv.endMs) && iv.startMs < iv.endMs)
    .sort((a, b) => (a.startMs !== b.startMs ? a.startMs - b.startMs : a.endMs - b.endMs));
  if (sorted.length === 0) return [];
  const merged = [{ startMs: sorted[0].startMs, endMs: sorted[0].endMs }];
  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i];
    const last = merged[merged.length - 1];
    if (cur.startMs <= last.endMs) {
      if (cur.endMs > last.endMs) last.endMs = cur.endMs;
    } else {
      merged.push({ startMs: cur.startMs, endMs: cur.endMs });
    }
  }
  return merged;
}

function subtractIntervalsMs(source, remove) {
  let current = mergeIntervalsMs(source);
  const cuts = mergeIntervalsMs(remove);
  if (current.length === 0 || cuts.length === 0) return current;
  for (const cut of cuts) {
    const next = [];
    for (const iv of current) {
      if (cut.endMs <= iv.startMs || cut.startMs >= iv.endMs) {
        next.push(iv);
      } else {
        if (iv.startMs < cut.startMs) next.push({ startMs: iv.startMs, endMs: cut.startMs });
        if (cut.endMs < iv.endMs) next.push({ startMs: cut.endMs, endMs: iv.endMs });
      }
    }
    current = next;
    if (current.length === 0) break;
  }
  return current;
}

function intersectIntervalsMs(listA, listB) {
  const a = mergeIntervalsMs(listA);
  const b = mergeIntervalsMs(listB);
  const out = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const startMs = Math.max(a[i].startMs, b[j].startMs);
    const endMs = Math.min(a[i].endMs, b[j].endMs);
    if (startMs < endMs) out.push({ startMs, endMs });
    if (a[i].endMs < b[j].endMs) i++;
    else j++;
  }
  return out;
}

function getActiveRuleIntervalsForDateMs(rules, dateStr) {
  if (!rules || !rules.weekly || !dateStr) return [];
  if (Array.isArray(rules.blocked) && rules.blocked.includes(dateStr)) return [];
  const dow = getDowInTz(dateStr, ARG_TZ);
  const dayR = rules.weekly[dow] || rules.weekly[String(dow)];
  if (!dayR || !dayR.on || !Array.isArray(dayR.blocks)) return [];
  const out = [];
  for (const b of dayR.blocks) {
    if (!b?.start || !b?.end) continue;
    const sm = toM(b.start);
    const em = toM(b.end);
    if (!Number.isFinite(sm) || !Number.isFinite(em) || sm >= em) continue;
    const startMs = toUtc(dateStr, b.start, ARG_TZ).getTime();
    const endMs =
      b.end === '24:00'
        ? toUtc(addDays(dateStr, 1, ARG_TZ), '00:00', ARG_TZ).getTime()
        : toUtc(dateStr, b.end, ARG_TZ).getTime();
    if (startMs < endMs) out.push({ startMs, endMs });
  }
  return mergeIntervalsMs(out);
}

/**
 * Normalizes immediate availability windows: validates ISO boundaries, optionally purges
 * windows that already ended before `now`, merges overlapping/adjacent ranges, and caps
 * the list to `maxCount` (default 60).
 */
export function normalizeImmediateWindows(list = [], now = null, maxCount = MAX_IMMEDIATE_WINDOWS) {
  if (!Array.isArray(list) || list.length === 0) return [];
  const nowMs = now === null || now === undefined
    ? NaN
    : (now instanceof Date ? now.getTime() : Number(now));
  const raw = [];
  for (const item of list) {
    if (!item?.start || !item?.end) continue;
    const startMs = Date.parse(String(item.start));
    const endMs = Date.parse(String(item.end));
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs >= endMs) continue;
    if (Number.isFinite(nowMs) && endMs <= nowMs) continue;
    raw.push({ startMs, endMs });
  }
  return mergeIntervalsMs(raw)
    .slice(0, maxCount)
    .map(({ startMs, endMs }) => ({
      start: new Date(startMs).toISOString(),
      end: new Date(endMs).toISOString()
    }));
}

/**
 * Computes updated `immediateWindows` when rules transition from `prevRules` to `nextRules`
 * at `now`. Newly opened days/blocks/unblocked dates inside the `minHours` horizon become
 * available immediately from `now` onward, while removed/shrunk/blocked ranges are clipped
 * and expired windows are purged.
 */
export function mergeImmediateWindowsForRulesChange({
  prevRules = null,
  nextRules,
  now = new Date(),
  maxCount = MAX_IMMEDIATE_WINDOWS
}) {
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  if (!nextRules || !Number.isFinite(nowMs)) return [];

  // 1) Preserve existing non-expired windows, clipped to what remains active under nextRules
  const rawExisting = normalizeImmediateWindows(
    nextRules.immediateWindows ?? prevRules?.immediateWindows ?? [],
    nowMs,
    maxCount
  );
  const clippedExisting = [];
  for (const w of rawExisting) {
    const ws = Date.parse(w.start);
    const we = Date.parse(w.end);
    const clampedStart = Math.max(ws, nowMs);
    if (clampedStart >= we) continue;
    const startDate = parts(new Date(clampedStart), ARG_TZ).date;
    const endDate = parts(new Date(we - 1), ARG_TZ).date;
    const activeForSpan = [];
    let dStr = startDate;
    for (let guard = 0; guard < 16 && dStr <= endDate; guard++) {
      activeForSpan.push(...getActiveRuleIntervalsForDateMs(nextRules, dStr));
      dStr = addDays(dStr, 1, ARG_TZ);
    }
    clippedExisting.push(...intersectIntervalsMs([{ startMs: clampedStart, endMs: we }], activeForSpan));
  }

  // 2) Add newly opened intervals inside the minHours notice horizon starting from nowMs
  const newlyAdded = [];
  const minHours = Number(nextRules.minHours);
  const maxDays = Number(nextRules.maxDays);
  const noticeMs = Number.isFinite(minHours) && minHours > 0 ? minHours * 3600000 : 0;
  const maxMs = Number.isFinite(maxDays) && maxDays > 0 ? nowMs + maxDays * 86400000 : NaN;

  if (noticeMs > 0 && Number.isFinite(maxMs)) {
    const horizonEndMs = Math.min(nowMs + noticeMs, maxMs);
    const todayArg = parts(new Date(nowMs), ARG_TZ).date;
    const horizonEndDateArg = parts(new Date(horizonEndMs), ARG_TZ).date;

    let dStr = todayArg;
    for (let guard = 0; guard < 12 && dStr <= horizonEndDateArg; guard++) {
      const nextDay = getActiveRuleIntervalsForDateMs(nextRules, dStr)
        .filter((iv) => iv.endMs > nowMs)
        .map((iv) => ({ startMs: Math.max(iv.startMs, nowMs), endMs: Math.min(iv.endMs, maxMs) }))
        .filter((iv) => iv.startMs < iv.endMs);

      const prevDay = prevRules
        ? getActiveRuleIntervalsForDateMs(prevRules, dStr)
          .filter((iv) => iv.endMs > nowMs)
          .map((iv) => ({ startMs: Math.max(iv.startMs, nowMs), endMs: Math.min(iv.endMs, maxMs) }))
          .filter((iv) => iv.startMs < iv.endMs)
        : [];

      const addedDay = subtractIntervalsMs(nextDay, prevDay);
      for (const iv of addedDay) {
        if (iv.startMs < horizonEndMs && iv.startMs < iv.endMs) {
          newlyAdded.push(iv);
        }
      }
      dStr = addDays(dStr, 1, ARG_TZ);
    }
  }

  return mergeIntervalsMs([...clippedExisting, ...newlyAdded])
    .slice(0, maxCount)
    .map(({ startMs, endMs }) => ({
      start: new Date(startMs).toISOString(),
      end: new Date(endMs).toISOString()
    }));
}

/**
 * Normalizes blocked dates: validates YYYY-MM-DD, purges dates strictly before `todayArg`,
 * deduplicates, sorts chronologically, and caps to `maxCount` (default 60).
 */
export function purgePastBlockedDates(
  blocked = [],
  todayArg = parts(new Date(), ARG_TZ).date,
  maxCount = MAX_BLOCKED_DATES
) {
  const validRe = /^\d{4}-\d{2}-\d{2}$/;
  const unique = new Set();
  for (const item of Array.isArray(blocked) ? blocked : []) {
    const d = String(item || '').trim();
    if (!validRe.test(d)) continue;
    if (todayArg && d < todayArg) continue;
    unique.add(d);
  }
  return [...unique].sort().slice(0, maxCount);
}

/**
 * Evaluates whether an appointment (start..end) complies with clinic availability rules
 * in Argentina base time (`ARG_TZ`), checking blocked dates, disabled weekdays, and
 * full containment within at least one active time block (including 24:00 end boundary).
 */
export function evaluateAppointmentAgainstRules(appt, rules) {
  const pStart = parts(appt.start, ARG_TZ);
  const pEnd = parts(appt.end, ARG_TZ);
  const argDate = pStart.date;
  const dow = getDowInTz(argDate, ARG_TZ);

  const dayDiff = calendarDayDiff(pStart.date, pEnd.date);
  const startMin = pStart.mins;
  let endMin = pEnd.mins;
  if (dayDiff === 1 && pEnd.mins === 0) {
    endMin = 1440;
  } else if (dayDiff > 0) {
    endMin = dayDiff * 1440 + pEnd.mins;
  }

  const base = {
    argDate,
    argStart: pStart.time,
    argEnd: endMin === 1440 ? '24:00' : pEnd.time,
    dow
  };

  if (Array.isArray(rules?.blocked) && rules.blocked.includes(argDate)) {
    return {
      compliant: false,
      reason: 'blocked_day',
      label: RULE_CONFLICT_LABELS.blocked_day,
      ...base
    };
  }

  const dayRule = rules?.weekly?.[dow] || rules?.weekly?.[String(dow)];
  if (!dayRule || !dayRule.on) {
    return {
      compliant: false,
      reason: 'day_disabled',
      label: RULE_CONFLICT_LABELS.day_disabled,
      ...base
    };
  }

  const blocks = Array.isArray(dayRule.blocks) ? dayRule.blocks : [];
  const fitsInBlock = blocks.some((b) => {
    if (!b?.start || !b?.end) return false;
    const bStart = toM(b.start);
    const bEnd = toM(b.end);
    return bStart < bEnd && startMin >= bStart && endMin <= bEnd;
  });

  if (!fitsInBlock) {
    return {
      compliant: false,
      reason: 'outside_hours',
      label: RULE_CONFLICT_LABELS.outside_hours,
      ...base
    };
  }

  return { compliant: true, reason: null, label: null, ...base };
}

/**
 * Computes active future appointments affected when transitioning from `currentRules`
 * to `nextRules` (or all currently non-compliant future active appointments when
 * `currentRules` is null). Never mutates appointments or rules.
 */
export function findAffectedAppointmentsForRulesChange({
  currentRules = null,
  nextRules,
  appts = [],
  students = [],
  now = new Date(),
  countries = null
}) {
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  const studentById = new Map(students.map((s) => [s.id, s]));
  const activeCountries = countries || nextRules?.countries || currentRules?.countries || [];

  const futureActive = (Array.isArray(appts) ? appts : [])
    .filter((a) => isFutureActive(a, nowMs))
    .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());

  const affected = [];
  const allNonCompliant = [];

  for (const appt of futureActive) {
    const nextEval = evaluateAppointmentAgainstRules(appt, nextRules);
    if (nextEval.compliant) continue;

    const student = studentById.get(appt.studentId) || null;
    const tz = appt.tz || student?.residenceTz || ARG_TZ;
    const pCli = parts(appt.start, tz);
    const entry = {
      appt,
      id: appt.id,
      studentId: appt.studentId,
      studentName: student ? fullName(student) : 'Consultante',
      countryShort: meta(tz, activeCountries).short,
      tz,
      cliDate: pCli.date,
      cliTime: pCli.time,
      isSeries: Boolean(appt.modality === 'fija' || appt.seriesId),
      seriesId: appt.seriesId || null,
      recurrence: appt.recurrence || null,
      ...nextEval
    };

    allNonCompliant.push(entry);

    if (!currentRules) {
      affected.push(entry);
    } else {
      const prevEval = evaluateAppointmentAgainstRules(appt, currentRules);
      if (prevEval.compliant || prevEval.reason !== nextEval.reason) {
        affected.push(entry);
      }
    }
  }

  const groupDates = (list) => {
    const byDate = new Map();
    for (const item of list) {
      const cur = byDate.get(item.argDate);
      if (cur) {
        cur.count += 1;
        cur.items.push(item);
      } else {
        byDate.set(item.argDate, { dateStr: item.argDate, count: 1, items: [item] });
      }
    }
    return [...byDate.values()].sort((a, b) => (a.dateStr < b.dateStr ? -1 : a.dateStr > b.dateStr ? 1 : 0));
  };

  const affectedDates = groupDates(affected);
  const allNonCompliantDates = groupDates(allNonCompliant);
  const seriesIds = new Set(affected.filter((x) => x.seriesId).map((x) => x.seriesId));
  const seriesOccurrencesCount = affected.filter((x) => x.isSeries).length;

  return {
    affected,
    affectedDates,
    allNonCompliant,
    allNonCompliantDates,
    count: affected.length,
    singleCount: affected.length - seriesOccurrencesCount,
    seriesOccurrencesCount,
    uniqueSeriesCount: seriesIds.size,
    firstAffectedDate: affectedDates[0]?.dateStr || null
  };
}

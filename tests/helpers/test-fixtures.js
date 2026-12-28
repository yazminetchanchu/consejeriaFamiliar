import { ARG_TZ } from '../../src/domain.js';

export const TEST_COUNTRIES = [
  { name: 'Argentina', short: 'Argentina', tz: ARG_TZ },
  { name: 'España', short: 'España', tz: 'Europe/Madrid' },
  { name: 'México', short: 'México', tz: 'America/Mexico_City' },
  { name: 'Estados Unidos', short: 'Estados Unidos', tz: 'America/New_York' },
  { name: 'Chile', short: 'Chile', tz: 'America/Santiago' },
  { name: 'Colombia', short: 'Colombia', tz: 'America/Bogota' },
  { name: 'Uruguay', short: 'Uruguay', tz: 'America/Montevideo' },
  { name: 'Reino Unido', short: 'Reino Unido', tz: 'Europe/London' },
  { name: 'Australia', short: 'Australia', tz: 'Australia/Sydney' }
];

export function makeTestRules(overrides = {}) {
  return {
    duration: 50,
    buffer: 10,
    minHours: 12,
    maxDays: 45,
    defaultFixedCount: 4,
    allowStudentFixed: true,
    whatsappNumber: '5491155554444',
    blocked: [],
    countries: TEST_COUNTRIES.map((c) => ({ name: c.name, short: c.name, tz: c.tz })),
    weekly: {
      1: { on: true, blocks: [{ start: '09:00', end: '13:00' }, { start: '15:00', end: '19:00' }] },
      2: { on: true, blocks: [{ start: '09:00', end: '13:00' }, { start: '15:00', end: '18:00' }] },
      3: { on: true, blocks: [{ start: '09:00', end: '13:00' }, { start: '15:00', end: '19:00' }] },
      4: { on: true, blocks: [{ start: '10:00', end: '14:00' }, { start: '18:00', end: '23:00' }] },
      5: { on: true, blocks: [{ start: '09:00', end: '14:00' }] },
      6: { on: false, blocks: [{ start: '10:00', end: '13:00' }] },
      0: { on: false, blocks: [] }
    },
    ...overrides
  };
}

/**
 * The English interface: the language is chosen once per page load from localStorage, so these
 * tests load the modules afresh with 'en' stored. The other test files run in Spanish, the default.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';

type Format = typeof import('../src/i18n/format');
type Names = typeof import('../src/i18n/names');
type I18n = typeof import('../src/i18n');

let f: Format;
let n: Names;
let i18n: I18n;

const AR = 'America/Argentina/Buenos_Aires';
const ms = (iso: string) => Date.parse(iso);

beforeAll(async () => {
  vi.resetModules();
  vi.stubGlobal('localStorage', { getItem: (k: string) => (k === 'onda-corta:lang' ? 'en' : null), setItem: () => {} });
  vi.stubGlobal('fetch', async (url: string) => {
    try {
      const text = readFileSync(`public/${String(url).replace(/^\/?/, '')}`, 'utf8');
      return { ok: true, json: async () => JSON.parse(text) };
    } catch {
      return { ok: false, json: async () => null };
    }
  });
  i18n = await import('../src/i18n');
  f = await import('../src/i18n/format');
  n = await import('../src/i18n/names');
});

describe('English interface', () => {
  it('is chosen from the stored language, and offers Spanish', () => {
    expect(i18n.lang).toBe('en');
    expect(i18n.ui.inOwnLanguage).toBe('In English');
    expect(i18n.otherLang).toMatchObject({ lang: 'es', name: 'Español', long: 'Cambiar a español' });
  });

  it('writes frequencies without a thousands separator and decimals with a point', () => {
    expect(f.formatKhz(9650)).toBe('9650');
    expect(f.formatKhz(13760)).toBe('13760');
    expect(f.formatKhz(6765.1)).toBe('6765.1');
    expect(f.formatKm(12412.4)).toBe('12,410 km');
    expect(f.formatCoords(-38.0055, -57.5426)).toBe('38.01° S · 57.54° W');
  });

  it('says when a broadcast ends or switches language', () => {
    const now = ms('2025-06-10T20:00:00Z'); // 17:00 in Buenos Aires
    expect(f.endLabel(ms('2025-06-10T22:00:00Z'), now, AR)).toBe('Until 19:00');
    expect(f.endLabel(ms('2025-06-11T05:00:00Z'), now, AR)).toBe('Until tomorrow at 02:00');
    expect(f.endLabel(ms('2025-06-11T03:00:00Z'), now, AR)).toBe('Until midnight');
    expect(f.endLabel(ms('2025-06-14T13:00:00Z'), now, AR)).toBe('Until Saturday at 10:00');
    expect(f.endLabel(null, now, AR)).toBe('Around the clock');
    const english = n.languageList(['E'], {}, true);
    expect(f.switchLabel(english, ms('2025-06-10T21:30:00Z'), now, AR)).toBe('Switches to English at 18:30');
  });

  it('says when a forecast storm happens, naming its day once', () => {
    const BER = 'Europe/Berlin';
    const now = ms('2026-12-20T12:00:00Z'); // 13:00 in Heidelberg
    const ahead = (start: string, end: string | null) =>
      f.stormLabel({ kind: 'ahead', startMs: ms(start), endMs: end ? ms(end) : null, maxKp: 5 }, now, BER);
    expect(ahead('2026-12-21T03:00:00Z', '2026-12-21T06:00:00Z')).toBe(
      'A minor geomagnetic storm is forecast between 04:00 and 07:00 tomorrow (predicted Kp index: up to 5.0). ' +
        'During those hours reception may be worse than estimated, especially on paths that pass near the poles.',
    );
    expect(ahead('2026-12-20T18:00:00Z', '2026-12-21T06:00:00Z')).toContain('is forecast from 19:00 until tomorrow at 07:00 (');
    expect(ahead('2026-12-20T18:00:00Z', '2026-12-20T21:00:00Z')).toContain('is forecast from 19:00 until 22:00 (');
    expect(ahead('2026-12-21T03:00:00Z', null)).toContain('is forecast from tomorrow at 04:00 (');
  });

  it('says why listings are counted apart', () => {
    expect(i18n.ui.countUncertain(1)).toBe(' and 1 that may not be on the air or whose reception can’t be estimated');
    expect(i18n.ui.countUncertain(2)).toBe(' and 2 that may not be on the air or whose reception can’t be estimated');
  });

  it('keeps the capitals of language and weekday names', () => {
    expect(n.languageList(['E', 'F'], {})).toBe('English and French');
    expect(n.languageList(['S', 'Q', 'AY'], {}, true)).toBe('Spanish, Quechua and Aymara');
    expect(f.weekdaysLabel([1, 3, 5])).toBe('Monday, Wednesday and Friday');
    expect(f.weekdaysLabel([1, 2, 3, 4, 5])).toBe('Monday to Friday');
    expect(f.weekdaysLabel([1, 2, 3, 4, 5, 6, 7])).toBe('Every day');
    expect(f.formatPeriod('2024-05-01', '2024-07-17')).toBe('1 May to 17 July 2024');
    expect(f.formatMonth('2025-07')).toBe('July 2025');
  });

  it('filters by English broadcasts', () => {
    expect(n.inOwnLanguage(['E'])).toBe(true);
    expect(n.inOwnLanguage(['S'])).toBe(false);
  });

  it('names countries, stations and target areas in English', () => {
    expect(n.countryName('D')).toBe('Germany');
    expect(n.countryName('ARG')).toBe('Argentina');
    expect(n.countryName('BIH')).toBe('Bosnia and Herzegovina');
    expect(n.countryName('ALS')).toBe('Alaska (USA)');
    expect(n.isoCountryName('LC')).toBe('Saint Lucia');
    expect(n.isoCountryName('CD')).toBe('DR Congo');
    expect(n.stationDisplayName('Radio Vaticana')).toBe('Vatican Radio');
    expect(n.stationDisplayName('China Radio Int.')).toBe('China Radio International');
    expect(n.stationDisplayName('CNR 1 Voice of China')).toBe('China National Radio 1');
    expect(n.stationDisplayName('LRA36 RN Arcangel')).toBe('LRA36 Radio Nacional Arcángel San Gabriel (Argentine Antarctica)');
    expect(n.targetName('Car')).toBe('Caribbean');
    expect(n.targetName('D')).toBe('Germany');
  });

  it('keeps the Argentine names of the islands of the South Atlantic', () => {
    expect(n.isoCountryName('FK')).toBe('Islas Malvinas');
    expect(n.countryName('FLK')).toBe('Islas Malvinas');
    expect(n.isoCountryName('GS')).toBe('Islas Georgias del Sur y Sandwich del Sur');
    expect(n.countryName('SGA')).toBe('Islas Georgias del Sur');
    expect(n.countryName('SSI')).toBe('Islas Sandwich del Sur');
    expect(n.countryName('SOK')).toBe('Islas Orcadas del Sur');
  });

  it('shows locations in English, whatever language they were saved in', () => {
    const base = { label: 'Múnich, Alemania', lat: 48.14, lon: 11.58, timeZone: 'Europe/Berlin' };
    expect(n.locationLabel({ ...base, name: { place: { es: 'Múnich', en: 'Munich' }, country: 'DE' } })).toBe('Munich, Germany');
    expect(n.locationLabel({ ...base, name: { place: { es: 'Heidelberg' }, country: 'DE' } })).toBe(
      'Heidelberg, Germany',
    );
    expect(n.locationLabel({ ...base, name: { place: { es: 'Balcarce' }, country: 'AR', near: true } })).toBe(
      'Near Balcarce, Argentina',
    );
    expect(n.locationLabel({ ...base, lat: -45, lon: -30, name: { coords: 'device' } })).toBe('My location (45.00° S · 30.00° W)');
    expect(n.locationLabel({ ...base, lat: -45, lon: -30, name: { coords: 'custom' } })).toBe('Custom location (45.00° S · 30.00° W)');
    // Saved before labels followed the language: shown as saved.
    expect(n.locationLabel(base)).toBe('Múnich, Alemania');
  });

  it('guesses the place of the time zone in English', async () => {
    const { zoneLocation } = await import('../src/geo/zone-location');
    const table = JSON.parse(readFileSync('public/geo/zones.json', 'utf8'));
    expect(zoneLocation(table, 'Europe/Berlin')?.label).toBe('Berlin, Germany');
    expect(zoneLocation(table, 'America/Argentina/Cordoba')?.label).toBe('Córdoba, Argentina');
    expect(zoneLocation(table, 'Atlantic/Stanley')?.label).toBe('Puerto Argentino, Islas Malvinas');
  });

  it('finds places by their English or Spanish names and shows the English one', async () => {
    const { searchPlaces } = await import('../src/geo/place-search');
    const first = async (q: string) => (await searchPlaces(q))[0];
    expect(await first('Munich')).toMatchObject({ name: 'Munich', admin1: 'Bavaria', country: 'DE', names: { es: 'Múnich', en: 'Munich' } });
    expect(await first('Múnich')).toMatchObject({ name: 'Munich' });
    expect(await first('Mar del Plata')).toMatchObject({ name: 'Mar del Plata', admin1: 'Buenos Aires', names: { es: 'Mar del Plata' } });
    // Accents of Spanish-speaking countries, which GeoNames leaves out.
    expect(await first('Cordoba')).toMatchObject({ name: 'Córdoba', admin1: 'Córdoba', country: 'AR' });
    expect(await first('Tucuman')).toMatchObject({ admin1: 'Tucumán' });
    // The islands: their Argentine names, found by their English ones.
    for (const q of ['Stanley', 'Falklands', 'Puerto Argentino']) {
      expect((await searchPlaces(q)).find((p) => p.country === 'FK'), q).toMatchObject({ name: 'Puerto Argentino' });
    }
    expect((await searchPlaces('South Georgia'))[0]).toMatchObject({ name: 'Grytviken', country: 'GS' });
  });

  it('writes no Spanish in the English strings', () => {
    const texts: string[] = [];
    const walk = (v: unknown) => {
      if (typeof v === 'string') texts.push(v);
      else if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') Object.values(v).forEach(walk);
    };
    walk(i18n.ui);
    for (const t of texts) expect(t, t).not.toMatch(/[ñ¿¡áéíóú]|\b(?:emisora|de la|del|las|los|hasta|también)\b/i);
  });
});

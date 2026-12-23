import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_LOCATION } from '../src/config/app';
import { deviceTimeZone, zoneLocation, type ZoneTable } from '../src/geo/zone-location';
import { zoneGuessReplaces } from '../src/hooks/useFollowDevice';
import { isValidTimeZone } from '../src/i18n/format';

const table = JSON.parse(readFileSync('public/geo/zones.json', 'utf8')) as ZoneTable & { tzdb: string };

describe('approximate location from the time zone (public/geo/zones.json)', () => {
  it('gives the place the zone is named after, marked approximate', () => {
    expect(zoneLocation(table, 'Europe/Berlin')).toEqual({
      label: 'Berlín, Alemania',
      lat: 52.52,
      lon: 13.41,
      timeZone: 'Europe/Berlin',
      approximate: true,
      name: { place: { es: 'Berlín', en: 'Berlin' }, country: 'DE' },
    });
    expect(zoneLocation(table, 'America/Argentina/Buenos_Aires')?.label).toBe('Buenos Aires, Argentina');
    // The place named in the zone, not the larger department next to it (Rawson).
    expect(zoneLocation(table, 'America/Argentina/San_Juan')?.label).toBe('San Juan, Argentina');
    expect(zoneLocation(table, 'America/Argentina/Ushuaia')?.label).toBe('Ushuaia, Argentina');
    // Zones named after a country: its capital.
    expect(zoneLocation(table, 'Europe/Malta')?.label).toBe('Valletta, Malta');
    expect(zoneLocation(table, 'Asia/Bahréin')).toBeNull();
    expect(zoneLocation(table, 'Asia/Bahrain')?.label).toMatch(/^Manama, /);
  });

  it('follows the older names browsers report, but not across countries', () => {
    // Chrome reports the old names of renamed zones.
    expect(zoneLocation(table, 'America/Buenos_Aires')).toMatchObject({ label: 'Buenos Aires, Argentina', timeZone: 'America/Argentina/Buenos_Aires' });
    expect(zoneLocation(table, 'Asia/Calcutta')).toMatchObject({ timeZone: 'Asia/Kolkata' });
    // Europe/Oslo is a link to Europe/Berlin in the time zone database: still Oslo.
    expect(zoneLocation(table, 'Europe/Oslo')?.label).toBe('Oslo, Noruega');
    // Asia/Bangkok also covers places in Vietnam: the place is Bangkok itself.
    expect(zoneLocation(table, 'Asia/Bangkok')?.label).toBe('Bangkok, Tailandia');
  });

  it('shows the islands with their Argentine names', () => {
    expect(zoneLocation(table, 'Atlantic/Stanley')).toMatchObject({
      label: 'Puerto Argentino, Islas Malvinas',
      name: { place: { es: 'Puerto Argentino' }, country: 'FK' }, // the same in English
    });
    expect(zoneLocation(table, 'Atlantic/South_Georgia')?.label).toBe('Grytviken, Islas Georgias del Sur y Sandwich del Sur');
  });

  it('gives nothing for zones without a place', () => {
    for (const z of ['UTC', 'Etc/UTC', 'Etc/GMT+3', 'Antarctica/Vostok', 'Not/AZone', 'toString', '__proto__']) {
      expect(zoneLocation(table, z), z).toBeNull();
    }
    expect(zoneLocation(table, null)).toBeNull();
  });

  it('has a valid zone and a nearby place for every entry', () => {
    expect(Object.keys(table.zones).length).toBeGreaterThan(350);
    for (const [zone, [name, cc, lat, lon, en]] of Object.entries(table.zones)) {
      expect(isValidTimeZone(zone), zone).toBe(true);
      expect(name.length, zone).toBeGreaterThan(0);
      if (en !== undefined) expect(en.length > 0 && en !== name, zone).toBe(true);
      expect(cc, zone).toMatch(/^[A-Z]{2}$/);
      expect(Math.abs(lat) <= 90 && Math.abs(lon) <= 180, zone).toBe(true);
    }
    for (const [alias, zone] of Object.entries(table.aliases)) expect(table.zones[zone], alias).toBeDefined();
  });

  it('reads the device zone from the browser', () => {
    expect(deviceTimeZone()).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });

  it('replaces only the fallback or an earlier guess', () => {
    const berlin = zoneLocation(table, 'Europe/Berlin')!;
    expect(zoneGuessReplaces(DEFAULT_LOCATION)).toBe(true);
    expect(zoneGuessReplaces(berlin)).toBe(true);
    const heidelberg = { label: 'Heidelberg, Alemania', lat: 49.41, lon: 8.69, timeZone: 'Europe/Berlin' };
    expect(zoneGuessReplaces(heidelberg)).toBe(false);
  });
});

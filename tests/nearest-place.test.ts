import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_LOCATION, FOLLOW_DEVICE } from '../src/config/app';
import { deviceLocation, deviceName } from '../src/geo/device-location';
import { distanceKm, destination } from '../src/geo/geodesy';
import { nearTileKey, nearTilesWithin } from '../src/geo/near-tiles';
import { legacyLocationName } from '../src/geo/legacy-location-name';
import { nearestPlace, type NearRec } from '../src/geo/nearest-place';
import { needsNewLocation } from '../src/hooks/useFollowDevice';
import { locationLabel } from '../src/i18n/names';

const HEIDELBERG = { lat: 49.4094, lon: 8.6942 };

describe('nearest-place tiles', () => {
  it('names a tile by its south-west corner', () => {
    expect(nearTileKey(HEIDELBERG.lat, HEIDELBERG.lon)).toBe('45_5');
    expect(nearTileKey(DEFAULT_LOCATION.lat, DEFAULT_LOCATION.lon)).toBe('-40_-60');
    expect(nearTileKey(-0.3, -0.3)).toBe('-5_-5');
    expect(nearTileKey(0, 0)).toBe('0_0');
    expect(nearTileKey(90, 180)).toBe('85_-180');
    expect(nearTileKey(-90, -180)).toBe('-90_-180');
    expect(nearTileKey(10, 181)).toBe('10_-180');
  });

  it('lists the tiles a search radius reaches, own tile first', () => {
    // 50 km around Heidelberg stays inside 45–50° N, 5–10° E.
    expect(nearTilesWithin(HEIDELBERG.lat, HEIDELBERG.lon, 50)).toEqual(['45_5']);
    // Across the date line and the equator.
    expect(nearTilesWithin(0.1, 179.9, 50).sort()).toEqual(['-5_-180', '-5_175', '0_-180', '0_175']);
    expect(nearTilesWithin(0.1, 179.9, 50)[0]).toBe('0_175');
    // Near a pole every longitude is reached.
    const pole = nearTilesWithin(89.9, 0, 50);
    expect(pole).toHaveLength(72);
    expect(new Set(pole).size).toBe(72);
    // Every point within the radius lies in a listed tile.
    for (const [lat, lon] of [[49.98, 9.97], [-38, -57.5], [64.9, -0.1], [-54.8, -68.3]]) {
      const tiles = new Set(nearTilesWithin(lat, lon, 50));
      for (let brg = 0; brg < 360; brg += 15) {
        const p = destination({ lat, lon }, brg, 49.9);
        expect(tiles.has(nearTileKey(p.lat, p.lon)), `${lat},${lon} → ${brg}°`).toBe(true);
      }
    }
  });
});

describe('nearest place', () => {
  const index = async () => ({ near: { tileDeg: 5, tiles: ['45_5', '50_5'] } });
  const tiles: Record<string, NearRec[]> = {
    '45_5': [['Lejos', 'DE', 45.5, 7]],
    '50_5': [['Cerca', 'DE', 50.02, 8]],
  };
  const loaded: string[] = [];
  const load = async (k: string) => {
    loaded.push(k);
    return tiles[k];
  };

  it('looks in the neighbouring tile when it may hold a nearer place', async () => {
    loaded.length = 0;
    const near = await nearestPlace(49.99, 8, 50, load, index);
    expect(near).toMatchObject({ name: { es: 'Cerca' }, country: 'DE' });
    expect(near!.km).toBeLessThan(4);
    expect(loaded).toEqual(['45_5', '50_5']);
  });

  it('reads only the own tile when the nearest place there is closer than any edge', async () => {
    loaded.length = 0;
    expect(await nearestPlace(45.6, 7, 50, load, index)).toMatchObject({ name: { es: 'Lejos' } });
    expect(loaded).toEqual(['45_5']);
  });

  it('finds nothing beyond the radius, and nothing without the tile list', async () => {
    expect(await nearestPlace(47.5, 7, 50, load, index)).toBeNull();
    expect(await nearestPlace(49.99, 8, 50, load, async () => ({}))).toBeNull();
  });
});

describe('device location label', () => {
  const at = (km: number) => ({ name: { es: 'Balcarce' }, country: 'AR', lat: -37.85, lon: -58.26, km });
  const label = (near: ReturnType<typeof at> | null, lat: number, lon: number) =>
    locationLabel({ lat, lon, timeZone: 'UTC', name: deviceName(near) });

  it('names the nearest place, "Cerca de" farther away, coordinates beyond', () => {
    expect(label(at(3), -37.8, -58.2)).toBe('Balcarce, Argentina');
    expect(label(at(FOLLOW_DEVICE.placeKm), -37.8, -58.2)).toBe('Balcarce, Argentina');
    expect(label(at(20), -37.8, -58.2)).toBe('Cerca de Balcarce, Argentina');
    expect(label(at(FOLLOW_DEVICE.nearKm + 1), -37.8, -58.2)).toBe('Mi ubicación (37,80° S · 58,20° O)');
    expect(label(null, -45, -30)).toBe('Mi ubicación (45,00° S · 30,00° O)');
  });

  it('replaces the location only after a real move, or to give it a name', () => {
    const name = { place: { es: 'Heidelberg' }, country: 'DE' };
    const here = { label: 'Heidelberg, Alemania', ...HEIDELBERG, timeZone: 'Europe/Berlin', name };
    expect(needsNewLocation(here, destination(HEIDELBERG, 90, 1.5))).toBe(false);
    expect(needsNewLocation(here, destination(HEIDELBERG, 90, 2.5))).toBe(true);
    expect(needsNewLocation(DEFAULT_LOCATION, DEFAULT_LOCATION)).toBe(true);
    expect(needsNewLocation({ ...here, name: { coords: 'device' } }, HEIDELBERG)).toBe(true);
    // Named before labels followed the interface language: named again.
    expect(needsNewLocation({ ...here, name: undefined }, HEIDELBERG)).toBe(true);
    // A time-zone guess gives way to the position even when it is close.
    expect(needsNewLocation({ ...here, approximate: true }, destination(HEIDELBERG, 90, 0.5))).toBe(true);
  });

  it('names a location saved with only its Spanish label', async () => {
    const find = async () => ({ name: { es: 'Múnich', en: 'Munich' }, country: 'DE', lat: 48.14, lon: 11.58, km: 0 });
    const at = (label: string) => ({ label, lat: 48.14, lon: 11.58, timeZone: 'Europe/Berlin' });
    expect(await legacyLocationName(at('Múnich, Alemania'), find)).toEqual({ place: { es: 'Múnich', en: 'Munich' }, country: 'DE' });
    expect(await legacyLocationName(at('Cerca de Múnich, Alemania'), find)).toEqual({
      place: { es: 'Múnich', en: 'Munich' },
      country: 'DE',
      near: true,
    });
    expect(await legacyLocationName(at('Mi ubicación (48,14° N · 11,58° E)'), find)).toEqual({ coords: 'device' });
    expect(await legacyLocationName(at('Ubicación personalizada (48,14° N · 11,58° E)'), find)).toEqual({ coords: 'custom' });
    // A place the list does not have there (a district picked in the search): left as saved.
    expect(await legacyLocationName(at('Schwabing, Alemania'), find)).toBeNull();
    expect(await legacyLocationName(at('Múnich, Alemania'), async () => null)).toBeNull();
  });

  describe('with the published tiles (public/geo)', () => {
    vi.stubGlobal('fetch', async (url: string) => {
      try {
        const text = readFileSync(`public/${String(url).replace(/^\/?/, '')}`, 'utf8');
        return { ok: true, json: async () => JSON.parse(text) };
      } catch {
        return { ok: false, json: async () => null };
      }
    });

    it('names Heidelberg and Mar del Plata, with their time zones', async () => {
      expect(await deviceLocation(HEIDELBERG.lat, HEIDELBERG.lon)).toEqual({
        label: 'Heidelberg, Alemania',
        ...HEIDELBERG,
        timeZone: 'Europe/Berlin',
        name: { place: { es: 'Heidelberg' }, country: 'DE' },
      });
      expect(await deviceLocation(DEFAULT_LOCATION.lat, DEFAULT_LOCATION.lon)).toMatchObject({
        label: 'Mar del Plata, Argentina',
        timeZone: 'America/Argentina/Buenos_Aires',
      });
    });

    it('gives the place, not a district of it', async () => {
      // 1.2 km from the centre of Berlin, among districts (GeoNames PPLX) that are left out.
      const p = destination({ lat: 52.52437, lon: 13.41053 }, 200, 1.2);
      expect((await nearestPlace(p.lat, p.lon, 50))?.name).toEqual({ es: 'Berlín', en: 'Berlin' });
    });

    it('says "Cerca de" off the coast and gives coordinates at open sea', async () => {
      const offshore = destination(DEFAULT_LOCATION, 120, 25);
      const loc = await deviceLocation(offshore.lat, offshore.lon);
      expect(loc.label).toMatch(/^Cerca de .+, Argentina$/);
      const sea = await deviceLocation(-45, -30);
      expect(sea).toMatchObject({ label: 'Mi ubicación (45,00° S · 30,00° O)', timeZone: 'Etc/GMT+2', name: { coords: 'device' } });
    });

    it('agrees with a full scan of the tiles', async () => {
      const all: NearRec[] = [];
      const idx = JSON.parse(readFileSync('public/geo/index.json', 'utf8')) as { near: { tiles: string[] } };
      for (const k of idx.near.tiles) all.push(...(JSON.parse(readFileSync(`public/geo/near/${k}.json`, 'utf8')) as NearRec[]));
      // Points beside tile edges and corners, where the nearest place may sit across the edge.
      const points = [
        [50.001, 10.001], [49.999, 9.999], [-35.001, -60.001], [-34.999, -59.999], [40.001, -4.999],
        [-25.001, -55.001], [45.002, 5.003], [35.001, 139.999], [-0.001, 30.001], [55.001, -0.001],
      ];
      for (const [lat, lon] of points) {
        let best: { name: string; km: number } | null = null;
        for (const [name, , la, lo] of all) {
          const km = distanceKm({ lat, lon }, { lat: la, lon: lo });
          if (km <= 50 && (!best || km < best.km)) best = { name, km };
        }
        const got = await nearestPlace(lat, lon, 50);
        if (best) expect(got?.km, `${lat},${lon}`).toBeCloseTo(best.km, 9);
        else expect(got, `${lat},${lon}`).toBeNull(); // 55.001, −0.001: North Sea
      }
    });
  });
});

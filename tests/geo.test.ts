import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { searchPlaces } from '../src/geo/place-search';
import { searchKeys } from '../src/geo/search-normalize';
import {
  bearingDiff,
  destination,
  distanceKm,
  greatCirclePoints,
  initialBearing,
  normalizeLon,
  pathGeometry,
  HALF_CIRCUMFERENCE_KM,
} from '../src/geo/geodesy';

const MDP = { lat: -38.0055, lon: -57.5426 };
const PYONGYANG = { lat: 39.0392, lon: 125.7625 };
const BUCHAREST = { lat: 44.4268, lon: 26.1025 };

describe('geodesy', () => {
  it('computes known distances', () => {
    // Mar del Plata – Buenos Aires ≈ 385 km
    expect(distanceKm(MDP, { lat: -34.6037, lon: -58.3816 })).toBeGreaterThan(370);
    expect(distanceKm(MDP, { lat: -34.6037, lon: -58.3816 })).toBeLessThan(400);
    // Mar del Plata – Bucharest ≈ 12 400 km (independent spherical-law-of-cosines check)
    const d = distanceKm(MDP, BUCHAREST);
    expect(d).toBeGreaterThan(12300);
    expect(d).toBeLessThan(12500);
  });

  it('handles antipodal and near-antipodal paths', () => {
    // Pyongyang is close to the antipode of Mar del Plata (~19 000 km).
    const g = pathGeometry(PYONGYANG, MDP);
    expect(g.shortKm).toBeGreaterThan(18000);
    expect(g.longKm).toBeLessThan(g.shortKm + 2000);
    expect(g.shortKm + g.longKm).toBeCloseTo(2 * HALF_CIRCUMFERENCE_KM, 6);
    const exactAntipode = { lat: -PYONGYANG.lat, lon: normalizeLon(PYONGYANG.lon + 180) };
    expect(distanceKm(PYONGYANG, exactAntipode)).toBeCloseTo(HALF_CIRCUMFERENCE_KM, 3);
  });

  it('works for arbitrary receiver coordinates (poles, dateline, ocean)', () => {
    const southPole = { lat: -90, lon: 0 };
    expect(distanceKm(MDP, southPole)).toBeCloseTo((90 - 38.0055) * (Math.PI / 180) * 6370, 0);
    const a = { lat: 0, lon: 179.9 };
    const b = { lat: 0, lon: -179.9 };
    expect(distanceKm(a, b)).toBeLessThan(25);
    expect(Number.isFinite(initialBearing({ lat: -50, lon: -30 }, { lat: 10, lon: 60 }))).toBe(true);
    expect(normalizeLon(190)).toBe(-170);
    expect(normalizeLon(-190)).toBe(170);
  });

  it('destination inverts bearing and distance', () => {
    const brg = initialBearing(MDP, BUCHAREST);
    const p = destination(MDP, brg, distanceKm(MDP, BUCHAREST));
    expect(p.lat).toBeCloseTo(BUCHAREST.lat, 3);
    expect(p.lon).toBeCloseTo(BUCHAREST.lon, 3);
  });

  it('draws short and long great-circle paths', () => {
    const sp = greatCirclePoints(MDP, BUCHAREST, 10);
    expect(sp[0].lat).toBeCloseTo(MDP.lat, 6);
    expect(sp[10].lat).toBeCloseTo(BUCHAREST.lat, 3);
    const lp = greatCirclePoints(MDP, BUCHAREST, 10, true);
    expect(lp[10].lat).toBeCloseTo(BUCHAREST.lat, 3);
    expect(lp[10].lon).toBeCloseTo(BUCHAREST.lon, 3);
  });

  it('measures bearing differences across north', () => {
    expect(bearingDiff(350, 10)).toBe(20);
    expect(bearingDiff(10, 190)).toBe(180);
  });
});

describe('place search', () => {
  it('indexes every word of a name, except linking words and numbers', () => {
    expect(searchKeys('San Carlos de Bariloche')).toEqual(['san carlos de bariloche', 'carlos de bariloche', 'bariloche']);
    expect(searchKeys('Villa Carlos Paz')).toEqual(['villa carlos paz', 'carlos paz', 'paz']);
    expect(searchKeys('25 de Mayo')).toEqual(['25 de mayo', 'mayo']);
    expect(searchKeys('Río Gallegos')).toEqual(['rio gallegos', 'gallegos']);
  });

  describe('with the published index (public/geo)', () => {
    vi.stubGlobal('fetch', async (url: string) => {
      try {
        const text = readFileSync(`public/${String(url).replace(/^\/?/, '')}`, 'utf8');
        return { ok: true, json: async () => JSON.parse(text) };
      } catch {
        return { ok: false, json: async () => null };
      }
    });
    const first = async (q: string) => (await searchPlaces(q))[0];

    it('finds places by a later word of their name', async () => {
      expect((await first('Bariloche')).name).toBe('San Carlos de Bariloche');
      expect((await first('Jujuy')).name).toBe('San Salvador de Jujuy');
      expect((await first('Carlos Paz')).name).toBe('Villa Carlos Paz');
    });

    it('finds small Argentine towns missing from cities1000', async () => {
      for (const town of ['Purmamarca', 'Uspallata', 'Villa Pehuenia', 'Caviahue', 'Epuyén']) {
        const hit = await first(town);
        expect(hit?.country, town).toBe('AR');
      }
    });

    it('still puts the place with exactly that name first', async () => {
      expect(await first('Mar del Plata')).toMatchObject({ name: 'Mar del Plata', country: 'AR' });
      expect(await first('Ushuaia')).toMatchObject({ name: 'Ushuaia', country: 'AR' });
      expect(await first('Heidelberg')).toMatchObject({ name: 'Heidelberg', country: 'DE' });
      expect(await first('Madrid')).toMatchObject({ name: 'Madrid', country: 'ES' });
    });

    it('shows places and divisions in Spanish, found by either name', async () => {
      for (const q of ['Múnich', 'Munich', 'München']) {
        expect(await first(q), q).toMatchObject({ name: 'Múnich', admin1: 'Baviera', country: 'DE' });
      }
      for (const q of ['Londres', 'London']) {
        expect(await first(q), q).toMatchObject({ name: 'Londres', admin1: 'Inglaterra', country: 'GB' });
      }
      expect(await first('Heidelberg')).toMatchObject({ admin1: 'Baden-Wurtemberg' });
      expect(await first('Neuquén')).toMatchObject({ name: 'Neuquén', admin1: 'Neuquén', country: 'AR' });
    });
  });
});

import { describe, expect, it } from 'vitest';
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

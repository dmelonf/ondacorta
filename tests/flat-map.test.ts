import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { flatRings, type Pt } from '../scripts/lib/flat-map';

/** Signed area of a closed ring (shoelace), in square degrees. */
const area = (r: readonly Pt[]) =>
  r.reduce((s, p, i) => {
    const q = r[(i + 1) % r.length];
    return s + p[0] * q[1] - q[0] * p[1];
  }, 0) / 2;

const within = (r: readonly Pt[]) => r.every(([x, y]) => x >= -180 && x <= 180 && y >= -90 && y <= 90);

describe('Land rings on the flat map', () => {
  it('leaves a ring that stays on the map as it is', () => {
    const ring: Pt[] = [[10, 10], [20, 10], [20, 20], [10, 20], [10, 10]];
    expect(flatRings(ring)).toEqual([ring]);
  });

  it('cuts a ring that crosses the antimeridian into two pieces of the same total area', () => {
    // 10° × 4° box from 175 E to 175 W, as world-atlas gives it (the short way across ±180).
    const ring: Pt[] = [[175, 64], [180, 64], [-175, 64], [-175, 68], [180, 68], [175, 68], [175, 64]];
    const pieces = flatRings(ring);
    expect(pieces).toHaveLength(2);
    for (const p of pieces) expect(within(p)).toBe(true);
    const total = pieces.reduce((s, p) => s + Math.abs(area(p)), 0);
    expect(total).toBeCloseTo(40, 6);
    const lons = pieces.map((p) => p.map(([x]) => x));
    expect(lons.map((l) => [Math.min(...l), Math.max(...l)]).sort((a, b) => a[0] - b[0])).toEqual([
      [-180, -175],
      [175, 180],
    ]);
  });

  it('closes a ring around a pole along the map edge at that pole', () => {
    // A coast at 70 S all the way round, crossing ±180 once.
    const ring: Pt[] = [];
    for (let lon = 0; lon <= 360; lon += 30) ring.push([lon > 180 ? lon - 360 : lon, -70]);
    const pieces = flatRings(ring);
    for (const p of pieces) expect(within(p)).toBe(true);
    // Everything from 70 S to 90 S, across the whole width: 360° × 20°.
    expect(pieces.reduce((s, p) => s + Math.abs(area(p)), 0)).toBeCloseTo(7200, 6);
    expect(pieces.flat().some(([, y]) => y === -90)).toBe(true);
  });

  it('gives a world outline with no edge across the map, except along the poles', () => {
    const d = (JSON.parse(readFileSync('public/geo/world.json', 'utf8')) as { d: string }).d;
    const rings = d.split('M').filter(Boolean);
    expect(rings.length).toBeGreaterThan(1000);
    for (const r of rings) {
      const pts = r.replace('Z', '').split('L').map((s) => s.split(' ').map(Number));
      for (let i = 1; i < pts.length; i++) {
        const [x0, y0] = pts[i - 1];
        const [x1, y1] = pts[i];
        expect(Math.abs(x0) <= 180 && Math.abs(y0) <= 90).toBe(true);
        if (Math.abs(x1 - x0) > 90) expect([y0, y1]).toEqual([90, 90]); // the South Pole's edge
      }
    }
  });
});

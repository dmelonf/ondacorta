/**
 * Land rings for the flat world map (x = lon, y = −lat, −180…180).
 *
 * world-atlas rings are spherical: an edge from lon 179.8 to −180 is a short step across the
 * antimeridian, not a line across the whole map. Drawn as they are, the rings of Russia and
 * Wrangel Island cross the map as a horizontal band. Here each ring is unwrapped (every longitude
 * within 180° of the one before), closed along the pole's edge if it encloses a pole (Antarctica:
 * it then ends 360° from where it began), and cut at ±180° into pieces that are each moved back
 * into −180…180.
 */
export type Pt = readonly [lon: number, lat: number];

/** Keeps the part of a closed ring on one side of the line lon = c (Sutherland–Hodgman). */
function clip(ring: Pt[], c: number, keepBelow: boolean): Pt[] {
  const inside = (p: Pt) => (keepBelow ? p[0] <= c : p[0] >= c);
  const cross = (a: Pt, b: Pt): Pt => [c, a[1] + ((b[1] - a[1]) * (c - a[0])) / (b[0] - a[0])];
  const out: Pt[] = [];
  for (let i = 0; i < ring.length; i++) {
    const cur = ring[i];
    const prev = ring[(i + ring.length - 1) % ring.length];
    if (inside(cur)) {
      if (!inside(prev)) out.push(cross(prev, cur));
      out.push(cur);
    } else if (inside(prev)) out.push(cross(prev, cur));
  }
  return out;
}

/** The pieces of one ring on the flat map, each within −180…180 (most rings: one, unchanged). */
export function flatRings(ring: readonly Pt[]): Pt[][] {
  const pts: Pt[] = [];
  let offset = 0;
  for (let i = 0; i < ring.length; i++) {
    const [lon, lat] = ring[i];
    if (i > 0) {
      const step = lon - ring[i - 1][0];
      if (step > 180) offset -= 360;
      else if (step < -180) offset += 360;
    }
    pts.push([lon + offset, lat]);
  }
  if (offset === 0 && pts.every((p) => p[0] >= -180 && p[0] <= 180)) return [pts];
  if (offset !== 0) {
    // Encloses a pole: close the ring along the map's edge at that pole.
    const pole = pts.reduce((s, p) => s + p[1], 0) < 0 ? -90 : 90;
    pts.push([pts[pts.length - 1][0], pole], [pts[0][0], pole]);
  }
  const lons = pts.map((p) => p[0]);
  const lo = Math.floor((Math.min(...lons) + 180) / 360);
  const hi = Math.ceil((Math.max(...lons) + 180) / 360) - 1;
  const pieces: Pt[][] = [];
  for (let k = lo; k <= hi; k++) {
    const west = -180 + 360 * k;
    const piece = clip(clip(pts, west, false), west + 360, true);
    if (piece.length >= 3) pieces.push(piece.map(([x, y]) => [x - 360 * k, y]));
  }
  return pieces;
}

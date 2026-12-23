/**
 * Tiling of the nearest-place index (public/geo/near): square tiles of NEAR_TILE_DEG degrees,
 * named by their south-west corner. Shared by scripts/build-geodata.ts, which writes the tiles,
 * and src/geo/nearest-place.ts, which reads them.
 */
import { EARTH_RADIUS_KM, normalizeLon } from './geodesy';

/** Side of the tiles, in degrees. */
export const NEAR_TILE_DEG = 5;

/** Kilometres per degree of latitude on the sphere used by geodesy.ts. */
const KM_PER_DEG = (EARTH_RADIUS_KM * Math.PI) / 180;

function corner(x: number, deg: number): number {
  return Math.floor(x / deg) * deg;
}

/** Key of the tile that holds a point: its south-west corner in degrees, e.g. "45_5" or "-40_-60". */
export function nearTileKey(lat: number, lon: number, deg = NEAR_TILE_DEG): string {
  const la = corner(Math.min(Math.max(lat, -90), 90 - 1e-9), deg);
  const x = normalizeLon(lon);
  const lo = corner(x >= 180 ? -180 : x, deg);
  return `${la}_${lo}`;
}

/**
 * Keys of every tile that may hold a point within `km` of (lat, lon), the point's own tile first.
 * The search box is widened in longitude by the cosine of the latitude farthest from the equator;
 * near a pole it covers every longitude.
 */
export function nearTilesWithin(lat: number, lon: number, km: number, deg = NEAR_TILE_DEG): string[] {
  const keys = [nearTileKey(lat, lon, deg)];
  const dLat = km / KM_PER_DEG;
  const south = Math.max(lat - dLat, -90);
  const north = Math.min(lat + dLat, 90 - 1e-9);
  const widest = Math.max(Math.abs(south), Math.abs(north));
  const cos = Math.cos((widest * Math.PI) / 180);
  const dLon = cos > 1e-6 ? km / (KM_PER_DEG * cos) : 180;
  const lons: number[] = [];
  if (dLon >= 180) {
    for (let lo = -180; lo < 180; lo += deg) lons.push(lo);
  } else {
    for (let lo = corner(lon - dLon, deg); lo <= corner(lon + dLon, deg); lo += deg) lons.push(lo);
  }
  for (let la = corner(south, deg); la <= corner(north, deg); la += deg) {
    for (const lo of lons) {
      const key = nearTileKey(la, lo, deg);
      if (!keys.includes(key)) keys.push(key);
    }
  }
  return keys;
}

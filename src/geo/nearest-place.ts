/**
 * The place nearest to a point, from the nearest-place tiles in public/geo/near (the same GeoNames
 * places as the search, CC BY 4.0). Only the tiles around the point are downloaded; the point
 * never leaves the device.
 */
import { DATA_PATHS, type PlaceName } from '../config/app';
import { distanceKm } from './geodesy';
import { nearTilesWithin } from './near-tiles';
import { loadGeoIndex } from './place-search';

/** name (in Spanish), country (ISO 3166-1 alpha-2), lat, lon, and the English name if it differs */
export type NearRec = [string, string, number, number, string?];

export interface NearestPlace {
  name: PlaceName;
  country: string;
  lat: number;
  lon: number;
  km: number;
}

const base = import.meta.env.BASE_URL;
const tilePromises = new Map<string, Promise<NearRec[]>>();

function loadTile(key: string): Promise<NearRec[]> {
  let p = tilePromises.get(key);
  if (!p) {
    p = fetch(base + DATA_PATHS.geoNear(key)).then((r) => {
      if (!r.ok) throw new Error(`near ${key}`);
      return r.json() as Promise<NearRec[]>;
    });
    p.catch(() => tilePromises.delete(key)); // let a later call try again
    tilePromises.set(key, p);
  }
  return p;
}

/** The nearest of `recs` to (lat, lon), if any is within `maxKm`. */
export function nearestOf(recs: readonly NearRec[], lat: number, lon: number, maxKm: number): NearestPlace | null {
  let best: NearestPlace | null = null;
  for (const [es, country, la, lo, en] of recs) {
    const km = distanceKm({ lat, lon }, { lat: la, lon: lo });
    if (km <= maxKm && (!best || km < best.km)) best = { name: en ? { es, en } : { es }, country, lat: la, lon: lo, km };
  }
  return best;
}

/**
 * The place nearest to (lat, lon) within `maxKm`, or null if there is none. The point's own tile is
 * read first; neighbouring tiles only when they may hold a nearer place.
 */
export async function nearestPlace(
  lat: number,
  lon: number,
  maxKm: number,
  load: (key: string) => Promise<NearRec[]> = loadTile,
  index: () => Promise<{ near?: { tileDeg: number; tiles: string[] } }> = loadGeoIndex,
): Promise<NearestPlace | null> {
  const near = (await index()).near;
  if (!near) return null;
  const available = new Set(near.tiles);
  const [own, ...others] = nearTilesWithin(lat, lon, maxKm, near.tileDeg);
  let best = available.has(own) ? nearestOf(await load(own), lat, lon, maxKm) : null;
  const radius = best ? best.km : maxKm;
  const wanted = (best ? nearTilesWithin(lat, lon, radius, near.tileDeg).slice(1) : others).filter((k) => available.has(k));
  for (const recs of await Promise.all(wanted.map(load))) {
    const b = nearestOf(recs, lat, lon, radius);
    if (b && (!best || b.km < best.km)) best = b;
  }
  return best;
}

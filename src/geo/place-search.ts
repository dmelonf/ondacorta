/**
 * Offline place search over the GeoNames index in public/geo (CC BY 4.0). Only the shard for the
 * first two letters of the query is downloaded; queries never leave the device.
 */
import { DATA_PATHS } from '../config/app';
import { normalizeForSearch, shardKeyFor } from './search-normalize';

/** name (in Spanish), admin-1 index, country, lat, lon, population (thousands), GeoNames name if different */
type Rec = [string, number, string, number, number, number, string?];
interface Shard {
  recs: Rec[];
  keys: [string, number][];
}
export interface GeoIndex {
  shards: string[];
  admin1: string[];
  /** Nearest-place tiles (src/geo/near-tiles.ts); absent from indexes built before them. */
  near?: { tileDeg: number; tiles: string[] };
}

export interface Place {
  name: string;
  admin1: string;
  country: string; // ISO 3166-1 alpha-2
  lat: number;
  lon: number;
  population: number;
}

const base = import.meta.env.BASE_URL;
let indexPromise: Promise<GeoIndex> | null = null;
const shardPromises = new Map<string, Promise<Shard | null>>();

export function loadGeoIndex(): Promise<GeoIndex> {
  indexPromise ??= fetch(base + DATA_PATHS.geoIndex).then((r) => {
    if (!r.ok) {
      indexPromise = null; // let a later call try again
      throw new Error('index');
    }
    return r.json() as Promise<GeoIndex>;
  });
  return indexPromise;
}

function loadShard(key: string, index: GeoIndex): Promise<Shard | null> {
  if (!index.shards.includes(key)) return Promise.resolve(null);
  let p = shardPromises.get(key);
  if (!p) {
    p = fetch(base + DATA_PATHS.geoShard(key)).then((r) => (r.ok ? (r.json() as Promise<Shard>) : null));
    shardPromises.set(key, p);
  }
  return p;
}

/**
 * Places with a name word (or a common alternate name) that starts with the query: "bariloche" finds
 * San Carlos de Bariloche. Exact names first, then most populous first.
 */
export async function searchPlaces(query: string, limit = 8): Promise<Place[]> {
  const q = normalizeForSearch(query);
  if (q.length < 2) return [];
  const index = await loadGeoIndex();
  const shard = await loadShard(shardKeyFor(q), index);
  if (!shard) return [];
  // Keys are sorted: binary search for the first key >= q, then scan the prefix range.
  let lo = 0;
  let hi = shard.keys.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (shard.keys[mid][0] < q) lo = mid + 1;
    else hi = mid;
  }
  const seen = new Set<number>();
  const hits: Rec[] = [];
  for (let i = lo; i < shard.keys.length && shard.keys[i][0].startsWith(q); i++) {
    const id = shard.keys[i][1];
    if (seen.has(id)) continue;
    seen.add(id);
    hits.push(shard.recs[id]);
  }
  // Exact name first (the Spanish or the GeoNames name: "londres" and "london" both put London
  // first), then by population; among equally small places, names that start with the query
  // before names that only contain a word starting with it.
  const names = (r: Rec) => (r[6] ? [r[0], r[6]] : [r[0]]).map(normalizeForSearch);
  const exact = (r: Rec) => (names(r).some((n) => n === q) ? 1 : 0);
  const starts = (r: Rec) => (names(r).some((n) => n.startsWith(q)) ? 1 : 0);
  hits.sort((a, b) => exact(b) - exact(a) || b[5] - a[5] || starts(b) - starts(a));
  return hits.slice(0, limit).map((r) => ({
    name: r[0],
    admin1: r[1] >= 0 ? index.admin1[r[1]] ?? '' : '',
    country: r[2],
    lat: r[3],
    lon: r[4],
    population: r[5] * 1000,
  }));
}

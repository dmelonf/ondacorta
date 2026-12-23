/**
 * Builds the offline geographic data used by the location dialog and maps:
 *
 *   public/geo/cities-<k>.json   place-search shards (by the first two letters of the normalised name)
 *   public/geo/near/<tile>.json  the same places by map tile, to name the device's position
 *   public/geo/index.json        shard list, tile list, admin-1 names (Spanish, and English where
 *                                they differ) and attribution
 *   public/geo/zones.json        a place for each time zone, used as an approximate location before
 *                                the device's position may be read (src/geo/zone-location.ts)
 *   public/geo/world.json        land outlines as SVG path data (equirectangular, degrees)
 *   src/data/codes/country-centers.json  most populous place per country (fallback transmitter
 *                                     location when a schedule gives only the country)
 *
 * Sources:
 *   GeoNames cities1000 + admin1CodesASCII (https://www.geonames.org/, CC BY 4.0)
 *   GeoNames alternateNamesV2: the Spanish names shown for places and divisions, chosen as
 *     described in scripts/lib/spanish-place-names.ts; the English version shows the GeoNames
 *     names, with the exceptions in scripts/lib/english-place-names.ts
 *   GeoNames country dumps (EXTRA_COUNTRIES): every populated place of those countries, also the
 *     small towns and places without a recorded population that cities1000 leaves out
 *   Natural Earth land polygons via the world-atlas package (public domain data, ISC package)
 *   IANA time zone database (public domain): zone.tab gives each zone's reference location, and
 *     backward the older zone names that browsers may still report (America/Buenos_Aires)
 *
 * Run:  npm run data:geo   (downloads GeoNames into data-raw/geonames/ and the time zone database
 *                           into data-raw/tzdb/ if missing)
 */
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import { NEAR_TILE_DEG, nearTileKey } from '../src/geo/near-tiles';
import { normalizeForSearch, searchKeys, shardKeyFor } from '../src/geo/search-normalize';
import { englishAdmin1Name, englishPlaceName } from './lib/english-place-names';
import { flatRings, type Pt } from './lib/flat-map';
import { spanishAdmin1Name, spanishPlaceName, type SpanishAlternate } from './lib/spanish-place-names';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RAW = join(ROOT, 'data-raw/geonames');
const OUT = join(ROOT, 'public/geo');
const GN = 'https://download.geonames.org/export/dump/';
const TZDB = join(ROOT, 'data-raw/tzdb');
const TZDB_URL = 'https://data.iana.org/time-zones/tzdata-latest.tar.gz';

async function download(name: string): Promise<void> {
  const target = join(RAW, name);
  if (existsSync(target)) return;
  mkdirSync(RAW, { recursive: true });
  const res = await fetch(GN + name, { signal: AbortSignal.timeout(300_000) });
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  writeFileSync(target, Buffer.from(await res.arrayBuffer()));
}

/**
 * Countries whose full GeoNames dump is added: the app's main audience. cities1000 lists only places
 * with more than 1000 inhabitants (or a recorded population at all), which leaves out towns such as
 * Purmamarca, Uspallata or Villa Pehuenia.
 */
const EXTRA_COUNTRIES = ['AR'];

/**
 * Extra search words for every place of a country. The islands' places are shown with their Argentine
 * names ("Puerto Argentino, Islas Malvinas") in every language, and can be found by either name.
 */
const COUNTRY_SEARCH_WORDS: Record<string, string[]> = {
  FK: ['Islas Malvinas', 'Malvinas', 'Falkland Islands', 'Falklands'],
  GS: [
    'Islas Georgias del Sur', 'Georgias del Sur', 'Georgia del Sur', 'Islas Sandwich del Sur', 'Sandwich del Sur',
    'South Georgia', 'South Sandwich Islands',
  ],
};

/**
 * Populated-place codes left out of the country dumps, and out of the nearest-place index:
 * abandoned, historical, destroyed, and sections of a place (a district is not shown as the name
 * of the device's position: the place it belongs to is).
 */
const SKIP_FEATURE_CODES = new Set(['PPLQ', 'PPLH', 'PPLW', 'PPLCH', 'PPLX']);

/** zone.tab and backward from the latest IANA release, kept in data-raw/tzdb. */
async function downloadTzdb(): Promise<void> {
  if (existsSync(join(TZDB, 'zone.tab')) && existsSync(join(TZDB, 'backward'))) return;
  mkdirSync(TZDB, { recursive: true });
  const res = await fetch(TZDB_URL, { signal: AbortSignal.timeout(300_000) });
  if (!res.ok) throw new Error(`tzdata: HTTP ${res.status}`);
  const archive = join(TZDB, 'tzdata-latest.tar.gz');
  writeFileSync(archive, Buffer.from(await res.arrayBuffer()));
  execFileSync('tar', ['-xzf', archive, '-C', TZDB, 'version', 'zone.tab', 'backward']);
}

/** "+5230+01322" or "-343600-0582700" (ISO 6709, as in zone.tab) to degrees. */
function iso6709(s: string): { lat: number; lon: number } {
  const m = /^([+-]\d{4}(?:\d{2})?)([+-]\d{5}(?:\d{2})?)$/.exec(s);
  if (!m) throw new Error(`zone.tab coordinates: ${s}`);
  const deg = (t: string, d: number) => {
    const sign = t[0] === '-' ? -1 : 1;
    const v = t.slice(1);
    return sign * (Number(v.slice(0, d)) + Number(v.slice(d, d + 2)) / 60 + Number(v.slice(d + 2) || 0) / 3600);
  };
  return { lat: deg(m[1], 2), lon: deg(m[2], 3) };
}

function kmBetween(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const r = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 2 * 6370 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * A zone's place is chosen among the places of the zone's country within this distance of its
 * zone.tab reference location, which is usually the centre of the city the zone is named after, but
 * not always (Honiara is 29 km from Pacific/Guadalcanal's). In order of preference:
 *   1. the place the zone is named after, by any of its GeoNames names: San Juan for
 *      America/Argentina/San_Juan, not the larger Rawson department next to it;
 *   2. the capital, for zones named after the country (Asia/Kuwait, Europe/Malta);
 *   3. the most populous place.
 * A zone with no place that close (Antarctic stations, small islands) is left out.
 */
const ZONE_PLACE_KM = 30;

/** Latin-script check for alternate names (keeps the index small and useful in Spanish). */
const LATIN = /^[\p{Script=Latin}\s'’.\-()]+$/u;

/**
 * The Spanish rows of alternateNamesV2.txt (about 800 MB unzipped), kept in data-raw as
 * alternateNames-es.txt so that later builds do not read the whole file again.
 */
async function extractSpanishAlternates(): Promise<string> {
  const target = join(RAW, 'alternateNames-es.txt');
  if (existsSync(target)) return target;
  const tmp = `${target}.tmp`;
  const out = createWriteStream(tmp);
  const unzip = spawn('unzip', ['-p', join(RAW, 'alternateNamesV2.zip'), 'alternateNamesV2.txt']);
  const exited = new Promise<number | null>((ok) => unzip.on('close', ok));
  for await (const line of createInterface({ input: unzip.stdout, crlfDelay: Infinity })) {
    // alternateNameId, geonameid, isolanguage, name, isPreferredName, isShortName, isColloquial, isHistoric, from, to
    if (line.split('\t', 3)[2] === 'es') out.write(line + '\n');
  }
  await new Promise<void>((ok, fail) => out.end((err?: Error | null) => (err ? fail(err) : ok())));
  if ((await exited) !== 0) throw new Error('unzip alternateNamesV2.zip failed');
  renameSync(tmp, target);
  return target;
}

function readSpanishAlternates(path: string): Map<string, SpanishAlternate[]> {
  const byId = new Map<string, SpanishAlternate[]>();
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const f = line.split('\t');
    if (f.length < 8) continue;
    const alt = { name: f[3], preferred: f[4] === '1', colloquial: f[6] === '1', historic: f[7] === '1' };
    const list = byId.get(f[1]);
    if (list) list.push(alt);
    else byId.set(f[1], [alt]);
  }
  return byId;
}

async function main(): Promise<void> {
  await download('cities1000.zip');
  await download('admin1CodesASCII.txt');
  await download('alternateNamesV2.zip');
  await downloadTzdb();
  const spanish = readSpanishAlternates(await extractSpanishAlternates());
  if (!existsSync(join(RAW, 'cities1000.txt'))) {
    execFileSync('unzip', ['-o', '-q', join(RAW, 'cities1000.zip'), '-d', RAW]);
  }
  for (const cc of EXTRA_COUNTRIES) {
    await download(`${cc}.zip`);
    const dir = join(RAW, cc.toLowerCase());
    if (!existsSync(join(dir, `${cc}.txt`))) {
      mkdirSync(dir, { recursive: true });
      execFileSync('unzip', ['-o', '-q', join(RAW, `${cc}.zip`), '-d', dir]);
    }
  }

  // admin1: "AR.07\tBuenos Aires F.D.\tBuenos Aires F.D.\t3433955", in Spanish and in English
  const admin1 = new Map<string, { es: string; en: string }>();
  for (const line of readFileSync(join(RAW, 'admin1CodesASCII.txt'), 'utf8').split('\n')) {
    const f = line.split('\t');
    if (f.length < 2) continue;
    const es = spanishAdmin1Name(f[0], f[1], spanish.get(f[3]));
    admin1.set(f[0], { es, en: englishAdmin1Name(f[0], f[1], es) });
  }
  // Divisions are numbered by their Spanish and English names together: one Spanish name may stand
  // for several English ones ("Santa Cruz" is also Świętokrzyskie). The places first get the number
  // of the pair (`adminId`); the final numbers are given once every place is read (see below).
  const adminPairs: { es: string; en: string }[] = [];
  const pairIndex = new Map<string, number>();
  const adminId = (key: string): number => {
    const name = admin1.get(key);
    if (!name) return -1;
    const pair = `${name.es}\t${name.en}`;
    let id = pairIndex.get(pair);
    if (id === undefined) {
      id = adminPairs.length;
      adminPairs.push(name);
      pairIndex.set(pair, id);
    }
    return id;
  };

  // name (in Spanish), admin, cc, lat, lon, pop(k), the GeoNames name when it differs, and the
  // English name when it differs from the GeoNames name (or, without one, from the Spanish name)
  type Rec = [string, number, string, number, number, number, string?, string?];
  const shards = new Map<string, { keys: string[]; recs: Rec[] }>();
  const centers: Record<string, { pop: number; lat: number; lon: number }> = {};
  const add = (key: string, rec: Rec) => {
    const k = shardKeyFor(key);
    let s = shards.get(k);
    if (!s) shards.set(k, (s = { keys: [], recs: [] }));
    s.keys.push(key);
    s.recs.push(rec);
  };

  // Nearest-place tiles: name (in Spanish), country, lat, lon, and the English name when it differs.
  type NearRec = [string, string, number, number, string?];
  const near = new Map<string, NearRec[]>();
  /** Candidate places for zones.json (the same places as the nearest-place index). */
  const zonePlaces: {
    name: string;
    en: string;
    cc: string;
    lat: number;
    lon: number;
    pop: number;
    capital: boolean;
    names: string;
  }[] = [];
  let english = 0;

  let count = 0;
  const seen = new Set<string>();
  /** One GeoNames row (same columns in cities1000 and the country dumps). */
  const addPlace = (f: string[]) => {
    const [id, name, ascii, alternates, latS, lonS, , featureCode, cc, , a1] = f;
    if (seen.has(id)) return;
    seen.add(id);
    const pop = Number(f[14]) || 0;
    const lat = Math.round(Number(latS) * 100) / 100;
    const lon = Math.round(Number(lonS) * 100) / 100;
    const shown = spanishPlaceName(id, name, cc, pop, spanish.get(id));
    const en = englishPlaceName(id, name, cc, shown);
    const rec: Rec = [shown, adminId(`${cc}.${a1}`), cc, lat, lon, Math.round(pop / 1000)];
    if (shown !== name) rec.push(name);
    if (en !== (rec[6] ?? shown)) {
      if (rec.length === 6) rec.push(name);
      rec.push(en);
    }
    if (en !== shown) english++;
    // Whole name and every tail starting at a later word ("bariloche" for San Carlos de Bariloche).
    const keys = new Set<string>([...searchKeys(shown), ...searchKeys(name), ...searchKeys(ascii)]);
    if (pop >= 300_000 && alternates) {
      for (const alt of alternates.split(',').slice(0, 200)) {
        if (alt.length >= 3 && LATIN.test(alt)) keys.add(normalizeForSearch(alt));
        if (keys.size > 40) break;
      }
    }
    for (const w of COUNTRY_SEARCH_WORDS[cc] ?? []) keys.add(normalizeForSearch(w));
    for (const k of keys) if (k) add(k, rec);
    if (!SKIP_FEATURE_CODES.has(featureCode)) {
      const tile = nearTileKey(lat, lon);
      let list = near.get(tile);
      if (!list) near.set(tile, (list = []));
      list.push(en === shown ? [shown, cc, lat, lon] : [shown, cc, lat, lon, en]);
      zonePlaces.push({ name: shown, en, cc, lat, lon, pop, capital: featureCode === 'PPLC', names: `${name},${ascii},${alternates}` });
    }
    if (!centers[cc] || pop > centers[cc].pop) centers[cc] = { pop, lat, lon };
    count++;
  };
  for (const line of readFileSync(join(RAW, 'cities1000.txt'), 'utf8').split('\n')) {
    const f = line.split('\t');
    if (f.length >= 19) addPlace(f);
  }
  for (const cc of EXTRA_COUNTRIES) {
    for (const line of readFileSync(join(RAW, cc.toLowerCase(), `${cc}.txt`), 'utf8').split('\n')) {
      const f = line.split('\t');
      // Feature class P (populated place), column 7; code in column 8.
      if (f.length >= 19 && f[6] === 'P' && !SKIP_FEATURE_CODES.has(f[7])) addPlace(f);
    }
  }

  // Final division numbers: each Spanish name in the order the places first use it (as when only the
  // Spanish names were kept, so the files change little), then the other English names of a Spanish
  // name at the end.
  const adminNames: string[] = [];
  /** English names by number, where they differ from the Spanish ones. */
  const adminNamesEn: Record<number, string> = {};
  const finalId: number[] = [];
  const bySpanish = new Map<string, number>();
  const later: number[] = [];
  const name = (pair: number) => {
    const id = adminNames.length;
    adminNames.push(adminPairs[pair].es);
    if (adminPairs[pair].en !== adminPairs[pair].es) adminNamesEn[id] = adminPairs[pair].en;
    finalId[pair] = id;
  };
  adminPairs.forEach((p, i) => {
    if (bySpanish.has(p.es)) later.push(i);
    else {
      bySpanish.set(p.es, i);
      name(i);
    }
  });
  later.forEach(name);
  const renumbered = new Set<Rec>();
  for (const s of shards.values()) {
    for (const r of s.recs) {
      if (renumbered.has(r)) continue;
      renumbered.add(r);
      if (r[1] >= 0) r[1] = finalId[r[1]];
    }
  }

  mkdirSync(OUT, { recursive: true });
  const shardKeys = [...shards.keys()].sort();
  for (const k of shardKeys) {
    const s = shards.get(k)!;
    // Store records once per shard and reference them from the keys.
    const recIndex = new Map<Rec, number>();
    const recs: Rec[] = [];
    const keys: [string, number][] = [];
    s.keys.forEach((key, i) => {
      const r = s.recs[i];
      let id = recIndex.get(r);
      if (id === undefined) {
        id = recs.length;
        recs.push(r);
        recIndex.set(r, id);
      }
      keys.push([key, id]);
    });
    keys.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    writeFileSync(join(OUT, `cities-${k}.json`), JSON.stringify({ recs, keys }));
  }
  const nearKeys = [...near.keys()].sort();
  rmSync(join(OUT, 'near'), { recursive: true, force: true });
  mkdirSync(join(OUT, 'near'), { recursive: true });
  for (const k of nearKeys) writeFileSync(join(OUT, 'near', `${k}.json`), JSON.stringify(near.get(k)));
  writeFileSync(
    join(OUT, 'index.json'),
    JSON.stringify({
      formatVersion: 3,
      shards: shardKeys,
      near: { tileDeg: NEAR_TILE_DEG, tiles: nearKeys },
      admin1: adminNames,
      admin1En: adminNamesEn,
      attribution: 'GeoNames (https://www.geonames.org/), CC BY 4.0',
      places: count,
    }),
  );

  // zones.json: zone -> [name (in Spanish), country, lat, lon, English name if it differs]; old
  // names -> current zone.
  const zoneTab = new Map<string, { cc: string; lat: number; lon: number }>();
  for (const line of readFileSync(join(TZDB, 'zone.tab'), 'utf8').split('\n')) {
    if (!line || line.startsWith('#')) continue;
    const [cc, coords, zone] = line.split('\t');
    zoneTab.set(zone, { cc, ...iso6709(coords) });
  }
  const zones: Record<string, [string, string, number, number, string?]> = {};
  for (const [zone, ref] of [...zoneTab].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const close = zonePlaces.filter(
      (p) => p.cc === ref.cc && Math.abs(p.lat - ref.lat) <= 0.5 && kmBetween(ref, p) <= ZONE_PLACE_KM,
    );
    const city = normalizeForSearch(zone.slice(zone.lastIndexOf('/') + 1).replace(/_/g, ' '));
    const byPop = (a: (typeof close)[number], b: (typeof close)[number]) => b.pop - a.pop;
    const best =
      close.filter((p) => p.names.split(',').some((n) => normalizeForSearch(n) === city)).sort(byPop)[0] ??
      close.filter((p) => p.capital).sort(byPop)[0] ??
      close.sort(byPop)[0];
    if (best) zones[zone] = best.en === best.name ? [best.name, best.cc, best.lat, best.lon] : [best.name, best.cc, best.lat, best.lon, best.en];
  }
  // An old name is kept only when it is not itself a zone of zone.tab: Europe/Oslo, now a link to
  // Europe/Berlin, must not become Berlin.
  const aliases: Record<string, string> = {};
  for (const line of readFileSync(join(TZDB, 'backward'), 'utf8').split('\n')) {
    const f = line.replace(/#.*/, '').trim().split(/\s+/);
    if (f[0] !== 'Link' || f.length < 3) continue;
    const [, target, name] = f;
    if (zones[target] && !zones[name] && !zoneTab.has(name)) aliases[name] = target;
  }
  const tzdbVersion = readFileSync(join(TZDB, 'version'), 'utf8').trim();
  const sortedAliases = Object.fromEntries(Object.entries(aliases).sort((a, b) => (a[0] < b[0] ? -1 : 1)));
  writeFileSync(join(OUT, 'zones.json'), JSON.stringify({ formatVersion: 2, tzdb: tzdbVersion, zones, aliases: sortedAliases }));
  const missing = [...zoneTab.keys()].filter((z) => !zones[z]);

  const centersOut: Record<string, [number, number]> = {};
  for (const [cc, c] of Object.entries(centers).sort()) centersOut[cc] = [c.lat, c.lon];
  mkdirSync(join(ROOT, 'src/data/codes'), { recursive: true });
  writeFileSync(join(ROOT, 'src/data/codes/country-centers.json'), JSON.stringify(centersOut, null, 0));

  // World outlines (Natural Earth 50m land) as SVG path strings in lon/lat degrees (y = -lat),
  // with rings that cross the antimeridian cut at ±180° (scripts/lib/flat-map.ts).
  const topo = JSON.parse(
    readFileSync(join(ROOT, 'node_modules/world-atlas/land-50m.json'), 'utf8'),
  ) as Topology<{ land: GeometryCollection }>;
  const land = feature(topo, topo.objects.land) as unknown as GeoJSON.FeatureCollection;
  const paths: string[] = [];
  const q = (x: number) => Math.round(x * 10) / 10;
  for (const f of land.features) {
    const g = f.geometry;
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    for (const poly of polys) {
      for (const piece of poly.flatMap((ring) => flatRings(ring as unknown as Pt[]))) {
        let d = '';
        let prev = '';
        for (const [lon, lat] of piece) {
          const p = `${q(lon)} ${q(-lat)}`;
          if (p === prev) continue;
          d += (d ? 'L' : 'M') + p;
          prev = p;
        }
        if (d.split('L').length > 3) paths.push(d + 'Z');
      }
    }
  }
  writeFileSync(
    join(OUT, 'world.json'),
    JSON.stringify({ attribution: 'Natural Earth (public domain) via world-atlas', d: paths.join('') }),
  );
  console.log(
    `GeoNames places: ${count} (${english} with another name in English); divisions with another name in English: ${Object.keys(adminNamesEn).length} of ${adminNames.length}; shards: ${shardKeys.length}; nearest-place tiles: ${nearKeys.length}; world path chars: ${paths.join('').length}`,
  );
  console.log(
    `Time zones (tzdb ${tzdbVersion}): ${Object.keys(zones).length} with a place, ${Object.keys(sortedAliases).length} old names; without a place: ${missing.join(', ')}`,
  );
}

void main();

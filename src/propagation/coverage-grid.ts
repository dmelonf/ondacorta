/**
 * Coverage maps: the regions, the grids of receiving points and the layout of the results. Kept
 * free of the propagation engine so that the map interface can use it without loading the engine
 * (coverage.ts computes the points, in workers).
 *
 * A grid is a set of nodes at regular steps of latitude and longitude over a region, each node a
 * receiving point; the map shows each node as a cell of the grid step centred on it (no
 * interpolation between nodes: the map shows the grid's resolution as it is). Nodes are computed
 * coarse to fine: every PROGRESSIVE_FACTORS[k]-th row and column first, so that a rough map
 * appears quickly and is refined in place; the coarser nodes are part of the finer grid, so no
 * point is computed twice.
 */
import { QUALITY_THRESHOLDS_DB, type QualityLevel } from './reception';

export interface Bounds {
  south: number;
  north: number;
  west: number;
  east: number;
}

export type RegionId =
  | 'world'
  | 'americas'
  | 'southAmerica'
  | 'northAmerica'
  | 'centralAmerica'
  | 'europe'
  | 'africa'
  | 'asia'
  | 'oceania';

/**
 * Predefined regions: bounds (deg) and grid step (deg). The world map leaves out the polar caps
 * beyond 88°. A region may extend east of 180° (Oceania and the Pacific, to 130° W): its
 * longitudes then run past 180 (nodeLatLon gives them back in [−180, 180)).
 */
export const REGIONS: Readonly<Record<RegionId, { bounds: Bounds; stepDeg: number }>> = {
  world: { bounds: { south: -88, north: 88, west: -180, east: 180 }, stepDeg: 2 },
  americas: { bounds: { south: -56, north: 72, west: -168, east: -30 }, stepDeg: 2 },
  southAmerica: { bounds: { south: -56, north: 14, west: -84, east: -32 }, stepDeg: 1 },
  northAmerica: { bounds: { south: 14, north: 72, west: -168, east: -52 }, stepDeg: 1 },
  centralAmerica: { bounds: { south: 6, north: 33, west: -118, east: -58 }, stepDeg: 1 },
  europe: { bounds: { south: 34, north: 71, west: -25, east: 45 }, stepDeg: 1 },
  africa: { bounds: { south: -36, north: 38, west: -20, east: 52 }, stepDeg: 1 },
  asia: { bounds: { south: -11, north: 56, west: 40, east: 150 }, stepDeg: 1 },
  oceania: { bounds: { south: -50, north: 25, west: 110, east: 230 }, stepDeg: 1 },
};

/** Order of the region selector: the world, then the regions most listeners of the app are in. */
export const REGION_ORDER: readonly RegionId[] = [
  'world',
  'americas',
  'southAmerica',
  'centralAmerica',
  'northAmerica',
  'europe',
  'africa',
  'asia',
  'oceania',
];

/** Coarse-to-fine steps, as multiples of the grid step. */
export const PROGRESSIVE_FACTORS = [8, 4, 2, 1] as const;

export interface GridSpec {
  region: RegionId;
  bounds: Bounds;
  stepDeg: number;
  /** The grid closes on itself in longitude (the whole world): the last column is next to the first. */
  wrap: boolean;
  nLat: number;
  nLon: number;
}

export function gridSpec(region: RegionId, stepDeg?: number): GridSpec {
  const r = REGIONS[region];
  const step = stepDeg ?? r.stepDeg;
  const b = r.bounds;
  const wrap = b.east - b.west >= 360;
  const nLat = Math.round((b.north - b.south) / step) + 1;
  const nLon = wrap ? Math.round(360 / step) : Math.round((b.east - b.west) / step) + 1;
  return { region, bounds: b, stepDeg: step, wrap, nLat, nLon };
}

export function nodeCount(g: GridSpec): number {
  return g.nLat * g.nLon;
}

/** Latitude and longitude (deg, longitude in [−180, 180)) of node i (row-major from the south-west corner). */
export function nodeLatLon(g: GridSpec, i: number): { lat: number; lon: number } {
  const row = Math.floor(i / g.nLon), col = i % g.nLon;
  let lon = g.bounds.west + col * g.stepDeg;
  if (lon >= 180) lon -= 360;
  return { lat: g.bounds.south + row * g.stepDeg, lon };
}

/** Index in PROGRESSIVE_FACTORS of the coarsest pass that contains a node. */
export function nodeLevel(g: GridSpec, i: number): number {
  const row = Math.floor(i / g.nLon), col = i % g.nLon;
  for (let k = 0; k < PROGRESSIVE_FACTORS.length; k++) {
    const f = PROGRESSIVE_FACTORS[k];
    if (row % f === 0 && col % f === 0) return k;
  }
  return PROGRESSIVE_FACTORS.length - 1;
}

/** Node indices in the order they are computed (coarse passes first), and where each pass starts. */
export function progressiveOrder(g: GridSpec): { order: Int32Array; passStart: number[] } {
  const n = nodeCount(g);
  const byLevel: number[][] = PROGRESSIVE_FACTORS.map(() => []);
  for (let i = 0; i < n; i++) byLevel[nodeLevel(g, i)].push(i);
  const order = new Int32Array(n);
  const passStart: number[] = [];
  let k = 0;
  for (const list of byLevel) {
    passStart.push(k);
    for (const i of list) order[k++] = i;
  }
  return { order, passStart };
}

function regionContains(id: RegionId, p: { lat: number; lon: number }): boolean {
  const b = REGIONS[id].bounds;
  const lon = b.east > 180 && p.lon < b.west ? p.lon + 360 : p.lon;
  return p.lat >= b.south && p.lat <= b.north && lon >= b.west && lon <= b.east;
}

/** The region of the selector whose bounds contain all the points with the smallest area, else the world. */
export function smallestRegionContaining(...points: { lat: number; lon: number }[]): RegionId {
  let best: RegionId = 'world';
  let bestArea = Infinity;
  for (const id of REGION_ORDER) {
    if (id === 'world') continue;
    if (!points.every((p) => regionContains(id, p))) continue;
    const b = REGIONS[id].bounds;
    const area = (b.north - b.south) * (b.east - b.west) * Math.cos((((b.north + b.south) / 2) * Math.PI) / 180);
    if (area < bestArea) {
      bestArea = area;
      best = id;
    }
  }
  return best;
}

// --- Results ----------------------------------------------------------------------------------

/**
 * The numeric quantities kept for each node (Float32 arrays; NaN where VOACAP gives no result,
 * −Infinity for the SNR, signal and field where no mode propagates):
 *  - snrDb: monthly-median SNR in 5 kHz, as in the point predictions;
 *  - reliabilityVoacap: VOACAP's reliability, the probability of reaching "Regular" (9 dB in
 *    5 kHz) from its own deciles (the share of days of the month; the map shows it);
 *    reliability: the same with the power and antenna uncertainties folded in (CSV only);
 *  - rel46, rel67, rel73: from VOACAP's own deciles, for 46, 67 and 73 dB-Hz;
 *  - lowerDecileDb, upperDecileDb: VOACAP's own decile deviations (dB);
 *  - signalDbw, fieldDbuV, noiseDbw, takeoffDeg, distanceKm, mufMHz, mufDay, txGainDbi;
 *  - longPath: 1 for the long path, 0 for the short one.
 */
export const COVERAGE_FIELDS = [
  'snrDb',
  'reliability',
  'reliabilityVoacap',
  'rel46',
  'rel67',
  'rel73',
  'lowerDecileDb',
  'upperDecileDb',
  'signalDbw',
  'fieldDbuV',
  'noiseDbw',
  'takeoffDeg',
  'distanceKm',
  'mufMHz',
  'mufDay',
  'txGainDbi',
  'longPath',
] as const;
export type CoverageField = (typeof COVERAGE_FIELDS)[number];

/** Thresholds (dB-Hz) of the extra reliabilities: the app's "Regular", voacap.com's broadcast listening quality, VOACAP's AM default. */
export const EXTRA_THRESHOLDS_DBHZ = { rel46: 46, rel67: 67, rel73: 73 } as const;

/** Results for some nodes: their indices and, per field, their values in the same order. */
export interface CoverageChunk {
  nodes: Int32Array;
  values: Record<CoverageField, Float32Array>;
  /** Propagation mode per node ("" without one). */
  modes: string[];
}

/** Results for a whole grid; `done` marks the nodes computed so far. */
export interface CoverageGridResult {
  grid: GridSpec;
  values: Record<CoverageField, Float32Array>;
  modes: string[];
  done: Uint8Array;
  computed: number;
}

export function emptyResult(g: GridSpec): CoverageGridResult {
  const n = nodeCount(g);
  const values = {} as Record<CoverageField, Float32Array>;
  for (const f of COVERAGE_FIELDS) values[f] = new Float32Array(n).fill(NaN);
  return { grid: g, values, modes: new Array<string>(n).fill(''), done: new Uint8Array(n), computed: 0 };
}

/** Adds a chunk's values to a grid's results. */
export function mergeChunk(r: CoverageGridResult, c: CoverageChunk): void {
  for (let k = 0; k < c.nodes.length; k++) {
    const i = c.nodes[k];
    for (const f of COVERAGE_FIELDS) r.values[f][i] = c.values[f][k];
    r.modes[i] = c.modes[k];
    if (!r.done[i]) {
      r.done[i] = 1;
      r.computed++;
    }
  }
}

// --- Colour bands ------------------------------------------------------------------------------

/**
 * The SNR map's bands, an ordinal one-hue ramp (teal, the app's tertiary hue) from dark to light
 * on the dark surface; checked for monotone lightness, visible steps and contrast of the
 * darkest step with the surface (2.5:1). The lowest band ("Improbable", reliability below 10 %)
 * has no colour: the land and sea show through.
 */
export const BAND_COLOURS = ['#00665d', '#00877c', '#3ba99d', '#63ccc0', '#88f1e3'] as const;
/**
 * The probability (reliability) map's bands: the same kind of ramp in violet, the hue of the
 * probability on the cards (OKLab hue 296°, L 0.42 to 0.815 in about equal steps, chroma 0.16,
 * 0.10 for the lightest, the most sRGB allows there), so that the two maps are not confused.
 * Neighbouring steps differ by ΔE 10–11 (OKLab × 100); the darkest stands 25 from the sea and 18
 * from the land.
 */
export const RELIABILITY_BAND_COLOURS = ['#583198', '#734fb9', '#906eda', '#ae8dfc', '#c8b5ff'] as const;
/**
 * The bands at an hour when the transmitter is off air (a hypothetical map): blue-greys in the
 * same order, evenly spaced in lightness (OKLab L 0.40 to 0.78), so that they cannot be taken for
 * the on-air colours and the legend, drawn in them too, stays right.
 */
export const MUTED_BAND_COLOURS = ['#44484e', '#5e6269', '#797d85', '#959aa1', '#b3b8bf'] as const;

/** SNR bands: the app's quality levels, weakest coloured first. */
export const SNR_BANDS: readonly { level: Exclude<QualityLevel, 'unlikely'>; minDb: number }[] = [
  { level: 'weak', minDb: QUALITY_THRESHOLDS_DB.weak },
  { level: 'fair', minDb: QUALITY_THRESHOLDS_DB.fair },
  { level: 'good', minDb: QUALITY_THRESHOLDS_DB.good },
  { level: 'veryGood', minDb: QUALITY_THRESHOLDS_DB.veryGood },
  { level: 'excellent', minDb: QUALITY_THRESHOLDS_DB.excellent },
];

/** Reliability bands (lower bounds), weakest coloured first; below the first, no colour. */
export const RELIABILITY_BANDS: readonly number[] = [0.1, 0.3, 0.5, 0.7, 0.9];

/** Band index (0–4) of a value, or −1 for the uncoloured lowest band or no value. */
export function bandOf(quantity: 'snr' | 'reliability', v: number): number {
  if (Number.isNaN(v)) return -1;
  if (quantity === 'snr') {
    for (let k = SNR_BANDS.length - 1; k >= 0; k--) if (v >= SNR_BANDS[k].minDb) return k;
    return -1;
  }
  for (let k = RELIABILITY_BANDS.length - 1; k >= 0; k--) if (v >= RELIABILITY_BANDS[k]) return k;
  return -1;
}

// --- CSV --------------------------------------------------------------------------------------

export const CSV_COLUMNS = [
  'lat',
  'lon',
  'snr_db_5khz',
  'snr_dbhz',
  'reliability_app',
  'reliability_voacap',
  'reliability_46dbhz',
  'reliability_67dbhz',
  'reliability_73dbhz',
  'snr_lower_decile_db',
  'snr_upper_decile_db',
  'signal_dbw',
  'field_dbuv_m',
  'noise_dbw',
  'mode',
  'takeoff_deg',
  'path',
  'distance_km',
  'muf_mhz',
  'mufday',
  'tx_gain_dbi',
] as const;

const fix = (v: number, digits: number) => (Number.isFinite(v) ? v.toFixed(digits) : '');

/**
 * The grid as CSV: '#' lines with the metadata given (key: value), the header, then one row per
 * computed node. Numbers with a decimal point, rounded to what the model resolves (0.1 dB,
 * 0.001 in probability); an empty field where there is no value (no propagating mode, or no
 * result).
 */
export function coverageCsv(r: CoverageGridResult, metadata: readonly [string, string][], bandwidthDb: number): string {
  const lines: string[] = [];
  for (const [k, v] of metadata) lines.push(`# ${k}: ${v.replace(/[\r\n]+/g, ' ')}`);
  lines.push(CSV_COLUMNS.join(','));
  const n = nodeCount(r.grid);
  const V = r.values;
  for (let i = 0; i < n; i++) {
    if (!r.done[i]) continue;
    const { lat, lon } = nodeLatLon(r.grid, i);
    const snr = V.snrDb[i];
    const lp = V.longPath[i];
    const mode = r.modes[i];
    lines.push(
      [
        fix(lat, 2),
        fix(lon, 2),
        fix(snr, 1),
        fix(snr + bandwidthDb, 1),
        fix(V.reliability[i], 3),
        fix(V.reliabilityVoacap[i], 3),
        fix(V.rel46[i], 3),
        fix(V.rel67[i], 3),
        fix(V.rel73[i], 3),
        fix(V.lowerDecileDb[i], 1),
        fix(V.upperDecileDb[i], 1),
        fix(V.signalDbw[i], 1),
        fix(V.fieldDbuV[i], 1),
        fix(V.noiseDbw[i], 1),
        /[",\n]/.test(mode) ? `"${mode.replace(/"/g, '""')}"` : mode,
        fix(V.takeoffDeg[i], 1),
        Number.isNaN(lp) ? '' : lp ? 'long' : 'short',
        fix(V.distanceKm[i], 0),
        fix(V.mufMHz[i], 2),
        fix(V.mufDay[i], 3),
        fix(V.txGainDbi[i], 1),
      ].join(','),
    );
  }
  return `${lines.join('\n')}\n`;
}

/**
 * The region a map opens on: the smallest one that shows both the listener and the transmitter;
 * when none does (a transmitter on another continent), the listener's own. A listener thus always
 * sees where they are, and the transmitter too when a region holds both.
 */
export function initialRegion(listener: { lat: number; lon: number }, tx: { lat: number; lon: number }): RegionId {
  const both = smallestRegionContaining(listener, tx);
  return both !== 'world' ? both : smallestRegionContaining(listener);
}

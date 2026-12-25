/**
 * What the operator antennas change in the app's predictions (checkpoint before switching
 * TX_MODEL_PIECES.operatorAntennas on):
 *
 *   B: the app as published, with the antennas the schedule gives WRMI's transmissions: HFCC's
 *      pattern for the entries HFCC documents;
 *   Bg: the same for the entries without an HFCC antenna (on 5 of the 13 frequencies), which get
 *      the app's generic directional antenna; compared with C over their own on-air hours;
 *   C: the app with WRMI's antenna assignments (src/data/operator-antennas.ts) and the default
 *      model choices (ANTENNA_MODEL_CHOICES);
 *   variants: one open model choice changed at a time, compared with C, on the transmitters whose
 *      antenna it concerns.
 *
 * Every value is the app's own point prediction (computeCoverageChunk: the coverage map's and the
 * forecast's computation), at the receivers of validation/lib/cases.ts and at the nodes of a
 * world grid, for every UTC hour of a December and a March day, with the month, sunspot number and
 * on-air hours the app itself uses (EngineHost.coverageSetup) and the residential noise level.
 * Grid statistics are weighted by area (cos latitude). Nothing is tuned.
 *
 *   npx tsx validation/impact.ts [--workers 8] [--step 2] [--quick]
 *
 * Output: validation/out/impact.json (statistics) and validation/out/impact-dec-maps.bin (median
 * SNR and reliability of B and C in December, int16, for figures; index in impact.json).
 */
import { fork } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_PATHS } from '../src/config/app';
import { WRMI_ANTENNA_TABLE } from '../src/data/operator-antennas';
import type { ScheduleEntry } from '../src/data/types';
import { WRMI_SITE, WRMI_SITE_KM } from '../src/data/wrmi-facility';
import { distanceKm } from '../src/geo/geodesy';
import { ANTENNA_MODEL_CHOICES, operatorAntennaModel } from '../src/propagation/antenna-models';
import { computeCoverageChunk, type CoverageJob } from '../src/propagation/coverage';
import { REGIONS, gridSpec, nodeCount, nodeLatLon, type RegionId } from '../src/propagation/coverage-grid';
import { TX_MODEL_PIECES } from '../src/propagation/model-pieces';
import { QUALITY_THRESHOLDS_DB, ReceptionModel, SNR_DISPLAY_FLOOR_DB, qualityFromSnr, type QualityLevel } from '../src/propagation/reception';
import { parseIonoMonth } from '../src/propagation/voacap';
import { EngineHost } from '../src/worker/engine-host';
import { RECEIVERS } from './lib/cases';

const ROOT = resolve(fileURLToPath(import.meta.url), '../..');
const OUT = join(ROOT, 'validation/out');
const argv = process.argv;
const arg = (n: string) => {
  const i = argv.indexOf(`--${n}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const QUICK = argv.includes('--quick');
const STEP = Number(arg('step') ?? (QUICK ? 6 : 2));
const WORKERS = Number(arg('workers') ?? 8);
const NOISE = 'residential' as const;

/** The two days: mid-December 2026 and mid-March 2027, both in the B26 season the table is for. */
const DAYS = [
  { id: 'dec', timeMs: Date.UTC(2026, 11, 15) },
  { id: 'mar', timeMs: Date.UTC(2027, 2, 15) },
] as const;
type DayId = (typeof DAYS)[number]['id'];

/** The configurations: B, C, and each open choice changed from C's default. */
interface Config {
  id: string;
  label: string;
  operator: boolean;
  choices?: Partial<typeof ANTENNA_MODEL_CHOICES>;
  /** Model ids of the antennas it concerns (variants only). */
  models?: string[];
  /** Which scheduled entry of the frequency: one with HFCC's antenna (default) or one without. */
  entries?: 'generic';
}
const LOG_PERIODICS = ['TCI 515-3', 'TCI 516-6', 'TCI 527-6'];
const RHOMBICS = ['WYFR rhombic type 1', 'WYFR rhombic type 2'];
const CONFIGS: Config[] = [
  { id: 'B', label: 'schedule antennas (app as published)', operator: false },
  { id: 'Bg', label: 'schedule entries without an HFCC antenna (generic directional antenna)', operator: false, entries: 'generic' },
  { id: 'C', label: "WRMI's assignments, default model choices", operator: true },
  {
    id: 'C0',
    label: 'checkpoint model (ground elevation form, back floor, stated gains, 611 narrow-screen, 515/516 front-to-back 14 dB)',
    operator: true,
    choices: { elevation: 'ground', back: 'floor', gain: 'stated', tci611Ftbr: 'narrow-screen', minimumSheetFtbr: 14 },
    models: [...LOG_PERIODICS, ...RHOMBICS, 'TCI 611 HR 2/4/1'],
  },
  { id: 'elev-ground', label: 'ground elevation form (every lobe of one equivalent height)', operator: true, choices: { elevation: 'ground' }, models: [...LOG_PERIODICS, ...RHOMBICS] },
  { id: 'ftbr14', label: "515-3 and 516-6 front-to-back ratio 14 dB (the data sheet's minimum)", operator: true, choices: { minimumSheetFtbr: 14 }, models: ['TCI 516-6', 'TCI 515-3'] },
  { id: 'ftbr25', label: '515-3 and 516-6 front-to-back ratio 25 dB', operator: true, choices: { minimumSheetFtbr: 25 }, models: ['TCI 516-6', 'TCI 515-3'] },
  { id: '516-datasheet', label: "516-6 with TCI's 516 data-sheet elevation figures (21°, 10–33°)", operator: true, choices: { tci516: 'datasheet' }, models: ['TCI 516-6'] },
  { id: '516-warped', label: "516-6 with the data-sheet elevation pattern moved to WRMI's 14°", operator: true, choices: { tci516: 'warped' }, models: ['TCI 516-6'] },
  { id: 'back-floor', label: 'log periodics: back radiation as a floor in every direction', operator: true, choices: { back: 'floor' }, models: LOG_PERIODICS },
  { id: '611-narrow', label: '611 with the narrow-screen front-to-back correction (about 14 dB)', operator: true, choices: { tci611Ftbr: 'narrow-screen' }, models: ['TCI 611 HR 2/4/1'] },
  { id: '611-14.94', label: '611 design frequency 14.94 MHz', operator: true, choices: { tci611DesignMHz: 14.94 }, models: ['TCI 611 HR 2/4/1'] },
  { id: '611-17.95', label: '611 design frequency 17.95 MHz', operator: true, choices: { tci611DesignMHz: 17.95 }, models: ['TCI 611 HR 2/4/1'] },
  { id: 'rh-main-lobe', label: 'rhombics: main lobe only (no secondary lobes)', operator: true, choices: { rhombic: 'main-lobe' }, models: RHOMBICS },
  { id: 'rh-page-figures', label: "rhombics: main lobe from WRMI's technical page per type", operator: true, choices: { rhombic: 'page-figures' }, models: RHOMBICS },
  { id: 'rh-geometry', label: 'rhombics: published geometry ensemble alone', operator: true, choices: { rhombic: 'geometry' }, models: RHOMBICS },
  { id: 'gain-stated', label: 'stated gains kept even above the directivity of the shape', operator: true, choices: { gain: 'stated' }, models: [...LOG_PERIODICS, ...RHOMBICS] },
];

/** One map: a configuration, a transmitter, a day and a UTC hour. */
interface Unit {
  config: string;
  tx: number;
  day: DayId;
  hour: number;
  entryId: number;
}
interface UnitResult extends Unit {
  grid: { snr: Float32Array; rel: Float32Array; relV: Float32Array };
  rx: { snr: Float32Array; rel: Float32Array; relV: Float32Array };
  antenna: string;
}

// ————— worker side —————

async function makeHost() {
  const host = new EngineHost(
    async <T>(p: string) => JSON.parse(readFileSync(join(ROOT, 'public', p), 'utf8')) as T,
    async (p: string) => {
      const b = readFileSync(join(ROOT, 'public', p));
      return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
    },
  );
  await host.init();
  return host;
}

/** The scheduled entries on each assigned frequency at the site. */
function wrmiEntries(host: EngineHost): Map<number, ScheduleEntry[]> {
  const data = host.data!;
  const out = new Map<number, ScheduleEntry[]>();
  for (const a of WRMI_ANTENNA_TABLE.assignments) {
    const list = data.entries.filter((e) => {
      const s = data.sites[e.siteId];
      return s && s.precision === 'site' && distanceKm(s, WRMI_SITE) <= WRMI_SITE_KM && Math.round(e.khz) === a.khz;
    });
    if (!list.length) throw new Error(`no scheduled entry on ${a.khz} kHz at WRMI`);
    out.set(a.transmitter, list);
  }
  return out;
}

function applyConfig(c: Config) {
  TX_MODEL_PIECES.operatorAntennas = c.operator;
  Object.assign(ANTENNA_MODEL_CHOICES, DEFAULT_CHOICES, c.choices ?? {});
}
const DEFAULT_CHOICES = { ...ANTENNA_MODEL_CHOICES };

async function workerMain() {
  const host = await makeHost();
  const model = new ReceptionModel();
  const grid = gridSpec('world', STEP);
  const n = nodeCount(grid);
  const nodes = new Int32Array(n), lats = new Float64Array(n), lons = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const p = nodeLatLon(grid, i);
    nodes[i] = i;
    lats[i] = p.lat;
    lons[i] = p.lon;
  }
  const rxNodes = new Int32Array(RECEIVERS.length).map((_, i) => i);
  const rxLats = Float64Array.from(RECEIVERS, (r) => r.lat), rxLons = Float64Array.from(RECEIVERS, (r) => r.lon);
  const setups = new Map<string, Awaited<ReturnType<EngineHost['coverageSetup']>>['setup']>();

  process.on('message', async (u: Unit) => {
    const c = CONFIGS.find((x) => x.id === u.config)!;
    applyConfig(c);
    const e = host.data!.entries[u.entryId];
    const day = DAYS.find((d) => d.id === u.day)!;
    // The setup (assumptions, month, SSN) is taken under this configuration: not cached across them.
    const key = `${u.config}|${u.entryId}|${u.day}`;
    let setup = setups.get(key);
    if (!setup) {
      setup = (await host.coverageSetup({ type: 'coverageSetup', reqId: 0, entryId: e.id, timeMs: day.timeMs })).setup;
      setups.set(key, setup);
    }
    if (!setup) throw new Error(`no setup for TX ${u.tx}`);
    const h = setup.hours[u.hour];
    if (!model.hasMonth(h.month)) model.addMonth(parseIonoMonth(readFileSync(join(ROOT, 'public', DATA_PATHS.iono(h.month)))));
    const job: CoverageJob = {
      tx: setup.tx,
      freqMHz: setup.freqMHz,
      antenna: setup.assumptions.antenna,
      power: setup.assumptions.power,
      month: h.month,
      ssn: h.ssn,
      utcHour: h.utcHour + 0.5,
      noise: NOISE,
    };
    const g = computeCoverageChunk(model, job, nodes, lats, lons);
    const r = computeCoverageChunk(model, job, rxNodes, rxLats, rxLons);
    const a = setup.assumptions.antenna;
    const res: UnitResult = {
      ...u,
      grid: { snr: g.values.snrDb, rel: g.values.reliability, relV: g.values.reliabilityVoacap },
      rx: { snr: r.values.snrDb, rel: r.values.reliability, relV: r.values.reliabilityVoacap },
      antenna: [a.designation ?? a.kind, a.azimuthDeg ?? a.pattern?.azimuthDeg ?? 'no azimuth', `${a.gainDbi.toFixed(1)} dBi`, a.pattern ? 'pattern in VOACAP' : 'generic'].join(', '),
    };
    process.send!(res);
  });
  process.send!({ ready: true });
}

// ————— statistics —————

interface Stats {
  n: number;
  /** Share of the weight (area × hours) inside the mask. */
  weight: number;
  signedMean: number;
  /** Weighted signed quantiles: 5th percentile, median, 95th percentile. */
  p05: number;
  median: number;
  p95: number;
  mae: number;
  rms: number;
  medianAbs: number;
  p90Abs: number;
  p95Abs: number;
  maxAbs: number;
  min: number;
  max: number;
}

function stats(dAll: number[], wAll: number[]): Stats | null {
  // Nodes outside a region come with zero weight: leave them out, or n, min and max would count them.
  const keep = [...dAll.keys()].filter((i) => wAll[i] > 0);
  const d = keep.map((i) => dAll[i]);
  const w = keep.map((i) => wAll[i]);
  const n = d.length;
  if (!n) return null;
  let sw = 0, s = 0, sa = 0, s2 = 0, mn = Infinity, mx = -Infinity;
  for (let i = 0; i < n; i++) {
    sw += w[i];
    s += w[i] * d[i];
    sa += w[i] * Math.abs(d[i]);
    s2 += w[i] * d[i] * d[i];
    mn = Math.min(mn, d[i]);
    mx = Math.max(mx, d[i]);
  }
  const idx = [...d.keys()].sort((i, j) => Math.abs(d[i]) - Math.abs(d[j]));
  const q = (p: number) => {
    let c = 0;
    for (const i of idx) {
      c += w[i];
      if (c >= p * sw) return Math.abs(d[i]);
    }
    return Math.abs(d[idx[idx.length - 1]]);
  };
  const signed = [...d.keys()].sort((i, j) => d[i] - d[j]);
  const qs = (p: number) => {
    let c = 0;
    for (const i of signed) {
      c += w[i];
      if (c >= p * sw) return d[i];
    }
    return d[signed[signed.length - 1]];
  };
  const r = (x: number, k = 3) => Math.round(x * 10 ** k) / 10 ** k;
  return {
    n,
    weight: r(sw, 1),
    signedMean: r(s / sw),
    p05: r(qs(0.05)),
    median: r(qs(0.5)),
    p95: r(qs(0.95)),
    mae: r(sa / sw),
    rms: r(Math.sqrt(s2 / sw)),
    medianAbs: r(q(0.5)),
    p90Abs: r(q(0.9)),
    p95Abs: r(q(0.95)),
    maxAbs: r(Math.max(-mn, mx)),
    min: r(mn),
    max: r(mx),
  };
}

const LEVELS: QualityLevel[] = ['unlikely', 'weak', 'fair', 'good', 'veryGood', 'excellent'];
/** Regions with statistics of their own: the app's map regions except the world and the Americas. */
const STAT_REGIONS: RegionId[] = ['southAmerica', 'centralAmerica', 'northAmerica', 'europe', 'africa', 'asia', 'oceania'];
/** A regional summary: the useful-node statistics and the level changes, without the matrices. */
function compact(r: ReturnType<Accumulator['result']>) {
  return { snrDb: r.snrDb.useful, reliabilityPp: r.reliabilityPp.useful, levelChanges: r.levelChanges };
}
/** SNR shown by the app: values below the display floor all read "below −40 dB". */
const shown = (x: number) => (Number.isFinite(x) ? Math.max(x, SNR_DISPLAY_FLOOR_DB) : NaN);

/**
 * Differences other − base over a set of (map, node) pairs:
 *  - 'all': every node with a value in both;
 *  - 'useful': nodes where either predicts at least "fair" (median SNR ≥ 9 dB in 5 kHz, the
 *    app's reliability threshold), i.e. where a listener could hear the transmission.
 */
class Accumulator {
  snr = { all: [[], []] as number[][], useful: [[], []] as number[][] };
  rel = { all: [[], []] as number[][], useful: [[], []] as number[][] };
  relV = { all: [[], []] as number[][], useful: [[], []] as number[][] };
  /** Area-weighted transitions between quality levels, base → other (useful nodes). */
  levels = LEVELS.map(() => LEVELS.map(() => 0));
  levelWeight = 0;
  add(base: UnitResult['grid'], other: UnitResult['grid'], w: (i: number) => number) {
    for (let i = 0; i < base.snr.length; i++) {
      const a = shown(base.snr[i]), b = shown(other.snr[i]);
      if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
      const wi = w(i);
      const useful = Math.max(a, b) >= QUALITY_THRESHOLDS_DB.fair;
      for (const [k, x, y] of [['snr', a, b], ['rel', base.rel[i], other.rel[i]], ['relV', base.relV[i], other.relV[i]]] as const) {
        const scale = k === 'snr' ? 1 : 100; // reliabilities in percentage points
        const acc = this[k];
        acc.all[0].push((y - x) * scale);
        acc.all[1].push(wi);
        if (useful) {
          acc.useful[0].push((y - x) * scale);
          acc.useful[1].push(wi);
        }
      }
      if (useful) {
        this.levels[LEVELS.indexOf(qualityFromSnr(a))][LEVELS.indexOf(qualityFromSnr(b))] += wi;
        this.levelWeight += wi;
      }
    }
  }
  result() {
    const st = (x: { all: number[][]; useful: number[][] }) => ({ all: stats(x.all[0], x.all[1]), useful: stats(x.useful[0], x.useful[1]) });
    let up = 0, down = 0, up2 = 0, down2 = 0;
    for (let i = 0; i < LEVELS.length; i++)
      for (let j = 0; j < LEVELS.length; j++) {
        const v = this.levels[i][j] / (this.levelWeight || 1);
        if (j > i) up += v;
        if (j < i) down += v;
        if (j >= i + 2) up2 += v;
        if (j <= i - 2) down2 += v;
      }
    const pc = (x: number) => Math.round(x * 1000) / 10;
    return {
      snrDb: st(this.snr),
      reliabilityPp: st(this.rel),
      reliabilityVoacapPp: st(this.relV),
      levelChanges: { upPc: pc(up), downPc: pc(down), upTwoOrMorePc: pc(up2), downTwoOrMorePc: pc(down2) },
      levelMatrix: { levels: LEVELS, fractions: this.levels.map((row) => row.map((v) => Math.round((v / (this.levelWeight || 1)) * 10000) / 10000)) },
    };
  }
}

// ————— main —————

async function main() {
  mkdirSync(OUT, { recursive: true });
  const host = await makeHost();
  const entries = wrmiEntries(host);
  const txs = WRMI_ANTENNA_TABLE.assignments.map((a) => a.transmitter);

  // The entries of each frequency with HFCC's antenna in the schedule configuration, and those without.
  TX_MODEL_PIECES.operatorAntennas = false;
  const documented = new Map<number, ScheduleEntry[]>(), generic = new Map<number, ScheduleEntry[]>();
  for (const tx of txs) {
    const list = entries.get(tx)!;
    documented.set(tx, list.filter((e) => host.assumptionsFor(e)?.antenna.pattern));
    generic.set(tx, list.filter((e) => !host.assumptionsFor(e)?.antenna.pattern));
    if (!documented.get(tx)!.length) throw new Error(`TX ${tx}: no entry with HFCC's antenna`);
  }
  const entryFor = (c: Config, tx: number) => (c.entries === 'generic' ? generic.get(tx)! : documented.get(tx)!)[0];

  // On-air hours of each transmitter (any scheduled entry on its frequency at the site), of its
  // entries with HFCC's antenna ('<tx>d') and of those without ('<tx>g'): B applies in the app
  // only in the hours of the first, Bg in those of the second, C in all.
  const onAir = new Map<string, boolean[]>();
  const hourInfo = new Map<string, { month: number; ssn: number }[]>();
  for (const day of DAYS)
    for (const tx of txs) {
      const all = Array<boolean>(24).fill(false), doc = Array<boolean>(24).fill(false), gen = Array<boolean>(24).fill(false);
      for (const e of entries.get(tx)!) {
        const s = (await host.coverageSetup({ type: 'coverageSetup', reqId: 0, entryId: e.id, timeMs: day.timeMs })).setup;
        s?.hours.forEach((h, i) => {
          all[i] ||= h.onAir;
          if (generic.get(tx)!.includes(e)) gen[i] ||= h.onAir;
          else doc[i] ||= h.onAir;
        });
        if (s && !hourInfo.has(day.id)) hourInfo.set(day.id, s.hours.map((h) => ({ month: h.month, ssn: h.ssn })));
      }
      onAir.set(`${tx}|${day.id}`, all);
      onAir.set(`${tx}d|${day.id}`, doc);
      onAir.set(`${tx}g|${day.id}`, gen);
    }

  // Which transmitters each variant concerns (the antenna model WRMI's table gives them).
  const modelOf = new Map(WRMI_ANTENNA_TABLE.assignments.map((a) => [a.transmitter, operatorAntennaModel(a.model)?.id ?? a.model]));
  const hoursFor = (_tx: number, _day: DayId) => [...Array(24).keys()].filter((h) => QUICK ? h % 6 === 0 : true);
  const units: Unit[] = [];
  for (const c of CONFIGS)
    for (const tx of txs) {
      if (c.models && !c.models.includes(modelOf.get(tx)!)) continue;
      if (c.entries === 'generic' && !generic.get(tx)!.length) continue;
      for (const day of DAYS) {
        if (c.models && day.id !== 'dec') continue; // variants: December only
        for (const hour of hoursFor(tx, day.id)) {
          if (c.models && !onAir.get(`${tx}|${day.id}`)![hour]) continue; // variants: on-air hours only
          units.push({ config: c.id, tx, day: day.id, hour, entryId: entryFor(c, tx).id });
        }
      }
    }
  console.log(`${units.length} maps (${nodeCount(gridSpec('world', STEP))} nodes at ${STEP}° and ${RECEIVERS.length} receivers each), ${WORKERS} workers`);

  // Pool of forked processes (each loads the schedule and the month's ionosphere once).
  const results = new Map<string, UnitResult>();
  const keyOf = (u: Unit) => `${u.config}|${u.tx}|${u.day}|${u.hour}`;
  const t0 = performance.now();
  await new Promise<void>((done, fail) => {
    let next = 0, finished = 0;
    const file = fileURLToPath(import.meta.url);
    for (let w = 0; w < Math.min(WORKERS, units.length); w++) {
      const child = fork(file, [...argv.slice(2), '--child'], { serialization: 'advanced' });
      const give = () => {
        if (next < units.length) child.send(units[next++]);
        else child.kill();
      };
      child.on('message', (m: UnitResult | { ready: true }) => {
        if ('ready' in m) return give();
        results.set(keyOf(m), m);
        finished++;
        if (finished % 100 === 0) console.log(`  ${finished}/${units.length} (${((performance.now() - t0) / 1000).toFixed(0)} s)`);
        if (finished === units.length) done();
        give();
      });
      child.on('error', fail);
      child.on('exit', (code) => code && code !== 0 && finished < units.length && fail(new Error(`worker exited with ${code}`)));
    }
  });
  console.log(`computed in ${((performance.now() - t0) / 1000).toFixed(1)} s`);

  // Area weights of the grid nodes.
  const grid = gridSpec('world', STEP);
  const n = nodeCount(grid);
  const cosLat = Float64Array.from({ length: n }, (_, i) => Math.cos((nodeLatLon(grid, i).lat * Math.PI) / 180));
  // The app's map regions (boxes; they overlap), as weights: cos(latitude) inside, 0 outside.
  const inBox = (r: RegionId, lat: number, lon: number) => {
    const b = REGIONS[r].bounds;
    return lat >= b.south && lat <= b.north && ((((lon - b.west) % 360) + 360) % 360) <= b.east - b.west;
  };
  const regionWeights = new Map(
    STAT_REGIONS.map((r) => [r, Float64Array.from({ length: n }, (_, i) => {
      const p = nodeLatLon(grid, i);
      return inBox(r, p.lat, p.lon) ? cosLat[i] : 0;
    })] as const),
  );

  const get = (config: string, tx: number, day: DayId, hour: number) => results.get(`${config}|${tx}|${day}|${hour}`);
  /** `fallback`: the configuration that stands for `other` where it was not computed (a variant on a transmitter it does not concern). */
  const compare = (base: string, other: string, sel: { tx: number; day: DayId; hours: number[] }[], weights: Float64Array = cosLat, fallback?: string) => {
    const acc = new Accumulator();
    for (const s of sel)
      for (const h of s.hours) {
        const a = get(base, s.tx, s.day, h), b = get(other, s.tx, s.day, h) ?? (fallback ? get(fallback, s.tx, s.day, h) : undefined);
        if (a && b) acc.add(a.grid, b.grid, (i) => weights[i]);
      }
    return acc.result();
  };
  /** The same comparison in each of the app's map regions (zero-weight nodes count for nothing). */
  const byRegion = (base: string, other: string, sel: { tx: number; day: DayId; hours: number[] }[]) =>
    Object.fromEntries(STAT_REGIONS.map((r) => [r, compact(compare(base, other, sel, regionWeights.get(r)!))]));
  /** On-air hours: of every entry (''), of those with HFCC's antenna ('d') or of the others ('g'). */
  const onAirHours = (tx: number, day: DayId, which: '' | 'd' | 'g' = '') =>
    hoursFor(tx, day).filter((h) => onAir.get(`${tx}${which}|${day}`)![h]);
  const allHours = (tx: number, day: DayId) => hoursFor(tx, day);

  // B → C: per transmitter, and all transmitters together.
  const perTx = txs.map((tx) => {
    const a = WRMI_ANTENNA_TABLE.assignments.find((x) => x.transmitter === tx)!;
    const anyB = results.get(`B|${tx}|dec|${hoursFor(tx, 'dec')[0]}`)!;
    const anyC = results.get(`C|${tx}|dec|${hoursFor(tx, 'dec')[0]}`)!;
    // Receivers: the boresight points of this transmitter's azimuth and the cities, on-air hours in December.
    const rx = RECEIVERS.map((r, i) => {
      const hs = onAirHours(tx, 'dec', 'd');
      const pick = (cfg: string, f: 'snr' | 'rel' | 'relV') => hs.map((h) => get(cfg, tx, 'dec', h)!.rx[f][i]);
      const mean = (xs: number[]) => xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : NaN;
      const sB = pick('B', 'snr').map(shown), sC = pick('C', 'snr').map(shown);
      return {
        receiver: r.name,
        boresight: r.boresight?.azimuthDeg === a.azimuthDeg,
        meanSnrB: +mean(sB).toFixed(1),
        meanSnrC: +mean(sC).toFixed(1),
        meanRelB: +mean(pick('B', 'rel')).toFixed(3),
        meanRelC: +mean(pick('C', 'rel')).toFixed(3),
        meanRelVoacapB: +mean(pick('B', 'relV')).toFixed(3),
        meanRelVoacapC: +mean(pick('C', 'relV')).toFixed(3),
      };
    });
    return {
      transmitter: tx,
      khz: a.khz,
      azimuthDeg: a.azimuthDeg,
      antennaName: a.antennaName,
      entries: entries.get(tx)!.length,
      onAirHoursDec: onAirHours(tx, 'dec').length,
      onAirHoursMar: onAirHours(tx, 'mar').length,
      onAir: { dec: onAirHours(tx, 'dec'), mar: onAirHours(tx, 'mar') },
      documentedEntries: documented.get(tx)!.length,
      antennaB: anyB.antenna,
      antennaC: anyC.antenna,
      // B applies in the hours of the entries with HFCC's antenna.
      decOnAir: compare('B', 'C', [{ tx, day: 'dec', hours: onAirHours(tx, 'dec', 'd') }]),
      decOnAirByRegion: byRegion('B', 'C', [{ tx, day: 'dec', hours: onAirHours(tx, 'dec', 'd') }]),
      decAllHours: compare('B', 'C', [{ tx, day: 'dec', hours: allHours(tx, 'dec') }]),
      marOnAir: compare('B', 'C', [{ tx, day: 'mar', hours: onAirHours(tx, 'mar', 'd') }]),
      receivers: rx.filter((x) => x.boresight || !x.receiver.includes('°')),
      ...(generic.get(tx)!.length
        ? {
            generic: {
              entries: generic.get(tx)!.length,
              onAir: { dec: onAirHours(tx, 'dec', 'g'), mar: onAirHours(tx, 'mar', 'g') },
              antennaBg: results.get(`Bg|${tx}|dec|${hoursFor(tx, 'dec')[0]}`)!.antenna,
              decOnAir: compare('Bg', 'C', [{ tx, day: 'dec', hours: onAirHours(tx, 'dec', 'g') }]),
              marOnAir: compare('Bg', 'C', [{ tx, day: 'mar', hours: onAirHours(tx, 'mar', 'g') }]),
            },
          }
        : {}),
    };
  });
  const everyTx = (day: DayId, which: 'on' | 'all') =>
    txs.map((tx) => ({ tx, day, hours: which === 'on' ? onAirHours(tx, day, 'd') : allHours(tx, day) }));
  const withGeneric = txs.filter((tx) => generic.get(tx)!.length);
  const overall = {
    decOnAir: compare('B', 'C', everyTx('dec', 'on')),
    decAllHours: compare('B', 'C', everyTx('dec', 'all')),
    marOnAir: compare('B', 'C', everyTx('mar', 'on')),
    marAllHours: compare('B', 'C', everyTx('mar', 'all')),
    genericDecOnAir: compare('Bg', 'C', withGeneric.map((tx) => ({ tx, day: 'dec' as const, hours: onAirHours(tx, 'dec', 'g') }))),
    genericMarOnAir: compare('Bg', 'C', withGeneric.map((tx) => ({ tx, day: 'mar' as const, hours: onAirHours(tx, 'mar', 'g') }))),
  };

  // Variants against C.
  const variants = CONFIGS.filter((c) => c.models).map((c) => {
    const these = txs.filter((tx) => c.models!.includes(modelOf.get(tx)!));
    return {
      id: c.id,
      label: c.label,
      transmitters: these,
      decOnAir: compare('C', c.id, these.map((tx) => ({ tx, day: 'dec' as const, hours: onAirHours(tx, 'dec') }))),
      // All 13 transmitters: the others are unchanged (their difference is zero, inside the mask).
      decOnAirFleet: compare('C', c.id, everyTx('dec', 'on'), cosLat, 'C'),
      perTx: these.map((tx) => ({
        transmitter: tx,
        decOnAir: compare('C', c.id, [{ tx, day: 'dec', hours: onAirHours(tx, 'dec') }]),
        decOnAirByRegion: byRegion('C', c.id, [{ tx, day: 'dec', hours: onAirHours(tx, 'dec') }]),
      })),
    };
  });

  // December maps of B and C for figures (int16: SNR ×100 dB, reliability ×10000; −32768 = none).
  const mapIndex: { config: string; tx: number; hour: number; field: string; offset: number }[] = [];
  const chunks: Int16Array[] = [];
  let offset = 0;
  for (const config of ['B', 'C'])
    for (const tx of txs)
      for (const hour of hoursFor(tx, 'dec')) {
        const r = get(config, tx, 'dec', hour)!;
        for (const [field, arr, scale] of [['snr', r.grid.snr, 100], ['rel', r.grid.rel, 10000]] as const) {
          const q = new Int16Array(n);
          for (let i = 0; i < n; i++) {
            const v = field === 'snr' ? shown(arr[i]) : arr[i];
            q[i] = Number.isFinite(v) ? Math.max(-32767, Math.min(32767, Math.round(v * scale))) : -32768;
          }
          mapIndex.push({ config, tx, hour, field, offset });
          chunks.push(q);
          offset += n * 2;
        }
      }
  const bin = Buffer.concat(chunks.map((c) => Buffer.from(c.buffer)));
  const binName = QUICK ? 'impact-quick-dec-maps.bin' : 'impact-dec-maps.bin';
  writeFileSync(join(OUT, binName), bin);

  const out = {
    generated: new Date().toISOString(),
    method: {
      grid: { region: 'world', stepDeg: STEP, nodes: n, weighting: 'cos(latitude)' },
      receivers: RECEIVERS.map((r) => r.name),
      days: DAYS.map((d) => ({ id: d.id, date: new Date(d.timeMs).toISOString().slice(0, 10), hours: hourInfo.get(d.id) })),
      noise: NOISE,
      snrFloorDb: SNR_DISPLAY_FLOOR_DB,
      usefulMask: `either configuration predicts at least "fair" (median SNR ≥ ${QUALITY_THRESHOLDS_DB.fair} dB in 5 kHz)`,
      differences: 'other − base; SNR in dB (both floored at the display floor), reliabilities in percentage points',
      onAir: 'hours in which any scheduled entry on the transmitter frequency at the site is on air',
      quick: QUICK,
    },
    configs: CONFIGS.map(({ id, label, choices, models }) => ({ id, label, ...(choices ? { choices } : {}), ...(models ? { models } : {}) })),
    defaultChoices: DEFAULT_CHOICES,
    overall,
    perTx,
    variants,
    maps: { file: binName, nodes: n, index: mapIndex },
  };
  const name = QUICK ? 'impact-quick.json' : 'impact.json';
  writeFileSync(join(OUT, name), JSON.stringify(out, null, 1));
  console.log(`wrote validation/out/${name} and ${binName} (${(bin.length / 1e6).toFixed(1)} MB)`);
  printSummary(out);
}

type Result = ReturnType<Accumulator['result']>;
function printSummary(out: {
  overall: Record<string, Result>;
  perTx: { transmitter: number; khz: number; antennaB: string; antennaC: string; onAirHoursDec: number; decOnAir: Result; generic?: { entries: number; antennaBg: string; onAir: { dec: number[] }; decOnAir: Result } }[];
  variants: { id: string; decOnAir: Result; decOnAirFleet: Result }[];
}) {
  const f = (s: Stats | null) => (s ? `mean ${s.signedMean.toFixed(1)}, median ${s.median.toFixed(1)} (${s.p05.toFixed(1)}, ${s.p95.toFixed(1)}), MAE ${s.mae.toFixed(1)}, RMS ${s.rms.toFixed(1)}, med ${s.medianAbs.toFixed(1)}, P90 ${s.p90Abs.toFixed(1)}, P95 ${s.p95Abs.toFixed(1)}, max ${s.maxAbs.toFixed(1)}` : '—');
  console.log('\nB → C, all transmitters, useful mask:');
  for (const [k, v] of Object.entries(out.overall)) {
    console.log(`  ${k}: SNR ${f(v.snrDb.useful)}`);
    console.log(`  ${' '.repeat(k.length)}  rel pp ${f(v.reliabilityPp.useful)}; levels up ${v.levelChanges.upPc} % down ${v.levelChanges.downPc} %`);
  }
  console.log('\nPer transmitter, December on-air hours, useful mask (ΔSNR dB; Δrel pp):');
  for (const t of out.perTx) {
    const s = t.decOnAir.snrDb.useful, r = t.decOnAir.reliabilityPp.useful;
    console.log(`  TX${t.transmitter} ${t.khz} (${t.onAirHoursDec} h): B [${t.antennaB}] → C [${t.antennaC}]`);
    console.log(`     SNR ${f(s)}\n     rel ${f(r)}; levels up ${t.decOnAir.levelChanges.upPc} % down ${t.decOnAir.levelChanges.downPc} %`);
    const g = t.generic;
    if (g) {
      console.log(`     ${g.entries} entries without HFCC antenna (${g.onAir.dec.length} h): Bg [${g.antennaBg}] → C`);
      console.log(`       SNR ${f(g.decOnAir.snrDb.useful)}\n       rel ${f(g.decOnAir.reliabilityPp.useful)}; levels up ${g.decOnAir.levelChanges.upPc} % down ${g.decOnAir.levelChanges.downPc} %`);
    }
  }
  console.log('\nVariants against C, December on-air hours, useful mask:');
  for (const v of out.variants) {
    console.log(`  ${v.id}: SNR ${f(v.decOnAir.snrDb.useful)}`);
    console.log(`  ${' '.repeat(v.id.length)}  rel pp ${f(v.decOnAir.reliabilityPp.useful)}; levels up ${v.decOnAir.levelChanges.upPc} % down ${v.decOnAir.levelChanges.downPc} %`);
    const w = v.decOnAirFleet;
    console.log(`  ${' '.repeat(v.id.length)}  all 13: SNR ${f(w.snrDb.useful)}; levels up ${w.levelChanges.upPc} % down ${w.levelChanges.downPc} %`);
  }
}

if (argv.includes('--child')) void workerMain();
else
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });

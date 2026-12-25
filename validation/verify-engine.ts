/**
 * Validation 8.1: numerical verification of the TypeScript engine against voacapl, with WRMI's
 * transmitters (docs/VALIDATION.md). Identical inputs go to both programs and every printed
 * quantity is compared, hour by hour:
 *
 *  1. isotropic antennas: the 13 WRMI frequencies at every receiver and epoch (validation/lib/cases.ts);
 *  2. identical directional patterns: each transmitter's pattern, as the app computes it, written
 *     as a VOACAP type-13 table (360 × 91 values), for the schedule's (HFCC) antennas and the
 *     operator's. Our engine evaluates (a) the same table the way VOACAP does (linear between
 *     whole degrees of azimuth and elevation): this must agree within print rounding; (b) the
 *     pattern itself, exactly: the difference is VOACAP's tabulation, measured separately.
 *
 * Nothing is tuned: a disagreement is diagnosed, and fixed only when it is a bug.
 *
 *   npx tsx validation/verify-engine.ts --voacapl BIN --itshfbc DIR [--workers 8] [--quick]
 *
 * Writes validation/out/verify-engine.json (statistics and the cells outside print rounding).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { distanceKm } from '../src/geo/geodesy';
import { ionoMonthFileName, parseIonoMonth, VoacapPredictor, type GainDbiFn, type VoacapFrequencyResult } from '../src/propagation/voacap';
import { EPOCHS, RECEIVERS, SYSTEM, TX, loadSchedule, wrmiTransmissions, type Place } from './lib/cases';
import {
  antennaDir,
  referenceVersion,
  fixFreq,
  p2pDeck,
  parseP2p,
  runDeck,
  runPool,
  type13File,
  type13Table,
  voacapType13Gain,
  voacaplEnv,
  workerTrees,
  type P2pCase,
  type P2pOutput,
} from './lib/voacapl';

const argv = process.argv;
const arg = (n: string) => {
  const i = argv.indexOf(`--${n}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const QUICK = argv.includes('--quick');
/**
 * --diagnostic: voacapl is the diagnostic build of docs/VALIDATION.md (CURMUF reading the control
 * point of the sample area's F2 parameters on paths of up to 4000 km): version A on every path.
 */
const DIAGNOSTIC = argv.includes('--diagnostic');
const WORKERS = Number(arg('workers') ?? 8);
const OUT = resolve('validation/out');
const POWER_KW = 100;

/** Printed row → [our value, decimals printed by VOACAP]. LOSS as VOACAP prints it: transmitter power − S DBW. */
const COLUMNS: Record<string, [(r: VoacapFrequencyResult, txPowerDbw: number) => number, number]> = {
  TANGLE: [(r) => r.takeoffAngleDeg, 1],
  RANGLE: [(r) => r.arrivalAngleDeg, 1],
  DELAY: [(r) => r.delayMs, 1],
  V_HITE: [(r) => r.virtualHeightKm, 0],
  MUFDAY: [(r) => r.mufDay, 2],
  LOSS: [(r, p) => p - r.signalPowerDbw, 0],
  DBU: [(r) => r.fieldStrengthDbuV, 0],
  S_DBW: [(r) => r.signalPowerDbw, 0],
  N_DBW: [(r) => r.noisePowerDbw, 0],
  SNR: [(r) => r.snrDb, 0],
  RPWRG: [(r) => r.requiredPowerGainDb, 0],
  REL: [(r) => r.reliability, 2],
  MPROB: [(r) => r.multipathProbability, 2],
  SPRB: [(r) => r.serviceProbability, 2],
  SIG_LW: [(r) => r.signalLowerDecileDb, 1],
  SIG_UP: [(r) => r.signalUpperDecileDb, 1],
  SNR_LW: [(r) => r.snrLowerDecileDb, 1],
  SNR_UP: [(r) => r.snrUpperDecileDb, 1],
  TGAIN: [(r) => r.txGainDbi, 1],
  SNRXX: [(r) => r.snrAtRequiredReliabilityDb, 0],
};

interface Job {
  kind: 'isotropic' | 'schedule' | 'operator';
  rx: Place;
  epoch: { month: number; ssn: number };
  freqs: number[];
  transmitter?: number;
  /** Antenna file and beam, for pattern jobs. */
  file?: string;
  beamDeg?: number;
  mode: 'A' | 'W';
  /** Whether to compare the circuit-MUF column (once per circuit and antenna: the isotropic decks share it). */
  muf: boolean;
}

class Stat {
  n = 0;
  within = 0;
  sum = 0;
  sumSq = 0;
  max = 0;
  abs: number[] = [];
  add(dev: number, tol: number) {
    this.n++;
    if (Math.abs(dev) <= tol) this.within++;
    this.sum += dev;
    this.sumSq += dev * dev;
    this.max = Math.max(this.max, Math.abs(dev));
    this.abs.push(Math.abs(dev));
  }
  summary() {
    const a = this.abs.sort((x, y) => x - y);
    const q = (p: number) => (a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))] : NaN);
    return {
      n: this.n,
      withinPrintRounding: this.n ? this.within / this.n : NaN,
      meanSigned: this.n ? this.sum / this.n : NaN,
      rms: this.n ? Math.sqrt(this.sumSq / this.n) : NaN,
      medianAbs: q(0.5),
      p95Abs: q(0.95),
      p99Abs: q(0.99),
      maxAbs: this.max,
    };
  }
}

/** Comparison of one variant of our engine with voacapl. */
class Comparison {
  stats = new Map<string, Stat>();
  modes = { n: 0, same: 0 };
  muf = new Stat();
  failures: string[] = [];
  failureCount = new Map<string, number>();
  /** Cells outside rounding (any quantity), by receiver, epoch and hour. */
  failureCells = new Map<string, number>();
  stat(k: string) {
    let s = this.stats.get(k);
    if (!s) this.stats.set(k, (s = new Stat()));
    return s;
  }
  summary() {
    return {
      modeAgreement: this.modes.n ? this.modes.same / this.modes.n : NaN,
      cells: this.modes.n,
      muf: this.muf.summary(),
      quantities: Object.fromEntries([...this.stats].map(([k, s]) => [k, s.summary()])),
      outsideRoundingByQuantity: Object.fromEntries(this.failureCount),
      cellsOutsideRounding: Object.fromEntries([...this.failureCells].sort((a, b) => (a[0] < b[0] ? -1 : 1))),
      examples: this.failures,
    };
  }
}

type Predicted = { muf: number; results: VoacapFrequencyResult[]; f1: boolean };

function compare(c: Comparison, job: Job, ref: P2pOutput, predict: (hour: number) => Predicted, label: string) {
  const txPowerDbw = 10 * Math.log10(POWER_KW * 1000);
  for (const h of ref.hours) {
    const ours = predict(h.hour);
    if (job.muf) c.muf.add(ours.muf - h.muf, 0.051);
    ours.results.forEach((r, i) => {
      if (i === 0 && !job.muf) return;
      const mode = h.values.MODE[i];
      if (mode === null || mode === undefined) return;
      if (typeof mode === 'string' && mode.includes('NA')) return;
      c.modes.n++;
      const where = `${label} ${job.rx.name} m${job.epoch.month} ssn${job.epoch.ssn} ${h.hour}h${ours.f1 ? ' F1' : ''} col${i}${i ? ` ${job.freqs[i - 1]}MHz` : ''}`;
      const cell = `${job.rx.name} m${job.epoch.month} ssn${job.epoch.ssn} ${h.hour}h${ours.f1 ? ' F1' : ''}`;
      let failed = false;
      if (r.modeLabel === mode) c.modes.same++;
      else {
        c.failureCount.set('MODE', (c.failureCount.get('MODE') ?? 0) + 1);
        c.failureCells.set(cell, (c.failureCells.get(cell) ?? 0) + 1);
        if (c.failures.length < 20000) c.failures.push(`${where}: MODE ${r.modeLabel} vs ${mode}`);
        // Other quantities of a different mode are not comparable.
        return;
      }
      for (const [key, [get, decimals]] of Object.entries(COLUMNS)) {
        const expected = h.values[key]?.[i];
        if (typeof expected !== 'number') continue;
        const tol = 0.55 * 10 ** -decimals + 1e-9;
        const dev = get(r, txPowerDbw) - expected;
        c.stat(key).add(dev, tol);
        if (Math.abs(dev) > tol) {
          c.failureCount.set(key, (c.failureCount.get(key) ?? 0) + 1);
          failed = true;
          if (c.failures.length < 20000) c.failures.push(`${where}: ${key} ${get(r, txPowerDbw).toFixed(decimals + 2)} vs ${expected}`);
        }
      }
      if (failed) c.failureCells.set(cell, (c.failureCells.get(cell) ?? 0) + 1);
    });
  }
}

async function main() {
  const env = voacaplEnv(argv);
  const trees = workerTrees(env, WORKERS);
  const data = loadSchedule();
  const predictor = new VoacapPredictor();
  for (let m = 1; m <= 12; m++) predictor.addMonthData(parseIonoMonth(readFileSync(resolve('public/iono', ionoMonthFileName(m)))));

  const receivers = QUICK ? RECEIVERS.filter((_, i) => i % 5 === 0) : RECEIVERS;
  const epochs = QUICK ? EPOCHS.slice(3, 4) : EPOCHS;
  const configs = { schedule: wrmiTransmissions(data, 'schedule'), operator: wrmiTransmissions(data, 'operator') };
  const freqs = configs.operator.map((t) => fixFreq(t.khz / 1000)).sort((a, b) => a - b);

  // Antenna tables, one per transmitter and configuration.
  const tables = new Map<string, { table: Float64Array; beamDeg: number; exact: GainDbiFn }>();
  const dir = antennaDir(env);
  for (const [config, list] of Object.entries(configs)) {
    for (const t of list) {
      if (!t.pattern) throw new Error(`${config} ${t.khz}: no pattern (generic antenna)`);
      const p = t.pattern;
      const beamDeg = t.antenna.pattern!.azimuthDeg ?? 0;
      const gain = (off: number, el: number) => p.gainDbi(beamDeg + off, el);
      const file = `oc/${config[0]}${t.transmitter}.13`;
      writeFileSync(join(dir, `${config[0]}${t.transmitter}.13`), type13File(`${config} tx${t.transmitter} ${t.khz}`, t.khz / 1000, gain));
      tables.set(file, { table: type13Table(gain), beamDeg, exact: (az, el) => p.gainDbi(az, el) });
    }
  }

  const versionOf = (km: number): 'A' | 'W' => (DIAGNOSTIC ? 'A' : referenceVersion(km));
  const modeFor = (rx: Place): 'A' | 'W' => versionOf(distanceKm(TX, rx));
  const jobs: Job[] = [];
  for (const rx of receivers)
    for (const epoch of epochs) {
      [freqs.slice(0, 7), freqs.slice(7)].forEach((chunk, k) => jobs.push({ kind: 'isotropic', rx, epoch, freqs: chunk, mode: modeFor(rx), muf: k === 0 }));
      for (const [config, list] of Object.entries(configs) as ['schedule' | 'operator', typeof configs.schedule][])
        for (const t of list) {
          const file = `oc/${config[0]}${t.transmitter}.13`;
          jobs.push({ kind: config, rx, epoch, freqs: [fixFreq(t.khz / 1000)], transmitter: t.transmitter, file, beamDeg: tables.get(file)!.beamDeg, mode: modeFor(rx), muf: true });
        }
    }
  console.log(`${env.release}; ${jobs.length} voacapl runs on ${WORKERS} workers`);
  const deckOf = (j: Job): P2pCase => ({
    label: `${j.kind} ${j.rx.name}`,
    tx: TX,
    rx: { lat: j.rx.lat, lon: j.rx.lon },
    month: j.epoch.month,
    ssn: j.epoch.ssn,
    freqs: j.freqs,
    txPowerKw: POWER_KW,
    txAntenna: j.file ? { file: j.file, beamDeg: j.beamDeg! } : { file: 'default/isotrope', beamDeg: 0 },
    ...SYSTEM,
    mode: j.mode,
  });
  let t0 = performance.now();
  const outputs = await runPool(trees, jobs, async (root, j, i) => parseP2p(await runDeck(env, root, `v${i % 1000}`, p2pDeck(deckOf(j)), j.mode), j.freqs.length), (d) => process.stdout.write(`\r${d}/${jobs.length}`));
  console.log(`\nvoacapl: ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  // The version letter must follow VOACAP's own path length.
  const mismatched = outputs.filter((o, i) => versionOf(o.distanceKm) !== jobs[i].mode).length;
  if (mismatched) throw new Error(`${mismatched} runs with the wrong version letter`);

  t0 = performance.now();
  const results = {
    isotropic: new Comparison(),
    scheduleTable: new Comparison(),
    scheduleExact: new Comparison(),
    operatorTable: new Comparison(),
    operatorExact: new Comparison(),
  };
  /** Our engine's own difference between the exact pattern and VOACAP's tabulation of it. */
  const tabulation = { schedule: new Map<string, Stat>(), operator: new Map<string, Stat>() };
  const runEngine = (j: Job, gain: GainDbiFn | undefined) => (hour: number): Predicted => {
    const o = predictor.predict({ tx: TX, rx: j.rx, month: j.epoch.month, ssn: j.epoch.ssn, utcHour: hour, frequenciesMHz: j.freqs, txPowerKw: POWER_KW, ...(gain ? { txGainDbi: gain } : {}), ...SYSTEM, includeMuf: true });
    // An F1 layer at any control point: the hours where VOACAP's second LECDEN call can differ (docs/PROPAGATION_ENGINE.md).
    return { muf: o.mufResult!.frequencyMHz, results: [o.mufResult!, ...o.results], f1: o.path.controlPoints.some((p) => p.foF1MHz > 0) };
  };
  jobs.forEach((j, i) => {
    const ref = outputs[i];
    if (j.kind === 'isotropic') return compare(results.isotropic, j, ref, runEngine(j, undefined), 'iso');
    const t = tables.get(j.file!)!;
    const tab = voacapType13Gain(t.table, t.beamDeg);
    const tableGain: GainDbiFn = (az, el) => tab(az, el);
    const label = `${j.kind} tx${j.transmitter}`;
    const tabRun = runEngine(j, tableGain), exRun = runEngine(j, t.exact);
    compare(j.kind === 'schedule' ? results.scheduleTable : results.operatorTable, j, ref, tabRun, label);
    compare(j.kind === 'schedule' ? results.scheduleExact : results.operatorExact, j, ref, exRun, label);
    // Exact minus tabulated, same mode only (our engine on both sides).
    const m = tabulation[j.kind];
    for (const h of ref.hours) {
      const a = exRun(h.hour).results[1], b = tabRun(h.hour).results[1];
      if (!a.hasModes || !b.hasModes || a.modeLabel !== b.modeLabel) {
        const s = m.get('modeChanged') ?? new Stat();
        s.add(1, 0);
        m.set('modeChanged', s);
        continue;
      }
      for (const [k, v] of [['TGAIN', a.txGainDbi - b.txGainDbi], ['SNR', a.snrDb - b.snrDb], ['REL', a.reliability - b.reliability]] as [string, number][]) {
        const s = m.get(k) ?? new Stat();
        s.add(v, 0);
        m.set(k, s);
      }
    }
  });
  console.log(`engine and comparison: ${((performance.now() - t0) / 1000).toFixed(1)} s`);

  const summary = {
    note: 'Validation 8.1 (validation/verify-engine.ts): voacapl vs the TypeScript engine with identical inputs. Tolerance: 0.55 of the last printed digit.',
    voacapl: env.release,
    diagnosticBuild: DIAGNOSTIC,
    generated: new Date().toISOString(),
    receivers: receivers.length,
    epochs,
    frequencies: freqs,
    system: SYSTEM,
    powerKw: POWER_KW,
    antennas: Object.fromEntries(
      Object.entries(configs).map(([k, list]) => [k, list.map((t) => ({ tx: t.transmitter, khz: t.khz, entries: t.entries, key: t.pattern?.key, beamDeg: t.antenna.pattern?.azimuthDeg, ...('distinctAntennas' in t ? { distinctAntennas: (t as { distinctAntennas: string[] }).distinctAntennas } : {}) }))]),
    ),
    comparisons: Object.fromEntries(Object.entries(results).map(([k, c]) => [k, c.summary()])),
    tabulationEffect: Object.fromEntries(
      Object.entries(tabulation).map(([k, m]) => [k, Object.fromEntries([...m].map(([q, s]) => [q, s.summary()]))]),
    ),
  };
  mkdirSync(OUT, { recursive: true });
  const file = join(OUT, `verify-engine${DIAGNOSTIC ? '-diagnostic' : ''}${QUICK ? '-quick' : ''}.json`);
  writeFileSync(file, JSON.stringify(summary, null, 1));
  for (const [k, c] of Object.entries(summary.comparisons)) {
    const q = c.quantities as Record<string, ReturnType<Stat['summary']>>;
    console.log(
      `${k.padEnd(14)} cells ${c.cells}  mode ${(100 * c.modeAgreement).toFixed(2)}%  ` +
        ['TGAIN', 'SNR', 'S_DBW', 'REL', 'TANGLE']
          .map((x) => (q[x] ? `${x} ${(100 * q[x].withinPrintRounding).toFixed(2)}% max ${q[x].maxAbs.toFixed(2)}` : ''))
          .join('  '),
    );
  }
  console.log(`wrote ${file}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

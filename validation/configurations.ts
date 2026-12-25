/**
 * Validation 8.2: the four configurations of the plan (docs/VALIDATION.md), at the receivers and
 * epochs of 8.1, so that differences of engine and differences of information can be told apart:
 *
 *  A   standard VOACAP (voacapl, official build) with its own antenna models for the schedule's
 *      (HFCC) designations: HFBC84 type 5 (horizontal log periodic) for LPH, type 7 (horizontal
 *      rhombic) for RH, with the maximum gains VOACAP's antenna editor computes
 *      (validation/voacap-antennas/dgains.for). VOACAP evaluates these types at whole MHz and
 *      interpolates in frequency, with a floor 30 dB below the maximum;
 *  B   Onda Corta with the schedule's antennas (its BS.705-2 code, exact pattern) — the previous
 *      assumptions;
 *  C   Onda Corta with the operator's antennas (the current model, exact pattern);
 *  D   voacapl with C's patterns as type-13 tables;
 *  Bt  voacapl with B's patterns as type-13 tables, which separates VOACAP's antenna code (A) from
 *      ours (Bt) on the same designations, and the engine (Bt − B) from the antennas.
 *
 * Then C − A = (C − D) + (D − Bt) + (Bt − A): engine and tabulation, information, antenna code.
 * Nothing is tuned.
 *
 *   npx tsx validation/configurations.ts --voacapl BIN --itshfbc DIR --dgains BIN [--workers 8] [--quick]
 *
 * Writes validation/out/configurations.json (statistics) and configurations-cells.json (every
 * cell, for the figures and the report).
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { distanceKm, initialBearing } from '../src/geo/geodesy';
import { BANDWIDTH_DB, QUALITY_THRESHOLDS_DB, SNR_DISPLAY_FLOOR_DB, qualityFromSnr, type QualityLevel } from '../src/propagation/reception';
import { ionoMonthFileName, parseIonoMonth, VoacapPredictor, type GainDbiFn, type VoacapFrequencyResult } from '../src/propagation/voacap';
import { EPOCHS, RECEIVERS, SYSTEM, TX, loadSchedule, wrmiTransmissions, type Place } from './lib/cases';
import { antennaDir, fixFreq, p2pDeck, parseP2p, referenceVersion, runDeck, runPool, type13File, voacaplEnv, workerTrees, type P2pOutput } from './lib/voacapl';

const argv = process.argv;
const arg = (n: string) => {
  const i = argv.indexOf(`--${n}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const QUICK = argv.includes('--quick');
const WORKERS = Number(arg('workers') ?? 8);
const DGAINS = arg('dgains');
const OUT = resolve('validation/out');
const POWER_KW = 100;

/** VOACAP antenna file (types 5 and 7) for an HFCC designation; null for any other type. */
function voacapNativeFile(designation: string): { name: string; type: number; params: string[] } | null {
  const num = '([\\d.]+)';
  let m = new RegExp(`^LPH${num}/${num}/${num}/${num}/${num}/${num}/${num}$`).exec(designation);
  if (m) {
    // BS.705-2: N/L/h1/hN/l1/lN/Z with l1, lN the half-lengths of the shortest and longest
    // elements (as antenna-pattern.ts reads them). VOACAP's type 5 takes the full lengths (it
    // halves them in antinit2), then the distance between the shortest and longest elements'
    // centres (the boom), their heights and the feeder impedance.
    const [n, boom, h1, hN, l1, lN, z] = m.slice(1).map(Number);
    return {
      name: `LPH${n}`,
      type: 5,
      params: [
        `${String(n).padStart(4)}    [ 6] # Elements....:`,
        `${(2 * l1).toFixed(2).padStart(6)}  [ 7] Shortest Elem.:`,
        `${(2 * lN).toFixed(2).padStart(6)}  [ 8] Longest  Elem.:`,
        `${boom.toFixed(2).padStart(6)}  [ 9] S/L Center Dis:`,
        `${h1.toFixed(2).padStart(6)}  [10] Shrtest Height:`,
        `${hN.toFixed(2).padStart(6)}  [11] Longest Height:`,
        `${z.toFixed(1).padStart(6)}  [12] Feeder Impedan:`,
      ],
    };
  }
  m = new RegExp(`^RH${num}/${num}/${num}$`).exec(designation);
  if (m) {
    // BS.705-2: RH l/γ/h, leg length, half the obtuse angle, height.
    const [l, gamma, h] = m.slice(1).map(Number);
    return {
      name: `RH${l}`,
      type: 7,
      params: [`${l.toFixed(2).padStart(6)}  [ 6] Rhombus Length:`, `${h.toFixed(2).padStart(6)}  [ 7] Ht. abv Ground:`, `${gamma.toFixed(2).padStart(6)}  [ 8] 1/2 obtuse ang:`],
    };
  }
  return null;
}

/** Write the file without gains, compute VOACAP's D_Gains with dgains, append them. */
function writeNativeFile(dir: string, file: string, designation: string): number[] {
  const f = voacapNativeFile(designation);
  if (!f) throw new Error(`${designation}: not a VOACAP type 5 or 7 designation`);
  const n = 5 + f.params.length;
  const head = [
    `${designation.slice(0, 16).padEnd(16)}:HFCC ${designation} (VOACAP type ${String(f.type).padStart(2, '0')})`,
    `${String(n).padStart(2)}    ${n} parameters`,
    '  0.00  [ 1] Max Gain dBi..:',
    `${String(f.type).padStart(4)}    [ 2] Antenna Type..:`,
    // Ground of BS.705-2 and of antenna-pattern.ts: relative permittivity 4, 0.01 S/m.
    '   4    [ 3] Dielectric....:',
    '.01000  [ 4] Conductivity..:',
    '10.000  [ 5] Operating Freq:',
    ...f.params,
  ].join('\n');
  const path = join(dir, file);
  writeFileSync(path, `${head}\n`);
  const out = execFileSync(DGAINS!, [path], { encoding: 'utf8' });
  const lines = out.split('\n').filter((l) => l.startsWith('D_Gains'));
  if (lines.length !== 3) throw new Error(`dgains: unexpected output for ${designation}`);
  writeFileSync(path, `${head}\n${lines.join('\n')}\n`);
  return lines.flatMap((l) => l.slice(10).match(/.{6}/g)!.map(Number));
}

type Cfg = 'A' | 'Bt' | 'D' | 'B' | 'C';
const VOACAP_CFGS = ['A', 'Bt', 'D'] as const;

interface Cell {
  /** SNR in 5 kHz (dB), floored at SNR_DISPLAY_FLOOR_DB; the floor without a usable mode. */
  snr: number;
  rel: number;
  mode: string | null;
  tangle: number | null;
  tgain: number | null;
}

const floorSnr = (dbHz: number | null | undefined) => (typeof dbHz === 'number' && Number.isFinite(dbHz) ? Math.max(SNR_DISPLAY_FLOOR_DB, dbHz - BANDWIDTH_DB) : SNR_DISPLAY_FLOOR_DB);

function fromVoacap(o: P2pOutput, hourIndex: number): Cell {
  const v = o.hours[hourIndex].values;
  const mode = (v.MODE?.[1] as string | null) ?? null;
  const usable = mode !== null && !mode.includes('NA');
  const num = (k: string) => (typeof v[k]?.[1] === 'number' ? (v[k][1] as number) : null);
  return {
    snr: usable ? floorSnr(num('SNR')) : SNR_DISPLAY_FLOOR_DB,
    rel: usable ? (num('REL') ?? 0) : 0,
    mode: usable ? mode : null,
    tangle: usable ? num('TANGLE') : null,
    tgain: usable ? num('TGAIN') : null,
  };
}

/**
 * Our engine's values rounded as VOACAP prints them (SNR in whole dB-Hz, reliability to 0.01), so
 * that print rounding does not move cells across the level thresholds in the comparisons.
 */
function fromEngine(r: VoacapFrequencyResult): Cell {
  return r.hasModes
    ? { snr: floorSnr(Math.round(r.snrDb)), rel: Math.round(r.reliability * 100) / 100, mode: r.modeLabel, tangle: r.takeoffAngleDeg, tgain: r.txGainDbi }
    : { snr: SNR_DISPLAY_FLOOR_DB, rel: 0, mode: null, tangle: null, tgain: null };
}

const LEVELS: QualityLevel[] = ['unlikely', 'weak', 'fair', 'good', 'veryGood', 'excellent'];
const level = (snr: number) => LEVELS.indexOf(qualityFromSnr(snr));

/** Differences X − Y over a set of cells. */
class Diff {
  snr: number[] = [];
  snrUseful: number[] = [];
  rel: number[] = [];
  relUseful: number[] = [];
  up = 0;
  down = 0;
  up2 = 0;
  down2 = 0;
  useful = 0;
  add(x: Cell, y: Cell) {
    const d = x.snr - y.snr;
    this.snr.push(d);
    this.rel.push(x.rel - y.rel);
    if (Math.max(x.snr, y.snr) < QUALITY_THRESHOLDS_DB.fair) return;
    this.useful++;
    this.snrUseful.push(d);
    this.relUseful.push(x.rel - y.rel);
    const dl = level(x.snr) - level(y.snr);
    if (dl > 0) this.up++;
    if (dl < 0) this.down++;
    if (dl >= 2) this.up2++;
    if (dl <= -2) this.down2++;
  }
  summary() {
    const st = (a: number[]) => {
      if (!a.length) return null;
      const s = [...a].sort((p, q) => p - q);
      const q = (p: number) => s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))];
      const mean = a.reduce((p, x) => p + x, 0) / a.length;
      const rms = Math.sqrt(a.reduce((p, x) => p + x * x, 0) / a.length);
      const r = (x: number) => Math.round(x * 100) / 100;
      return { n: a.length, mean: r(mean), median: r(q(0.5)), rms: r(rms), p05: r(q(0.05)), p95: r(q(0.95)), maxAbs: r(Math.max(...a.map(Math.abs))) };
    };
    const pc = (k: number) => (this.useful ? Math.round((1000 * k) / this.useful) / 10 : null);
    return {
      cells: this.snr.length,
      usefulCells: this.useful,
      snrDb: st(this.snr),
      snrDbUseful: st(this.snrUseful),
      reliabilityPpUseful: st(this.relUseful.map((x) => 100 * x)),
      levelsUseful: { upPc: pc(this.up), downPc: pc(this.down), upTwoOrMorePc: pc(this.up2), downTwoOrMorePc: pc(this.down2) },
    };
  }
}

/** The pairs compared, X − Y. */
const PAIRS: [Cfg, Cfg, string][] = [
  ['A', 'B', 'standard VOACAP against Onda Corta before (engine, antenna code, tabulation)'],
  ['A', 'Bt', 'antenna code: VOACAP types 5/7 against our BS.705-2 patterns, both in voacapl'],
  ['Bt', 'B', 'engine and tabulation, schedule patterns (8.1)'],
  ['D', 'C', 'engine and tabulation, operator patterns (8.1 with the current model)'],
  ['C', 'B', 'information, in Onda Corta'],
  ['D', 'Bt', 'information, in voacapl (our pattern code on both sides)'],
  ['D', 'A', 'information and antenna code, in voacapl'],
  ['C', 'A', 'Onda Corta now against standard VOACAP'],
];

const DISTANCE_BANDS: [number, number, string][] = [
  [0, 2000.01, '≤ 2000 km (VOACAP W, one control point)'],
  [2000.01, 4000, '2000–4000 km (A, three control points)'],
  [4000, 7000, '4000–7000 km (short model)'],
  [7000, 10000, '7000–10000 km (short and long models blended)'],
  [10000, 40000, '> 10000 km (long model)'],
];

async function main() {
  if (!DGAINS) throw new Error('--dgains BIN needed (validation/voacap-antennas/build-dgains.sh)');
  const env = voacaplEnv(argv, resolve('validation/out/voacapl-work-config'));
  const trees = workerTrees(env, WORKERS);
  const data = loadSchedule();
  const predictor = new VoacapPredictor();
  for (let m = 1; m <= 12; m++) predictor.addMonthData(parseIonoMonth(readFileSync(resolve('public/iono', ionoMonthFileName(m)))));

  const receivers = QUICK ? RECEIVERS.filter((_, i) => i % 5 === 0) : RECEIVERS;
  const epochs = QUICK ? EPOCHS.slice(3, 4) : EPOCHS;
  const schedule = wrmiTransmissions(data, 'schedule');
  const operator = wrmiTransmissions(data, 'operator');
  const dir = antennaDir(env);

  // Antennas, one per transmitter and configuration.
  const native = new Map<string, { file: string; dGains: number[] }>();
  const txs = schedule.map((s, i) => {
    const o = operator[i];
    if (o.transmitter !== s.transmitter || !s.pattern || !o.pattern) throw new Error(`tx${s.transmitter}: missing pattern`);
    const desig = s.antenna.pattern!.designation;
    if (!native.has(desig)) {
      const file = `${voacapNativeFile(desig)!.name.toLowerCase()}.0${voacapNativeFile(desig)!.type}`;
      native.set(desig, { file: `oc/${file}`, dGains: writeNativeFile(dir, file, desig) });
    }
    const beamB = s.antenna.pattern!.azimuthDeg ?? 0;
    const beamC = o.antenna.pattern!.azimuthDeg ?? 0;
    const pB = s.pattern, pC = o.pattern;
    writeFileSync(join(dir, `cb${s.transmitter}.13`), type13File(`B tx${s.transmitter} ${s.khz}`, s.khz / 1000, (off, el) => pB.gainDbi(beamB + off, el)));
    writeFileSync(join(dir, `cd${s.transmitter}.13`), type13File(`D tx${s.transmitter} ${s.khz}`, s.khz / 1000, (off, el) => pC.gainDbi(beamC + off, el)));
    return {
      tx: s.transmitter,
      khz: s.khz,
      fMHz: fixFreq(s.khz / 1000),
      designationB: desig,
      operatorModel: o.antenna.pattern!.model ?? o.antenna.pattern!.designation,
      beamB,
      beamC,
      files: { A: native.get(desig)!.file, Bt: `oc/cb${s.transmitter}.13`, D: `oc/cd${s.transmitter}.13` } as Record<'A' | 'Bt' | 'D', string>,
      gainB: ((az, el) => pB.gainDbi(az, el)) as GainDbiFn,
      gainC: ((az, el) => pC.gainDbi(az, el)) as GainDbiFn,
    };
  });

  interface Job {
    t: (typeof txs)[number];
    rx: Place;
    epoch: { month: number; ssn: number };
    cfg: 'A' | 'Bt' | 'D';
  }
  const jobs: Job[] = [];
  for (const t of txs) for (const rx of receivers) for (const epoch of epochs) for (const cfg of VOACAP_CFGS) jobs.push({ t, rx, epoch, cfg });
  console.log(`${env.release}; ${jobs.length} voacapl runs on ${WORKERS} workers`);
  let t0 = performance.now();
  const outputs = await runPool(
    trees,
    jobs,
    async (root, j, i) => {
      const mode = referenceVersion(distanceKm(TX, j.rx));
      const deck = p2pDeck({
        label: `${j.cfg} tx${j.t.tx} ${j.rx.name}`,
        tx: TX,
        rx: { lat: j.rx.lat, lon: j.rx.lon },
        month: j.epoch.month,
        ssn: j.epoch.ssn,
        freqs: [j.t.fMHz],
        txPowerKw: POWER_KW,
        txAntenna: { file: j.t.files[j.cfg], beamDeg: j.cfg === 'D' ? j.t.beamC : j.t.beamB },
        ...SYSTEM,
        mode,
      });
      return parseP2p(await runDeck(env, root, `c${i % 1000}`, deck, mode), 1);
    },
    (d) => process.stdout.write(`\r${d}/${jobs.length}`),
  );
  console.log(`\nvoacapl: ${((performance.now() - t0) / 1000).toFixed(1)} s`);

  // Group the three voacapl outputs of each (tx, rx, epoch) and add our engine's B and C.
  t0 = performance.now();
  const key = (j: { t: { tx: number }; rx: Place; epoch: { month: number; ssn: number } }) => `${j.t.tx}|${j.rx.name}|${j.epoch.month}|${j.epoch.ssn}`;
  const byCircuit = new Map<string, Partial<Record<'A' | 'Bt' | 'D', P2pOutput>>>();
  jobs.forEach((j, i) => {
    const k = key(j);
    const m = byCircuit.get(k) ?? {};
    m[j.cfg] = outputs[i];
    byCircuit.set(k, m);
  });

  const groups = new Map<string, Diff>();
  const diffOf = (g: string) => {
    let d = groups.get(g);
    if (!d) groups.set(g, (d = new Diff()));
    return d;
  };
  /** TGAIN of A against our B pattern at A's own take-off angle (the antenna code alone). */
  const gainAtAngle = new Map<number, number[]>();
  const cells: unknown[] = [];
  const seen = new Set<string>();
  for (const j of jobs) {
    const k = key(j);
    if (seen.has(k)) continue;
    seen.add(k);
    const out = byCircuit.get(k)!;
    const km = distanceKm(TX, j.rx);
    const band = DISTANCE_BANDS.find(([lo, hi]) => km > lo && km <= hi)![2];
    const bearing = initialBearing(TX, j.rx);
    const offBeam = (b: number) => Math.abs(((bearing - b + 540) % 360) - 180);
    const beam = Math.min(offBeam(j.t.beamB), offBeam(j.t.beamC)) <= 30 ? 'within 30° of the beam' : 'outside';
    for (let h = 0; h < 24; h++) {
      const hour = out.A!.hours[h].hour;
      const run = (gain: GainDbiFn) =>
        fromEngine(predictor.predict({ tx: TX, rx: j.rx, month: j.epoch.month, ssn: j.epoch.ssn, utcHour: hour, frequenciesMHz: [j.t.fMHz], txPowerKw: POWER_KW, txGainDbi: gain, ...SYSTEM }).results[0]);
      const c: Record<Cfg, Cell> = { A: fromVoacap(out.A!, h), Bt: fromVoacap(out.Bt!, h), D: fromVoacap(out.D!, h), B: run(j.t.gainB), C: run(j.t.gainC) };
      for (const [x, y] of PAIRS) {
        const p = `${x}-${y}`;
        for (const g of [`all|${p}`, `tx${j.t.tx}|${p}`, `tx${j.t.tx} ${beam}|${p}`, `beam ${beam}|${p}`, `band ${band}|${p}`, `epoch ${j.epoch.month}/${j.epoch.ssn}|${p}`]) diffOf(g).add(c[x], c[y]);
      }
      if (c.A.tangle !== null && c.A.tgain !== null && c.A.mode === c.Bt.mode) {
        const a = gainAtAngle.get(j.t.tx) ?? [];
        a.push(c.A.tgain - j.t.gainB(bearing, c.A.tangle, j.t.fMHz));
        gainAtAngle.set(j.t.tx, a);
      }
      const r1 = (x: number | null) => (x === null ? null : Math.round(x * 10) / 10);
      cells.push({
        tx: j.t.tx,
        rx: j.rx.name,
        km: Math.round(km),
        month: j.epoch.month,
        ssn: j.epoch.ssn,
        hour,
        ...Object.fromEntries((['A', 'Bt', 'B', 'C', 'D'] as Cfg[]).map((cfg) => [cfg, { snr: r1(c[cfg].snr), rel: Math.round(c[cfg].rel * 1000) / 1000, mode: c[cfg].mode, tangle: r1(c[cfg].tangle), tgain: r1(c[cfg].tgain) }])),
      });
    }
  }
  console.log(`engine and comparison: ${((performance.now() - t0) / 1000).toFixed(1)} s`);

  const stat = (a: number[]) => {
    const s = [...a].sort((p, q) => p - q);
    const r = (x: number) => Math.round(x * 100) / 100;
    return { n: a.length, median: r(s[Math.floor(s.length / 2)]), p05: r(s[Math.floor(0.05 * (s.length - 1))]), p95: r(s[Math.floor(0.95 * (s.length - 1))]) };
  };
  const summary = {
    note: 'Validation 8.2 (validation/configurations.ts): configurations A, B, C, D (and Bt) at the receivers and epochs of 8.1. SNR in 5 kHz, floored at −40 dB; useful: either configuration at least "fair" (9 dB).',
    voacapl: env.release,
    generated: new Date().toISOString(),
    receivers: receivers.length,
    epochs,
    system: SYSTEM,
    powerKw: POWER_KW,
    transmitters: txs.map((t) => ({ tx: t.tx, khz: t.khz, designationB: t.designationB, voacapFile: t.files.A, operatorModel: t.operatorModel, beamB: t.beamB, beamC: t.beamC })),
    voacapNativeGains: Object.fromEntries([...native].map(([d, v]) => [d, { file: v.file, dGainsDbi: v.dGains }])),
    pairs: Object.fromEntries(PAIRS.map(([x, y, what]) => [`${x}-${y}`, what])),
    groups: Object.fromEntries([...groups].map(([g, d]) => [g, d.summary()])),
    voacapGainMinusOursAtVoacapAngle: Object.fromEntries([...gainAtAngle].map(([tx, a]) => [`tx${tx}`, stat(a)])),
  };
  mkdirSync(OUT, { recursive: true });
  const file = join(OUT, `configurations${QUICK ? '-quick' : ''}.json`);
  writeFileSync(file, JSON.stringify(summary, null, 1));
  writeFileSync(join(OUT, `configurations-cells${QUICK ? '-quick' : ''}.json`), JSON.stringify(cells));
  const f = (x: number | null | undefined) => (x === null || x === undefined ? '—' : x.toFixed(1).padStart(6));
  for (const [x, y] of PAIRS) {
    const s = groups.get(`all|${x}-${y}`)!.summary();
    console.log(
      `${`${x}−${y}`.padEnd(6)} SNR useful: mean ${f(s.snrDbUseful?.mean)} median ${f(s.snrDbUseful?.median)} rms ${f(s.snrDbUseful?.rms)} p05 ${f(s.snrDbUseful?.p05)} p95 ${f(s.snrDbUseful?.p95)}; ` +
        `levels up ${s.levelsUseful.upPc} % down ${s.levelsUseful.downPc} % (≥2: ${s.levelsUseful.upTwoOrMorePc}/${s.levelsUseful.downTwoOrMorePc}); useful ${s.usefulCells}/${s.cells}`,
    );
  }
  console.log(`wrote ${file}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

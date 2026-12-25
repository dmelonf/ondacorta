/**
 * Coverage maps of standard VOACAP against Onda Corta (plan section 8.2, as maps):
 *
 *   A  the official voacapl build with VOACAP's own models of the schedule's (HFCC) antennas
 *      (HFBC84 types 5 and 7, validation/lib/voacap-native.ts), as in validation/configurations.ts;
 *   C  the engine with WRMI's antenna assignments (the current model).
 *
 * For each of WRMI's 13 transmitters, at every node of the app's world map grid (2°), every hour
 * of a December day, with the same inputs on both sides: month 12, SSN 57 (the app's for
 * mid-December 2026, as a whole number for VOACAP's card), 100 kW, man-made noise −145 dBW at
 * 3 MHz (the app's "residential"), minimum take-off angle 3°, short path, and the reliability at
 * the app's "fair" threshold (9 dB in 5 kHz = 46 dB-Hz). The engine's values are rounded as
 * VOACAP prints them (SNR to whole dB-Hz, reliability to 0.01), as in configurations.ts. Hours
 * are VOACAP's whole hours: the app's on-air hour H (H:00–H+1:00) is compared at H:00. The
 * reliability is VOACAP's own (its deciles alone) on both sides.
 *
 * Also: Mar del Plata, hour by hour, for every transmitter, under A, B (the published app's
 * antennas, in the engine) and C.
 *
 * Statistics are weighted by area (cos latitude) over each transmitter's December on-air hours
 * (validation/out/impact.json), over nodes where A or C is at least "fair". Nothing is tuned.
 *
 *   npx tsx validation/coverage-vs-voacap.ts --voacapl BIN --itshfbc DIR --dgains BIN [--workers 8] [--quick]
 *
 * Output: validation/out/coverage-vs-voacap.json (statistics, Mar del Plata, the maps' index) and
 * validation/out/coverage-vs-voacap-maps.bin (int16: SNR × 100 dB, reliability × 10000; −32768 =
 * no value), A and C for every transmitter and hour.
 */
import { fork } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { distanceKm } from '../src/geo/geodesy';
import { REGIONS, gridSpec, nodeCount, nodeLatLon, type RegionId } from '../src/propagation/coverage-grid';
import { BANDWIDTH_DB, QUALITY_THRESHOLDS_DB, SNR_DISPLAY_FLOOR_DB, qualityFromSnr, type QualityLevel } from '../src/propagation/reception';
import { ionoMonthFileName, parseIonoMonth, VoacapPredictor, type GainDbiFn, type VoacapFrequencyResult } from '../src/propagation/voacap';
import { CITIES, TX, loadSchedule, wrmiTransmissions } from './lib/cases';
import { voacapNativeFile, writeNativeFile } from './lib/voacap-native';
import { antennaDir, fixFreq, p2pDeck, parseP2p, referenceVersion, runDeck, runPool, voacaplEnv, workerTrees, type P2pOutput } from './lib/voacapl';

const argv = process.argv;
const arg = (n: string) => {
  const i = argv.indexOf(`--${n}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const QUICK = argv.includes('--quick');
const WORKERS = Number(arg('workers') ?? 8);
const STEP = QUICK ? 8 : 2; // a divisor of the world grid's 176° of latitude
const OUT = resolve('validation/out');
const MONTH = 12;
const SSN = 57;
const POWER_KW = 100;
const FAIR_DB_HZ = Math.round((QUALITY_THRESHOLDS_DB.fair + BANDWIDTH_DB) * 10) / 10; // 46.0
const SYSTEM = { minTakeoffAngleDeg: 3, manMadeNoiseDbwAt3MHz: -145, requiredSnrDbHz: FAIR_DB_HZ, requiredReliability: 0.9 };
const STAT_REGIONS: RegionId[] = ['southAmerica', 'centralAmerica', 'northAmerica', 'europe', 'africa'];
const MDP = CITIES.find((c) => c.name === 'Mar del Plata')!;
const LEVELS: QualityLevel[] = ['unlikely', 'weak', 'fair', 'good', 'veryGood', 'excellent'];
const r2 = (x: number) => Math.round(x * 100) / 100;

const floorSnr = (dbHz: number | null | undefined) =>
  typeof dbHz === 'number' && Number.isFinite(dbHz) ? Math.max(SNR_DISPLAY_FLOOR_DB, dbHz - BANDWIDTH_DB) : SNR_DISPLAY_FLOOR_DB;

function fromVoacap(o: P2pOutput, h: number): { snr: number; rel: number } {
  const v = o.hours[h].values;
  const mode = (v.MODE?.[1] as string | null) ?? null;
  const usable = mode !== null && !mode.includes('NA');
  const num = (k: string) => (typeof v[k]?.[1] === 'number' ? (v[k][1] as number) : null);
  return { snr: usable ? floorSnr(num('SNR')) : SNR_DISPLAY_FLOOR_DB, rel: usable ? (num('REL') ?? 0) : 0 };
}

function fromEngine(r: VoacapFrequencyResult): { snr: number; rel: number } {
  return r.hasModes ? { snr: floorSnr(Math.round(r.snrDb)), rel: Math.round(r.reliability * 100) / 100 } : { snr: SNR_DISPLAY_FLOOR_DB, rel: 0 };
}

/** Grid nodes with the two-decimal coordinates VOACAP's CIRCUIT card holds (both programs get these). */
function nodes() {
  const g = gridSpec('world', STEP);
  return Array.from({ length: nodeCount(g) }, (_, i) => {
    const p = nodeLatLon(g, i);
    const lon = ((((p.lon + 180) % 360) + 360) % 360) - 180;
    return { lat: r2(p.lat), lon: r2(lon) };
  });
}

function makePredictor() {
  const predictor = new VoacapPredictor();
  predictor.addMonthData(parseIonoMonth(readFileSync(resolve('public/iono', ionoMonthFileName(MONTH)))));
  return predictor;
}

/** Engine gains of B (schedule's antenna) and C (WRMI's), per transmitter. */
function engineGains() {
  const data = loadSchedule();
  const s = wrmiTransmissions(data, 'schedule');
  const o = wrmiTransmissions(data, 'operator');
  return s.map((b, i) => {
    const pB = b.pattern!, pC = o[i].pattern!;
    return {
      tx: b.transmitter,
      khz: b.khz,
      fMHz: fixFreq(b.khz / 1000),
      gainB: ((az, el) => pB.gainDbi(az, el)) as GainDbiFn,
      gainC: ((az, el) => pC.gainDbi(az, el)) as GainDbiFn,
    };
  });
}

// ————— engine workers (forked) —————

interface EngineUnit {
  txIndex: number;
  hour: number; // VOACAP's hour, 1–24
}
interface EngineResult extends EngineUnit {
  snr: Float32Array;
  rel: Float32Array;
}

function engineChild() {
  const predictor = makePredictor();
  const gains = engineGains();
  const pts = nodes();
  process.on('message', (u: EngineUnit) => {
    const t = gains[u.txIndex];
    const snr = new Float32Array(pts.length), rel = new Float32Array(pts.length);
    pts.forEach((rx, i) => {
      const c = fromEngine(predictor.predict({ tx: TX, rx, month: MONTH, ssn: SSN, utcHour: u.hour, frequenciesMHz: [t.fMHz], txPowerKw: POWER_KW, txGainDbi: t.gainC, ...SYSTEM }).results[0]);
      snr[i] = c.snr;
      rel[i] = c.rel;
    });
    process.send!({ ...u, snr, rel } satisfies EngineResult);
  });
  process.send!({ ready: true });
}

async function engineMaps(units: EngineUnit[]): Promise<Map<string, EngineResult>> {
  const out = new Map<string, EngineResult>();
  const t0 = performance.now();
  await new Promise<void>((done, fail) => {
    let next = 0, finished = 0;
    const file = fileURLToPath(import.meta.url);
    for (let w = 0; w < Math.min(WORKERS, units.length); w++) {
      const child = fork(file, [...argv.slice(2), '--child'], { serialization: 'advanced' });
      const give = () => (next < units.length ? child.send(units[next++]) : child.kill());
      child.on('message', (m: EngineResult | { ready: true }) => {
        if ('ready' in m) return give();
        out.set(`${m.txIndex}|${m.hour}`, m);
        if (++finished % 24 === 0) process.stdout.write(`\r  engine ${finished}/${units.length} (${((performance.now() - t0) / 1000).toFixed(0)} s)`);
        if (finished === units.length) done();
        give();
      });
      child.on('error', fail);
      child.on('exit', (code) => code && finished < units.length && fail(new Error(`engine worker exited with ${code}`)));
    }
  });
  console.log(`\nengine: ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  return out;
}

// ————— statistics —————

class Acc {
  d: number[] = [];
  dr: number[] = [];
  w: number[] = [];
  up = 0;
  down = 0;
  up2 = 0;
  down2 = 0;
  wsum = 0;
  add(a: number, c: number, ra: number, rc: number, w: number) {
    if (!(w > 0) || Math.max(a, c) < QUALITY_THRESHOLDS_DB.fair) return;
    this.d.push(c - a);
    this.dr.push(100 * (rc - ra));
    this.w.push(w);
    this.wsum += w;
    const dl = LEVELS.indexOf(qualityFromSnr(c)) - LEVELS.indexOf(qualityFromSnr(a));
    if (dl > 0) this.up += w;
    if (dl < 0) this.down += w;
    if (dl >= 2) this.up2 += w;
    if (dl <= -2) this.down2 += w;
  }
  result() {
    if (!this.wsum) return null;
    const q = (x: number[]) => {
      const idx = [...x.keys()].sort((i, j) => x[i] - x[j]);
      return (p: number) => {
        let c = 0;
        for (const i of idx) if ((c += this.w[i]) >= p * this.wsum) return x[i];
        return x[idx[idx.length - 1]];
      };
    };
    const mean = (x: number[]) => x.reduce((s, v, i) => s + v * this.w[i], 0) / this.wsum;
    const qs = q(this.d), qr = q(this.dr);
    const r = (x: number) => Math.round(x * 100) / 100;
    const pc = (x: number) => Math.round((1000 * x) / this.wsum) / 10;
    return {
      n: this.d.length,
      snrDb: { mean: r(mean(this.d)), median: r(qs(0.5)), p05: r(qs(0.05)), p95: r(qs(0.95)), rms: r(Math.sqrt(mean(this.d.map((v) => v * v)))) },
      reliabilityPp: { mean: r(mean(this.dr)), median: r(qr(0.5)), p05: r(qr(0.05)), p95: r(qr(0.95)) },
      levels: { upPc: pc(this.up), downPc: pc(this.down), changedPc: pc(this.up + this.down), upTwoOrMorePc: pc(this.up2), downTwoOrMorePc: pc(this.down2) },
    };
  }
}

// ————— main —————

async function main() {
  const DGAINS = arg('dgains');
  if (!DGAINS) throw new Error('--dgains BIN needed (validation/voacap-antennas/build-dgains.sh)');
  const env = voacaplEnv(argv, resolve('validation/out/voacapl-work-maps'));
  const trees = workerTrees(env, WORKERS);
  const data = loadSchedule();
  const schedule = wrmiTransmissions(data, 'schedule');
  const operator = wrmiTransmissions(data, 'operator');
  const dir = antennaDir(env);
  const gains = engineGains();
  const pts = nodes();
  const n = pts.length;

  // A's antenna files (VOACAP's own models of the schedule's designations).
  const native = new Map<string, string>();
  const txs = schedule.map((s, i) => {
    const desig = s.antenna.pattern!.designation;
    if (!native.has(desig)) {
      const f = voacapNativeFile(desig)!;
      const file = `${f.name.toLowerCase()}.0${f.type}`;
      writeNativeFile(DGAINS, dir, file, desig);
      native.set(desig, `oc/${file}`);
    }
    return {
      tx: s.transmitter,
      khz: s.khz,
      fMHz: fixFreq(s.khz / 1000),
      designationA: desig,
      fileA: native.get(desig)!,
      beamA: s.antenna.pattern!.azimuthDeg ?? 0,
      modelC: operator[i].antenna.pattern!.model ?? operator[i].antenna.pattern!.designation,
      beamC: operator[i].antenna.pattern!.azimuthDeg ?? 0,
    };
  });

  // On-air hours in December (the app's, from validation/impact.ts).
  const impact = JSON.parse(readFileSync(join(OUT, 'impact.json'), 'utf8')) as { perTx: { transmitter: number; onAir: { dec: number[] } }[] };
  const onAir = new Map(impact.perTx.map((p) => [p.transmitter, p.onAir.dec]));

  // A: one voacapl run per transmitter and node (all 24 hours), and Mar del Plata.
  const jobs = [...txs.flatMap((_, ti) => pts.map((rx, node) => ({ ti, node, rx }))), ...txs.map((_, ti) => ({ ti, node: -1, rx: { lat: MDP.lat, lon: MDP.lon } }))];
  console.log(`${env.release}; ${jobs.length} voacapl runs (${n} nodes at ${STEP}° × ${txs.length} transmitters, and Mar del Plata) on ${WORKERS} workers`);
  let t0 = performance.now();
  const snrA = txs.map(() => Array.from({ length: 24 }, () => new Float32Array(n).fill(NaN)));
  const relA = txs.map(() => Array.from({ length: 24 }, () => new Float32Array(n).fill(NaN)));
  const mdpA: { hour: number; snr: number; rel: number }[][] = txs.map(() => []);
  let hoursOrder: number[] = [];
  await runPool(
    trees,
    jobs,
    async (root, j, i) => {
      const t = txs[j.ti];
      const km = distanceKm(TX, j.rx);
      if (km < 1) return null;
      const mode = referenceVersion(km);
      const deck = p2pDeck({
        label: `A tx${t.tx} n${j.node}`,
        tx: TX,
        rx: j.rx,
        month: MONTH,
        ssn: SSN,
        freqs: [t.fMHz],
        txPowerKw: POWER_KW,
        txAntenna: { file: t.fileA, beamDeg: t.beamA },
        ...SYSTEM,
        mode,
      });
      const o = parseP2p(await runDeck(env, root, `m${i % 1000}`, deck, mode), 1);
      if (!hoursOrder.length) hoursOrder = o.hours.map((h) => h.hour);
      for (let h = 0; h < 24; h++) {
        const c = fromVoacap(o, h);
        if (j.node < 0) mdpA[j.ti].push({ hour: o.hours[h].hour, ...c });
        else {
          snrA[j.ti][h][j.node] = c.snr;
          relA[j.ti][h][j.node] = c.rel;
        }
      }
      return null;
    },
    (d) => d % 2000 === 0 && process.stdout.write(`\r  voacapl ${d}/${jobs.length} (${((performance.now() - t0) / 1000).toFixed(0)} s)`),
  );
  console.log(`\nvoacapl: ${((performance.now() - t0) / 1000).toFixed(1)} s`);

  // C: the engine at the same nodes and hours (forked workers).
  const units = txs.flatMap((_, ti) => hoursOrder.map((hour) => ({ txIndex: ti, hour })));
  const c = await engineMaps(units);

  // Mar del Plata: A, B and C hour by hour.
  t0 = performance.now();
  const predictor = makePredictor();
  const marDelPlata = txs.map((t, ti) => ({
    tx: t.tx,
    khz: t.khz,
    onAir: onAir.get(t.tx) ?? [],
    hours: hoursOrder.map((hour) => {
      const run = (g: GainDbiFn) => fromEngine(predictor.predict({ tx: TX, rx: MDP, month: MONTH, ssn: SSN, utcHour: hour, frequenciesMHz: [t.fMHz], txPowerKw: POWER_KW, txGainDbi: g, ...SYSTEM }).results[0]);
      const a = mdpA[ti].find((x) => x.hour === hour)!;
      return { hour: hour % 24, A: { snr: a.snr, rel: a.rel }, B: run(gains[ti].gainB), C: run(gains[ti].gainC) };
    }),
  }));

  // Statistics over on-air hours, by transmitter and region, and for the fleet.
  const g = gridSpec('world', STEP);
  const cosLat = Float64Array.from({ length: n }, (_, i) => Math.cos((nodeLatLon(g, i).lat * Math.PI) / 180));
  const inBox = (r: RegionId, lat: number, lon: number) => {
    const b = REGIONS[r].bounds;
    return lat >= b.south && lat <= b.north && ((((lon - b.west) % 360) + 360) % 360) <= b.east - b.west;
  };
  const weights: Record<string, Float64Array> = {
    world: cosLat,
    ...Object.fromEntries(STAT_REGIONS.map((r) => [r, Float64Array.from({ length: n }, (_, i) => (inBox(r, pts[i].lat, pts[i].lon) ? cosLat[i] : 0))])),
  };
  const hIndex = (appHour: number) => hoursOrder.indexOf(appHour === 0 ? 24 : appHour);
  const fleet = Object.fromEntries(Object.keys(weights).map((k) => [k, new Acc()]));
  const perTx = txs.map((t, ti) => {
    const acc = Object.fromEntries(Object.keys(weights).map((k) => [k, new Acc()]));
    for (const appHour of onAir.get(t.tx) ?? []) {
      const h = hIndex(appHour);
      const cr = c.get(`${ti}|${hoursOrder[h]}`)!;
      for (const [k, w] of Object.entries(weights))
        for (let i = 0; i < n; i++) {
          const a = snrA[ti][h][i];
          if (!Number.isFinite(a)) continue;
          acc[k].add(a, cr.snr[i], relA[ti][h][i], cr.rel[i], w[i]);
          fleet[k].add(a, cr.snr[i], relA[ti][h][i], cr.rel[i], w[i]);
        }
    }
    return { ...t, onAirHours: onAir.get(t.tx) ?? [], cMinusA: Object.fromEntries(Object.entries(acc).map(([k, v]) => [k, v.result()])) };
  });

  // Maps for the figures: A and C, every transmitter and hour.
  const index: { config: 'A' | 'C'; tx: number; hour: number; field: 'snr' | 'rel'; offset: number }[] = [];
  const chunks: Buffer[] = [];
  let offset = 0;
  const pack = (arr: Float32Array, scale: number) => {
    const q = new Int16Array(n);
    for (let i = 0; i < n; i++) q[i] = Number.isFinite(arr[i]) ? Math.max(-32767, Math.min(32767, Math.round(arr[i] * scale))) : -32768;
    return Buffer.from(q.buffer);
  };
  txs.forEach((t, ti) =>
    hoursOrder.forEach((hour, h) => {
      const cr = c.get(`${ti}|${hour}`)!;
      for (const [config, snr, rel] of [['A', snrA[ti][h], relA[ti][h]], ['C', cr.snr, cr.rel]] as const)
        for (const [field, arr, scale] of [['snr', snr, 100], ['rel', rel, 10000]] as const) {
          index.push({ config, tx: t.tx, hour: hour % 24, field, offset });
          chunks.push(pack(arr, scale));
          offset += n * 2;
        }
    }),
  );
  mkdirSync(OUT, { recursive: true });
  const base = `coverage-vs-voacap${QUICK ? '-quick' : ''}`;
  writeFileSync(join(OUT, `${base}-maps.bin`), Buffer.concat(chunks));
  const out = {
    generated: new Date().toISOString(),
    voacapl: env.release,
    method: {
      A: "official voacapl, VOACAP's own models of the schedule's (HFCC) antennas (types 5 and 7)",
      C: "the engine with WRMI's antenna assignments",
      month: MONTH,
      ssn: SSN,
      powerKw: POWER_KW,
      system: SYSTEM,
      path: 'short path on both sides',
      grid: { region: 'world', stepDeg: STEP, nodes: n, coordinates: 'two decimals, as on VOACAP\'s CIRCUIT card', weighting: 'cos(latitude)' },
      hours: "VOACAP's whole hours; the app's on-air hour H is compared at H:00",
      mask: 'nodes where A or C is at least "fair" (9 dB in 5 kHz)',
      rounding: "engine values rounded as VOACAP prints them (SNR to whole dB-Hz, reliability to 0.01)",
      reliability: `VOACAP's own (deciles alone) at ${FAIR_DB_HZ} dB-Hz on both sides`,
    },
    fleet: Object.fromEntries(Object.entries(fleet).map(([k, v]) => [k, v.result()])),
    perTx,
    marDelPlata,
    maps: { file: `${base}-maps.bin`, nodes: n, stepDeg: STEP, encoding: 'int16 little-endian; snr × 100 (dB in 5 kHz), rel × 10000; −32768 no value', index },
  };
  writeFileSync(join(OUT, `${base}.json`), JSON.stringify(out, null, 1));
  const f = (s: ReturnType<Acc['result']>) =>
    s ? `ΔSNR mean ${s.snrDb.mean} median ${s.snrDb.median} (${s.snrDb.p05}, ${s.snrDb.p95}) RMS ${s.snrDb.rms}; Δrel mean ${s.reliabilityPp.mean} pp; levels up ${s.levels.upPc} down ${s.levels.downPc} changed ${s.levels.changedPc} % (≥2: ${s.levels.upTwoOrMorePc}/${s.levels.downTwoOrMorePc})` : '—';
  console.log(`C − A, December on-air hours, useful nodes:\n  all 13, world: ${f(out.fleet.world)}`);
  for (const p of perTx) console.log(`  TX${p.tx} ${p.khz} ${p.designationA} → ${p.modelC}: ${f(p.cMinusA.world)}`);
}

if (argv.includes('--child')) engineChild();
else
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });

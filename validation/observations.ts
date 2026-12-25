/**
 * Section 8.3: the WRMI predictions against receiver observations. For every observation of a
 * WRMI frequency in a receiver audit archive (spectral contrast in dB over the local background,
 * 16–22 December 2026), the median SNR and reliability at the receiver at that time, under the
 * schedule's antennas (B), WRMI's assignments (C) and the open model choices. The question is
 * which configuration orders and separates the observations better, above all where the 516 log
 * periodics radiate backwards (South America for TX 8 and TX 12).
 *
 *   npx tsx validation/observations.ts --archive <dir with br.csv, uk.csv, dh.csv> [--json out.json]
 *
 * The archive is not part of the repository: it was compiled from public web receivers for the
 * maintainer (receiver audit, December 2026), and its observations are spectral peaks without
 * programme identification. What it can and cannot show is in docs/VALIDATION.md, section 8.3.
 * Nothing here feeds back into the model.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_PATHS } from '../src/config/app';
import { WRMI_ANTENNA_TABLE } from '../src/data/operator-antennas';
import type { ScheduleEntry } from '../src/data/types';
import { WRMI_SITE, WRMI_SITE_KM } from '../src/data/wrmi-facility';
import { distanceKm, initialBearing } from '../src/geo/geodesy';
import { ANTENNA_MODEL_CHOICES } from '../src/propagation/antenna-models';
import { computeCoverageChunk, type CoverageJob } from '../src/propagation/coverage';
import { TX_MODEL_PIECES } from '../src/propagation/model-pieces';
import { ReceptionModel, SNR_DISPLAY_FLOOR_DB } from '../src/propagation/reception';
import { parseIonoMonth } from '../src/propagation/voacap';
import { occurrencesBetween } from '../src/schedule/occurrence';
import { EngineHost } from '../src/worker/engine-host';

const ROOT = resolve(fileURLToPath(import.meta.url), '../..');
const arg = (n: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const ARCHIVE = arg('archive');
if (!ARCHIVE) throw new Error('--archive <dir> is required');
const OUT = arg('json') ?? join(ROOT, 'validation/out/observations.json');
const NOISE = 'residential' as const;
/** The archive's detection convention: 10 dB over the local background. */
const DETECTED_DB = 10;

/**
 * The receivers. Itajaí's position is the archive's; Southampton's and the one near Stuttgart are
 * approximate (the archive names the places only); at 7000–8000 km a few tens of kilometres do
 * not matter.
 */
const RX = {
  br: { name: 'Itajaí, Brazil (PP5RCA, UberSDR)', lat: -26.94, lon: -48.75, exact: true },
  uk: { name: 'Southampton, UK (hf-spectrum.net)', lat: 50.91, lon: -1.4, exact: false },
  dh: { name: 'near Stuttgart, Germany (DH8MR, UberSDR)', lat: 48.78, lon: 9.18, exact: false },
} as const;
type RxId = keyof typeof RX;

interface Config {
  id: string;
  operator: boolean;
  choices?: Partial<typeof ANTENNA_MODEL_CHOICES>;
}
const CONFIGS: Config[] = [
  { id: 'B', operator: false },
  { id: 'C', operator: true },
  { id: 'C0', operator: true, choices: { elevation: 'ground', back: 'floor', gain: 'stated', tci611Ftbr: 'narrow-screen', minimumSheetFtbr: 14 } },
  { id: 'elev-ground', operator: true, choices: { elevation: 'ground' } },
  { id: 'ftbr14', operator: true, choices: { minimumSheetFtbr: 14 } },
  { id: 'ftbr25', operator: true, choices: { minimumSheetFtbr: 25 } },
  { id: '516-datasheet', operator: true, choices: { tci516: 'datasheet' } },
  { id: '516-warped', operator: true, choices: { tci516: 'warped' } },
  { id: 'back-floor', operator: true, choices: { back: 'floor' } },
  { id: '611-narrow', operator: true, choices: { tci611Ftbr: 'narrow-screen' } },
  { id: 'rh-main-lobe', operator: true, choices: { rhombic: 'main-lobe' } },
  { id: 'rh-geometry', operator: true, choices: { rhombic: 'geometry' } },
];
const DEFAULT_CHOICES = { ...ANTENNA_MODEL_CHOICES };
function applyConfig(c: Config) {
  TX_MODEL_PIECES.operatorAntennas = c.operator;
  Object.assign(ANTENNA_MODEL_CHOICES, DEFAULT_CHOICES, c.choices ?? {});
}

// ————— the archive —————

function readCsv(file: string): Record<string, string>[] {
  const text = readFileSync(file, 'utf8').trim().split('\n');
  const split = (line: string) => {
    const out: string[] = [];
    let cur = '', q = false;
    for (const ch of line) {
      if (ch === '"') q = !q;
      else if (ch === ',' && !q) {
        out.push(cur);
        cur = '';
      } else cur += ch;
    }
    out.push(cur);
    return out;
  };
  const head = split(text[0]);
  return text.slice(1).map((l) => Object.fromEntries(split(l).map((v, i) => [head[i], v])));
}

interface Observation {
  rx: RxId;
  day: number;
  /** Time of the observation (ms, UTC): Itajaí's 20-minute sample at its middle, the others as given. */
  timeMs: number;
  khz: number;
  /** The leading listing of the archive (the app of 22 December). */
  station: string;
  obsDb: number;
  /** Nearest other scheduled channel (kHz), Itajaí only. */
  gapKhz?: number;
}

const WRMI_KHZ = new Set(WRMI_ANTENNA_TABLE.assignments.map((a) => a.khz));

function observations(): Observation[] {
  const out: Observation[] = [];
  for (const rx of Object.keys(RX) as RxId[]) {
    for (const r of readCsv(join(ARCHIVE!, `${rx}.csv`))) {
      const khz = Math.round(Number(r.k));
      if (!WRMI_KHZ.has(khz) || !/Okeechobee/.test(r.site)) continue;
      const day = Number(r.day), m = Number(r.m);
      // Itajaí: minutes 01–20 after the stated hour; the others: the stated minute.
      const minute = rx === 'br' ? m + 10.5 : m;
      out.push({
        rx,
        day,
        timeMs: Date.UTC(2026, 11, day) + minute * 60_000,
        khz,
        station: r.station,
        obsDb: Number(r.obs),
        ...(rx === 'br' ? { gapKhz: Number(r.gap) } : {}),
      });
    }
  }
  return out;
}

// ————— predictions —————

async function main() {
  const host = new EngineHost(
    async <T>(p: string) => JSON.parse(readFileSync(join(ROOT, 'public', p), 'utf8')) as T,
    async (p: string) => {
      const b = readFileSync(join(ROOT, 'public', p));
      return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
    },
  );
  await host.init();
  const data = host.data!;
  const model = new ReceptionModel();
  const atSite = (e: ScheduleEntry) => {
    const s = data.sites[e.siteId];
    return !!s && s.precision === 'site' && distanceKm(s, WRMI_SITE) <= WRMI_SITE_KM;
  };
  const obs = observations();
  // The entry of each observation: on air at that time at the site on that frequency, the
  // archive's station first.
  const onAir = (e: ScheduleEntry, t: number) => occurrencesBetween(e, new Date(t - 60_000), 2 / 60).length > 0;
  const rows: (Observation & { tx: number; entryId: number; matchedStation: boolean; bearingOffBeamDeg: number })[] = [];
  let unscheduled = 0;
  for (const o of obs) {
    const cands = data.entries.filter((e) => Math.round(e.khz) === o.khz && atSite(e) && onAir(e, o.timeMs));
    if (!cands.length) {
      unscheduled++;
      continue;
    }
    const named = cands.find((e) => data.stations[e.stationId]?.name === o.station);
    const e = named ?? cands[0];
    const a = WRMI_ANTENNA_TABLE.assignments.find((x) => x.khz === o.khz)!;
    const brg = initialBearing(WRMI_SITE, RX[o.rx]);
    rows.push({ ...o, tx: a.transmitter, entryId: e.id, matchedStation: !!named, bearingOffBeamDeg: Math.abs((((brg - a.azimuthDeg) % 360) + 540) % 360 - 180) });
  }

  const pred: Record<string, { snr: number[]; rel: number[]; antenna: string[] }> = {};
  for (const c of CONFIGS) {
    applyConfig(c);
    const snr: number[] = [], rel: number[] = [], antenna: string[] = [];
    const setups = new Map<string, Awaited<ReturnType<EngineHost['coverageSetup']>>['setup']>();
    for (const r of rows) {
      const dayStart = Date.UTC(2026, 11, r.day);
      const key = `${r.entryId}|${r.day}`;
      let setup = setups.get(key);
      if (!setup) {
        setup = (await host.coverageSetup({ type: 'coverageSetup', reqId: 0, entryId: r.entryId, timeMs: dayStart })).setup;
        setups.set(key, setup);
      }
      const hourIx = Math.floor((r.timeMs - dayStart) / 3_600_000);
      const h = setup!.hours[hourIx];
      if (!model.hasMonth(h.month)) model.addMonth(parseIonoMonth(readFileSync(join(ROOT, 'public', DATA_PATHS.iono(h.month)))));
      const job: CoverageJob = {
        tx: setup!.tx,
        freqMHz: setup!.freqMHz,
        antenna: setup!.assumptions.antenna,
        power: setup!.assumptions.power,
        month: h.month,
        ssn: h.ssn,
        utcHour: (r.timeMs - dayStart) / 3_600_000,
        noise: NOISE,
      };
      const p = computeCoverageChunk(model, job, Int32Array.of(0), Float64Array.of(RX[r.rx].lat), Float64Array.of(RX[r.rx].lon));
      snr.push(Math.max(SNR_DISPLAY_FLOOR_DB, p.values.snrDb[0]));
      rel.push(p.values.reliability[0]);
      const a = setup!.assumptions.antenna;
      antenna.push(a.pattern ? (a.pattern.model ?? a.pattern.designation ?? 'pattern') : `generic ${a.kind}`);
    }
    pred[c.id] = { snr, rel, antenna };
    console.log(`${c.id}: ${rows.length} predictions`);
  }

  // ————— statistics —————
  const subsets: { id: string; label: string; take: (i: number) => boolean }[] = [];
  const is516 = (tx: number) => WRMI_ANTENNA_TABLE.assignments.find((a) => a.transmitter === tx)!.model === 'TCI 516-6';
  for (const rx of Object.keys(RX) as RxId[]) {
    subsets.push({ id: `${rx}:all`, label: `${RX[rx].name}: every WRMI observation`, take: (i) => rows[i].rx === rx });
    subsets.push({ id: `${rx}:516`, label: `${RX[rx].name}: the 516s`, take: (i) => rows[i].rx === rx && is516(rows[i].tx) });
    subsets.push({
      id: `${rx}:516-back`,
      label: `${RX[rx].name}: the 516s, receiver more than 90° off the beam`,
      take: (i) => rows[i].rx === rx && is516(rows[i].tx) && rows[i].bearingOffBeamDeg > 90,
    });
    if (rx === 'br') subsets.push({ id: 'br:all-gap15', label: `${RX[rx].name}: every WRMI observation, nearest other channel ≥ 15 kHz`, take: (i) => rows[i].rx === 'br' && (rows[i].gapKhz ?? 0) >= 15 });
  }
  for (const tx of [8, 12]) subsets.push({ id: `br:tx${tx}`, label: `Itajaí: TX ${tx}`, take: (i) => rows[i].rx === 'br' && rows[i].tx === tx });

  const days = [...new Set(rows.map((r) => r.day))].sort((a, b) => a - b);
  const B = 2000;
  const rng = mulberry32(20261225);
  const summary = subsets.map((s) => {
    const idx = rows.map((_, i) => i).filter(s.take);
    const byDay = new Map(days.map((d) => [d, idx.filter((i) => rows[i].day === d)]));
    const metrics = (ix: number[], cfg: string) => {
      const x = ix.map((i) => pred[cfg].snr[i]), y = ix.map((i) => rows[i].obsDb);
      const det = ix.map((i) => rows[i].obsDb >= DETECTED_DB);
      return { rho: spearman(x, y), auc: auc(x, det) };
    };
    const per: Record<string, unknown> = {};
    for (const c of CONFIGS) {
      const m = metrics(idx, c.id);
      const sn = idx.map((i) => pred[c.id].snr[i]);
      const det = idx.filter((i) => rows[i].obsDb >= DETECTED_DB), non = idx.filter((i) => rows[i].obsDb < DETECTED_DB);
      per[c.id] = {
        spearmanRho: round(m.rho, 3),
        detectionAuc: round(m.auc, 3),
        medianSnrDb: round(median(sn), 1),
        medianSnrDetectedDb: round(median(det.map((i) => pred[c.id].snr[i])), 1),
        medianSnrNotDetectedDb: round(median(non.map((i) => pred[c.id].snr[i])), 1),
        meanReliabilityPc: round(100 * mean(idx.map((i) => pred[c.id].rel[i])), 1),
      };
    }
    // Block bootstrap over days (the observations of one day are dependent): C − B and each variant − C.
    const diffs: Record<string, { rho: number[]; auc: number[] }> = {};
    const pairs: [string, string][] = [['C', 'B'], ...CONFIGS.filter((c) => c.id !== 'B' && c.id !== 'C').map((c) => [c.id, 'C'] as [string, string])];
    for (const [a, b] of pairs) diffs[`${a}−${b}`] = { rho: [], auc: [] };
    for (let k = 0; k < B; k++) {
      const ix: number[] = [];
      for (let d = 0; d < days.length; d++) ix.push(...byDay.get(days[Math.floor(rng() * days.length)])!);
      const cache = new Map<string, { rho: number; auc: number }>();
      const m = (cfg: string) => cache.get(cfg) ?? (cache.set(cfg, metrics(ix, cfg)), cache.get(cfg)!);
      for (const [a, b] of pairs) {
        diffs[`${a}−${b}`].rho.push(m(a).rho - m(b).rho);
        diffs[`${a}−${b}`].auc.push(m(a).auc - m(b).auc);
      }
    }
    const ci = (v: number[]) => {
      const f = v.filter(Number.isFinite).sort((p, q) => p - q);
      return f.length ? [round(f[Math.floor(0.025 * f.length)], 3), round(f[Math.floor(0.975 * f.length)], 3)] : null;
    };
    const differences = Object.fromEntries(
      pairs.map(([a, b]) => {
        const ma = metrics(idx, a), mb = metrics(idx, b);
        return [`${a}−${b}`, { rho: round(ma.rho - mb.rho, 3), rhoCi95: ci(diffs[`${a}−${b}`].rho), auc: round(ma.auc - mb.auc, 3), aucCi95: ci(diffs[`${a}−${b}`].auc) }];
      }),
    );
    return {
      id: s.id,
      label: s.label,
      n: idx.length,
      days: days.filter((d) => byDay.get(d)!.length).length,
      detected: idx.filter((i) => rows[i].obsDb >= DETECTED_DB).length,
      medianObsDb: round(median(idx.map((i) => rows[i].obsDb)), 1),
      configs: per,
      differences,
    };
  });

  // Per transmitter and receiver: what each configuration predicts and what was observed.
  const perTx = [];
  for (const rx of Object.keys(RX) as RxId[])
    for (const a of WRMI_ANTENNA_TABLE.assignments) {
      const idx = rows.map((_, i) => i).filter((i) => rows[i].rx === rx && rows[i].tx === a.transmitter);
      if (!idx.length) continue;
      perTx.push({
        rx,
        tx: a.transmitter,
        khz: a.khz,
        model: a.model,
        azimuthDeg: a.azimuthDeg,
        bearingOffBeamDeg: round(rows[idx[0]].bearingOffBeamDeg, 0),
        n: idx.length,
        detected: idx.filter((i) => rows[i].obsDb >= DETECTED_DB).length,
        medianObsDb: round(median(idx.map((i) => rows[i].obsDb)), 1),
        hoursUtc: [...new Set(idx.map((i) => new Date(rows[i].timeMs).getUTCHours()))].sort((p, q) => p - q),
        medianSnrDb: Object.fromEntries(CONFIGS.map((c) => [c.id, round(median(idx.map((i) => pred[c.id].snr[i])), 1)])),
        antennaB: [...new Set(idx.map((i) => pred.B.antenna[i]))],
        // Hour by hour (UTC): observations and the median predictions, to tell a schedule pattern
        // (the same hours on and off every day) from propagation.
        byHour: [...new Set(idx.map((i) => new Date(rows[i].timeMs).getUTCHours()))].sort((p, q) => p - q).map((h) => {
          const ih = idx.filter((i) => new Date(rows[i].timeMs).getUTCHours() === h);
          return {
            hourUtc: h,
            n: ih.length,
            detected: ih.filter((i) => rows[i].obsDb >= DETECTED_DB).length,
            obsDb: ih.map((i) => round(rows[i].obsDb, 1)),
            medianSnrDb: Object.fromEntries(['B', 'C', 'ftbr14', 'ftbr25'].map((c) => [c, round(median(ih.map((i) => pred[c].snr[i])), 1)])),
          };
        }),
        spearmanRho: Object.fromEntries(['B', 'C', 'ftbr14', 'ftbr25'].map((c) => [c, round(spearman(idx.map((i) => pred[c].snr[i]), idx.map((i) => rows[i].obsDb)), 3)])),
      });
    }

  const out = {
    generated: new Date().toISOString(),
    method: {
      archive: 'receiver audit of 16–22 December 2026 (not in the repository): spectral contrast over the local background, no programme identification',
      receivers: RX,
      detectionThresholdDb: DETECTED_DB,
      noise: NOISE,
      snrFloorDb: SNR_DISPLAY_FLOOR_DB,
      matching: 'an observation counts when a scheduled entry at WRMI on that frequency is on air at its time; the archive\'s leading station first',
      bootstrap: `${B} resamples of whole days (block bootstrap), 95 % percentile intervals`,
    },
    observations: obs.length,
    matched: rows.length,
    unscheduled,
    matchedStation: rows.filter((r) => r.matchedStation).length,
    summary,
    perTx,
  };
  writeFileSync(OUT, JSON.stringify(out, null, 1));
  for (const s of summary) {
    const c = s.configs as Record<string, { spearmanRho: number; detectionAuc: number; medianSnrDb: number }>;
    const d = s.differences as Record<string, { rho: number; rhoCi95: number[] | null; auc: number; aucCi95: number[] | null }>;
    console.log(
      `${s.id.padEnd(16)} n ${String(s.n).padStart(4)} det ${String(s.detected).padStart(4)} | ρ B ${c.B.spearmanRho} C ${c.C.spearmanRho} (Δ ${d['C−B'].rho} ${JSON.stringify(d['C−B'].rhoCi95)}) | AUC B ${c.B.detectionAuc} C ${c.C.detectionAuc} (Δ ${d['C−B'].auc} ${JSON.stringify(d['C−B'].aucCi95)}) | med SNR B ${c.B.medianSnrDb} C ${c.C.medianSnrDb} ftbr14 ${c.ftbr14.medianSnrDb} ftbr25 ${c.ftbr25.medianSnrDb}`,
    );
  }
  console.log(`${obs.length} observations of WRMI frequencies; ${rows.length} matched to an entry on air, ${unscheduled} not; written to ${OUT}`);
}

// ————— helpers —————

function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const round = (x: number, d: number) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : NaN);
const mean = (v: number[]) => (v.length ? v.reduce((s, x) => s + x, 0) / v.length : NaN);
function median(v: number[]): number {
  if (!v.length) return NaN;
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
/** Average ranks, ties shared. */
function ranks(v: number[]): number[] {
  const idx = v.map((_, i) => i).sort((a, b) => v[a] - v[b]);
  const r = new Array<number>(v.length);
  for (let i = 0; i < idx.length; ) {
    let j = i;
    while (j + 1 < idx.length && v[idx[j + 1]] === v[idx[i]]) j++;
    for (let k = i; k <= j; k++) r[idx[k]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return r;
}
function spearman(x: number[], y: number[]): number {
  if (x.length < 3) return NaN;
  const rx = ranks(x), ry = ranks(y);
  const mx = mean(rx), my = mean(ry);
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < x.length; i++) {
    sxy += (rx[i] - mx) * (ry[i] - my);
    sxx += (rx[i] - mx) ** 2;
    syy += (ry[i] - my) ** 2;
  }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : NaN;
}
/** Area under the ROC curve of score x for the positives (Mann–Whitney, ties counted half). */
function auc(x: number[], pos: boolean[]): number {
  const r = ranks(x);
  let np = 0, sum = 0;
  for (let i = 0; i < x.length; i++)
    if (pos[i]) {
      np++;
      sum += r[i];
    }
  const nn = x.length - np;
  return np && nn ? (sum - (np * (np + 1)) / 2) / (np * nn) : NaN;
}

await main();

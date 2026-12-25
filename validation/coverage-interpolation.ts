/**
 * How much detail a coverage grid loses: a coarse grid, upsampled bilinearly or shown as cells
 * (nearest node, as the map draws it), against the same quantities computed directly on a fine
 * grid, in boxes chosen near a skip zone and across a beam edge (WRMI 17790 and 15770 kHz from the
 * published schedule). SNR is clipped at −40 dB (the display floor) before comparing.
 *
 * Besides the errors, the share of fine nodes (weighted by area, cos latitude) whose category
 * differs by exactly one, two, or three or more steps: the app's quality categories for the SNR
 * (Improbable … Excelente, six), the colour bands for the reliability (none and five bands).
 * With --world the comparison is over the whole world map instead of the boxes (the app's 2°
 * world grid against a fine one), which says how much of a real map is affected.
 *
 *   npx tsx validation/coverage-interpolation.ts [--coarse 2] [--fine 0.5] [--hour 22] [--world]
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bandOf, type GridSpec } from '../src/propagation/coverage-grid';
import type { CoverageJob } from '../src/propagation/coverage';
import { SNR_DISPLAY_FLOOR_DB } from '../src/propagation/reception';
import { EngineHost } from '../src/worker/engine-host';

const ROOT = join(import.meta.dirname, '..');
const arg = (n: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const coarse = Number(arg('coarse') ?? 2);
const fine = Number(arg('fine') ?? 0.5);
const hourArg = arg('hour');
const WORLD = process.argv.includes('--world');

const host = new EngineHost(
  async <T>(p: string) => JSON.parse(readFileSync(join(ROOT, 'public', p), 'utf8')) as T,
  async (p: string) => {
    const b = readFileSync(join(ROOT, 'public', p));
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  },
);
await host.init();
const data = host.data!;
const okee = data.sites.findIndex((s) => /okeechobee/i.test(s.name));

/** A grid over a box (not one of the predefined regions). */
function boxGrid(south: number, north: number, west: number, east: number, step: number): GridSpec {
  return {
    region: 'world',
    bounds: { south, north, west, east },
    stepDeg: step,
    wrap: false,
    nLat: Math.round((north - south) / step) + 1,
    nLon: Math.round((east - west) / step) + 1,
  };
}

const CASES = [
  // Skip zone and first-hop edge south-east of Florida (17790 kHz towards South America).
  { khz: 17790, hour: 18, box: [-10, 26, -82, -46], what: 'skip zone + beam, 17790 kHz (Caribbean–South America)' },
  // The TCI 611 / HFCC beam towards Europe and its edges (15770 kHz).
  { khz: 15770, hour: 14, box: [30, 66, -20, 34], what: 'beam towards Europe, 15770 kHz' },
  // Night-time skip zone on a low frequency to North America.
  { khz: 5850, hour: 4, box: [24, 56, -100, -60], what: 'skip/first hop, 5850 kHz (North America)' },
];

const pct = (xs: number[], p: number) => {
  const a = [...xs].sort((x, y) => x - y);
  return a[Math.min(a.length - 1, Math.floor(p * a.length))];
};

for (const c of CASES) {
  const hour = hourArg ? Number(hourArg) : c.hour;
  const e = data.entries.find((x) => x.siteId === okee && Math.round(x.khz) === c.khz);
  if (!e) continue;
  const timeMs = Date.parse(`2026-12-18T${String(hour).padStart(2, '0')}:10:00Z`);
  const s = (await host.coverageSetup({ type: 'coverageSetup', reqId: 0, entryId: e.id, timeMs })).setup!;
  const h = s.hours[hour];
  const job: CoverageJob = { tx: s.tx, freqMHz: s.freqMHz, antenna: s.assumptions.antenna, power: s.assumptions.power, month: h.month, ssn: h.ssn, utcHour: hour + 0.5, noise: 'residential' };
  const [S, N, W, E] = WORLD ? [-88, 88, -180, 180 - fine] : c.box;
  const gc = WORLD ? { ...boxGrid(-88, 88, -180, 180 - coarse, coarse), wrap: true } : boxGrid(S, N, W, E, coarse);
  const gf = boxGrid(S, N, W, E, fine);
  const rc = await host.coverageGrid(job, gc);
  const rf = await host.coverageGrid(job, gf);
  const clip = (v: number) => (Number.isNaN(v) ? NaN : Math.max(SNR_DISPLAY_FLOOR_DB, v));
  const cv = (q: 'snrDb' | 'reliability', row: number, col: number) => {
    if (gc.wrap) col = ((col % gc.nLon) + gc.nLon) % gc.nLon;
    const v = rc.values[q][row * gc.nLon + col];
    return q === 'snrDb' ? clip(v) : v;
  };
  for (const q of ['snrDb', 'reliability'] as const) {
    const errBil: number[] = [], errNn: number[] = [];
    let bandBil = 0, bandNn = 0, n = 0;
    // Area-weighted steps between categories: [0, 1, 2, ≥3], for bilinear and cells.
    const stepsBil = [0, 0, 0, 0], stepsNn = [0, 0, 0, 0];
    for (let i = 0; i < gf.nLat; i++)
      for (let j = 0; j < gf.nLon; j++) {
        const lat = S + i * fine, lon = W + j * fine;
        const truth = q === 'snrDb' ? clip(rf.values.snrDb[i * gf.nLon + j]) : rf.values.reliability[i * gf.nLon + j];
        if (Number.isNaN(truth)) continue;
        const y = (lat - S) / coarse, x = (lon - W) / coarse;
        const r0 = Math.min(gc.nLat - 2, Math.floor(y)), c0 = gc.wrap ? Math.floor(x) : Math.min(gc.nLon - 2, Math.floor(x));
        const ty = y - r0, tx = x - c0;
        const bil =
          (1 - ty) * ((1 - tx) * cv(q, r0, c0) + tx * cv(q, r0, c0 + 1)) + ty * ((1 - tx) * cv(q, r0 + 1, c0) + tx * cv(q, r0 + 1, c0 + 1));
        const nn = cv(q, Math.round(y), Math.round(x));
        if (Number.isNaN(bil) || Number.isNaN(nn)) continue;
        errBil.push(bil - truth);
        errNn.push(nn - truth);
        const band = (v: number) => bandOf(q === 'snrDb' ? 'snr' : 'reliability', v);
        if (band(bil) !== band(truth)) bandBil++;
        if (band(nn) !== band(truth)) bandNn++;
        const w = Math.cos((lat * Math.PI) / 180);
        stepsBil[Math.min(3, Math.abs(band(bil) - band(truth)))] += w;
        stepsNn[Math.min(3, Math.abs(band(nn) - band(truth)))] += w;
        n++;
      }
    const stats = (e: number[], unit: string, k = 1) => {
      const a = e.map(Math.abs);
      const f = (v: number) => (v * k).toFixed(unit === 'dB' ? 1 : 1);
      return `mean ${f(e.reduce((s, x) => s + x, 0) / e.length)} mean|e| ${f(a.reduce((s, x) => s + x, 0) / a.length)} rms ${f(Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length))} P95 ${f(pct(a, 0.95))} max ${f(a.reduce((m, x) => Math.max(m, x), 0))} ${unit}`;
    };
    const unit = q === 'snrDb' ? 'dB' : 'pp';
    const k = q === 'snrDb' ? 1 : 100;
    console.log(`${c.what}, ${hour}:30 UTC, ${q}, ${coarse}° vs ${fine}° (${n} fine nodes)`);
    console.log(`   bilinear: ${stats(errBil, unit, k)}; other band at ${((100 * bandBil) / n).toFixed(1)} %`);
    console.log(`   cells:    ${stats(errNn, unit, k)}; other band at ${((100 * bandNn) / n).toFixed(1)} %`);
    const steps = (a: number[]) => {
      const t = a.reduce((x, y) => x + y, 0);
      return `1 step ${((100 * a[1]) / t).toFixed(1)} %, 2 steps ${((100 * a[2]) / t).toFixed(1)} %, ≥3 steps ${((100 * a[3]) / t).toFixed(1)} %`;
    };
    console.log(`   ${q === 'snrDb' ? 'quality categories' : 'reliability bands'}, area-weighted: bilinear ${steps(stepsBil)}; cells ${steps(stepsNn)}`);
  }
}

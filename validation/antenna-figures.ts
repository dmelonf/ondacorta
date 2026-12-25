/**
 * The modelled operator antennas (src/propagation/antenna-models.ts) against the figures they are
 * built from: for every WRMI transmitter, the take-off angle, half-power elevations and azimuth
 * beamwidth of the modelled pattern, its front-to-back ratio and the consistency of the stated gain
 * with the pattern's directivity; for the rhombics, the ensemble's statistics.
 *
 *   npx tsx validation/antenna-figures.ts [--json out.json] [--choices '{"tci516":"datasheet"}']
 */
import { writeFileSync } from 'node:fs';
import { WRMI_ANTENNA_TABLE } from '../src/data/operator-antennas';
import {
  ANTENNA_MODEL_CHOICES,
  checkPattern,
  figureModelPattern,
  operatorAntennaModel,
  type FigureModel,
} from '../src/propagation/antenna-models';
import { antennaPattern, type AntennaPatternAtFrequency } from '../src/propagation/antenna-pattern';
import { NARROW_SCREEN } from '../src/propagation/tx-gain';

const arg = (n: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
if (arg('choices')) Object.assign(ANTENNA_MODEL_CHOICES, JSON.parse(arg('choices')!));

/** Figures of a pattern measured on it: maximum along the boresight cut, half-power points, beamwidth, back. */
export function measure(p: AntennaPatternAtFrequency) {
  const g = (o: number, e: number) => p.rawGainDbi(o, e);
  let best = -Infinity, toa = 0;
  for (let e = 0.05; e < 90; e += 0.05) {
    const v = g(0, e);
    if (v > best) {
      best = v;
      toa = e;
    }
  }
  const half = best - 3.0103;
  let lo: number | undefined, hi: number | undefined;
  for (let e = toa; e > 0; e -= 0.05) if (g(0, e) < half) { lo = e; break; }
  for (let e = toa; e < 90; e += 0.05) if (g(0, e) < half) { hi = e; break; }
  let bw: number | undefined;
  for (let a = 0; a < 180; a += 0.05) if (g(a, toa) < half) { bw = 2 * a; break; }
  // Largest gain more than 90° off the boresight, at any elevation, relative to the maximum.
  let back = -Infinity;
  for (let a = 90; a <= 180; a += 1) for (let e = 0.5; e < 90; e += 0.5) back = Math.max(back, g(a, e));
  return {
    boresightMaxDbi: best,
    takeoffDeg: toa,
    lowerHalfPowerDeg: lo,
    upperHalfPowerDeg: hi,
    azimuthBeamwidthDeg: bw,
    frontToBackAtToaDb: best - g(180, toa),
    rearMaxRelDb: back - best,
  };
}

const r1 = (x: number | undefined) => (x === undefined ? '—' : x.toFixed(1));
const rows: unknown[] = [];
console.log(`choices ${JSON.stringify(ANTENNA_MODEL_CHOICES)}`);
console.log('tx  kHz    az   model                  stated(G/TOA/BW)        modelled: Gmax  TOA  HP lo–hi     BW    FTBR  rear  | D     G−D   extrap');
for (const a of WRMI_ANTENNA_TABLE.assignments) {
  const m = operatorAntennaModel(a.model)!;
  const f = a.khz / 1000;
  let p: AntennaPatternAtFrequency, stated: string, check: { directivityDbi: number; gainExcessDb: number } | null = null;
  let extra: Record<string, unknown> = {};
  let extrapolated = false;
  if (m.kind === 'figures') {
    const mp = figureModelPattern(m as FigureModel, f)!;
    p = mp.pattern;
    stated = `${mp.figures.gainDbi.toFixed(1)}/${mp.figures.takeoffDeg.toFixed(1)}/${m.azimuthBeamwidthDeg}`;
    check = checkPattern(mp);
    extrapolated = mp.figures.extrapolated;
    extra = {
      fit: mp.fit,
      main: checkPattern(mp).main,
      ...(mp.ensemble
        ? {
            ensemble: {
              peakElevationDeg: mp.ensemble.peakElevationDeg,
              peakOffsetDeg: mp.ensemble.peakOffsetDeg,
              meanPeakRelDb: 10 * Math.log10(mp.ensemble.peak),
              memberGainMeanDbi: mp.ensemble.memberGainMeanDbi,
              memberGainSigmaDb: mp.ensemble.memberGainSigmaDb,
              mainLobeCells: mp.ensemble.mainLobe.reduce((s, x) => s + x, 0),
            },
          }
        : {}),
    };
  } else {
    const narrow = m.narrowScreenFtbr ?? true;
    p = antennaPattern(m.designation, { fMHz: f, designMHz: m.designMHz, ...(narrow ? { screenFtbrReductionDb: NARROW_SCREEN.ftbrReductionDb } : {}) })!;
    stated = '19.5/7/45 (page)';
    const d = 10 * Math.log10((4 * Math.PI * 10 ** (p.maxGainDbi / 10)) / (4 * Math.PI * 10 ** (p.maxGainDbi / 10)));
    void d;
  }
  const ms = measure(p);
  console.log(
    `${String(a.transmitter).padStart(2)}  ${String(a.khz).padEnd(5)}  ${String(a.azimuthDeg).padStart(3)}  ${a.model.padEnd(21)}  ${stated.padEnd(22)}  ${r1(ms.boresightMaxDbi).padStart(5)} ${r1(ms.takeoffDeg).padStart(5)}  ${r1(ms.lowerHalfPowerDeg)}–${r1(ms.upperHalfPowerDeg)}`.padEnd(108) +
      `${r1(ms.azimuthBeamwidthDeg).padStart(5)} ${r1(ms.frontToBackAtToaDb).padStart(5)} ${r1(ms.rearMaxRelDb).padStart(6)}  | ${check ? r1(check.directivityDbi) : '—'}  ${check ? (check.gainExcessDb >= 0 ? '+' : '') + check.gainExcessDb.toFixed(1) : '—'}  ${extrapolated ? 'yes' : ''}`,
  );
  rows.push({ ...a, measured: ms, check, extrapolated, ...extra });
}
const out = arg('json');
if (out) writeFileSync(out, JSON.stringify({ choices: ANTENNA_MODEL_CHOICES, rows }, null, 1));

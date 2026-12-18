/**
 * Reception estimates for scheduled transmissions, built on the VOACAP engine.
 *
 * Quantities (kept distinct on purpose):
 *  - supportedSnrDb: VOACAP's monthly-median SNR in the AM listening bandwidth B = 5 kHz, adjusted
 *    for the transmission's power and antenna gain: the night when the ionosphere supports the path.
 *  - snrDb / snrDbHz: median SNR of tonight's distribution (in 5 kHz / in 1 Hz). It combines the
 *    supported night with the chance that the frequency is above the MUF (see ./availability.ts),
 *    and the uncertainty of an assumed transmitter power.
 *  - reliability: probability that the SNR reaches the "Regular" threshold tonight, from the same
 *    distribution.
 *  - quality: a category derived from snrDb with the documented thresholds below.
 *
 * Absolute values depend on assumptions about the receiving antenna (isotropic, external-noise
 * limited) and the local man-made noise level, and on the transmitter power and antenna when the
 * schedule does not give them. Categories are therefore labelled as estimates.
 */
import {
  VoacapPredictor,
  type IonoMonthData,
  type VoacapFrequencyResult,
  type VoacapPathInfo,
} from './voacap';
import { antennaGainToward, type AntennaModel } from './antenna';
import {
  aboveMufLossDb,
  closedNightMufRatio,
  mixtureExceedance,
  mixtureQuantile,
  sigmaFromDecile,
  type SnrComponent,
} from './availability';
import type { LatLon } from '../geo/geodesy';

/** Receiver bandwidth assumed for AM broadcast listening (Hz). */
export const AM_BANDWIDTH_HZ = 5000;
export const BANDWIDTH_DB = 10 * Math.log10(AM_BANDWIDTH_HZ); // ≈ 37.0 dB

/** Man-made noise at 3 MHz (dBW/Hz), VOACAP / ITU-R P.372 environment categories. */
export const NOISE_ENVIRONMENTS = {
  quiet: -163.6, // "remote" (quiet rural)
  rural: -150,
  residential: -145,
  city: -140.4, // "business/industrial"
} as const;
export type NoiseEnvironment = keyof typeof NOISE_ENVIRONMENTS;

export type QualityLevel = 'excellent' | 'veryGood' | 'good' | 'fair' | 'weak' | 'unlikely';

/**
 * Median SNR thresholds in the 5 kHz AM bandwidth (dB).
 *
 *  ≥ 37  Excelente: ≈ 74 dB-Hz, at or above the ~73 dB-Hz VOACAP/ITU planning default for AM
 *        broadcasting — comparable to a strong regional station.
 *  ≥ 27  Muy buena: clean listening; noise noticeable only in pauses.
 *  ≥ 17  Buena: comfortable listening with some background noise.
 *  ≥ 9   Regular: speech understandable with noise and fading.
 *  ≥ 3   Débil: audible with effort; a better antenna or quieter spot helps.
 *  < 3   Improbable.
 *
 * These listening descriptions follow the usual subjective grading of AM reception (e.g. the
 * SINPO "O" scale); they are approximate and documented in docs/MODEL.md.
 */
export const QUALITY_THRESHOLDS_DB: Record<Exclude<QualityLevel, 'unlikely'>, number> = {
  excellent: 37,
  veryGood: 27,
  good: 17,
  fair: 9,
  weak: 3,
};

/**
 * Below this SNR (dB in 5 kHz) the numbers mean only "far below the noise": VOACAP keeps
 * accumulating absorption for modes that are practically blocked, which can yield values such
 * as −400 dB. The interface shows "menos de −40 dB" instead of the raw value.
 */
export const SNR_DISPLAY_FLOOR_DB = -40;

export function qualityFromSnr(snrDb: number): QualityLevel {
  const t = QUALITY_THRESHOLDS_DB;
  if (snrDb >= t.excellent) return 'excellent';
  if (snrDb >= t.veryGood) return 'veryGood';
  if (snrDb >= t.good) return 'good';
  if (snrDb >= t.fair) return 'fair';
  if (snrDb >= t.weak) return 'weak';
  return 'unlikely';
}

/** Number of signal bars (0..5) for a quality level. */
export function qualityBars(q: QualityLevel): number {
  return { excellent: 5, veryGood: 4, good: 3, fair: 2, weak: 1, unlikely: 0 }[q];
}

export interface PathResult {
  path: VoacapPathInfo;
  /** Results per frequency (MHz), at 1 kW into an isotropic antenna. */
  byFreq: Map<number, VoacapFrequencyResult>;
}

export interface ReferencePrediction {
  shortPath: PathResult;
  /** Present when the long path was also evaluated (distance > LONG_PATH_MIN_KM). */
  longPath?: PathResult;
}

/** The long path is evaluated when the short path exceeds this distance. */
export const LONG_PATH_MIN_KM = 15000;

export interface ReceptionEstimate {
  freqMHz: number;
  /** Median SNR tonight (1 Hz / 5 kHz), all cases combined. */
  snrDbHz: number;
  snrDb: number;
  /** Decile deviations of tonight's SNR distribution (dB, positive). */
  snrLowerDecileDb: number;
  snrUpperDecileDb: number;
  /** P(SNR ≥ "Regular" threshold) tonight. */
  reliability: number;
  /** VOACAP median SNR (5 kHz) on a night when the ionosphere supports the path. */
  supportedSnrDb: number;
  /** Loss on nights when the frequency is above the MUF (ITU-R P.533), dB. */
  closedNightLossDb: number;
  /** Median f/MUF over those nights. */
  closedNightMufRatio: number;
  /** Uncertainty of the transmitter power folded into the spread (dB, 0 when known). */
  powerSigmaDb: number;
  quality: QualityLevel;
  signalDbw: number;
  fieldDbuV: number;
  noiseDbw: number;
  mufMHz: number;
  mufDay: number;
  mode: string;
  hops: number;
  takeoffDeg: number;
  path: 'short' | 'long';
  distanceKm: number;
  /** Transmit gain towards the receiver along the chosen path (dBi). */
  txGainDbi: number;
  powerKw: number;
}

export class ReceptionModel {
  private readonly predictor = new VoacapPredictor();

  addMonth(data: IonoMonthData): void {
    this.predictor.addMonthData(data);
  }

  hasMonth(month: number): boolean {
    return this.predictor.hasMonth(month);
  }

  /** VOACAP at the 1 kW isotropic reference for one transmitter site and many frequencies. */
  reference(params: {
    tx: LatLon;
    rx: LatLon;
    month: number;
    ssn: number;
    utcHour: number;
    freqsMHz: number[];
    noiseDbwAt3MHz: number;
  }): ReferencePrediction {
    const freqs = [...new Set(params.freqsMHz)].filter((f) => f >= 1.6 && f <= 30).sort((a, b) => a - b);
    const run = (longPath: boolean): PathResult => {
      const p = this.predictor.predict({
        tx: params.tx,
        rx: params.rx,
        month: params.month,
        ssn: params.ssn,
        utcHour: params.utcHour,
        frequenciesMHz: freqs.length ? freqs : [10],
        txPowerKw: 1,
        manMadeNoiseDbwAt3MHz: params.noiseDbwAt3MHz,
        longPath,
      });
      const byFreq = new Map<number, VoacapFrequencyResult>();
      for (const r of p.results) byFreq.set(r.frequencyMHz, r);
      return { path: p.path, byFreq };
    };
    const shortPath = run(false);
    const out: ReferencePrediction = { shortPath };
    if (shortPath.path.distanceKm > LONG_PATH_MIN_KM) out.longPath = run(true);
    return out;
  }
}

/** Transmitter power as used by the estimate: median (kW) and uncertainty (dB). */
export interface PowerInput {
  kw: number;
  sigmaDb: number;
}

/** Apply power and antenna gain to a reference result and derive the reception estimate. */
export function estimateFromReference(
  ref: ReferencePrediction,
  freqMHz: number,
  antenna: AntennaModel,
  power: PowerInput,
): ReceptionEstimate | null {
  const powerKw = power.kw;
  const candidates: ReceptionEstimate[] = [];
  const consider = (pr: PathResult | undefined, kind: 'short' | 'long') => {
    if (!pr) return;
    const r = pr.byFreq.get(freqMHz);
    if (!r) return;
    const gain = antennaGainToward(antenna, pr.path.azimuthTxToRxDeg);
    const adj = 10 * Math.log10(powerKw) + gain;
    if (!r.hasModes) {
      candidates.push(noModeEstimate(freqMHz, pr.path, kind, gain, powerKw));
      return;
    }
    const supportedSnrDb = r.snrDb + adj - BANDWIDTH_DB;
    const d = tonightDistribution({
      supportedSnrDb,
      lowerDecileDb: r.snrLowerDecileDb,
      upperDecileDb: r.snrUpperDecileDb,
      mufDay: r.mufDay,
      freqMHz,
      mufMHz: pr.path.circuitMufMHz,
      layer: /F/.test(r.modeLabel) || !/E/.test(r.modeLabel) ? 'F' : 'E',
      powerSigmaDb: power.sigmaDb,
    });
    const shift = d.medianDb - supportedSnrDb;
    candidates.push({
      freqMHz,
      snrDbHz: d.medianDb + BANDWIDTH_DB,
      snrDb: d.medianDb,
      snrLowerDecileDb: d.lowerDecileDb,
      snrUpperDecileDb: d.upperDecileDb,
      reliability: d.reliability,
      supportedSnrDb,
      closedNightLossDb: d.closedNightLossDb,
      closedNightMufRatio: d.closedNightMufRatio,
      powerSigmaDb: power.sigmaDb,
      quality: qualityFromSnr(d.medianDb),
      // Signal and field strength follow the median night as well.
      signalDbw: r.signalPowerDbw + adj + shift,
      fieldDbuV: r.fieldStrengthDbuV + adj + shift,
      noiseDbw: r.noisePowerDbw,
      mufMHz: pr.path.circuitMufMHz,
      mufDay: r.mufDay,
      mode: r.modeLabel,
      hops: r.hops,
      takeoffDeg: r.takeoffAngleDeg,
      path: kind,
      distanceKm: pr.path.distanceKm,
      txGainDbi: gain,
      powerKw,
    });
  };
  consider(ref.shortPath, 'short');
  consider(ref.longPath, 'long');
  if (!candidates.length) return null;
  return candidates.reduce((a, b) => (b.snrDb > a.snrDb ? b : a));
}

/**
 * Tonight's SNR distribution: the supported night (VOACAP) with probability MUFday, otherwise
 * the same lowered by the P.533 above-the-MUF loss; both widened by the power uncertainty.
 */
export function tonightDistribution(x: {
  supportedSnrDb: number;
  lowerDecileDb: number;
  upperDecileDb: number;
  mufDay: number;
  freqMHz: number;
  mufMHz: number;
  layer: 'E' | 'F';
  powerSigmaDb: number;
}): {
  medianDb: number;
  lowerDecileDb: number;
  upperDecileDb: number;
  reliability: number;
  closedNightLossDb: number;
  closedNightMufRatio: number;
} {
  const sp = Math.max(0, x.powerSigmaDb);
  const lower = Math.hypot(sigmaFromDecile(x.lowerDecileDb), sp);
  const upper = Math.hypot(sigmaFromDecile(x.upperDecileDb), sp);
  const p = Math.min(1, Math.max(0, Number.isFinite(x.mufDay) ? x.mufDay : 1));
  const ratio = p >= 1 ? 1 : closedNightMufRatio(x.freqMHz, x.mufMHz, p);
  const loss = Number.isFinite(ratio) ? aboveMufLossDb(ratio, x.layer) : aboveMufLossDb(Infinity, x.layer);
  const components: SnrComponent[] = [];
  if (p > 0) components.push({ weight: p, medianDb: x.supportedSnrDb, lowerSigmaDb: lower, upperSigmaDb: upper });
  if (p < 1)
    components.push({ weight: 1 - p, medianDb: x.supportedSnrDb - loss, lowerSigmaDb: lower, upperSigmaDb: upper });
  const median = mixtureQuantile(components, 0.5);
  return {
    medianDb: median,
    lowerDecileDb: median - mixtureQuantile(components, 0.1),
    upperDecileDb: mixtureQuantile(components, 0.9) - median,
    reliability: mixtureExceedance(components, QUALITY_THRESHOLDS_DB.fair),
    closedNightLossDb: p >= 1 ? 0 : loss,
    closedNightMufRatio: ratio,
  };
}

function noModeEstimate(
  freqMHz: number,
  path: VoacapPathInfo,
  kind: 'short' | 'long',
  gain: number,
  powerKw: number,
): ReceptionEstimate {
  return {
    freqMHz,
    snrDbHz: -Infinity,
    snrDb: -Infinity,
    snrLowerDecileDb: 0,
    snrUpperDecileDb: 0,
    reliability: 0,
    supportedSnrDb: -Infinity,
    closedNightLossDb: 0,
    closedNightMufRatio: NaN,
    powerSigmaDb: 0,
    quality: 'unlikely',
    signalDbw: -Infinity,
    fieldDbuV: -Infinity,
    noiseDbw: NaN,
    mufMHz: path.circuitMufMHz,
    mufDay: 0,
    mode: '',
    hops: 0,
    takeoffDeg: NaN,
    path: kind,
    distanceKm: path.distanceKm,
    txGainDbi: gain,
    powerKw,
  };
}

/**
 * Reception estimates for scheduled transmissions, built on the VOACAP engine.
 *
 * Quantities (kept distinct on purpose):
 *  - snrDb / snrDbHz: VOACAP's monthly-median SNR in the AM listening bandwidth B = 5 kHz (or in
 *    1 Hz), adjusted for the transmission's power and antenna gain. A documented antenna's
 *    pattern enters VOACAP itself, at the take-off angle of each mode (tx-gain.ts); the generic,
 *    elevation-independent patterns of antenna.ts are added afterwards, which is equivalent
 *    (a gain common to all modes changes neither the choice of mode nor the deciles) and lets
 *    all such transmissions from a site share one VOACAP run.
 *  - deciles: VOACAP's day-to-day SNR deciles, widened by the uncertainty of an assumed
 *    transmitter power and by the documented uncertainty of the antenna gain (tx-gain.ts).
 *    VOACAP's own statistics already include the frequency being above the MUF on some days
 *    (MUFday) and the day-to-day change of antenna gain with the ray direction.
 *  - reliability: probability that the SNR reaches the "Regular" threshold, from VOACAP's
 *    two-piece normal distribution with those deciles.
 *  - voacapLowerDecileDb / voacapUpperDecileDb / reliabilityVoacap: the same from VOACAP's own
 *    deciles, unwidened.
 *  - quality: a category derived from snrDb with the documented thresholds below.
 *
 * The two kinds of spread are different things, kept apart. VOACAP's deciles describe intrinsic
 * variability: the SNR of a given transmission changes from day to day within the month, and
 * reliabilityVoacap is the fraction of days on which it reaches the threshold (VOACAP's REL, at
 * the app's threshold). The power and antenna uncertainties are epistemic: the transmitter runs at
 * one power with one antenna, which we do not know exactly; they do not vary from day to day. The
 * app's reliability folds both into one probability (a degree of belief that the signal reaches
 * the threshold on a given day); it is not a fraction of days. The app shows reliabilityVoacap and
 * VOACAP's own deciles; reliability and the widened deciles are kept for analysis and the
 * coverage map's CSV (docs/MODEL.md).
 *
 * Absolute values depend on assumptions about the receiving antenna (isotropic, external-noise
 * limited) and the local man-made noise level, and on the transmitter power and antenna when the
 * schedule does not give them. Categories are therefore labelled as estimates.
 */
import {
  snrExceedanceProbability,
  VoacapPredictor,
  type IonoMonthData,
  type VoacapFrequencyResult,
  type VoacapPathInfo,
} from './voacap';
import { antennaGainSigmaDb, antennaGainToward, voacapTxGain, type AntennaModel } from './antenna';
import { NORM_DECILE } from './voacap/types';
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
  /** Key of the documented antenna pattern VOACAP used per frequency (MHz); absent: isotropic. */
  txGainKeys: ReadonlyMap<number, string>;
}

/** Transmit gain (dBi) towards a path azimuth and a take-off angle (degrees), for one frequency. */
export interface TxGainInput {
  key: string;
  gainDbi: (azimuthDeg: number, elevationDeg: number) => number;
}

/** The long path is evaluated when the short path exceeds this distance. */
export const LONG_PATH_MIN_KM = 15000;

export interface ReceptionEstimate {
  freqMHz: number;
  /** Monthly-median SNR (1 Hz / 5 kHz). */
  snrDbHz: number;
  snrDb: number;
  /** Decile deviations of the SNR distribution (dB, positive), including the power uncertainty. */
  snrLowerDecileDb: number;
  snrUpperDecileDb: number;
  /** P(SNR ≥ "Regular" threshold), with the power and antenna uncertainties folded in. */
  reliability: number;
  /** VOACAP's own decile deviations (dB, positive): day-to-day variability only. */
  voacapLowerDecileDb: number;
  voacapUpperDecileDb: number;
  /** P(SNR ≥ "Regular" threshold) from VOACAP's own deciles: the fraction of days of the month. */
  reliabilityVoacap: number;
  /** Uncertainty of the transmitter power folded into the spread (dB, 0 when known). */
  powerSigmaDb: number;
  /** Documented uncertainty of the transmit gain towards the receiver, folded into the spread (dB, 0 when none). */
  antennaSigmaDb: number;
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

  /**
   * VOACAP at 1 kW for one transmitter site and many frequencies, into an isotropic antenna or,
   * for the frequencies in txGains, into a documented antenna's pattern.
   */
  reference(params: {
    tx: LatLon;
    rx: LatLon;
    month: number;
    ssn: number;
    utcHour: number;
    freqsMHz: number[];
    noiseDbwAt3MHz: number;
    txGains?: ReadonlyMap<number, TxGainInput>;
  }): ReferencePrediction {
    const freqs = [...new Set(params.freqsMHz)].filter((f) => f >= 1.6 && f <= 30).sort((a, b) => a - b);
    const gains = params.txGains;
    const txGainDbi =
      gains && gains.size ? (az: number, el: number, f: number) => gains.get(f)?.gainDbi(az, el) ?? 0 : undefined;
    const run = (longPath: boolean): PathResult => {
      const p = this.predictor.predict({
        tx: params.tx,
        rx: params.rx,
        month: params.month,
        ssn: params.ssn,
        utcHour: params.utcHour,
        frequenciesMHz: freqs.length ? freqs : [10],
        txPowerKw: 1,
        ...(txGainDbi ? { txGainDbi } : {}),
        manMadeNoiseDbwAt3MHz: params.noiseDbwAt3MHz,
        longPath,
      });
      const byFreq = new Map<number, VoacapFrequencyResult>();
      for (const r of p.results) byFreq.set(r.frequencyMHz, r);
      return { path: p.path, byFreq };
    };
    const shortPath = run(false);
    const txGainKeys = new Map<number, string>();
    for (const f of freqs) {
      const g = gains?.get(f);
      if (g) txGainKeys.set(f, g.key);
    }
    const out: ReferencePrediction = { shortPath, txGainKeys };
    if (shortPath.path.distanceKm > LONG_PATH_MIN_KM) out.longPath = run(true);
    return out;
  }
}

/** Transmitter power as used by the estimate: median (kW) and uncertainty (dB). */
export interface PowerInput {
  kw: number;
  sigmaDb: number;
}

/**
 * Apply power and antenna gain to a reference result and derive the reception estimate. The
 * reference must have been run with this antenna's pattern for documented antennas (see
 * voacapTxGain) and isotropic otherwise; a mismatch is a programming error and throws.
 */
export function estimateFromReference(
  ref: ReferencePrediction,
  freqMHz: number,
  antenna: AntennaModel,
  power: PowerInput,
): ReceptionEstimate | null {
  const powerKw = power.kw;
  const inVoacap = voacapTxGain(antenna);
  const usedKey = ref.txGainKeys.get(freqMHz);
  if ((inVoacap?.key ?? undefined) !== usedKey)
    throw new Error(`reference for ${freqMHz} MHz was run with antenna ${usedKey ?? 'isotropic'}, not ${inVoacap?.key ?? 'isotropic'}`);
  const candidates: ReceptionEstimate[] = [];
  const consider = (pr: PathResult | undefined, kind: 'short' | 'long') => {
    if (!pr) return;
    const r = pr.byFreq.get(freqMHz);
    if (!r) return;
    const az = pr.path.azimuthTxToRxDeg;
    if (!r.hasModes) {
      candidates.push(noModeEstimate(freqMHz, pr.path, kind, antennaGainToward(antenna, az), powerKw));
      return;
    }
    // A documented pattern is already in VOACAP's result, at the chosen mode's take-off angle.
    const gain = inVoacap ? r.txGainDbi : antennaGainToward(antenna, az);
    const adj = 10 * Math.log10(powerKw) + (inVoacap ? 0 : gain);
    const antennaSigmaDb = inVoacap ? inVoacap.sigmaDb(az, r.takeoffAngleDeg) : antennaGainSigmaDb(antenna, az);
    const snrDb = r.snrDb + adj - BANDWIDTH_DB;
    const d = snrDistribution({
      snrDb,
      lowerDecileDb: r.snrLowerDecileDb,
      upperDecileDb: r.snrUpperDecileDb,
      powerSigmaDb: power.sigmaDb,
      antennaSigmaDb,
    });
    candidates.push({
      freqMHz,
      snrDbHz: snrDb + BANDWIDTH_DB,
      snrDb,
      snrLowerDecileDb: d.lowerDecileDb,
      snrUpperDecileDb: d.upperDecileDb,
      reliability: d.reliability,
      voacapLowerDecileDb: r.snrLowerDecileDb,
      voacapUpperDecileDb: r.snrUpperDecileDb,
      reliabilityVoacap: snrExceedance(snrDb, r.snrLowerDecileDb, r.snrUpperDecileDb, QUALITY_THRESHOLDS_DB.fair),
      powerSigmaDb: power.sigmaDb,
      antennaSigmaDb,
      quality: qualityFromSnr(snrDb),
      signalDbw: r.signalPowerDbw + adj,
      fieldDbuV: r.fieldStrengthDbuV + adj,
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
 * The SNR distribution of an estimate: VOACAP's two-piece normal (median and day-to-day deciles,
 * which already contain VOACAP's allowance for days on which the frequency is above the MUF),
 * with the standard deviations of an assumed transmitter power and of the antenna gain (two
 * independent quantities) added in quadrature on both sides. The median is unchanged.
 */
export function snrDistribution(x: {
  snrDb: number;
  lowerDecileDb: number;
  upperDecileDb: number;
  powerSigmaDb: number;
  antennaSigmaDb?: number;
}): {
  lowerDecileDb: number;
  upperDecileDb: number;
  reliability: number;
} {
  const powerDecileDb = NORM_DECILE * Math.hypot(Math.max(0, x.powerSigmaDb), Math.max(0, x.antennaSigmaDb ?? 0));
  const lowerDecileDb = Math.hypot(Math.max(0, x.lowerDecileDb), powerDecileDb);
  const upperDecileDb = Math.hypot(Math.max(0, x.upperDecileDb), powerDecileDb);
  const reliability = snrExceedance(x.snrDb, lowerDecileDb, upperDecileDb, QUALITY_THRESHOLDS_DB.fair);
  return { lowerDecileDb, upperDecileDb, reliability };
}

/**
 * P(SNR ≥ threshold) for VOACAP's two-piece normal distribution with a median and decile
 * deviations (dB), as VOACAP computes its reliability; the threshold in the same bandwidth as the
 * median (for VOACAP's dB-Hz convention add BANDWIDTH_DB to both).
 */
export function snrExceedance(snrDb: number, lowerDecileDb: number, upperDecileDb: number, thresholdDb: number): number {
  return snrExceedanceProbability({ snrDb, snrLowerDecileDb: lowerDecileDb, snrUpperDecileDb: upperDecileDb, hasModes: true }, thresholdDb);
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
    voacapLowerDecileDb: 0,
    voacapUpperDecileDb: 0,
    reliabilityVoacap: 0,
    powerSigmaDb: 0,
    antennaSigmaDb: 0,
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

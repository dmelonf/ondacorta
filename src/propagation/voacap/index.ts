// -----------------------------------------------------------------------------
// Public API of the TypeScript port of DVOACAP.
//
// DVOACAP - an HF propagation prediction engine based on the VOACAP algorithms.
// Copyright (C) 2013-2025 Alex Shovkoplyas, VE3NEA.
// Distributed under the MIT License (https://github.com/VE3NEA/DVOACAP).
// This wrapper (degrees/kW/hours in, plain objects out) is part of the Onda
// Corta project. See docs/PROPAGATION_ENGINE.md.
// -----------------------------------------------------------------------------

import { VoacapEngine, type NoiseBreakdown } from './engine';
import {
  DinR,
  EarthR,
  NORM_DECILE,
  RinD,
  cumulativeNormal,
  defaultVoaParams,
  getLayerName,
  getModeName,
  type IonoLayer,
  type Prediction,
  type PredictionMethod,
} from './types';
import type { IonoMonthData } from './ionodata';

export { parseIonoMonth, ionoMonthFileName, IONO_FILE_BYTES, type IonoMonthData } from './ionodata';
export type { NoiseBreakdown } from './engine';
export type { PredictionMethod } from './types';

export interface LatLonDeg {
  /** Degrees, north positive. */
  lat: number;
  /** Degrees, east positive. */
  lon: number;
}

/** Antenna gain in dBi as a function of path azimuth (deg, clockwise from north), elevation (deg) and frequency (MHz). */
export type GainDbiFn = (azimuthDeg: number, elevationDeg: number, freqMHz: number) => number;

export type LayerName = 'E' | 'F1' | 'F2';

export interface VoacapInput {
  tx: LatLonDeg;
  rx: LatLonDeg;
  /** Month 1..12; the coefficient data for this month must have been added. */
  month: number;
  /** 12-month smoothed sunspot number R12 on the scale the CCIR maps were built with (see docs). 0..~200. */
  ssn: number;
  /**
   * UTC hour, 0..24. Fractional hours are accepted: the ionospheric maps are continuous
   * Fourier series in UT, but some VOACAP tables (noise, F2 deviation, excess system loss)
   * use local-time bins of 1-4 hours, so results change stepwise. 0 and 24 are equivalent.
   */
  utcHour: number;
  /** Operating frequencies, MHz (VOACAP is valid for 2-30 MHz). */
  frequenciesMHz: readonly number[];
  /** Transmitter power delivered to the antenna, kW. */
  txPowerKw: number;
  /** Transmit antenna gain (default: isotropic, 0 dBi). */
  txGainDbi?: GainDbiFn;
  /** Receive antenna gain (default: isotropic, 0 dBi). */
  rxGainDbi?: GainDbiFn;
  /** Man-made noise at 3 MHz, dBW in 1 Hz (default -145 = VOACAP "residential"; -140 business, -150 rural, -164 remote). */
  manMadeNoiseDbwAt3MHz?: number;
  /** Minimum take-off angle, degrees (default 3, the VOACAP/DVOACAP default). */
  minTakeoffAngleDeg?: number;
  /** Required SNR in a 1 Hz bandwidth for the reliability figure (default 73 dB-Hz, the VOACAP broadcast default). */
  requiredSnrDbHz?: number;
  /** Required reliability for RPWRG / SNRxx (default 0.9). */
  requiredReliability?: number;
  /** Use the long great-circle path (the "other way round"). Default false. */
  longPath?: boolean;
  /** Multipath power tolerance, dB (default 3). */
  multipathPowerToleranceDb?: number;
  /** Maximum tolerable multipath delay, ms (default 0.1). */
  maxTolerableDelayMs?: number;
  /** Also compute a prediction at the circuit MUF (VOACAP "IncludeMuf"). */
  includeMuf?: boolean;
}

export interface VoacapFrequencyResult {
  frequencyMHz: number;
  /**
   * 'short' (< 7000 km, or 7000-10000 km when its lower-decile power is higher), 'smooth'
   * (otherwise 7000-10000 km: VOA blend of short and long), 'long' (> 10000 km).
   */
  method: PredictionMethod;
  /** VOACAP mode label: "2F2" for short paths, "F2F2" (tx-end/rx-end layers) for long paths. */
  modeLabel: string;
  modeTx: LayerName;
  modeRx: LayerName;
  hops: number;
  /** false if no propagation mode was found at all (all signal values are then 0 as in DVOACAP). */
  hasModes: boolean;
  takeoffAngleDeg: number;
  arrivalAngleDeg: number;
  virtualHeightKm: number;
  delayMs: number;
  /** Probability (0..1) that the frequency is supported by the mode on a given day of the month (VOACAP MUFday). */
  mufDay: number;
  totalLossDb: number;
  fieldStrengthDbuV: number;
  /** Median received power, dBW (with the given antenna gains). */
  signalPowerDbw: number;
  /** Lower / upper decile deviations of the signal power from its median, dB (positive). */
  signalLowerDecileDb: number;
  signalUpperDecileDb: number;
  /** Median combined noise power, dBW in 1 Hz. */
  noisePowerDbw: number;
  noise: NoiseBreakdown;
  /** Median SNR, dB in a 1 Hz bandwidth (subtract 10*log10(B) for a bandwidth B in Hz). */
  snrDb: number;
  /** Lower / upper decile deviations of the SNR from its median, dB (positive). */
  snrLowerDecileDb: number;
  snrUpperDecileDb: number;
  /** Probability (0..1) that SNR >= requiredSnrDbHz. */
  reliability: number;
  requiredPowerGainDb: number;
  multipathProbability: number;
  serviceProbability: number;
  /** SNR exceeded with the required reliability, dB-Hz (VOACAP SNRxx). */
  snrAtRequiredReliabilityDb: number;
  txGainDbi: number;
  rxGainDbi: number;
}

export interface LayerMufInfo {
  mufMHz: number;
  fotMHz: number;
  hpfMHz: number;
  hops: number;
  takeoffAngleDeg: number;
}

export interface ControlPointInfo {
  latDeg: number;
  lonDeg: number;
  /** Distance from the transmitter along the path, km. */
  distanceKm: number;
  /** Local mean solar time, hours (1..24). */
  localTimeHours: number;
  solarZenithDeg: number;
  magLatDeg: number;
  gyroFreqMHz: number;
  foEMHz: number;
  /** 0 when there is no F1 layer. */
  foF1MHz: number;
  foF2MHz: number;
  hmF2Km: number;
  m3000F2: number;
  land: boolean;
}

export interface VoacapPathInfo {
  longPath: boolean;
  distanceKm: number;
  distanceRad: number;
  azimuthTxToRxDeg: number;
  azimuthRxToTxDeg: number;
  /** Circuit (median) MUF, MHz. */
  circuitMufMHz: number;
  /** Frequency below which the MUF lies on 90% of days (FOT), MHz. */
  fotMHz: number;
  /** Frequency below which the MUF lies on 10% of days (HPF), MHz. */
  hpfMHz: number;
  mufLayer: LayerName;
  mufTakeoffAngleDeg: number;
  layerMuf: Record<LayerName, LayerMufInfo>;
  controlPoints: ControlPointInfo[];
}

export interface VoacapPrediction {
  path: VoacapPathInfo;
  results: VoacapFrequencyResult[];
  /** Prediction at the circuit MUF when includeMuf was set. */
  mufResult?: VoacapFrequencyResult;
}

const layerName = (l: IonoLayer): LayerName => getLayerName(l) as LayerName;

function normalizeLonDeg(lon: number): number {
  let l = ((((lon + 180) % 360) + 360) % 360) - 180;
  if (l === -180 && lon > 0) l = 180;
  return l;
}

function validate(input: VoacapInput): void {
  const finite = (x: number, name: string): void => {
    if (!Number.isFinite(x)) throw new RangeError(`${name} must be a finite number`);
  };
  finite(input.tx.lat, 'tx.lat');
  finite(input.tx.lon, 'tx.lon');
  finite(input.rx.lat, 'rx.lat');
  finite(input.rx.lon, 'rx.lon');
  if (Math.abs(input.tx.lat) > 90 || Math.abs(input.rx.lat) > 90) throw new RangeError('latitude out of range');
  if (!Number.isInteger(input.month) || input.month < 1 || input.month > 12) throw new RangeError('month must be 1..12');
  finite(input.ssn, 'ssn');
  if (input.ssn < 0 || input.ssn > 400) throw new RangeError('ssn out of range');
  finite(input.utcHour, 'utcHour');
  finite(input.txPowerKw, 'txPowerKw');
  if (input.txPowerKw <= 0) throw new RangeError('txPowerKw must be positive');
  if (input.frequenciesMHz.length === 0) throw new RangeError('at least one frequency is required');
  for (const f of input.frequenciesMHz) {
    finite(f, 'frequency');
    if (f <= 0 || f > 60) throw new RangeError(`frequency ${f} MHz out of range`);
  }
}

/** UTC hour (0..24) to the VOACAP time variable (fraction of a day, 1/24..1). */
export function utcHourToVoacapTime(utcHour: number): number {
  const h = ((utcHour % 24) + 24) % 24;
  return h === 0 ? 1 : h / 24;
}

/**
 * Probability that the SNR exceeds `thresholdDbHz` on a given day, using VOACAP's
 * two-piece normal model of the day-to-day SNR distribution (same formula as the
 * engine's reliability). Lets callers evaluate other required SNRs without rerunning.
 */
export function snrExceedanceProbability(
  r: Pick<VoacapFrequencyResult, 'snrDb' | 'snrLowerDecileDb' | 'snrUpperDecileDb' | 'hasModes'>,
  thresholdDbHz: number,
): number {
  if (!r.hasModes) return 0;
  let z = thresholdDbHz - r.snrDb;
  if (z <= 0) z = z / (Math.max(1e-6, r.snrLowerDecileDb) / NORM_DECILE);
  else z = z / (Math.max(1e-6, r.snrUpperDecileDb) / NORM_DECILE);
  return 1 - cumulativeNormal(z);
}

/**
 * VOACAP (method 30) predictions for point-to-point HF circuits.
 * Holds one engine instance; per-month coefficient data are added once and reused.
 * Not re-entrant: use one instance per worker/thread.
 */
export class VoacapPredictor {
  private readonly engine = new VoacapEngine();
  private readonly months = new Map<number, IonoMonthData>();

  constructor(monthData?: IonoMonthData | readonly IonoMonthData[]) {
    if (monthData) {
      const list = Array.isArray(monthData) ? monthData : [monthData as IonoMonthData];
      for (const d of list) this.addMonthData(d);
    }
  }

  addMonthData(data: IonoMonthData): void {
    this.months.set(data.month, data);
  }

  hasMonth(month: number): boolean {
    return this.months.has(month);
  }

  /** Predict all requested frequencies for one circuit and UTC time (ionospheric work is shared across frequencies). */
  predict(input: VoacapInput): VoacapPrediction {
    validate(input);
    const data = this.months.get(input.month);
    if (!data) throw new Error(`No ionospheric coefficient data loaded for month ${input.month}`);

    const eng = this.engine;
    const pm = defaultVoaParams();
    pm.ssn = input.ssn;
    pm.month = input.month;
    pm.txLoc = { lat: input.tx.lat * RinD, lon: normalizeLonDeg(input.tx.lon) * RinD };
    pm.txPower = input.txPowerKw * 1000;
    pm.minAngle = (input.minTakeoffAngleDeg ?? 3) * RinD;
    pm.manMadeNoiseAt3MHz = -(input.manMadeNoiseDbwAt3MHz ?? -145);
    pm.longPath = input.longPath ?? false;
    pm.requiredSnr = input.requiredSnrDbHz ?? 73;
    pm.requiredReliability = input.requiredReliability ?? 0.9;
    pm.multipathPowerTolerance = input.multipathPowerToleranceDb ?? 3;
    pm.maxTolerableDelay = input.maxTolerableDelayMs ?? 0.1;

    eng.pm = pm;
    eng.monthData = data;
    eng.rxLoc = { lat: input.rx.lat * RinD, lon: normalizeLonDeg(input.rx.lon) * RinD };
    eng.utcTime = utcHourToVoacapTime(input.utcHour);
    eng.freqs = [...input.frequenciesMHz];
    if (input.includeMuf) eng.freqs.push(0);

    const tx = input.txGainDbi;
    const rx = input.rxGainDbi;
    eng.txGain = tx ? (az, el, f) => tx(az * DinR, el * DinR, f) : () => 0;
    eng.rxGain = rx ? (az, el, f) => rx(az * DinR, el * DinR, f) : () => 0;

    eng.predict();

    const dist = eng.path.dist;
    const results = eng.results.map((p, i) => toFrequencyResult(p, eng.freqs[i], dist, eng.noiseByFreq[i]));
    const out: VoacapPrediction = { path: this.pathInfo(), results };
    if (input.includeMuf) out.mufResult = results.pop();
    return out;
  }

  private pathInfo(): VoacapPathInfo {
    const eng = this.engine;
    const mc = eng.mufCalc;
    const lm = (l: IonoLayer): LayerMufInfo => ({
      mufMHz: mc.mufInfo[l].muf,
      fotMHz: mc.mufInfo[l].fot,
      hpfMHz: mc.mufInfo[l].hpf,
      hops: mc.mufInfo[l].hopCount,
      takeoffAngleDeg: mc.mufInfo[l].ref.elevation * DinR,
    });
    return {
      longPath: eng.path.longPath,
      distanceKm: eng.path.dist * EarthR,
      distanceRad: eng.path.dist,
      azimuthTxToRxDeg: eng.path.azimTR * DinR,
      azimuthRxToTxDeg: eng.path.azimRT * DinR,
      circuitMufMHz: mc.muf,
      fotMHz: mc.fot,
      hpfMHz: mc.hpf,
      mufLayer: layerName(mc.layer),
      mufTakeoffAngleDeg: mc.angle * DinR,
      layerMuf: { E: lm(0), F1: lm(1), F2: lm(2) },
      controlPoints: eng.ctrlPts.map((cp) => ({
        latDeg: cp.loc.lat * DinR,
        lonDeg: cp.loc.lon * DinR,
        distanceKm: cp.distanceRad * EarthR,
        localTimeHours: cp.localTime * 24,
        solarZenithDeg: cp.zenAngle * DinR,
        magLatDeg: cp.magLat * DinR,
        gyroFreqMHz: cp.gyroFreq,
        foEMHz: cp.e.fo,
        foF1MHz: Math.max(0, cp.f1.fo),
        foF2MHz: cp.f2.fo,
        hmF2Km: cp.f2.hm,
        m3000F2: cp.f2m3,
        land: cp.gndEps < 10,
      })),
    };
  }
}

function toFrequencyResult(p: Prediction, freq: number, dist: number, noise: NoiseBreakdown): VoacapFrequencyResult {
  return {
    frequencyMHz: freq,
    method: p.method,
    modeLabel: getModeName(p, dist),
    modeTx: layerName(p.modeT),
    modeRx: layerName(p.modeR),
    hops: p.hopCnt,
    hasModes: p.hasModes,
    takeoffAngleDeg: p.txElevation * DinR,
    arrivalAngleDeg: p.rxElevation * DinR,
    virtualHeightKm: p.virtHeight,
    delayMs: p.sig.delayMs,
    mufDay: p.sig.mufDay,
    totalLossDb: p.sig.totalLossDb,
    fieldStrengthDbuV: p.sig.fieldDbuV,
    signalPowerDbw: p.sig.powerDbw,
    signalLowerDecileDb: p.sig.power10,
    signalUpperDecileDb: p.sig.power90,
    noisePowerDbw: p.noiseDbw,
    noise,
    snrDb: p.sig.snrDb,
    snrLowerDecileDb: p.sig.snr10,
    snrUpperDecileDb: p.sig.snr90,
    reliability: p.sig.reliability,
    requiredPowerGainDb: p.requiredPower,
    multipathProbability: p.multiPathProb,
    serviceProbability: p.serviceProb,
    snrAtRequiredReliabilityDb: p.snrXX,
    txGainDbi: p.sig.txGainDb,
    rxGainDbi: p.sig.rxGainDb,
  };
}

/** Convenience factory. */
export function createVoacapEngine(monthData?: IonoMonthData | readonly IonoMonthData[]): VoacapPredictor {
  return new VoacapPredictor(monthData);
}

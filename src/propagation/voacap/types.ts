// -----------------------------------------------------------------------------
// TypeScript port of DVOACAP (unit VoaTypes.pas).
//
// DVOACAP - an HF propagation prediction engine based on the VOACAP algorithms.
// Copyright (C) 2013-2025 Alex Shovkoplyas, VE3NEA.
// Distributed under the MIT License (https://github.com/VE3NEA/DVOACAP).
//
// This file is a translation of the original Object Pascal source into
// TypeScript for the Onda Corta project. The numerical behaviour is kept
// identical to DVOACAP; see docs/PROPAGATION_ENGINE.md for the (few, documented)
// deviations. The MIT License text is reproduced in THIRD_PARTY_NOTICES.md.
// -----------------------------------------------------------------------------

export const TWO_PI = 2 * Math.PI;
export const HALF_PI = Math.PI / 2;
/** Radians in a degree. */
export const RinD = Math.PI / 180;
/** Degrees in a radian. */
export const DinR = 1 / RinD;
/** Radius of the Earth used throughout VOACAP, km. */
export const EarthR = 6370;
/** Velocity of light, km/ms. */
export const VofL = 299.79246;
/** dB in a neper, 10/ln(10). */
export const DBinNP = 4.34294;
/** Nepers in a dB. */
export const NPinDB = 1 / DBinNP;

/** Minimum distance between tx and rx, radians. */
export const MIN_RXTX_DIST = 0.03 * RinD;
export const MIN_RXTX_DIST2 = 0.000001;
/** If the latitude is higher, the point is treated as a pole. */
export const MAX_NON_POLE_LAT = 89.9 * RinD;
export const MIN_NON_POLE_COSLAT = 1e-7;

export const MAX_ELEV_ANGLE = 89.99 * RinD;
export const JUST_BELOW_MAX_ELEV = 89.9 * RinD;

// Common great-circle distances, radians.
export const Rad_1000Km = 1000 / EarthR;
export const Rad_2000Km = 2000 / EarthR;
export const Rad_2000Km_01 = 2000.01 / EarthR;
export const Rad_2500Km = 2500 / EarthR;
export const Rad_4000Km = 4000 / EarthR;
export const Rad_7000Km = 7000 / EarthR;
export const Rad_10000Km = 10000 / EarthR;

/** Percentage points of the normal distribution: 50%, 45%, ... 5%. */
export const TME: readonly number[] = [
  0, 0.1257, 0.2533, 0.3853, 0.5244, 0.6745, 0.8416, 1.0364, 1.2815, 1.6449,
];

/** x ~ N(0,1)  =>  P(x > 1.28) = 10%. */
export const NORM_DECILE = 1.28;

/**
 * Elevation angles (radians) scanned by the reflectrix, 1-based as in VOACAP
 * (index 0 is unused and set to 0).
 */
export const Angles: readonly number[] = [
  0,
  0 * RinD, 0.5 * RinD, 1 * RinD, 2 * RinD, 3 * RinD, 4 * RinD,
  5 * RinD, 6 * RinD, 8 * RinD, 10 * RinD, 12 * RinD, 14 * RinD,
  16 * RinD, 18 * RinD, 20 * RinD, 22 * RinD, 24 * RinD, 26 * RinD,
  28 * RinD, 30 * RinD, 32 * RinD, 34 * RinD, 36 * RinD, 38 * RinD,
  40 * RinD, 42 * RinD, 44 * RinD, 46 * RinD, 48 * RinD, 50 * RinD,
  52 * RinD, 54 * RinD, 56 * RinD, 60 * RinD, 65 * RinD, 70 * RinD,
  75 * RinD, 80 * RinD, 85 * RinD, MAX_ELEV_ANGLE,
];
/** High(Angles) in the Pascal source. */
export const ANGLES_HIGH = 40;

// Gaussian integration weights.
export const TWDIV = 1 / 2;

export const XT: readonly number[] = [
  0.0387724175, 0.1160840707, 0.1926975807, 0.268152185,
  0.3419940908, 0.4137792043, 0.4830758017, 0.5494671251,
  0.6125538897, 0.6719566846, 0.7273182552, 0.7783056514,
  0.8246122308, 0.8659595032, 0.902098807, 0.9328128083,
  0.9579168192, 0.97725995, 0.9907262387, 0.9982377097,
];

export const WT: readonly number[] = [
  0.077505948, 0.0770398182, 0.0761103619, 0.0747231691,
  0.0728865824, 0.0706116474, 0.0679120458, 0.0648040135,
  0.0613062425, 0.0574397691, 0.053227847, 0.0486958076,
  0.0438709082, 0.038782168, 0.0334601953, 0.027937007,
  0.0222458492, 0.0164210584, 0.0104982845, 0.0045212771,
];

// Defined in SIGDIS.FOR
export const HTLOSS = 88.0;
export const XNUZ = 63.07;
export const HNU = 4.39;

/** Ionospheric layers used by the engine (Es is not modelled by DVOACAP). */
export type IonoLayer = 0 | 1 | 2;
export const LAYER_E: IonoLayer = 0;
export const LAYER_F1: IonoLayer = 1;
export const LAYER_F2: IonoLayer = 2;
export const LAYERS: readonly IonoLayer[] = [LAYER_E, LAYER_F1, LAYER_F2];
export const LAYER_NAMES: readonly string[] = ['E', 'F1', 'F2'];

/** Short model, long model, or the 7000..10000 km smoothing of both. */
export type PredictionMethod = 'short' | 'long' | 'smooth';

/** Geographic point, radians, east longitude positive. */
export interface GeoPoint {
  lat: number;
  lon: number;
}

export interface LayerInfo {
  fo: number;
  hm: number;
  ym: number;
}

export interface ControlPoint {
  // location
  loc: GeoPoint;
  eastLon: number;
  distanceRad: number;
  /** Local (mean solar) time as a fraction of a day; VOACAP never uses 0 (uses 1). */
  localTime: number;
  zenAngle: number;
  zenMax: number;
  // geophysics
  magLat: number;
  gyroFreq: number;
  magDip: number;
  gndSig: number;
  gndEps: number;
  // ionosphere
  e: LayerInfo;
  f1: LayerInfo;
  f2: LayerInfo;
  es: LayerInfo;
  esFoLo: number;
  esFoHi: number;
  absorp: number;
  f2m3: number;
  hpF2: number;
  rat: number;
}

export interface TripleValue {
  mdn: number;
  lo: number;
  hi: number;
}

export interface Distribution {
  value: TripleValue;
  error: TripleValue;
}

export interface Reflection {
  /** radians */
  elevation: number;
  /** km */
  trueHeight: number;
  /** km */
  virtHeight: number;
  /** MHz */
  vertFreq: number;
  /** AFFLX, AFAC */
  devLoss: number;
}

export interface MufInfo {
  ref: Reflection;
  hopCount: number;
  fot: number;
  hpf: number;
  muf: number;
  sigLo: number;
  sigHi: number;
}

export interface SignalInfo {
  delayMs: number;
  txGainDb: number;
  rxGainDb: number;
  mufDay: number;
  totalLossDb: number;
  power10: number;
  power90: number;
  /** dB over 1 microvolt per meter */
  fieldDbuV: number;
  powerDbw: number;
  snrDb: number;
  snr10: number;
  snr90: number;
  reliability: number;
}

export interface ModeInfo {
  ref: Reflection;
  sig: SignalInfo;
  hopDist: number;
  hopCnt: number;
  layer: IonoLayer;
  freeSpaceLoss: number;
  absorptionLoss: number;
  obscuration: number;
  deviationTerm: number;
  groundLoss: number;
}

export interface Prediction {
  method: PredictionMethod;
  modeT: IonoLayer;
  modeR: IonoLayer;
  hopCnt: number;
  /** radians */
  txElevation: number;
  /** radians */
  rxElevation: number;
  /** km */
  virtHeight: number;
  sig: SignalInfo;
  noiseDbw: number;
  /** Power gain required for the specified reliability, dB. */
  requiredPower: number;
  /** 0..1, PROBMP[] */
  multiPathProb: number;
  /** 0..1 */
  serviceProb: number;
  /** SNR percentile at the required reliability. */
  snrXX: number;
  /** false when no propagation mode at all was found (the record is then zero-filled as in DVOACAP). */
  hasModes: boolean;
}

export interface VoaParams {
  ssn: number;
  month: number;
  txLoc: GeoPoint;
  /** Watts. */
  txPower: number;
  /** radians */
  minAngle: number;
  /** VOACAP convention: positive number, e.g. 145 means -145 dBW/Hz at 3 MHz. */
  manMadeNoiseAt3MHz: number;
  longPath: boolean;
  /** dB in 1 Hz bandwidth. */
  requiredSnr: number;
  requiredReliability: number;
  multipathPowerTolerance: number;
  maxTolerableDelay: number;
}

export function defaultVoaParams(): VoaParams {
  return {
    ssn: 100,
    month: 1,
    txLoc: { lat: 0, lon: 0 },
    txPower: 1500,
    minAngle: 3 * RinD,
    manMadeNoiseAt3MHz: 145,
    longPath: false,
    requiredSnr: 73,
    requiredReliability: 0.9,
    multipathPowerTolerance: 3,
    maxTolerableDelay: 0.1,
  };
}

// ----------------------------------------------------------------------------
//                         record constructors / copies
// Pascal records have value semantics; these helpers make the copies explicit.
// ----------------------------------------------------------------------------

export function newLayerInfo(): LayerInfo {
  return { fo: 0, hm: 0, ym: 0 };
}

export function copyLayerInfo(src: LayerInfo): LayerInfo {
  return { fo: src.fo, hm: src.hm, ym: src.ym };
}

export function newControlPoint(loc: GeoPoint): ControlPoint {
  return {
    loc,
    eastLon: 0,
    distanceRad: 0,
    localTime: 0,
    zenAngle: 0,
    zenMax: 0,
    magLat: 0,
    gyroFreq: 0,
    magDip: 0,
    gndSig: 0,
    gndEps: 0,
    e: newLayerInfo(),
    f1: newLayerInfo(),
    f2: newLayerInfo(),
    es: newLayerInfo(),
    esFoLo: 0,
    esFoHi: 0,
    absorp: 0,
    f2m3: 0,
    hpF2: 0,
    rat: 0,
  };
}

export function newTriple(): TripleValue {
  return { mdn: 0, lo: 0, hi: 0 };
}

export function newDistribution(): Distribution {
  return { value: newTriple(), error: newTriple() };
}

export function copyDistribution(d: Distribution): Distribution {
  return {
    value: { mdn: d.value.mdn, lo: d.value.lo, hi: d.value.hi },
    error: { mdn: d.error.mdn, lo: d.error.lo, hi: d.error.hi },
  };
}

export function newReflection(): Reflection {
  return { elevation: 0, trueHeight: 0, virtHeight: 0, vertFreq: 0, devLoss: 0 };
}

export function copyReflection(r: Reflection): Reflection {
  return {
    elevation: r.elevation,
    trueHeight: r.trueHeight,
    virtHeight: r.virtHeight,
    vertFreq: r.vertFreq,
    devLoss: r.devLoss,
  };
}

export function newMufInfo(): MufInfo {
  return { ref: newReflection(), hopCount: 0, fot: 0, hpf: 0, muf: 0, sigLo: 0, sigHi: 0 };
}

export function copyMufInfo(m: MufInfo): MufInfo {
  return {
    ref: copyReflection(m.ref),
    hopCount: m.hopCount,
    fot: m.fot,
    hpf: m.hpf,
    muf: m.muf,
    sigLo: m.sigLo,
    sigHi: m.sigHi,
  };
}

export function newSignalInfo(): SignalInfo {
  return {
    delayMs: 0,
    txGainDb: 0,
    rxGainDb: 0,
    mufDay: 0,
    totalLossDb: 0,
    power10: 0,
    power90: 0,
    fieldDbuV: 0,
    powerDbw: 0,
    snrDb: 0,
    snr10: 0,
    snr90: 0,
    reliability: 0,
  };
}

export function copySignalInfo(s: SignalInfo): SignalInfo {
  return { ...s };
}

export function newModeInfo(): ModeInfo {
  return {
    ref: newReflection(),
    sig: newSignalInfo(),
    hopDist: 0,
    hopCnt: 0,
    layer: LAYER_E,
    freeSpaceLoss: 0,
    absorptionLoss: 0,
    obscuration: 0,
    deviationTerm: 0,
    groundLoss: 0,
  };
}

export function copyModeInfo(m: ModeInfo): ModeInfo {
  return {
    ref: copyReflection(m.ref),
    sig: copySignalInfo(m.sig),
    hopDist: m.hopDist,
    hopCnt: m.hopCnt,
    layer: m.layer,
    freeSpaceLoss: m.freeSpaceLoss,
    absorptionLoss: m.absorptionLoss,
    obscuration: m.obscuration,
    deviationTerm: m.deviationTerm,
    groundLoss: m.groundLoss,
  };
}

/** Copy all fields of `src` into the existing object `dst` (Pascal record assignment into an array slot). */
export function assignModeInfo(dst: ModeInfo, src: ModeInfo): void {
  dst.ref = copyReflection(src.ref);
  dst.sig = copySignalInfo(src.sig);
  dst.hopDist = src.hopDist;
  dst.hopCnt = src.hopCnt;
  dst.layer = src.layer;
  dst.freeSpaceLoss = src.freeSpaceLoss;
  dst.absorptionLoss = src.absorptionLoss;
  dst.obscuration = src.obscuration;
  dst.deviationTerm = src.deviationTerm;
  dst.groundLoss = src.groundLoss;
}

export function newPrediction(): Prediction {
  return {
    method: 'short',
    modeT: LAYER_E,
    modeR: LAYER_E,
    hopCnt: 0,
    txElevation: 0,
    rxElevation: 0,
    virtHeight: 0,
    sig: newSignalInfo(),
    noiseDbw: 0,
    requiredPower: 0,
    multiPathProb: 0,
    serviceProb: 0,
    snrXX: 0,
    hasModes: false,
  };
}

export function copyPrediction(p: Prediction): Prediction {
  return { ...p, sig: copySignalInfo(p.sig) };
}

// ----------------------------------------------------------------------------
//                               math helpers
// ----------------------------------------------------------------------------

/** VoaTypes.Sign: returns 1 for X >= 0 (including 0), otherwise -1. */
export function voaSign(x: number): number {
  return x >= 0 ? 1 : -1;
}

/** Delphi Math.Sign semantics: -1, 0 or 1. Used where the Pascal unit resolves `Sign` to Math.Sign. */
export function mathSign(x: number): number {
  return x > 0 ? 1 : x < 0 ? -1 : 0;
}

export function toDb(x: number): number {
  return 10 * Math.log10(x);
}

export function fromDb(x: number): number {
  return x > 375 ? 3e37 : Math.pow(10, 0.1 * x);
}

export function sqr(x: number): number {
  return x * x;
}

/** Delphi Round(): banker's rounding (round half to even). */
export function roundHalfEven(x: number): number {
  const r = Math.round(x);
  // Math.round rounds .5 up; correct exact halves to the even neighbour
  if (Math.abs(x % 1) === 0.5) {
    return 2 * Math.round(x / 2);
  }
  return r;
}

/** Delphi Frac() */
export function frac(x: number): number {
  return x - Math.trunc(x);
}

/** Approximation of the cumulative normal distribution used by VOACAP. */
export function cumulativeNormal(x: number): number {
  const C1 = 0.196854;
  const C2 = 0.115194;
  const C3 = 0.000344;
  const C4 = 0.019527;
  const y = Math.min(5, Math.abs(x));
  let r = 1 + y * (C1 + y * (C2 + y * (C3 + y * C4)));
  r = r * r * r * r;
  r = 0.5 * (1 / r);
  if (x > 0) r = 1 - r;
  return r;
}

export function getLayerName(layer: IonoLayer): string {
  return LAYER_NAMES[layer] ?? '?';
}

/** Mode label as printed by VOACAP: "2F2" below 7000 km, "F2F2" (tx/rx layers) above. */
export function getModeName(p: Prediction, distRad: number): string {
  if (distRad < Rad_7000Km) return String(p.hopCnt) + getLayerName(p.modeT);
  return getLayerName(p.modeT) + getLayerName(p.modeR);
}

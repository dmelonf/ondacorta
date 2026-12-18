// -----------------------------------------------------------------------------
// TypeScript port of DVOACAP (unit VoaCapEng.pas).
//
// DVOACAP - an HF propagation prediction engine based on the VOACAP algorithms.
// Copyright (C) 2013-2025 Alex Shovkoplyas, VE3NEA.
// Distributed under the MIT License (https://github.com/VE3NEA/DVOACAP).
// Translated to TypeScript for the Onda Corta project; numerical behaviour is
// kept identical to the original except where marked "Deviation from DVOACAP".
// See THIRD_PARTY_NOTICES.md for the license.
// -----------------------------------------------------------------------------

import {
  Angles,
  ANGLES_HIGH,
  EarthR,
  HNU,
  HTLOSS,
  XNUZ,
  LAYER_E,
  LAYER_F2,
  NORM_DECILE,
  Rad_1000Km,
  Rad_10000Km,
  Rad_2000Km,
  Rad_2000Km_01,
  Rad_2500Km,
  Rad_4000Km,
  Rad_7000Km,
  RinD,
  TME,
  TWO_PI,
  VofL,
  copyDistribution,
  copyLayerInfo,
  copyModeInfo,
  copyPrediction,
  copyReflection,
  copySignalInfo,
  cumulativeNormal,
  defaultVoaParams,
  fromDb,
  newControlPoint,
  newDistribution,
  newModeInfo,
  newPrediction,
  roundHalfEven,
  sqr,
  toDb,
  type ControlPoint,
  type Distribution,
  type GeoPoint,
  type IonoLayer,
  type ModeInfo,
  type Prediction,
  type SignalInfo,
  type TripleValue,
  type VoaParams,
} from './types';
import { PathGeometry, calcElevationAngle, cosOfIncidence, hopDistance, hopLength3D } from './pathgeom';
import { GeoMagneticField } from './magfld';
import { computeLocalTime, computeZenithAngle } from './sun';
import { FM_LANDMASS, FourierMaps } from './frmaps';
import { computeIonoParams } from './layrparm';
import { IonoProfile, interpolateTable } from './ionoprof';
import { CircuitMuf, calcMufProb, selectProfile } from './mufcalc';
import { Reflectrix } from './reflx';
import { NoiseModel } from './noise';
import { isotropicAntenna, type AntennaGainFn } from './antenna';
import type { IonoMonthData } from './ionodata';

// long path model constants
const GMIN = 3;
const DELOPT = 3 * RinD;
const YMIN = 0.1;

/** Noise components at the receiver for one frequency, dBW in 1 Hz. */
export interface NoiseBreakdown {
  atmosphericDbw: number;
  galacticDbw: number;
  manMadeDbw: number;
  combinedDbw: number;
  /** Upper/lower decile deviations of the combined noise, dB. */
  combinedUpperDecileDb: number;
  combinedLowerDecileDb: number;
}

type Side = 'tx' | 'rx';

/**
 * The VOACAP prediction engine (method 30: short-path model below 7000 km,
 * long-path model above 10000 km, smoothed in between).
 *
 * Usage mirrors TVoacapEngine: set `pm`, `rxLoc`, `utcTime`, `freqs`, the month
 * data and optionally antenna gain functions, then call predict(). Results are
 * left in `results` (one per frequency).
 */
export class VoacapEngine {
  private readonly mag = new GeoMagneticField();
  private readonly map = new FourierMaps();
  private readonly noise: NoiseModel;
  private refl: Reflectrix | null = null;

  readonly path = new PathGeometry();
  readonly mufCalc: CircuitMuf;

  // computed in SIGDIS and used in performance calcs
  private absorptionIndex = 0;
  private adjDELoss = 0;
  private adjCCIR252A = 0;
  private adjCCIR252B = 0;
  private adjSignal10 = 0;
  private adjSignal90 = 0;
  private adjAuroral = 0;

  // temp data
  private freq = 0;
  private currProf: IonoProfile | null = null;
  ctrlPts: ControlPoint[] = [];
  profiles: IonoProfile[] = [];
  private modes: ModeInfo[] = [];
  private avgLoss: Distribution = newDistribution();
  private bestMode: ModeInfo | null = null;

  // antennas (azimuths are set from the path geometry in predict())
  txGain: AntennaGainFn = isotropicAntenna;
  rxGain: AntennaGainFn = isotropicAntenna;
  private txAzimuth = 0;
  private rxAzimuth = 0;
  private txPowerDbw = 0;

  // input parameters
  pm: VoaParams = defaultVoaParams();
  monthData: IonoMonthData | null = null;

  // input arguments
  rxLoc: GeoPoint = { lat: 0, lon: 0 };
  /** UTC time as a fraction of a day (1/24 = 01 UT; 1.0 = 24 UT). */
  utcTime = 1;
  freqs: number[] = [];

  // results
  results: Prediction[] = [];
  noiseByFreq: NoiseBreakdown[] = [];

  constructor() {
    this.noise = new NoiseModel(this.map);
    this.mufCalc = new CircuitMuf(this.path, this.map);
    this.mufCalc.minAngle = this.pm.minAngle;
  }

  predict(): void {
    const data = this.monthData;
    if (!data) throw new Error('VoacapEngine: monthData not set');
    if (data.month !== this.pm.month) {
      throw new Error(`VoacapEngine: month data is for month ${data.month}, prediction requested for ${this.pm.month}`);
    }
    if (this.freqs.length === 0) throw new Error('VoacapEngine: no frequencies');

    this.txPowerDbw = toDb(this.pm.txPower);
    this.mufCalc.minAngle = this.pm.minAngle;
    this.results = new Array<Prediction>(this.freqs.length);
    this.noiseByFreq = new Array<NoiseBreakdown>(this.freqs.length);

    // compute maps for the given month, ssn and utc
    this.map.setMonthSsnUtc(data, this.pm.ssn, this.utcTime);

    // path geometry
    this.path.longPath = this.pm.longPath;
    this.path.setTxRx(this.pm.txLoc, this.rxLoc);
    // accept adjustments made in path
    this.rxLoc = { lat: this.path.rx.lat, lon: this.path.rx.lon };
    this.pm.txLoc = { lat: this.path.tx.lat, lon: this.path.tx.lon };
    // rotate antennae
    this.txAzimuth = this.path.azimTR;
    this.rxAzimuth = this.path.azimRT;

    // control points
    this.computeControlPoints();
    // geophysical parameters
    for (const cp of this.ctrlPts) this.computeGeoParams(cp);
    // ionospheric parameters
    for (const cp of this.ctrlPts) computeIonoParams(cp, this.map);

    // prepare noise tables
    this.noise.manMadeNoiseAt3MHz = this.pm.manMadeNoiseAt3MHz;
    this.noise.computeNoiseAt1Mhz(this.rxLoc, computeLocalTime(this.utcTime, this.rxLoc.lon));

    // oblique profiles of the ionosphere
    this.createIonoProfiles();

    // circuit muf
    this.mufCalc.computeCircuitMuf(this.profiles);
    // if zero in the last element, replace with MUF
    if (this.freqs[this.freqs.length - 1] === 0) this.freqs[this.freqs.length - 1] = this.mufCalc.muf;

    // selected profile for short model
    const currProf = selectProfile(this.profiles);
    this.currProf = currProf;

    // compute profile for short model
    const angleCount = this.getAngleCount();
    currProf.computeIonogram();
    currProf.computeObliqueFreqs(angleCount);
    currProf.computeDeviativeLoss(this.mufCalc.mufInfo);

    this.adjustSignalDistributionTables(currProf);

    // compute profiles for long model
    if (this.path.dist >= Rad_7000Km) {
      for (const p of [this.profiles[0], this.profiles[this.profiles.length - 1]]) {
        p.computeIonogram();
        p.computeObliqueFreqs(angleCount);
        p.computeDeviativeLoss(this.mufCalc.mufInfo);
      }
    }

    // compute prediction for each frequency
    const lastProf = this.profiles[this.profiles.length - 1];
    for (let f = 0; f < this.freqs.length; f++) {
      this.freq = this.freqs[f];
      this.noise.computeDistribution(this.freq, lastProf.f2.fo);
      this.noiseByFreq[f] = {
        atmosphericDbw: this.noise.atmosphericNoise.value.mdn,
        galacticDbw: this.noise.galacticNoise.value.mdn,
        manMadeDbw: this.noise.manMadeNoise.value.mdn,
        combinedDbw: this.noise.combinedNoise.value.mdn,
        combinedUpperDecileDb: this.noise.combinedNoise.value.hi,
        combinedLowerDecileDb: this.noise.combinedNoise.value.lo,
      };

      this.refl = new Reflectrix(this.pm.minAngle, this.freq, currProf);
      let res = this.evaluateShortModel();
      if (this.path.dist >= Rad_7000Km) res = this.combineShortAndLong(res, this.evaluateLongModel());
      this.results[f] = res;
    }
    this.refl = null;
  }

  private computeControlPoints(): void {
    const p = this.path;
    const at = (d: number): ControlPoint => {
      const cp = newControlPoint(p.getPointAtDist(d));
      cp.distanceRad = d;
      return cp;
    };
    if (p.dist <= Rad_2000Km_01) {
      this.ctrlPts = [at(0.5 * p.dist)];
    } else if (p.dist <= Rad_4000Km) {
      this.ctrlPts = [at(Rad_1000Km), at(0.5 * p.dist), at(p.dist - Rad_1000Km)];
    } else {
      this.ctrlPts = [
        at(Rad_1000Km),
        at(Rad_2000Km),
        at(0.5 * p.dist),
        at(p.dist - Rad_2000Km),
        at(p.dist - Rad_1000Km),
      ];
    }
  }

  private computeGeoParams(pnt: ControlPoint): void {
    // EastLon (0..2Pi)
    pnt.eastLon = pnt.loc.lon >= 0 ? pnt.loc.lon : TWO_PI + pnt.loc.lon;

    // magnetic latitude, dip, and gyrofreq
    this.mag.compute(pnt);

    // ground constants
    if (this.map.computeFixedMap(FM_LANDMASS, pnt.loc.lat, pnt.eastLon) >= 0) {
      pnt.gndSig = 0.001; // land
      pnt.gndEps = 4;
    } else {
      pnt.gndSig = 5; // sea
      pnt.gndEps = 80;
    }

    // zenith angle of the Sun
    pnt.zenAngle = computeZenithAngle(pnt.loc, this.utcTime, this.pm.month);

    // local time
    pnt.localTime = computeLocalTime(this.utcTime, pnt.loc.lon);
  }

  private createIonoProfiles(): void {
    const cps = this.ctrlPts;
    const n = 1 + (cps.length >> 1);
    const profiles: IonoProfile[] = [];
    for (let i = 0; i < n; i++) profiles.push(new IonoProfile());

    // PLACES THE PARAMETERS INTO PROPER SLOTS
    const set = (p: IonoProfile, eIdx: number, f2Idx: number, latIdx: number, magIdx: number, ltEIdx: number, ltF2Idx: number): void => {
      p.e = copyLayerInfo(cps[eIdx].e);
      p.f1 = copyLayerInfo(cps[eIdx].f1);
      p.f2 = copyLayerInfo(cps[f2Idx].f2);
      p.lat = cps[latIdx].loc.lat;
      p.magLat = cps[magIdx].magLat;
      p.localTimeE = cps[ltEIdx].localTime;
      p.localTimeF2 = cps[ltF2Idx].localTime;
      p.gyroFreq = cps[magIdx].gyroFreq;
    };

    switch (n) {
      case 1:
        set(profiles[0], 0, 0, 0, 0, 0, 0);
        break;
      case 2:
        set(profiles[0], 0, 1, 1, 0, 0, 1);
        set(profiles[1], 2, 1, 1, 2, 2, 1);
        break;
      case 3:
        set(profiles[0], 0, 1, 1, 0, 0, 1);
        set(profiles[1], 2, 2, 2, 2, 2, 2);
        set(profiles[2], 4, 3, 3, 4, 4, 3);
        break;
    }

    // CHECKS THE CONSISTENCY OF THE IONOSPHERIC PARAMETERS
    for (const p of profiles) {
      if (p.f1.fo > 0) {
        if (p.f1.fo <= p.e.fo + 0.2) p.f1.fo = 0;
        else if (p.f2.fo <= p.f1.fo + 0.2) p.f1.fo = 0;
        else p.f1.hm = Math.min(p.f1.hm, p.f2.hm);
      }
      p.f2.ym = Math.min(p.f2.ym, p.f2.hm - p.e.hm - 2);
    }
    this.profiles = profiles;
  }

  private storeFoundModes(modes: readonly ModeInfo[]): void {
    for (const m of modes) this.modes.push(copyModeInfo(m));
  }

  private getAngleCount(): number {
    const NANGX = [40, 34, 29, 24, 19, 14, 12, 9];
    let result = Math.trunc(this.path.dist / Rad_2000Km);
    result = Math.min(7, result);
    result = NANGX[result];

    if (this.pm.minAngle > 0 && Angles[result] < this.pm.minAngle + 10 * RinD) {
      for (let i = 1; i <= ANGLES_HIGH; i++) {
        if (Angles[i] >= this.pm.minAngle + 8.5 * RinD) {
          result = i;
          break;
        }
      }
    }
    return result;
  }

  /** SIGDIS/SYSSY */
  private adjustSignalDistributionTables(aProf: IonoProfile): void {
    // average over all profiles
    let absIdx = 0;
    let avgFoE = 0;
    let avgMagLat = 0;
    const avg = newDistribution();
    for (const p of this.profiles) {
      avgFoE += p.e.fo;
      avgMagLat += Math.abs(p.magLat);
      p.absorptionIndex = Math.max(0.1, -0.04 + Math.exp(-2.937 + 0.8445 * p.e.fo));
      absIdx += p.absorptionIndex;
      p.excessiveSystemLoss = this.map.computeExcessiveSystemLoss(p.magLat, p.localTimeE, this.path.dist > Rad_2500Km);
      const esl = p.excessiveSystemLoss;
      avg.value.mdn += esl.value.mdn;
      avg.value.lo += esl.value.lo;
      avg.value.hi += esl.value.hi;
      avg.error.mdn += esl.error.mdn;
      // Note: DVOACAP adds Error.Lo to the running Error.Hi here (kept for fidelity)
      avg.error.lo = avg.error.hi + esl.error.lo;
      avg.error.hi += esl.error.hi;
    }
    const n = this.profiles.length;
    avgFoE /= n;
    avgMagLat /= n;
    this.absorptionIndex = absIdx / n;
    avg.value.mdn /= n;
    avg.value.lo /= n;
    avg.value.hi /= n;
    avg.error.mdn /= n;
    avg.error.lo /= n;
    avg.error.hi /= n;
    this.avgLoss = avg;

    // D - E REGION LOSS ADJUSTMENT FACTOR
    this.adjDELoss = interpolateTable(90, aProf.igramTrueHeight, aProf.igramVertFreq) / aProf.e.fo;

    // ADJUSTMENT TO CCIR 252 (HAYDON, LUCAS) LOSS EQUATION FOR E MODES
    if (avgFoE > 2) {
      this.adjCCIR252A = 1.359;
      this.adjCCIR252B = 8.617;
    } else if (avgFoE > 0.5) {
      this.adjCCIR252A = (1.359 * (avgFoE - 0.5)) / 1.5;
      this.adjCCIR252B = (8.617 * (avgFoE - 0.5)) / 1.5;
    } else {
      this.adjCCIR252A = 0;
      this.adjCCIR252B = 0;
    }

    // USE FOT, F2 LAYER
    const m2 = this.mufCalc.mufInfo[LAYER_F2];
    let ftab: number;
    if (avgMagLat <= 40 * RinD) ftab = m2.fot;
    else if (avgMagLat <= 50 * RinD) ftab = m2.fot - ((avgMagLat - 40 * RinD) * (m2.fot - 10)) / (10 * RinD);
    else ftab = 10; // 10 MHZ (NEAR POLES)

    // ES CONTRIBUTION TO TABLE (OBSCURATION LOSS): Es is not modelled
    const ESLSM = 0;

    // F2 OVER-THE-MUF CONTRIBUTION
    let pf2 = Math.max(0.1, calcMufProb(ftab, m2.muf, m2.muf, m2.sigLo, m2.sigHi));
    const F2LSM = -toDb(pf2);

    // RESIDUAL (AURORAL) LOSS ADJUSTMENT TO MEDIAN SIGNAL LEVEL
    this.adjAuroral = Math.max(0, avg.value.mdn - ESLSM - F2LSM);

    // UPPER DECILE SIGNAL LEVEL ADJUSTMENT TO MEDIAN
    let PES = 0;
    pf2 = Math.max(0.1, calcMufProb(ftab, m2.hpf, m2.hpf, m2.sigLo, m2.sigHi));
    this.adjSignal90 = Math.max(0.5, NORM_DECILE * avg.value.lo - toDb(1 - PES) - ESLSM - toDb(pf2) - F2LSM);

    // LOWER DECILE
    PES = 0;
    pf2 = Math.max(0.1, calcMufProb(ftab, m2.fot, m2.fot, m2.sigLo, m2.sigHi));
    this.adjSignal10 = Math.max(1, NORM_DECILE * avg.value.hi + toDb(1 - PES) + ESLSM + toDb(pf2) + F2LSM);
  }

  private computeGroundReflectionLoss(idx: number, elev: number, freq: number): number {
    if (elev < 1e-8) return 6;

    // THE EQUATIONS FOR THE FRESNEL REFLECTION COEFFICIENTS ARE IN
    // VOLUME I OF THE OT REPORT ON THIS ANALYSIS PROGRAM
    const cp = this.ctrlPts[idx];
    const X = (18000 * cp.gndSig) / freq;
    const T = Math.cos(elev);
    const Q = Math.sin(elev);
    const R = sqr(Q);
    const S = sqr(R);
    const ERT = cp.gndEps - sqr(T);
    const rho = Math.sqrt(sqr(ERT) + sqr(X));
    const a = -Math.atan(X / ERT);
    const U = sqr(cp.gndEps) + sqr(X);
    const V = Math.sqrt(U);
    const asxv = Math.asin(X / V);

    const CV =
      Math.sqrt(sqr(rho) + sqr(U) * S - 2 * rho * U * R * Math.cos(a + 2 * asxv)) /
      (rho + U * R + 2 * Math.sqrt(rho) * V * Q * Math.cos(0.5 * a + asxv));

    const CH =
      Math.sqrt(sqr(rho) + S - 2 * rho * R * Math.cos(a)) / (rho + R + 2 * Math.sqrt(rho) * Q * Math.cos(0.5 * a));

    return Math.abs(4.3429 * Math.log(0.5 * (sqr(CH) + sqr(CV))));
  }

  /** REGMOD */
  private computeSignal(mode: ModeInfo): void {
    const prof = this.currProf as IonoProfile;
    const freq = this.freq;
    const M = this.mufCalc.mufInfo[mode.layer];

    // this is for SP model. For LP, Prof[].AbsorptionIndex is used instead
    const AC = 677.2 * this.absorptionIndex;
    const BC = Math.pow(freq + prof.gyroFreq, 1.98);
    const hopCnt = Math.trunc(this.path.dist / mode.hopDist + 0.01);
    const hopCnt2 = Math.min(2, hopCnt);
    const pathLen = hopCnt * hopLength3D(mode.ref.elevation, mode.hopDist, mode.ref.virtHeight);

    // TIME DELAY
    mode.sig.delayMs = pathLen / VofL;

    // FREE SPACE LOSS RELATIVE TO AN ISOTROPIC RADIATOR
    mode.freeSpaceLoss = 32.45 + 2 * toDb(pathLen * freq);

    // ABSORPTION LOSS BUT REMOVE E LAYER BENDING EFFECT
    let nSqr: number;
    let hEff: number;
    let adx: number;
    if (mode.ref.vertFreq <= prof.e.fo) {
      // D-E MODE
      if (mode.ref.trueHeight >= HTLOSS) nSqr = 10.2;
      else nSqr = XNUZ * Math.exp((-2 * (1 + (3 * (mode.ref.trueHeight - 70)) / 18)) / HNU);
      hEff = Math.min(100, mode.ref.trueHeight);
      adx = this.adjCCIR252A + this.adjCCIR252B * Math.log(Math.max(mode.ref.vertFreq / prof.e.fo, this.adjDELoss));
    } else {
      // F LAYER MODES
      nSqr = 10.2;
      hEff = 100;
      adx = 0;
    }
    mode.absorptionLoss = AC / (BC + nSqr) / cosOfIncidence(mode.ref.elevation, hEff);

    // ground loss
    let gl = 0;
    for (let p = 0; p < this.ctrlPts.length; p++) gl += this.computeGroundReflectionLoss(p, mode.ref.elevation, freq);
    mode.groundLoss = gl / this.ctrlPts.length;

    // DEVIATION TERM FOR HIGH ANGLE RAYS, PLUS E LAYER BENDING EFFECT
    mode.deviationTerm =
      ((mode.ref.devLoss / (BC + nSqr)) * (Math.pow(mode.ref.vertFreq + prof.gyroFreq, 1.98) + nSqr)) /
        cosOfIncidence(mode.ref.elevation, mode.ref.virtHeight) +
      adx;

    // Es obscuration is not modelled
    mode.obscuration = 0;
    const obscur10 = 0;
    const obscur90 = 0;

    // ANTENNA GAINS
    mode.sig.txGainDb = this.txGain(this.txAzimuth, mode.ref.elevation, freq);
    mode.sig.rxGainDb = this.rxGain(this.rxAzimuth, mode.ref.elevation, freq);

    // TRANSMISSION LOSS
    mode.sig.totalLossDb =
      mode.freeSpaceLoss +
      hopCnt * (mode.absorptionLoss + mode.deviationTerm) +
      mode.groundLoss * (hopCnt - 1) +
      hopCnt2 * mode.obscuration +
      this.adjAuroral -
      mode.sig.rxGainDb -
      mode.sig.txGainDb;

    // MUF FOR THIS HOP DISTANCE
    const modeMufElev = calcElevationAngle(mode.hopDist, M.ref.virtHeight);
    const modeMuf = M.ref.vertFreq / cosOfIncidence(modeMufElev, M.ref.trueHeight);

    // THIS IS MUFDAY
    mode.sig.mufDay = calcMufProb(freq, modeMuf, M.muf, M.sigLo, M.sigHi);

    // ADD MORE LOSS WHEN MUFDAY GETS VERY LOW
    if (mode.sig.mufDay < 1e-4) {
      mode.sig.totalLossDb = mode.sig.totalLossDb - Math.max(-24, 8 * Math.log10(mode.sig.mufDay) + 32);
    }

    // some more losses
    const sec = 1 / cosOfIncidence(mode.ref.elevation, mode.ref.trueHeight);
    const xmuf = M.ref.vertFreq * sec;
    let xls = calcMufProb(freq, xmuf, M.muf, M.sigLo, M.sigHi);
    xls = -toDb(Math.max(1e-6, xls)) * sec;
    mode.sig.totalLossDb = mode.sig.totalLossDb + hopCnt * xls;

    const cpr = M.ref.vertFreq / M.muf;
    let xlsLo = calcMufProb(freq, M.fot * sec * cpr, M.fot, M.sigLo, M.sigHi);
    xlsLo = -toDb(Math.max(1e-6, xlsLo)) * sec;

    let xlsHi = calcMufProb(freq, M.hpf * sec * cpr, M.hpf, M.sigLo, M.sigHi);
    xlsHi = -toDb(Math.max(1e-6, xlsHi)) * sec;

    // DECILES OF SIGNAL LEVEL
    mode.sig.power10 = Math.min(25, this.adjSignal10 + hopCnt2 * (obscur10 - mode.obscuration) + hopCnt * (xlsLo - xls));
    mode.sig.power90 = Math.min(25, this.adjSignal90 + hopCnt2 * (mode.obscuration - obscur90) + hopCnt * (xls - xlsHi));

    // FIELD STRENGTH
    mode.sig.fieldDbuV = 107.2 + this.txPowerDbw + 2 * toDb(freq) - mode.sig.totalLossDb - mode.sig.rxGainDb;
    // SIGNAL
    mode.sig.powerDbw = this.txPowerDbw - mode.sig.totalLossDb;
    // SIGNAL TO NOISE
    mode.sig.snrDb = mode.sig.powerDbw - this.noise.combined;
  }

  private evaluateShortModel(): Prediction {
    const refl = this.refl as Reflectrix;
    const prof = this.currProf as IonoProfile;
    const mi = this.mufCalc.mufInfo;
    const dist = this.path.dist;
    this.modes = [];

    // min hop count
    let minHops = Math.min(mi[LAYER_E].hopCount, mi[LAYER_F2].hopCount);
    if (prof.f1.fo > 0) minHops = Math.min(minHops, mi[1].hopCount);

    // decide which hop counts will be used
    let hopsB: number;
    let hopsE: number;
    if (refl.maxDistance <= 0) {
      // ONLY ONE OVER THE MUF MODE
      hopsB = minHops;
      hopsE = minHops;
    } else {
      // UP TO THREE HOPS
      hopsB = Math.trunc(dist / refl.maxDistance) + 1;
      hopsB = Math.max(minHops, hopsB);
      let maxHops = Math.trunc(dist / refl.skipDistance);
      maxHops = Math.max(hopsB, maxHops);
      hopsE = Math.min(maxHops, hopsB + 2);
      if (hopsB > minHops) hopsB = Math.max(minHops, hopsE - 2);
    }

    // find all rays for all hop counts
    for (let hopCnt = hopsB; hopCnt <= hopsE; hopCnt++) {
      refl.findModes(dist / hopCnt, hopCnt);
      refl.addOverTheMufAndVertModes(dist / hopCnt, hopCnt, this.mufCalc);
      this.storeFoundModes(refl.modes);
    }

    // signal strength, snr, etc.
    for (const m of this.modes) this.computeSignal(m);

    // select best ray, compute its params and total power
    const result = this.analyzeReliability();
    // probability of required snr
    result.serviceProb = this.calcServiceProb();
    // multipath
    result.multiPathProb = this.calcMultiPathProb();

    // short model, path is symmetric
    result.method = 'short';
    result.modeR = result.modeT;
    result.rxElevation = result.txElevation;
    return result;
  }

  private evaluateLongModel(): Prediction {
    const first = this.profiles[0];
    const last = this.profiles[this.profiles.length - 1];
    // reuse existing reflectrices if possible
    const txRefl = first === this.currProf && this.refl ? this.refl : new Reflectrix(this.pm.minAngle, this.freq, first);
    const rxRefl = last === this.currProf && this.refl ? this.refl : new Reflectrix(this.pm.minAngle, this.freq, last);
    return this.doEvaluateLongModel(txRefl, rxRefl);
  }

  private combineShortAndLong(aShort: Prediction, aLong: Prediction): Prediction {
    if (this.path.dist < Rad_7000Km) return aShort;
    // Deviation from DVOACAP: beyond 10,000 km VOACAP 16.1207 uses the long model alone
    // (luffy.for, "gcdkm.gt.10000."). DVOACAP kept the short model there whenever its
    // lower-decile power was higher.
    if (this.path.dist > Rad_10000Km) return aLong;

    // lower deciles of predicted power
    const shortPwr10 = aShort.sig.powerDbw - Math.abs(aShort.sig.power10);
    const longPwr10 = aLong.sig.powerDbw - Math.abs(aLong.sig.power10);
    if (shortPwr10 > longPwr10) return aShort;

    // LONG PATH/SHORT PATH SMOOTHING FROM VOA MEMO 15 JAN 1991
    const result = copyPrediction(aLong);
    result.method = 'smooth';

    const r = (this.path.dist - Rad_7000Km) / (Rad_10000Km - Rad_7000Km);
    const pwr = shortPwr10 + toDb(r * (fromDb(longPwr10 - shortPwr10) - 1) + 1);

    result.sig.powerDbw = pwr + aLong.sig.power10; // {?} why along (DVOACAP comment)
    result.sig.totalLossDb = this.txPowerDbw - result.sig.powerDbw;
    result.sig.snrDb = result.sig.powerDbw - this.noise.combined;
    result.sig.fieldDbuV =
      107.2 + this.txPowerDbw + 2 * toDb(this.freq) - result.sig.totalLossDb - result.sig.rxGainDb;

    // uses Sig.Snr_dB, Power10, Power90
    this.calcReliability(result.sig, true);

    // uses Sig.Snr_dB, Sig.Snr10, Sig.Snr90
    result.requiredPower = this.calcRequiredPower(result.sig);
    result.snrXX = this.pm.requiredSnr - result.requiredPower;

    // uses Modes[m].Ref.VirtHeight, Sig.Power10, Sig.Power90, Sig.Snr_dB
    if (this.modes.length === 0) this.modes.push(newModeInfo());
    this.modes.length = 1;
    this.modes[0].ref.virtHeight = result.virtHeight;
    this.modes[0].sig = copySignalInfo(result.sig);
    result.serviceProb = this.calcServiceProb();
    return result;
  }

  /** Compute sig.snr10, sig.snr90 and sig.reliability. */
  private calcReliability(sig: SignalInfo, clamp = false): void {
    const nz = this.noise.combinedNoise.value;
    // LOWER DISTRIBUTION VARIABLE FOR THE SNR; VALUES OF SNR
    // AT THIS END OF THE SNR DISTRIBUTION REFLECT HIGH NOISE & LOW SIGNAL.
    sig.snr10 = Math.sqrt(sqr(nz.hi) + sqr(sig.power10));
    sig.snr90 = Math.sqrt(sqr(nz.lo) + sqr(sig.power90));

    if (clamp) {
      sig.snr10 = Math.max(0.2, sig.snr10);
      sig.snr90 = Math.min(30, sig.snr90);
    }

    let z = this.pm.requiredSnr - sig.snrDb;
    if (z <= 0) z = z / (sig.snr10 / NORM_DECILE);
    else z = z / (sig.snr90 / NORM_DECILE);
    sig.reliability = 1 - cumulativeNormal(z);
  }

  private findBestMode(): ModeInfo {
    const modes = this.modes;
    let result = modes[0];
    for (let m = 1; m < modes.length; m++) {
      const md = modes[m];
      // MAKE SELECTION BASED ON RELIABILITY FIRST BUT IF CLOSE SELECT ON
      // LOWER NUMBER OF HOPS (IF THE NUMBER OF HOPS ARE EQUAL SELECT BY MEDIAN SNR)
      if (md.sig.reliability > result.sig.reliability + 0.05) result = md;
      else if (md.sig.reliability < result.sig.reliability - 0.05) continue;
      else if (md.hopCnt < result.hopCnt) result = md;
      else if (md.hopCnt > result.hopCnt) continue;
      else if (md.sig.snrDb > result.sig.snrDb) result = md;
    }
    return result;
  }

  private analyzeReliability(): Prediction {
    const result = newPrediction();
    if (this.modes.length === 0) return result;

    // RELIABILITY CALCULATION FOR EACH MODE
    for (const m of this.modes) {
      if (m.ref.virtHeight <= 70) m.sig.reliability = 0.001;
      else this.calcReliability(m.sig);
    }

    // MOST RELIABLE MODE
    const best = this.findBestMode();
    this.bestMode = best;

    result.hasModes = true;
    result.txElevation = best.ref.elevation;
    result.virtHeight = best.ref.virtHeight;
    result.hopCnt = best.hopCnt;
    result.sig = copySignalInfo(best.sig);
    result.noiseDbw = this.noise.combinedNoise.value.mdn;
    result.modeT = best.layer;

    // ADD THE SIGNALS RANDOM PHASE i.e. ADD THE POWERS IN WATTS
    if (this.modes.length > 1) {
      this.calcSumOfModes(result);
      result.sig.snrDb = best.sig.snrDb + result.sig.powerDbw - best.sig.powerDbw;
      this.calcReliability(result.sig, true);
    }

    // REQUIRED POWER GAIN FOR SPECIFIED RELIABILITY
    result.requiredPower = this.calcRequiredPower(result.sig);
    result.snrXX = this.pm.requiredSnr - result.requiredPower;
    return result;
  }

  private tmeIndex(): number {
    return Math.min(TME.length - 1, Math.trunc(Math.abs(roundHalfEven(this.pm.requiredReliability * 100) - 50) / 5));
  }

  private calcRequiredPower(sig: SignalInfo): number {
    const idx = this.tmeIndex();
    if (this.pm.requiredReliability < 0.5) return this.pm.requiredSnr - sig.snrDb - (TME[idx] / TME[8]) * sig.snr90;
    return this.pm.requiredSnr - sig.snrDb + (TME[idx] / TME[8]) * sig.snr10;
  }

  /** Add up Power_dBW, Power10, Power90, Field_dBuV of all modes. */
  private calcSumOfModes(result: Prediction): void {
    const modes = this.modes;
    let maxPwr = -1000;
    let maxPwrLo = -1000;
    let maxPwrHi = -1000;
    let maxFld = -1000;
    for (const m of modes) {
      maxPwr = Math.max(maxPwr, m.sig.powerDbw);
      maxPwrLo = Math.max(maxPwrLo, m.sig.powerDbw - m.sig.power10);
      maxPwrHi = Math.max(maxPwrHi, m.sig.powerDbw + m.sig.power90);
      maxFld = Math.max(maxFld, m.sig.fieldDbuV);
    }

    let sumPwrLo = 0;
    let sumPwr = 0;
    let sumPwrHi = 0;
    let sumFld = 0;
    for (const m of modes) {
      const s = m.sig;
      let x = s.powerDbw - s.power10 - maxPwrLo;
      if (x > -100) sumPwrLo += fromDb(x);
      x = s.powerDbw - maxPwr;
      if (x > -100) sumPwr += fromDb(x);
      x = s.powerDbw + s.power90 - maxPwrHi;
      if (x > -100) sumPwrHi += fromDb(x);
      x = s.fieldDbuV - maxFld;
      if (x > -100) sumFld += fromDb(x);
    }

    const sig = result.sig;
    sig.powerDbw = sumPwr > 0 ? maxPwr + toDb(sumPwr) : -500;

    sig.power10 = sumPwrLo > 0 ? Math.abs(sig.powerDbw - toDb(sumPwrLo) - maxPwrLo) : 0;
    sig.power10 = Math.max(0.2, Math.min(30, sig.power10));

    sig.power90 = sumPwrHi > 0 ? Math.abs(maxPwrHi + toDb(sumPwrHi) - sig.powerDbw) : 0;
    sig.power90 = Math.max(0.2, Math.min(30, sig.power90));

    sig.fieldDbuV = sumFld > 0 ? maxFld + toDb(sumFld) : -500;
  }

  private calcServiceProb(): number {
    const DR = 2; // PREDICTION ERROR IN RSN, REQUIRED SNR
    let result = 0.001;
    const idx = this.tmeIndex();
    const tmx = TME[idx];
    const nz = this.noise.combinedNoise;
    let noisePwr: number;
    let signalErr: number;
    let noiseErr: number;
    let sgn: number;
    const high = this.pm.requiredReliability >= 0.5;

    if (high) {
      noisePwr = (tmx * nz.value.hi) / NORM_DECILE;
      signalErr = tmx * this.avgLoss.error.hi;
      noiseErr = (tmx * nz.error.hi) / NORM_DECILE;
      sgn = -1;
    } else {
      noisePwr = (tmx * nz.value.lo) / NORM_DECILE;
      signalErr = tmx * this.avgLoss.error.lo;
      noiseErr = (tmx * nz.error.lo) / NORM_DECILE;
      sgn = 1;
    }

    for (const m of this.modes) {
      if (m.ref.virtHeight > 70) {
        const signalPwr = high ? (TME[idx] * m.sig.power10) / NORM_DECILE : (TME[idx] * m.sig.power90) / NORM_DECILE;
        let pwr50 = Math.sqrt(sqr(signalPwr) + sqr(noisePwr));
        const pwr10 =
          pwr50 +
          Math.sqrt(sqr(nz.error.mdn) + sqr(this.avgLoss.error.mdn) + sqr(noiseErr) + sqr(signalErr) + sqr(DR));
        pwr50 = m.sig.snrDb + sgn * pwr50;
        const z = (this.pm.requiredSnr - pwr50) / pwr10;
        const prob = 1 - cumulativeNormal(z);
        result = Math.max(result, prob);
      }
    }
    return result;
  }

  private calcMultiPathProb(): number {
    let result = 0.001;
    if (this.path.dist > Rad_7000Km) return result;
    const best = this.bestMode;
    if (!best || this.modes.length === 0) return result;

    const powerLimit = best.sig.powerDbw - this.pm.multipathPowerTolerance;
    for (const m of this.modes) {
      if (Math.abs(m.sig.delayMs - best.sig.delayMs) > this.pm.maxTolerableDelay && m.sig.powerDbw > powerLimit) {
        result = Math.max(result, m.sig.reliability);
      }
    }
    return result;
  }

  private calcDeciles(freq: number, layer: IonoLayer): TripleValue {
    const mi = this.mufCalc.mufInfo[layer];
    const logProbMuf = -toDb(calcMufProb(freq, mi.muf, mi.muf, mi.sigLo, mi.sigHi));
    const logProbFot = -toDb(calcMufProb(freq, mi.fot, mi.fot, mi.sigLo, mi.sigHi));
    const logProbHpf = -toDb(calcMufProb(freq, mi.hpf, mi.hpf, mi.sigLo, mi.sigHi));
    const cs = mi.ref.vertFreq / mi.muf;
    return { mdn: 0, lo: (logProbFot - logProbMuf) / cs, hi: (logProbMuf - logProbHpf) / cs };
  }

  private doEvaluateLongModel(txRefl: Reflectrix, rxRefl: Reflectrix): Prediction {
    const freq = this.freq;
    const dist = this.path.dist;
    const md = newModeInfo();
    this.modes = [md];

    // find best angle at each end
    const txModes = this.listModes(txRefl);
    const rxModes = this.listModes(rxRefl);
    const bestTx = this.selectOptimumAngle(txModes, 'tx');
    const bestRx = this.selectOptimumAngle(rxModes, 'rx');

    // AVERAGE TAKE-OFF ANGLE
    const avgElevation = 0.5 * (bestTx.ref.elevation + bestRx.ref.elevation);
    // AVERAGE VIRTUAL HEIGHT
    md.ref.virtHeight = 0.5 * (bestTx.ref.virtHeight + bestRx.ref.virtHeight);

    // path structure: 0.5*ramp + straight + 0.5*ramp
    const hopDist = hopDistance(avgElevation, md.ref.virtHeight);
    const ramp = hopLength3D(avgElevation, hopDist, md.ref.virtHeight);
    const pathLen = ramp + (EarthR + md.ref.virtHeight) * Math.max(0.001, dist - hopDist);

    // FREE-SPACE CONVERGENCE FACTOR
    let convFact = ((pathLen / EarthR) * Math.cos(avgElevation)) / Math.max(0.000001, Math.abs(Math.sin(dist)));
    convFact = Math.min(15, toDb(convFact));
    // FREE-SPACE LOSS
    md.freeSpaceLoss = 36.58 + 2 * toDb(0.6214 * pathLen * freq) - convFact;

    // IONOSPHERIC DISTANCE
    const distI = dist - 0.5 * (bestTx.hopDist + bestRx.hopDist);
    // THE DISTANCE SUPPORTING M MODES, E.G., NIGHT-DAY-NIGHT PATH
    const distM = this.calcMModeDistance(distI, freq);
    const distF = Math.max(0, distI - distM);
    // loss due to distance
    const lossM = distM * EarthR * this.getAbsPerKm(freq, avgElevation, md.ref.virtHeight, distM, 0.1);
    const lossF = distF * EarthR * this.getAbsPerKm(freq, avgElevation, md.ref.virtHeight, distF, this.absorptionIndex);

    // LOSS AT TRANSMITTER END
    const txEndLoss = 0.5 * (bestTx.absorptionLoss + bestTx.deviationTerm);
    // LOSS AT RECEIVER END
    const rxEndLoss = 0.5 * (bestRx.absorptionLoss + bestRx.deviationTerm);

    // AVERAGE GROUND LOSS
    md.groundLoss = 0.5 * (bestTx.groundLoss + bestRx.groundLoss);
    let hopCnt = Math.max(1, distF / (0.5 * (bestTx.hopDist + bestRx.hopDist)));

    // ANTENNA GAINS.
    // Deviation from DVOACAP: DVOACAP assigns the gains only after computing the
    // transmission loss (so they were ignored in the long model) and evaluates the
    // tx gain at the rx-end angle and vice versa. That has no effect with the
    // isotropic antennas DVOACAP supports; with real antennas the gains must enter
    // the loss and be taken at the angle of their own end of the path.
    md.sig.txGainDb = this.txGain(this.txAzimuth, bestTx.ref.elevation, freq);
    md.sig.rxGainDb = this.rxGain(this.rxAzimuth, bestRx.ref.elevation, freq);

    // TRANSMISSION LOSS
    md.sig.totalLossDb =
      md.freeSpaceLoss +
      txEndLoss +
      lossM +
      lossF +
      rxEndLoss +
      (hopCnt - 1) * md.groundLoss +
      this.adjAuroral -
      md.sig.txGainDb -
      md.sig.rxGainDb;

    hopCnt = Math.max(1, dist / (bestTx.hopDist + bestRx.hopDist));
    md.hopCnt = Math.trunc(hopCnt);
    md.sig.delayMs = pathLen / VofL;
    md.ref.elevation = bestTx.ref.elevation;
    md.absorptionLoss = 0.5 * (bestTx.absorptionLoss + bestRx.absorptionLoss);
    md.obscuration = 0.5 * (bestTx.obscuration + bestRx.obscuration);
    md.deviationTerm = 0.5 * (bestTx.deviationTerm + bestRx.deviationTerm);
    md.sig.powerDbw = this.txPowerDbw - md.sig.totalLossDb;
    md.sig.fieldDbuV = 107.2 + md.sig.powerDbw + 2 * toDb(freq) - md.sig.rxGainDb;
    md.sig.snrDb = md.sig.powerDbw - this.noise.combined;

    // LOWER DECILE, UPPER DECILE
    const dec = this.calcDeciles(freq, bestTx.layer);
    if (bestRx.layer !== bestTx.layer) {
      const d2 = this.calcDeciles(freq, bestRx.layer);
      dec.lo = 0.5 * (dec.lo + d2.lo);
      dec.hi = 0.5 * (dec.hi + d2.hi);
    }
    md.sig.power10 = Math.min(25, this.adjSignal10 + hopCnt * dec.lo);
    md.sig.power90 = Math.min(25, this.adjSignal90 + hopCnt * dec.hi);

    // F.DAYS
    md.sig.mufDay = Math.min(bestTx.sig.mufDay, bestRx.sig.mufDay);

    const result = this.analyzeReliability();
    result.serviceProb = this.calcServiceProb();

    result.method = 'long';
    result.modeT = bestTx.layer;
    result.modeR = bestRx.layer;
    result.rxElevation = bestRx.ref.elevation;
    return result;
  }

  private getAbsPerKm(freq: number, elevation: number, virtHeight: number, distance: number, absIndex: number): number {
    if (distance <= 0 || virtHeight <= 70) return 1000;
    const AC = 677.2 * absIndex;
    const BC = Math.pow(freq + this.profiles[1].gyroFreq, 1.98); // gyro at path center
    let result = AC / (BC + 10.2) / cosOfIncidence(elevation, 100);
    const hopCnt = distance / hopDistance(elevation, virtHeight);
    result = (result * hopCnt) / (distance * EarthR);
    return result;
  }

  private calcMModeDistance(ionoDist: number, freq: number): number {
    if (this.profiles.length !== 3) throw new Error('calcMModeDistance requires 3 profiles');
    // E PENETRATION FREQUENCIES
    const pf = this.profiles.map((p) => p.e.fo / cosOfIncidence(DELOPT, p.e.hm));
    const FP1 = Math.max(pf[0], pf[2]);
    const FP2 = pf[1];
    const FP3 = Math.min(pf[0], pf[2]);

    // THE MIDDLE IS --
    if (FP1 >= FP2) return 0;
    if (freq >= FP2 + 0.001) return 0;
    if (freq <= FP1 - 0.001) return 0;

    let result = 0.5 * ionoDist * (FP2 - freq) * (1 / (FP2 - FP1) + 1 / (FP2 - FP3));
    if (result <= Rad_1000Km) result = 0;
    // MUST BE ABLE TO GET UP THERE FOR M MODE
    if (ionoDist <= result + Rad_1000Km) result = 0;
    return result;
  }

  private computeLosses(mode: ModeInfo, prof: IonoProfile, freq: number): void {
    let nSqr: number;
    let hEff: number;
    let adx: number;
    if (mode.ref.vertFreq < prof.e.fo) {
      // D-E LAYER MODES
      if (mode.ref.trueHeight >= HTLOSS) nSqr = 10.2;
      else nSqr = XNUZ * Math.exp((-2 * (1 + (3 * (mode.ref.trueHeight - 70)) / 18)) / HNU);
      hEff = Math.min(100, mode.ref.trueHeight);
      adx = this.adjCCIR252A + this.adjCCIR252B * Math.log(Math.max(mode.ref.vertFreq / prof.e.fo, this.adjDELoss));
    } else {
      // F LAYER MODES
      nSqr = 10.2;
      hEff = 100;
      adx = 0;
    }

    // ABSORPTION LOSS (LP model uses the profile's own absorption index)
    const AC = 677.2 * prof.absorptionIndex;
    const BC = Math.pow(freq + prof.gyroFreq, 1.98);
    mode.absorptionLoss = AC / (BC + nSqr) / cosOfIncidence(mode.ref.elevation, hEff);

    // DEVIATIVE LOSS
    mode.deviationTerm =
      ((mode.ref.devLoss / (BC + nSqr)) * (Math.pow(mode.ref.vertFreq + prof.gyroFreq, 1.98) + nSqr)) /
        cosOfIncidence(mode.ref.elevation, mode.ref.virtHeight) +
      adx;

    // Es obscuration is not modelled
    mode.obscuration = 0;

    // AVERAGE GROUND LOSS
    let gl = 0;
    for (let p = 0; p < this.ctrlPts.length; p++) gl += this.computeGroundReflectionLoss(p, mode.ref.elevation, freq);
    mode.groundLoss = gl / this.ctrlPts.length;
  }

  /** SETTXR */
  private listModes(refl: Reflectrix): ModeInfo[] {
    const mc = this.mufCalc;
    const ctl = mc.mufInfo[mc.layer];
    const computeAllLosses = (m: ModeInfo): void => {
      this.computeLosses(m, refl.fProf, refl.fMhz);
      m.sig.mufDay = calcMufProb(refl.fMhz, ctl.muf, ctl.muf, ctl.sigLo, ctl.sigHi);
      // ADD ADJUSTMENT TO ABSORPTION LOSS
      m.absorptionLoss = m.absorptionLoss - toDb(m.sig.mufDay) / cosOfIncidence(m.ref.elevation, m.ref.trueHeight);
    };

    const result: ModeInfo[] = [];
    for (const src of refl.refl) {
      if (
        src.ref.virtHeight >= 70 &&
        Math.min(Rad_4000Km, this.path.dist) / src.hopDist >= 0.9 &&
        src.ref.elevation >= this.pm.minAngle
      ) {
        const m = newModeInfo();
        m.ref = copyReflection(src.ref);
        m.hopCnt = src.hopCnt;
        m.hopDist = src.hopDist;
        m.layer = src.layer;
        computeAllLosses(m);
        result.push(m);
      }
    }

    // PENETRATED LAYER, TRY OVER THE MUF MODE
    if (result.length === 0) {
      const m = newModeInfo();
      m.ref = copyReflection(ctl.ref);
      m.hopCnt = ctl.hopCount;
      m.hopDist = this.path.dist / m.hopCnt;
      m.layer = mc.layer;
      computeAllLosses(m);
      result.push(m);
    }
    return result;
  }

  /** SELTXR */
  private selectOptimumAngle(modes: ModeInfo[], side: Side): ModeInfo {
    const gainFn = side === 'tx' ? this.txGain : this.rxGain;
    const az = side === 'tx' ? this.txAzimuth : this.rxAzimuth;
    const dend = Math.min(Rad_4000Km, this.path.dist);

    let result = modes[0];
    let hops = dend / result.hopDist;
    let bestFrac = Math.abs(hops - roundHalfEven(hops));
    let bestGain = gainFn(az, result.ref.elevation, this.freq) - hops * (result.absorptionLoss + result.deviationTerm);
    let bestAngle = Math.abs(result.ref.elevation - DELOPT);

    for (let i = 1; i < modes.length; i++) {
      const m = modes[i];
      hops = dend / m.hopDist;
      const hopFrac = Math.abs(hops - roundHalfEven(hops));
      const gain = gainFn(az, m.ref.elevation, this.freq) - hops * (m.absorptionLoss + m.deviationTerm);
      const angle = Math.abs(m.ref.elevation - DELOPT);

      // skip if not better
      if (gain < bestGain - GMIN) continue;
      if (gain <= bestGain + GMIN) {
        if (hopFrac > bestFrac + YMIN) continue;
        if (hopFrac >= bestFrac - YMIN && angle > bestAngle) continue;
      }

      // this mode is better than previous best
      result = m;
      bestFrac = hopFrac;
      bestGain = gain;
      bestAngle = angle;
    }
    return result;
  }

  /** Average excessive system loss over the profiles (for diagnostics). */
  get averageExcessiveSystemLoss(): Distribution {
    return copyDistribution(this.avgLoss);
  }
}

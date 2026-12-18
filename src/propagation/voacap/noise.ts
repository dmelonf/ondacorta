// -----------------------------------------------------------------------------
// TypeScript port of DVOACAP (unit NoiseMdl.pas).
//
// DVOACAP - an HF propagation prediction engine based on the VOACAP algorithms.
// Copyright (C) 2013-2025 Alex Shovkoplyas, VE3NEA.
// Distributed under the MIT License (https://github.com/VE3NEA/DVOACAP).
// Translated to TypeScript for the Onda Corta project; numerical behaviour is
// kept identical to the original. See THIRD_PARTY_NOTICES.md for the license.
// -----------------------------------------------------------------------------

import {
  DBinNP,
  NPinDB,
  TWO_PI,
  fromDb,
  newDistribution,
  sqr,
  toDb,
  type Distribution,
  type GeoPoint,
} from './types';
import { FM_NOISE1, FM_NOISE6, type FourierMaps } from './frmaps';

interface NoiseFactorDistribution {
  AU: number;
  VU: number;
  AL: number;
  VL: number;
}

function calcAV(d: Distribution): NoiseFactorDistribution {
  const DFAC = 7.87384;
  const BFAC = 30.99872;
  const AU = Math.exp(sqr(d.value.hi / DFAC) + d.value.mdn * NPinDB);
  const VU = sqr(AU) * (Math.exp(sqr(d.value.hi) / BFAC) - 1);
  const AL = Math.exp(sqr(d.value.lo / DFAC) + d.value.mdn * NPinDB);
  const VL = sqr(AL) * (Math.exp(sqr(d.value.lo) / BFAC) - 1);
  return { AU, VU, AL, VL };
}

function interpolateDistribution(d1: Distribution, d2: Distribution, r: number): Distribution {
  return {
    value: {
      mdn: d1.value.mdn * (1 - r) + d2.value.mdn * r,
      lo: d1.value.lo * (1 - r) + d2.value.lo * r,
      hi: d1.value.hi * (1 - r) + d2.value.hi * r,
    },
    error: {
      mdn: d1.error.mdn * (1 - r) + d2.error.mdn * r,
      lo: d1.error.lo * (1 - r) + d2.error.lo * r,
      hi: d1.error.hi * (1 - r) + d2.error.hi * r,
    },
  };
}

/**
 * Radio noise at the receiver: atmospheric (CCIR 322 / ITU-R P.372 maps carried in the
 * VOACAP coefficient files), galactic and man-made, combined as in VOACAP (Spaulding's
 * method with Caruana's modification). Values are in dBW in a 1 Hz bandwidth.
 */
export class NoiseModel {
  private fLat = 0;
  private fEastLon = 0;
  private T1 = 0;
  private T2 = 0;
  private dT = 0;
  private nsMHz1 = 0;
  private nsMHz2 = 0;

  /** VOACAP convention: 145 means -145 dBW/Hz at 3 MHz. */
  manMadeNoiseAt3MHz = 145;

  atmosphericNoise: Distribution = newDistribution();
  galacticNoise: Distribution = newDistribution();
  manMadeNoise: Distribution = newDistribution();
  combinedNoise: Distribution = newDistribution();

  constructor(private readonly map: FourierMaps) {}

  /** Median combined noise, dBW/Hz. */
  get combined(): number {
    return this.combinedNoise.value.mdn;
  }

  /** Prepare the 1 MHz atmospheric noise values for the receiver location and local time (fraction of day). */
  computeNoiseAt1Mhz(location: GeoPoint, localTimeFrac: number): void {
    // local time, in hours, at the receiver
    const lt = 24 * localTimeFrac;

    // east longitude of the receiver, 0..2*Pi
    this.fEastLon = location.lon >= 0 ? location.lon : TWO_PI + location.lon;
    this.fLat = location.lat;

    // noise map selection, fmNoise1..fmNoise6
    this.T1 = lt < 22 ? Math.trunc(lt / 4) : FM_NOISE6;

    this.dT = (lt - (4 * this.T1 + 2)) * 0.25;
    if (this.dT < 0) this.T2 = this.T1 - 1;
    else if (this.dT > 0) this.T2 = this.T1 + 1;
    else this.T2 = this.T1;

    if (this.T2 < FM_NOISE1) this.T2 = FM_NOISE6;
    else if (this.T2 > FM_NOISE6) this.T2 = FM_NOISE1;

    // 1-MHz noise from map
    this.nsMHz1 = this.map.computeFixedMap(this.T1, this.fLat, this.fEastLon);
    this.nsMHz2 = this.map.computeFixedMap(this.T2, this.fLat, this.fEastLon);
  }

  private computeNoiseAtFreq(idx: number, freq: number, noise1MHz: number): Distribution {
    const map = this.map;
    if (this.fLat < 0) idx += 6;
    const r = newDistribution();

    let PZ = map.computeFam(idx, 0, -0.75);
    let PX = map.computeFam(idx, 1, -0.75);
    r.value.mdn = noise1MHz * (2 - PZ) - PX;

    let x = (8 * Math.pow(2, Math.log10(freq)) - 11) / 4;
    PZ = map.computeFam(idx, 0, x);
    PX = map.computeFam(idx, 1, x);
    r.value.mdn = r.value.mdn * PZ + PX;

    x = Math.log10(Math.min(20, freq));
    r.value.hi = map.computeDud(0, idx, x);
    r.value.lo = map.computeDud(1, idx, x);
    r.error.hi = map.computeDud(2, idx, x);
    r.error.lo = map.computeDud(3, idx, x);
    r.error.mdn = map.computeDud(4, idx, Math.min(1, x));
    return r;
  }

  /** Noise distribution at a specific frequency; foF2 at the receiver end decides galactic noise. */
  computeDistribution(freq: number, foF2: number): void {
    const CFAC = 5.56765; // = DBinNP * NORM_DECILE

    // FREQUENCY DEPENDENT ATMOSPHERIC NOISE
    const d1 = this.computeNoiseAtFreq(this.T1, freq, this.nsMHz1);
    const d2 = this.computeNoiseAtFreq(this.T2, freq, this.nsMHz2);
    const atm = interpolateDistribution(d1, d2, Math.abs(this.dT));
    const avAtm = calcAV(atm);

    // GALACTIC NOISE
    const gal: Distribution = { value: { mdn: 0, lo: 2, hi: 2 }, error: { mdn: 0.5, lo: 0.2, hi: 0.2 } };
    let avGal: NoiseFactorDistribution;
    if (freq > foF2) {
      gal.value.mdn = 52 - 23 * Math.log10(freq);
      avGal = calcAV(gal);
    } else {
      // GALACTIC NOISE DOES NOT PENETRATE -- IGNORE
      gal.value.mdn = 0;
      avGal = { AU: 0, VU: 0, AL: 0, VL: 0 };
    }

    // MAN MADE NOISE
    const man: Distribution = { value: { mdn: 0, lo: 6, hi: 9.7 }, error: { mdn: 5.4, lo: 1.5, hi: 1.5 } };
    man.value.mdn = 204 - this.manMadeNoiseAt3MHz + 13.22 - 27.7 * Math.log10(freq);
    const avMan = calcAV(man);

    // combined AV
    const sum: NoiseFactorDistribution = {
      AU: avAtm.AU + avGal.AU + avMan.AU,
      VU: avAtm.VU + avGal.VU + avMan.VU,
      AL: avAtm.AL + avGal.AL + avMan.AL,
      VL: avAtm.VL + avGal.VL + avMan.VL,
    };

    // SWITCH TO DB > WATT
    atm.value.mdn = atm.value.mdn - 204;
    gal.value.mdn = gal.value.mdn - 204;
    man.value.mdn = man.value.mdn - 204;

    const comb = newDistribution();
    // DETERMINATION OF NOISE LEVEL IS ITS-78
    comb.value.mdn = toDb(fromDb(atm.value.mdn) + fromDb(gal.value.mdn) + fromDb(man.value.mdn));

    // SPAULDING'S ORIGINAL REPLACES SIMPLE POWER SUM
    let sigHi = Math.log(1 + sum.VU / sqr(sum.AU));
    let sigLo = Math.log(1 + sum.VL / sqr(sum.AL));

    // CARUANA'S MODIFICATION
    if (atm.value.hi > 12 || atm.value.lo > 12) {
      let sig = 2 * (Math.log(sum.AU) - (comb.value.mdn + 204) * NPinDB);
      if (sig > 0) sigHi = Math.min(sig, sigHi);
      sig = 2 * (Math.log(sum.AL) - (comb.value.mdn + 204) * NPinDB);
      if (sig > 0) sigLo = Math.min(sig, sigLo);
    }
    comb.value.mdn = DBinNP * (Math.log(sum.AU) - sigHi / 2) - 204;

    // UPPER DECILE
    comb.value.hi = CFAC * Math.sqrt(sigHi);
    // LOWER DECILE
    comb.value.lo = CFAC * Math.sqrt(sigLo);

    // PREDICTION ERRORS
    const qpAtm = fromDb(atm.value.mdn - comb.value.mdn);
    const qpGal = freq > foF2 ? fromDb(gal.value.mdn - comb.value.mdn) : 0;
    const qpMan = fromDb(man.value.mdn - comb.value.mdn);

    comb.error.mdn = Math.sqrt(
      sqr(qpAtm * atm.error.mdn) + sqr(qpGal * gal.error.mdn) + sqr(qpMan * man.error.mdn),
    );

    let pv = qpAtm * fromDb(atm.value.hi - comb.value.hi);
    comb.error.hi = sqr(pv * atm.error.hi) + sqr((pv - qpAtm) * atm.error.mdn);
    pv = qpAtm * fromDb(atm.value.lo - comb.value.lo);
    comb.error.lo = sqr(pv * atm.error.lo) + sqr((pv - qpAtm) * atm.error.mdn);

    pv = qpGal * fromDb(gal.value.hi - comb.value.hi);
    comb.error.hi = comb.error.hi + sqr(pv * gal.error.hi) + sqr((pv - qpGal) * gal.error.mdn);
    pv = qpGal * fromDb(gal.value.lo - comb.value.lo);
    comb.error.lo = comb.error.lo + sqr(pv * gal.error.lo) + sqr((pv - qpGal) * gal.error.mdn);

    pv = qpMan * fromDb(man.value.hi - comb.value.hi);
    comb.error.hi = Math.sqrt(comb.error.hi + sqr(pv * man.error.hi) + sqr((pv - qpMan) * man.error.mdn));
    pv = qpMan * fromDb(man.value.lo - comb.value.lo);
    comb.error.lo = Math.sqrt(comb.error.lo + sqr(pv * man.error.lo) + sqr((pv - qpMan) * man.error.mdn));

    this.atmosphericNoise = atm;
    this.galacticNoise = gal;
    this.manMadeNoise = man;
    this.combinedNoise = comb;
  }
}

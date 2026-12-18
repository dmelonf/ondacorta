// -----------------------------------------------------------------------------
// TypeScript port of DVOACAP (unit IonoProf.pas).
//
// DVOACAP - an HF propagation prediction engine based on the VOACAP algorithms.
// Copyright (C) 2013-2025 Alex Shovkoplyas, VE3NEA.
// Distributed under the MIT License (https://github.com/VE3NEA/DVOACAP).
// Translated to TypeScript for the Onda Corta project; numerical behaviour is
// kept identical to the original. See THIRD_PARTY_NOTICES.md for the license.
// -----------------------------------------------------------------------------

import {
  Angles,
  EarthR,
  HALF_PI,
  JUST_BELOW_MAX_ELEV,
  MAX_NON_POLE_LAT,
  RinD,
  TWDIV,
  WT,
  XT,
  LAYER_E,
  LAYER_F1,
  LAYER_F2,
  newDistribution,
  sqr,
  voaSign,
  type Distribution,
  type IonoLayer,
  type LayerInfo,
  type ModeInfo,
  type MufInfo,
  type Reflection,
  newLayerInfo,
} from './types';

/** D layer height, km */
export const HmD = 70;
/** E layer height, km */
export const HmE = 110;
/** E layer semi-thickness, km */
export const YmE = 20;

const BotE = HmE - 0.85 * YmE;
const TopE = HmE + YmE;
const Fnx = 1 - 0.85 * 0.85;
const Alp = (2 * (HmE - BotE)) / (Fnx * sqr(YmE));

// ----------------------------------------------------------------------------
//                         helper functions
// Arrays are 1-based as in the Pascal source (element 0 unused).
// ----------------------------------------------------------------------------

export function getIndexOf(value: number, arr: ArrayLike<number>): number {
  const high = arr.length - 1;
  if (value <= arr[1]) return 1;
  for (let f = 1; f <= high - 1; f++) {
    if (arr[f] === value) return f;
    if (voaSign(value - arr[f]) !== voaSign(value - arr[f + 1])) return f;
  }
  return high;
}

export function interpolateTable(x: number, arrX: ArrayLike<number>, arrY: ArrayLike<number>): number {
  // before table start
  if (x <= arrX[1]) return arrY[1];
  const idx = getIndexOf(x, arrX);
  // after table end, or exact match
  if (idx === arrX.length - 1 || x === arrX[idx]) return arrY[idx];
  // linear
  const r = (x - arrX[idx]) / (arrX[idx + 1] - arrX[idx]);
  return arrY[idx] * (1 - r) + arrY[idx + 1] * r;
}

/** Populate table with linearly interpolated data. */
function interpolate(startH: number, endH: number, arr: Float64Array): void {
  const dif = (arr[endH] - arr[startH]) / (endH - startH);
  for (let h = startH + 1; h <= endH - 1; h++) arr[h] = arr[h - 1] + dif;
}

export function corrToMartynsTheorem(ref: Reflection): number {
  const dH = (ref.virtHeight - ref.trueHeight) / EarthR;
  return dH * (ref.trueHeight + 2 * (EarthR + ref.trueHeight) * dH);
}

/** Oblique ionospheric profile (electron density, ionogram, deviative loss). */
export class IonoProfile {
  private fcE = 0;
  private fcVBot = 0;
  private fcVTop = 0;
  private fcF1 = 0;
  private fcF2 = 0;
  private botV = 0;
  private topV = 0;
  private botF1 = 0;
  private topF1 = 0;
  private botF2 = 0;
  private slopeV = 0;
  private slopeF1 = 0;
  private linearF1 = false;

  private fMhz = 0;
  private fTrueH = 0;

  // electron density profile (1-based, 50 points)
  private densTrueHeight: Float64Array | null = null;
  private elDensity: Float64Array | null = null;

  lat = 0;
  magLat = 0;
  localTimeE = 0;
  localTimeF2 = 0;

  e: LayerInfo = newLayerInfo();
  f1: LayerInfo = newLayerInfo();
  f2: LayerInfo = newLayerInfo();

  // ionogram (1-based, 30 points)
  igramVertFreq: Float64Array = new Float64Array(0);
  igramTrueHeight: Float64Array = new Float64Array(0);
  igramVirtHeight: Float64Array = new Float64Array(0);
  private hasIonogram = false;

  /** Deviative loss, function of igramTrueHeight. */
  devLoss: Float64Array | null = null;

  /** Oblique frequency (kHz, truncated): obliqueFreq[angleIdx][heightIdx], both 1-based. */
  obliqueFreq: Int32Array[] | null = null;

  // computed elsewhere and assigned to profile
  absorptionIndex = 0;
  excessiveSystemLoss: Distribution = newDistribution();
  gyroFreq = 0;

  /** Layer accessor, equivalent to Layers[] in the Pascal class. */
  layer(l: IonoLayer): LayerInfo {
    return l === LAYER_E ? this.e : l === LAYER_F1 ? this.f1 : this.f2;
  }

  // --------------------------------------------------------------------------
  //                  electron density profile, Ne=F(height)
  // --------------------------------------------------------------------------
  computeElDensityProfile(): void {
    if (this.densTrueHeight !== null) return;
    this.densTrueHeight = new Float64Array(51);
    this.elDensity = new Float64Array(51);
    this.analyzeLayers();
    this.populateTrueHeightArray();
    this.populateElectronDensityArray();
  }

  private analyzeLayers(): void {
    const XLow = 0.8516;
    const E = this.e;
    const F1 = this.f1;
    const F2 = this.f2;

    // MUST CHECK ON F1 LAYER PARAMETERS FIRST
    const xUp = (0.98 * E.fo) / F2.fo;
    this.botV = HmE + YmE * Math.sqrt(1 - sqr(XLow));
    this.botF2 = F2.hm - F2.ym;
    this.fcE = sqr(E.fo);
    this.fcF2 = sqr(F2.fo);

    // VALLEY FILLED FROM (FcV_bot,BotV) TO (FcV_top,TopV)
    this.topV = this.botF2 + F2.ym * (1 - Math.sqrt(1 - sqr(xUp)));
    this.fcVTop = sqr(xUp) * this.fcF2;
    this.fcVBot = sqr(XLow) * this.fcE;
    if (this.topV > this.botV) this.slopeV = (this.fcVTop - this.fcVBot) / (this.topV - this.botV);
    else this.slopeV = 0;

    // F1 layer does not exist
    if (F1.fo <= 0) return;

    this.fcF1 = sqr(F1.fo);
    this.botF1 = F1.hm - F1.ym;
    this.topF1 = F1.hm + F1.ym;

    // HEIGHT OF F2 AT F1 CRITICAL FREQUENCY
    const htw = this.botF2 + F2.ym * (1 - Math.sqrt(1 - this.fcF1 / this.fcF2));

    // FORCE F1 ABOVE E LAYER
    if (htw > F1.hm + 0.001) {
      this.linearF1 = false;
      F1.ym = Math.min(F1.ym, F1.hm - HmE + 1);
      return;
    }

    // FORCE F1 AT CRITICAL FREQUENCY
    let ys = Math.max(1, htw - this.botF1);
    // SLOPE OF LINEAR F1
    this.slopeF1 = this.fcF1 / ys;
    F1.hm = htw;
    F1.ym = ys;

    // AVOID A SPURIOUS LAYER
    if (this.botF2 < this.botF1) {
      this.linearF1 = false;
      F1.ym = F1.hm - Math.max(this.botF2, HmE - 1);
      return;
    }

    // SET FLAG TO INDICATE LINEAR LAYER FOR F1
    this.linearF1 = true;

    // F1 LINE NOT TO OBSCURE E LAYER
    let yb = 1 - sqr(E.fo / F1.fo);
    yb = Math.max(0.17, yb);
    yb = (F1.hm - HmE) / yb;

    // F1 PASSES THROUGH E NOSE
    if (ys >= yb) {
      ys = yb;
      F1.ym = ys;
      this.slopeF1 = this.fcF1 / ys;
      this.botF1 = HmE;
    }

    this.topF1 = htw;
  }

  private populateTrueHeightArray(): void {
    const d = this.densTrueHeight as Float64Array;
    const F1 = this.f1;
    const F2 = this.f2;
    const dif = Math.max(0, 0.25 * (BotE - HmD));
    d[1] = HmD;
    d[2] = d[1] + dif;
    d[4] = BotE - Math.min(1, dif);
    d[3] = 0.5 * (d[2] + d[4]);
    d[5] = BotE;

    // E BELOW NOSE
    d[11] = HmE;
    interpolate(5, 11, d);

    // E ABOVE NOSE
    d[17] = HmE + YmE;
    interpolate(11, 17, d);
    d[11] = 0.5 * (d[10] + d[12]);

    // F1/F2
    d[50] = F2.hm;
    if (F1.fo === 0 || F2.hm - F2.ym <= F1.hm - F1.ym + 0.00001) {
      // F2 LAYER, NO F1 LAYER
      d[18] = F2.hm - F2.ym;
      interpolate(18, 50, d);
    } else {
      // F1 LAYER AND F2 LAYER
      d[18] = Math.max(d[17] + 1, F1.hm - F1.ym);
      d[28] = F1.hm;
      interpolate(18, 28, d);
      interpolate(28, 50, d);
    }
  }

  private populateElectronDensityArray(): void {
    const dth = this.densTrueHeight as Float64Array;
    const ed = this.elDensity as Float64Array;
    const F1 = this.f1;
    const F2 = this.f2;

    // SLOPE OF E IS SAME AS SLOPE OF Valley AT BotE
    const fsq = Fnx * Math.exp(-Alp * (BotE - HmD));

    // FORCE F1 ABOVE E LAYER
    if (F1.fo > 0) this.botF1 = Math.max(HmE, F1.hm - F1.ym);
    else this.botF1 = 0;

    for (let h = 1; h <= 50; h++) {
      const height = dth[h];
      let fnD = 0;
      let fnE = 0;
      let fnVal = 0;
      let fnF1 = 0;
      let fnF2 = 0;

      // LINEAR VALLEY
      if (height > this.botV && height < this.topV) fnVal = this.fcVTop + this.slopeV * (height - this.topV);

      // EXPONENTIAL D-E
      if (height < BotE) fnD = this.fcE * fsq * Math.exp(Alp * (height - HmD));
      // PARABOLIC E
      else if (height <= TopE) fnE = this.fcE * (1 - sqr((height - HmE) / YmE));

      if (F1.fo > 0 && height >= this.botF1 && height <= this.topF1) {
        if (this.linearF1) fnF1 = this.slopeF1 * (height - (F1.hm - F1.ym)); // LINEAR F1
        else fnF1 = this.fcF1 * (1 - sqr((height - F1.hm) / F1.ym)); // PARABOLIC F1
      }

      // PARABOLIC F2
      if (height >= this.botF2) fnF2 = this.fcF2 * (1 - sqr((height - F2.hm) / F2.ym));

      // USE THE MAXIMUM
      ed[h] = Math.max(fnD, fnE, fnVal, fnF1, fnF2);
    }
  }

  // --------------------------------------------------------------------------
  //                  true height <-> electron density
  // --------------------------------------------------------------------------
  private densityToHeight(dens: number): number {
    const ed = this.elDensity as Float64Array;
    const dth = this.densTrueHeight as Float64Array;
    // FIND THE TRUE HEIGHT BY INTERPOLATION
    if (dens <= ed[1]) return dth[1];
    for (let h = 2; h <= 50; h++) {
      if (dens <= ed[h]) {
        const r = (dens - ed[h - 1]) / (ed[h] - ed[h - 1]);
        return dth[h - 1] * (1 - r) + dth[h] * r;
      }
    }
    return dth[50];
  }

  private heightToDensity(height: number): number {
    const ed = this.elDensity as Float64Array;
    const dth = this.densTrueHeight as Float64Array;
    let result = ed[1];
    if (height <= dth[1]) return result;
    if (height >= dth[50]) return ed[50];
    for (let h = 2; h <= 50; h++) {
      if (height <= dth[h]) {
        const r = (height - dth[h - 1]) / (dth[h] - dth[h - 1]);
        result = ed[h - 1] * (1 - r) + ed[h] * r;
        break;
      }
    }
    return result;
  }

  // --------------------------------------------------------------------------
  //                true and virtual height for frequency
  // --------------------------------------------------------------------------
  getTrueHeight(mhz: number): number {
    this.fMhz = mhz;
    this.fTrueH = this.densityToHeight(sqr(mhz));
    return this.fTrueH;
  }

  getVirtualHeightGauss(mhz: number): number {
    const dth = this.densTrueHeight as Float64Array;
    if (mhz !== this.fMhz) this.getTrueHeight(mhz);
    const ht = this.fTrueH - dth[1];
    const dens = sqr(mhz);
    let result = 0;

    // GAUSSIAN INTEGRATION
    for (let i = 0; i < XT.length; i++) {
      let ymup = dth[1] + ht * (1 - TWDIV * (1 - XT[i]));
      ymup = Math.min(0.9999, this.heightToDensity(ymup) / dens);
      ymup = 1 / Math.sqrt(1 - ymup);

      let zmup = dth[1] + ht * (1 - TWDIV * (1 + XT[i]));
      zmup = Math.min(0.9999, this.heightToDensity(zmup) / dens);
      zmup = 1 / Math.sqrt(1 - zmup);

      result = result + WT[i] * (ymup + zmup);
    }
    return dth[1] + ht * TWDIV * result;
  }

  // --------------------------------------------------------------------------
  //                      ionogram, height=F(freq)
  // --------------------------------------------------------------------------
  computeIonogram(): void {
    if (this.hasIonogram) return;
    if (this.densTrueHeight === null) this.computeElDensityProfile();

    const vf = new Float64Array(31);
    const E = this.e;
    const F1 = this.f1;
    const F2 = this.f2;

    // D-E REGION TAIL
    vf[1] = 0.01;
    vf[4] = E.fo * Math.sqrt(Fnx);
    interpolate(1, 4, vf);

    // E REGION NOSE
    vf[9] = 0.957 * E.fo;
    vf[10] = 0.99 * E.fo;
    interpolate(4, 9, vf);

    // E - F CUSP
    vf[11] = 1.05 * E.fo;

    // F REGION NOSE
    vf[30] = 0.99 * F2.fo;
    vf[29] = 0.98 * F2.fo;
    vf[28] = 0.96 * F2.fo;
    vf[27] = 0.92 * F2.fo;

    if (F1.fo > 0) {
      // F1 LAYER AND F2 LAYER
      vf[20] = 0.99 * F1.fo;
      interpolate(11, 20, vf);
      // F1 - F2 CUSP
      vf[21] = 1.01 * F1.fo;
      interpolate(21, 27, vf);
    } else {
      // F2 LAYER, NO F1 LAYER
      interpolate(11, 27, vf);
    }

    this.igramVertFreq = vf;
    this.igramTrueHeight = new Float64Array(31);
    this.igramVirtHeight = new Float64Array(31);
    // compute height for each frequency
    for (let i = 1; i <= 30; i++) {
      this.igramTrueHeight[i] = this.getTrueHeight(vf[i]);
      this.igramVirtHeight[i] = this.getVirtualHeightGauss(vf[i]);
    }
    this.hasIonogram = true;
  }

  computeObliqueFreqs(angleCount: number): void {
    if (this.obliqueFreq !== null) return;
    const out: Int32Array[] = new Array(angleCount + 1);
    out[0] = new Int32Array(31);
    for (let a = 1; a <= angleCount; a++) {
      const row = new Int32Array(31);
      const rCosA = EarthR * Math.cos(Angles[a]);
      for (let h = 1; h <= 30; h++) {
        row[h] = Math.trunc(
          (1000 * this.igramVertFreq[h]) / Math.sqrt(1 - sqr(rCosA / (EarthR + this.igramTrueHeight[h]))),
        );
      }
      out[a] = row;
    }
    this.obliqueFreq = out;
  }

  computeDeviativeLoss(mufs: readonly MufInfo[]): void {
    if (this.devLoss !== null) return;
    const devLoss = new Float64Array(31);
    const ith = this.igramTrueHeight;
    const ivh = this.igramVirtHeight;
    let hm = 0;
    let hz = 0;
    let cf = 0;
    let a = 0;
    let h = 0;

    const computeExp = (ym: number, mx = 0.05): number => {
      cf = (-2 * (ith[h] - hz)) / ym;
      cf = Math.max(-10, cf);
      cf = a * Math.exp(cf);
      if (mx > 0) cf = Math.max(mx, cf);
      const r = cf * (ivh[h] - ith[h] - hm);
      return Math.max(0, r);
    };

    // E LAYER
    a = 0.2;
    hz = HmE - YmE;
    hm = mufs[LAYER_E].ref.virtHeight - mufs[LAYER_E].ref.trueHeight;
    for (h = 1; h <= 10; h++) {
      if (ith[h] > mufs[LAYER_E].ref.trueHeight) devLoss[h] = computeExp(YmE, 0);
    }

    if (this.f1.fo > 0) {
      // F1 LAYER: CONTINUITY AT E TO F1 CUSP
      a = cf;
      hz = ith[11];
      hm = ivh[13] - ith[13];
      for (h = 11; h <= 12; h++) devLoss[h] = computeExp(this.f1.ym);

      devLoss[13] = 0;

      a = 0.1;
      hm = mufs[LAYER_F1].ref.virtHeight - mufs[LAYER_F1].ref.trueHeight;
      for (h = 14; h <= 20; h++) {
        if (ith[h] > mufs[LAYER_F1].ref.trueHeight) devLoss[h] = computeExp(this.f1.ym);
      }

      // F2 LAYER WITH F1 LEDGE: FORCES CONTINUITY AT F1 TO F2 LAYER
      a = cf;
      hz = ith[21];
      hm = ivh[23] - ith[23];
      for (h = 21; h <= 22; h++) devLoss[h] = computeExp(this.f2.ym);

      devLoss[23] = 0;

      a = 0.1;
      hm = mufs[LAYER_F2].ref.virtHeight - mufs[LAYER_F2].ref.trueHeight;
      for (h = 24; h <= 30; h++) {
        if (ith[h] > mufs[LAYER_F2].ref.trueHeight) devLoss[h] = computeExp(this.f2.ym);
      }
    } else {
      // F2 LAYER WITH NO F1 LEDGE: CONTINUITY AT E TO F2 CUSP
      a = cf;
      hz = ith[11];
      hm = ivh[13] - ith[13];
      for (h = 11; h <= 12; h++) devLoss[h] = computeExp(this.f2.ym);

      devLoss[13] = 0;

      a = 0.1;
      hm = mufs[LAYER_F2].ref.virtHeight - mufs[LAYER_F2].ref.trueHeight;
      for (h = 14; h <= 30; h++) {
        if (ith[h] > mufs[LAYER_F2].ref.trueHeight) devLoss[h] = computeExp(this.f2.ym, 0.5);
      }
    }
    this.devLoss = devLoss;
  }

  /** Penetration angles (radians) for E, F1, F2 at frequency mhz. */
  computePenetrationAngles(mhz: number): [number, number, number] {
    const vf = this.igramVertFreq;
    const th = this.igramTrueHeight;
    const result: [number, number, number] = [0, 0, 0];
    let frat: number;

    const computeElev = (height: number): number => {
      const r = ((EarthR + height) * Math.sqrt(1 - frat)) / EarthR;
      return r > 0.999999 ? 0 : Math.acos(r);
    };

    // USE CUSP FOR E LAYER
    frat = sqr(vf[10] / mhz);
    if (frat < 0.9999) {
      result[LAYER_E] = computeElev(th[10]);
    } else {
      result[LAYER_E] = JUST_BELOW_MAX_ELEV; // 89.9 deg.
      result[LAYER_F1] = HALF_PI; // 90 deg.
      result[LAYER_F2] = HALF_PI;
      return result;
    }

    if (this.f1.fo > 0) {
      // JUST USE CUSP FOR F1 LAYER
      frat = sqr(vf[20] / mhz);
      if (frat < 0.9999) {
        result[LAYER_F1] = computeElev(th[20]);
      } else {
        result[LAYER_F1] = 89.9 * RinD;
        result[LAYER_F2] = 90 * RinD;
        return result;
      }
    } else {
      // no F1 layer
      result[LAYER_F1] = result[LAYER_E];
    }

    // REFLECTION UNTIL MAX(RZ+HT)*MU, NOT UNTIL MIDDLE OF LAYER
    // BUT F LAYER IS SENSITIVE TO SPHERICAL SYMMETRY DUE TO THICKNESS
    if (mhz <= vf[30] + 0.0001) {
      result[LAYER_F2] = MAX_NON_POLE_LAT;
      return result;
    }

    const xm28 = (EarthR + th[28]) * Math.sqrt(1 - sqr(vf[28] / mhz));
    const xm29 = (EarthR + th[29]) * Math.sqrt(1 - sqr(vf[29] / mhz));
    const xm30 = (EarthR + th[30]) * Math.sqrt(1 - sqr(vf[30] / mhz));
    let xm: number;
    if (xm30 >= xm29) xm = xm28 > xm30 ? xm28 : xm30;
    else xm = xm29 >= xm28 ? xm29 : xm28;

    xm = xm / EarthR;
    result[LAYER_F2] = xm > 0.999999 ? 0 : Math.acos(xm);
    return result;
  }

  populateModeInfo(mode: ModeInfo, idx: number, frac = 0): void {
    const dl = this.devLoss as Float64Array;
    if (frac === 0) {
      mode.ref.trueHeight = this.igramTrueHeight[idx];
      mode.ref.virtHeight = this.igramVirtHeight[idx];
      mode.ref.vertFreq = this.igramVertFreq[idx];
      mode.ref.devLoss = dl[idx];
    } else {
      mode.ref.trueHeight = this.igramTrueHeight[idx] * (1 - frac) + this.igramTrueHeight[idx + 1] * frac;
      mode.ref.virtHeight = this.igramVirtHeight[idx] * (1 - frac) + this.igramVirtHeight[idx + 1] * frac;
      mode.ref.vertFreq = this.igramVertFreq[idx] * (1 - frac) + this.igramVertFreq[idx + 1] * frac;
      mode.ref.devLoss = dl[idx] * (1 - frac) + dl[idx + 1] * frac;
    }
  }
}

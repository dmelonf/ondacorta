// -----------------------------------------------------------------------------
// TypeScript port of DVOACAP (unit FrMaps.pas).
//
// DVOACAP - an HF propagation prediction engine based on the VOACAP algorithms.
// Copyright (C) 2013-2025 Alex Shovkoplyas, VE3NEA.
// Distributed under the MIT License (https://github.com/VE3NEA/DVOACAP).
// Translated to TypeScript for the Onda Corta project; numerical behaviour is
// kept identical to the original. See THIRD_PARTY_NOTICES.md for the license.
// -----------------------------------------------------------------------------

import { HALF_PI, NORM_DECILE, RinD, DinR, TWO_PI, newDistribution, roundHalfEven, type Distribution } from './types';
import { makeSinCosArray } from './sincos';
import type { IonoMonthData } from './ionodata';

/** Fixed (time-independent) maps: six 1-MHz noise maps, land mass, YmF2. */
export const FM_NOISE1 = 0;
export const FM_NOISE6 = 5;
export const FM_LANDMASS = 6;
export const FM_YMF2 = 7;
const FIXED_KINDS = 8;

/** Variable (UT-dependent) maps. */
export const VM_ESU = 0;
export const VM_ESM = 1;
export const VM_ESL = 2;
export const VM_F2 = 3;
export const VM_FM3 = 4;
export const VM_ER = 5;
const VAR_KINDS = 6;

const P_ROWS = 16;
const P_COLS = 29;
const P_SIZE = P_ROWS * P_COLS;

/** Numerical (Fourier / spherical-function) maps of ionospheric and noise parameters. */
export class FourierMaps {
  private data: IonoMonthData | null = null;
  private fMonth = 0;
  private fSsn = Number.NaN;
  private fUtc = Number.NaN;

  /** P[kind][16][29] and ABP[kind][2] of TFixedCoeff (variant record "as used in code"). */
  private readonly P = new Float64Array(FIXED_KINDS * P_SIZE);
  private readonly ABP = new Float64Array(FIXED_KINDS * 2);

  /** SSN-interpolated coefficients per variable map: rows x cols. */
  private readonly cofion: Float64Array[] = new Array(VAR_KINDS);
  private readonly cofionCols: number[] = new Array(VAR_KINDS).fill(0);
  /** UT-interpolated coefficients per variable map. */
  private readonly coefV: Float64Array[] = new Array(VAR_KINDS);
  /** Scratch array for ComputeVarMap. */
  private g = new Float64Array(80);

  get month(): number {
    return this.fMonth;
  }

  get ssn(): number {
    return this.fSsn;
  }

  get utcTime(): number {
    return this.fUtc;
  }

  setMonthSsnUtc(data: IonoMonthData, ssn: number, utc: number): void {
    if (this.data !== data || this.fMonth !== data.month) {
      this.loadCoeff(data);
      this.interpolateInSsn(ssn);
      this.interpolateInUtc(utc);
    } else if (ssn !== this.fSsn) {
      this.interpolateInSsn(ssn);
      this.interpolateInUtc(utc);
    } else if (utc !== this.fUtc) {
      this.interpolateInUtc(utc);
    }
  }

  private get d(): IonoMonthData {
    if (!this.data) throw new Error('FourierMaps: no coefficient data loaded');
    return this.data;
  }

  private loadCoeff(data: IonoMonthData): void {
    this.data = data;
    this.fMonth = data.month;
    // fixed maps: FAKP (6 noise maps), FAKMAP (land/sea); HMYM is set in interpolateInSsn
    this.P.set(data.fakp, 0);
    this.P.set(data.fakmap, 6 * P_SIZE);
    // ABP = FAKABP (6x2) followed by ABMAP[0], ABMAP[1]
    this.ABP.set(data.fakabp, 0);
    this.ABP.set(data.abmap.subarray(0, 4), 12);
  }

  private interpolateInSsn(ssn: number): void {
    const d = this.d;
    this.fSsn = ssn;
    const r100 = (ssn - 0) / (100 - 0);
    const r125 = (ssn - 25) / (125 - 25);
    const r150 = (ssn - 10) / (150 - 10);

    const interp = (kind: number, src: Float64Array, rows: number, cols: number, r: number): void => {
      const n = rows * cols;
      const out = new Float64Array(n);
      for (let i = 0; i < n; i++) out[i] = src[i] * (1 - r) + src[n + i] * r;
      this.cofion[kind] = out;
      this.cofionCols[kind] = cols;
    };

    // foF2
    interp(VM_F2, d.xf2cof, 76, 13, r100);
    // foEs
    interp(VM_ESM, d.xesmcf, 61, 7, r150);
    // YmF2 (fixed map 7)
    const hm = FM_YMF2 * P_SIZE;
    for (let i = 0; i < P_SIZE; i++) this.P[hm + i] = d.xpmap[i] * (1 - r125) + d.xpmap[P_SIZE + i] * r125;
    // foEs lower decile. Note (DVOACAP): XESLCF is Hi and XESUCF is Lo, this is a bug in the input data
    interp(VM_ESL, d.xesucf, 55, 5, r150);
    // foEs upper decile
    interp(VM_ESU, d.xeslcf, 55, 5, r150);
    // M3000
    interp(VM_FM3, d.xfm3cf, 49, 9, r100);
    // foE
    interp(VM_ER, d.xercof, 22, 9, r150);
  }

  private interpolateInUtc(utc: number): void {
    const d = this.d;
    this.fUtc = utc;
    const W = makeSinCosArray((utc - 0.5) * TWO_PI, 7);
    for (let m = 0; m < VAR_KINDS; m++) {
      const cof = this.cofion[m];
      const cols = this.cofionCols[m];
      const rows = cof.length / cols;
      const nh = d.ikim[m * 10 + 9];
      const v = new Float64Array(rows);
      for (let i = 0; i < rows; i++) {
        const base = i * cols;
        let s = cof[base];
        for (let j = 1; j <= nh; j++) {
          s = s + W.sn[j] * cof[base + 2 * j - 1] + W.cs[j] * cof[base + 2 * j];
        }
        v[i] = s;
      }
      this.coefV[m] = v;
    }
  }

  // --------------------------------------------------------------------------
  //                          public interface
  // --------------------------------------------------------------------------

  computeFixedMap(kind: number, lat: number, eastLon: number): number {
    let result = this.ABP[kind * 2] + this.ABP[kind * 2 + 1] * (lat + HALF_PI);
    let lm: number;
    let ln: number;
    if (kind === FM_YMF2) {
      lm = 15;
      ln = 10;
    } else {
      lm = 29;
      ln = 15;
    }
    const Wn = makeSinCosArray(0.5 * eastLon, ln + 1);
    const Wm = makeSinCosArray(lat + HALF_PI, lm + 1);
    const base = kind * P_SIZE;
    for (let m = 0; m < lm; m++) {
      let r = 0;
      for (let n = 0; n < ln; n++) r = r + Wn.sn[n + 1] * this.P[base + n * P_COLS + m];
      result = result + Wm.sn[m + 1] * (r + this.P[base + 15 * P_COLS + m]);
    }
    return result;
  }

  /** `lat` is either latitude or modified magnetic dip, depending on kind; `gob` is cos(latitude). */
  computeVarMap(kind: number, lat: number, eastLon: number, gob: number): number {
    const d = this.d;
    const coef = this.coefV[kind];
    if (this.g.length < coef.length) this.g = new Float64Array(coef.length);
    const G = this.g;
    const sx = Math.sin(lat);
    const cx = gob;

    // G[] = Sx^N
    G[1] = sx;
    let lastI = d.ikim[kind * 10 + 0];
    for (let i = 2; i <= lastI; i++) G[i] = G[i - 1] * sx;

    // G[] = Sx^N * Cx^M * Sin/Cos(M*Lon)
    let powerCx = cx;
    for (let pwrC = 1; pwrC <= 8; pwrC++) {
      let i = lastI + 1;
      lastI = d.ikim[kind * 10 + pwrC];
      if (i >= lastI) break;
      G[i] = powerCx * Math.cos(pwrC * eastLon);
      G[i + 1] = powerCx * Math.sin(pwrC * eastLon);
      i += 2;
      while (i < lastI) {
        G[i] = sx * G[i - 2];
        G[i + 1] = sx * G[i - 1];
        i += 2;
      }
      powerCx = powerCx * cx;
    }

    let result = coef[0];
    for (let i = 1; i <= lastI; i++) result = result + G[i] * coef[i];
    return result;
  }

  computeZenMax(magDip: number): number {
    const d = this.d;
    const ssn = this.fSsn;
    return RinD * (d.achi[0] + d.bchi[0] * ssn + (d.achi[1] + d.bchi[1] * ssn) * Math.cos(magDip));
  }

  computeFoF1(zenAngle: number): number {
    const d = this.d;
    const ssn = this.fSsn;
    const cosZ = Math.cos(zenAngle);
    return (
      d.anew[0] + d.bnew[0] * ssn +
      (d.anew[1] + d.bnew[1] * ssn) * cosZ +
      (d.anew[2] + d.bnew[2] * ssn) * cosZ * cosZ
    );
  }

  computeF2Deviation(muf: number, lat: number, localTime: number, above: boolean): number {
    // local time
    let T = Math.trunc(localTime * 6 + 0.55);
    if (T >= 6) T = 0;
    // Lat
    let L = Math.trunc(8.5 - (Math.abs(lat) * 0.1) / RinD);
    if (L < 0) L = 0;
    else if (L > 7) L = 7;
    // above the muf
    if (!above) L += 8;
    // SSN
    let S: number;
    if (this.fSsn <= 50) S = 0;
    else if (this.fSsn <= 100) S = 1;
    else S = 2;
    // south lat
    if (lat <= 0) S += 3;

    const f2d = this.d.f2d[T * 96 + S * 16 + L];
    const result = Math.abs((1 - f2d) * muf) * (1 / NORM_DECILE);
    return Math.max(0.001, result);
  }

  computeExcessiveSystemLoss(magLat: number, localTime: number, over2500km: boolean): Distribution {
    const d = this.d;
    const NN = over2500km ? 3 : 0;
    const ND = magLat < 0 ? 3 : 0;

    const hour = roundHalfEven(localTime * 24);

    let LJ = Math.floor(hour / 3 - 0.33);
    if (LJ < 0) LJ = 7;
    if (magLat < 0) LJ += 8;

    let LD = Math.floor(hour / 6 - 0.33);
    if (LD < 0) LD = 3;

    let KJ = roundHalfEven((Math.abs(magLat * DinR) - 40) / 5);
    KJ = Math.max(0, Math.min(8, KJ));

    const sys = (a: number): number => d.sys[a * 144 + LJ * 9 + KJ];
    const perr = (a: number): number => d.perr[a * 36 + LD * 9 + KJ];

    const r = newDistribution();
    r.value.mdn = sys(NN + 1);
    r.value.hi = sys(NN + 2) / NORM_DECILE;
    r.value.lo = sys(NN) / NORM_DECILE;
    r.error.mdn = perr(ND);
    r.error.hi = perr(ND + 1);
    r.error.lo = perr(ND + 2);
    return r;
  }

  computeFam(idx1: number, idx2: number, u: number): number {
    const fam = this.d.fam;
    const base = idx1 * 14 + idx2 * 7;
    let r = fam[base];
    for (let i = 1; i <= 6; i++) r = u * r + fam[base + i];
    return r;
  }

  computeDud(idx1: number, idx2: number, u: number): number {
    const dud = this.d.dud;
    const base = idx1 * 60 + idx2 * 5;
    let r = dud[base];
    for (let i = 1; i <= 4; i++) r = u * r + dud[base + i];
    return r;
  }
}

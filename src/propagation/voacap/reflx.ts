// -----------------------------------------------------------------------------
// TypeScript port of DVOACAP (unit Reflx.pas).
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
  JUST_BELOW_MAX_ELEV,
  LAYERS,
  LAYER_E,
  LAYER_F1,
  LAYER_F2,
  MAX_ELEV_ANGLE,
  MAX_NON_POLE_LAT,
  RinD,
  assignModeInfo,
  copyModeInfo,
  copyReflection,
  newModeInfo,
  sqr,
  type IonoLayer,
  type ModeInfo,
} from './types';
import { calcElevationAngle, cosOfIncidence, hopDistance, sinOfIncidence } from './pathgeom';
import { corrToMartynsTheorem, getIndexOf, interpolateTable, type IonoProfile } from './ionoprof';
import type { CircuitMuf } from './mufcalc';

const MAX_MODES = 6;
const LAYER_END: readonly number[] = [10, 20, 30];

/** Reflectrix: all ray modes for one frequency, and mode search for a given hop distance. */
export class Reflectrix {
  private fKhz = 0; // JFHZ
  private lr: IonoLayer = LAYER_E; // IL
  private htIdx = 0; // IH
  private lowH = 0; // ILOW
  private highH = 0; // IHIGH
  private angIdx = 0; // IA
  private penAngles: [number, number, number] = [0, 0, 0];
  private modeCnt = 0; // IAF
  private done = false;

  fMhz = 0; // FREQ
  fProf: IonoProfile;
  minAngle: number;

  refl: ModeInfo[] = [];
  modes: ModeInfo[] = [];
  skipDistance = 0;
  maxDistance = 0;

  constructor(minAngle: number, freq: number, prof: IonoProfile) {
    this.minAngle = minAngle;
    this.fProf = prof;
    this.computeReflectrix(freq, prof);
  }

  // --------------------------------------------------------------------------
  //                 all modes for frequency (reflectrix)
  // --------------------------------------------------------------------------
  computeReflectrix(mhz: number, prof: IonoProfile): void {
    this.fMhz = mhz;
    this.fKhz = Math.trunc(mhz * 1000);
    this.fProf = prof;

    // compute penetration angles for all layers at frequency mhz
    this.penAngles = prof.computePenetrationAngles(mhz);

    this.skipDistance = 2147483647; // MAXINT
    this.maxDistance = 0;
    this.refl = Array.from({ length: 45 }, () => newModeInfo());
    this.modeCnt = 0;
    this.highH = 0;
    this.angIdx = 0;
    this.done = false;

    // find propagation modes for each layer
    this.findModesForLayer(LAYER_E);
    if (!this.done && prof.f1.fo > 0) this.findModesForLayer(LAYER_F1);
    if (!this.done) this.findModesForLayer(LAYER_F2);

    this.refl.length = this.modeCnt;
  }

  private findModesForLayer(lr: IonoLayer): void {
    this.setLayer(lr);
    const of = this.fProf.obliqueFreq as Int32Array[];
    const highAng = of.length - 1;

    // CHECK TO SEE IF ANY MODES FROM THIS LAYER
    if (this.penAngles[this.lr] <= 0) {
      this.done = false;
      return; // proceed to next layer
    }

    // CHECK IF PENETRATED ALL LAYERS
    if (this.penAngles[this.lr] > MAX_ELEV_ANGLE) {
      this.done = true;
      return; // end of search
    }

    // START OF SEARCH (for each angle in the Angles[] table)
    for (;;) {
      this.angIdx++;
      // STOP IF THERE ARE MORE HOPS THAN REASONABLE
      if (this.angIdx > highAng) {
        this.done = true;
        return;
      }

      // CHECK TO SEE IF LAYER WAS PENETRATED
      if (Angles[this.angIdx] >= this.penAngles[this.lr]) {
        this.addReflCusp();
        return;
      }

      // SEARCH FOR FREQUENCY
      const row = of[this.angIdx];
      for (;;) {
        if (row[this.lowH] >= this.fKhz) {
          this.addReflExact();
          break;
        } else if (this.htIdx >= this.highH) {
          break;
        } else if (this.fKhz === row[this.htIdx]) {
          this.addReflExact();
          break;
        } else if (this.fKhz > row[this.htIdx] && this.fKhz <= row[this.htIdx + 1]) {
          this.addReflInterp();
          break;
        } else {
          this.htIdx++;
        }
      }

      if (this.done) return;
    }
  }

  private setLayer(lr: IonoLayer): void {
    this.lowH = this.highH + 1;
    this.highH = LAYER_END[lr];
    this.htIdx = this.lowH;
    this.lr = lr;
  }

  /** EXACT FREQUENCY TO THREE PLACES (IN MHZ) */
  private addReflExact(): void {
    const mode = this.refl[this.modeCnt];
    mode.ref.elevation = Angles[this.angIdx];
    mode.layer = this.lr;
    this.fProf.populateModeInfo(mode, this.htIdx);
    this.addRefl();
  }

  /** INTERPOLATION */
  private addReflInterp(): void {
    const mode = this.refl[this.modeCnt];
    const row = (this.fProf.obliqueFreq as Int32Array[])[this.angIdx];
    mode.ref.elevation = Angles[this.angIdx];
    mode.layer = this.lr;
    let r = row[this.htIdx + 1] - row[this.htIdx];
    r = (this.fKhz - row[this.htIdx]) / Math.max(1, r);
    this.fProf.populateModeInfo(mode, this.htIdx, r);
    this.addRefl();
  }

  private addReflCusp(): void {
    // KEEP ANGLE COUNT CORRECT
    this.angIdx--;

    // INSERT OF CUSP
    let mode = this.refl[this.modeCnt];
    mode.ref.elevation = this.penAngles[this.lr];
    mode.layer = this.lr;
    this.fProf.populateModeInfo(mode, this.highH);
    this.addRefl();

    this.done = this.done || this.lr === LAYER_F2 || this.penAngles[this.lr] >= MAX_NON_POLE_LAT;
    if (this.done) return;

    // INSERT CUSP FOR NEXT LAYER
    mode = this.refl[this.modeCnt];
    mode.ref.elevation = this.refl[this.modeCnt - 1].ref.elevation + 0.001 * RinD;
    mode.layer = this.fProf.f1.fo > 0 ? ((this.lr + 1) as IonoLayer) : LAYER_F2;
    this.fProf.populateModeInfo(mode, this.highH + 1);
    this.addRefl();
  }

  private addRefl(): void {
    const mode = this.refl[this.modeCnt];

    // CORRECT MARTYN'S THEOREM
    const xfsq = sqr(this.fMhz / this.fProf.f2.fo);
    const xmut = 1 - sqr(mode.ref.vertFreq / this.fMhz);
    const corr = xfsq * xmut * corrToMartynsTheorem(mode.ref);
    mode.ref.virtHeight = mode.ref.virtHeight + corr;

    // ground distance, in radians
    mode.hopDist = hopDistance(mode.ref.elevation, mode.ref.virtHeight);

    // min and max distance
    if (mode.hopDist < this.skipDistance) this.skipDistance = mode.hopDist;
    if (mode.hopDist >= this.maxDistance && mode.ref.elevation >= this.minAngle) this.maxDistance = mode.hopDist;

    // if array full then done
    this.modeCnt++;
    this.done = this.modeCnt > this.refl.length - 1;
  }

  // --------------------------------------------------------------------------
  //                   find modes for the given hop distance
  // --------------------------------------------------------------------------
  findModes(hopDist: number, hopCnt: number): void {
    this.modes = [];
    this.modeCnt = 0;
    if (hopDist >= this.maxDistance) return;

    this.modes = Array.from({ length: MAX_MODES }, () => newModeInfo());
    const refl = this.refl;
    const highRefl = refl.length - 1;
    const eps = 0.001 / EarthR;
    let r = -1;

    do {
      r++;
      if (r >= highRefl) break;

      if (refl[r].hopDist < refl[r + 1].hopDist) {
        if (hopDist < refl[r].hopDist) continue;
        else if (hopDist === refl[r].hopDist) this.addModeExact(r, hopDist, hopCnt);
        else if (hopDist > refl[r + 1].hopDist) continue;
        else if (hopDist === refl[r + 1].hopDist) {
          r++;
          this.addModeExact(r, hopDist, hopCnt);
        } else if (Math.abs(refl[r + 1].hopDist - refl[r].hopDist) <= eps) this.addModeExact(r, hopDist, hopCnt);
        else this.addModeInterp(r, hopDist, hopCnt);
      } else if (refl[r].hopDist > refl[r + 1].hopDist) {
        if (refl[r].hopDist < hopDist) continue;
        else if (refl[r].hopDist === hopDist) this.addModeExact(r, hopDist, hopCnt);
        else if (hopDist < refl[r + 1].hopDist) continue;
        else if (hopDist === refl[r + 1].hopDist) {
          r++;
          this.addModeExact(r, hopDist, hopCnt);
        } else if (Math.abs(refl[r + 1].hopDist - refl[r].hopDist) <= eps) this.addModeExact(r, hopDist, hopCnt);
        else this.addModeInterp(r, hopDist, hopCnt);
      } else {
        // perhaps a bug in voacap: should be the other way around (comment from DVOACAP)
        if (Math.abs(hopDist - refl[r].hopDist) <= eps) continue;
        else this.addModeExact(r, hopDist, hopCnt);
      }
    } while (this.modeCnt !== this.modes.length);

    this.modes.length = this.modeCnt;
  }

  private addModeExact(idx: number, hopDist: number, hopCnt: number): void {
    // Pascal: Modes[ModeCnt] := Refl[AIdx] (record copy)
    assignModeInfo(this.modes[this.modeCnt], this.refl[idx]);
    const m = this.modes[this.modeCnt];
    if (m.ref.elevation >= this.minAngle) {
      // INMUF.FOR line 43
      m.hopDist = hopDist;
      m.hopCnt = hopCnt;
      this.modeCnt++;
    }
  }

  private addModeInterp(idx: number, hopDist: number, hopCnt: number): void {
    const mode = this.modes[this.modeCnt];
    const a = this.refl[idx];
    const b = this.refl[idx + 1];
    mode.layer = a.layer;
    mode.hopDist = hopDist;
    mode.hopCnt = hopCnt;

    // DO LINEAR INTERPOLATION
    const r = (hopDist - a.hopDist) / (b.hopDist - a.hopDist);
    mode.ref.trueHeight = a.ref.trueHeight * (1 - r) + b.ref.trueHeight * r;
    mode.ref.virtHeight = a.ref.virtHeight * (1 - r) + b.ref.virtHeight * r;
    mode.ref.devLoss = a.ref.devLoss * (1 - r) + b.ref.devLoss * r;

    // BUT FORCE CORRECT GEOMETRY BY CALCULATING RADIATION ANGLE AND
    // SNELL'S LAW BY CALCULATING FV
    mode.ref.elevation = calcElevationAngle(hopDist, mode.ref.virtHeight);
    mode.ref.vertFreq = this.fMhz * cosOfIncidence(mode.ref.elevation, mode.ref.trueHeight);

    if (mode.ref.elevation >= this.minAngle) this.modeCnt++;
  }

  // --------------------------------------------------------------------------
  //                 find over-the-muf and zero distance modes
  // --------------------------------------------------------------------------
  addOverTheMufAndVertModes(hopDist: number, hopCnt: number, cmuf: CircuitMuf): void {
    const EPS = 0.4001;
    // WHAT LAYERS ARE IN
    const layers = new Set<IonoLayer>();
    for (const m of this.modes) layers.add(m.layer);

    // CHECK ON VERY SHORT DISTANCE (TAKE-OFF ANGLE >= 89.9)
    // VERY SHORT DISTANCE, MAY NOT BE OVER MUF FOR F2 LAYER.
    // SO PROGRAM WILL DO ZERO DISTANCE WHICH MAY NOT BE IN THE REFLECTRIX
    if (cmuf.mufInfo[cmuf.layer].ref.elevation > JUST_BELOW_MAX_ELEV) {
      this.addVerticalMode(hopDist, hopCnt);
      return;
    }

    // Pascal uses a single uninitialised local record for both loops below;
    // all fields that are read later are assigned before use.
    let mode = newModeInfo();

    // OVER-THE-MUF / INSERT MUF[L] MODE
    for (const L of LAYERS) {
      if (this.modeCnt >= MAX_MODES - 1) break;
      else if (layers.has(L)) continue;
      else if (L === LAYER_F1 && this.fProf.f1.fo <= 0) continue;
      else if (this.fMhz + EPS >= cmuf.mufInfo[L].muf && hopCnt === cmuf.mufInfo[L].hopCount) {
        mode.ref = copyReflection(cmuf.mufInfo[L].ref);
        mode.layer = L;
        mode.hopDist = hopDist;
        mode.hopCnt = hopCnt;
        this.addMode(mode);
        layers.add(L);
      }
    }

    if (cmuf.mufInfo[cmuf.layer].hopCount === hopCnt) {
      if (this.modes.length === 0) this.addVerticalMode(hopDist, hopCnt);
      return;
    }

    // CHECK ON ABOVE THE MUF FOR THIS ORDER HOP
    // FIND NEW MUF FOR MODE WITH THIS NUMBER OF HOPS
    for (const L of LAYERS) {
      if (this.modeCnt >= MAX_MODES - 1) break;
      else if (layers.has(L)) continue;
      else if (L === LAYER_F1 && this.fProf.f1.fo <= 0) continue;
      else if (hopCnt < cmuf.mufInfo[L].hopCount) continue;

      const mi = cmuf.mufInfo[L];
      mode = copyModeInfo(mode);
      mode.ref.trueHeight = mi.ref.trueHeight;
      mode.ref.vertFreq = mi.ref.vertFreq;
      mode.ref.devLoss = mi.ref.devLoss;
      mode.layer = L;
      mode.hopDist = hopDist;
      mode.hopCnt = hopCnt;

      mode.ref.virtHeight = interpolateTable(mode.ref.vertFreq, this.fProf.igramVertFreq, this.fProf.igramVirtHeight);
      mode.ref.elevation = calcElevationAngle(hopDist, mode.ref.virtHeight);
      // ESD
      let modeMuf = mi.ref.vertFreq / cosOfIncidence(mode.ref.elevation, mode.ref.trueHeight);

      // CORRECTION TO MARTYN'S THEOREM, SEE CURMUF
      mode.ref.virtHeight =
        mode.ref.virtHeight +
        sqr(modeMuf / this.fProf.layer(L).fo) *
          sqr(sinOfIncidence(mode.ref.elevation, mode.ref.trueHeight)) *
          corrToMartynsTheorem(mode.ref);

      mode.ref.elevation = calcElevationAngle(hopDist, mode.ref.virtHeight);
      modeMuf = mi.ref.vertFreq / cosOfIncidence(mode.ref.elevation, mode.ref.trueHeight);
      if (modeMuf > this.fMhz + EPS) continue;

      this.addMode(mode);
      layers.add(L);
    }

    this.modes.length = this.modeCnt;
  }

  private addVerticalMode(hopDist: number, hopCnt: number): void {
    const prof = this.fProf;
    const freq = this.fMhz - 0.001;
    const vf = prof.igramVertFreq;

    // find freq in IgramVertFreq
    const idx = getIndexOf(freq, vf);
    let r: number;
    if (freq === vf[idx]) r = 0;
    else if (idx === vf.length - 1) return;
    else r = (freq - vf[idx]) / (vf[idx + 1] - vf[idx]);

    const mode = newModeInfo();
    // TrueHeight, VirtHeight, VertFreq, DevLoss
    prof.populateModeInfo(mode, idx, r);
    mode.ref.elevation = Math.PI / 2;
    mode.hopDist = hopDist;
    mode.hopCnt = hopCnt;

    // which layer reflects? (the Pascal local record is left uninitialised if no
    // layer is found; that cannot happen for idx < 30, F2 is used as a fallback)
    mode.layer = LAYER_F2;
    for (const L of LAYERS) {
      if (mode.ref.trueHeight < prof.layer(L).hm) {
        mode.layer = L;
        break;
      }
    }
    this.addMode(mode);
  }

  private addMode(mode: ModeInfo): void {
    this.modeCnt++;
    this.modes.length = this.modeCnt - 1;
    this.modes.push(copyModeInfo(mode));
  }
}

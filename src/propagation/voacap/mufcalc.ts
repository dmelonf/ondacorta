// -----------------------------------------------------------------------------
// TypeScript port of DVOACAP (unit MufCalc.pas).
//
// DVOACAP - an HF propagation prediction engine based on the VOACAP algorithms.
// Copyright (C) 2013-2025 Alex Shovkoplyas, VE3NEA.
// Distributed under the MIT License (https://github.com/VE3NEA/DVOACAP).
// Translated to TypeScript for the Onda Corta project; numerical behaviour is
// kept identical to the original. See THIRD_PARTY_NOTICES.md for the license.
// -----------------------------------------------------------------------------

import {
  NORM_DECILE,
  Rad_2000Km,
  LAYER_E,
  LAYER_F1,
  LAYER_F2,
  copyMufInfo,
  cumulativeNormal,
  newMufInfo,
  sqr,
  type IonoLayer,
  type MufInfo,
} from './types';
import { calcElevationAngle, sinOfIncidence, type PathGeometry } from './pathgeom';
import type { FourierMaps } from './frmaps';
import { HmE, YmE, corrToMartynsTheorem, type IonoProfile } from './ionoprof';

const FQDEL = 0.1;

/** Select the controlling sample area (profile) for the circuit MUF. */
export function selectProfile(profiles: readonly IonoProfile[]): IonoProfile {
  switch (profiles.length) {
    case 1:
      return profiles[0];
    case 2:
      return profiles[0].e.fo <= profiles[1].e.fo ? profiles[0] : profiles[1];
    case 3:
      if (Math.abs(profiles[0].f2.fo - profiles[2].f2.fo) > 0.01) {
        return profiles[0].f2.fo <= profiles[2].f2.fo ? profiles[0] : profiles[2];
      }
      return profiles[0].e.fo <= profiles[2].e.fo ? profiles[0] : profiles[2];
    default:
      throw new Error(`selectProfile: unexpected number of profiles ${profiles.length}`);
  }
}

/**
 * Probability that the MUF exceeds freq.
 * freq     operating frequency
 * modeMuf  MUF at a set angle for a particular layer, for one hop (may not be the circuit MUF)
 * median   where the median of the distribution is placed (= FOT, MUF or HPF)
 * sigmaLo  lower decile, sigmaHi upper decile
 */
export function calcMufProb(freq: number, modeMuf: number, median: number, sigmaLo: number, sigmaHi: number): number {
  let z = freq - modeMuf;
  if (median <= 0) return z <= 0 ? 1 : 0;
  const sig = z <= 0 ? sigmaLo : sigmaHi;
  z = z / Math.max(0.001, (modeMuf * sig) / median);
  return 1 - cumulativeNormal(z);
}

/** Circuit MUF (E, F1, F2 layer MUFs and their distributions). */
export class CircuitMuf {
  private profile: IonoProfile | null = null;
  // temp vars computed in ComputeFirstEstimate and used elsewhere
  private hopDist = 0;
  private sinISqr = 0;

  minAngle = 0;

  // output
  mufInfo: MufInfo[] = [newMufInfo(), newMufInfo(), newMufInfo()];
  fot = 0;
  muf = 0;
  hpf = 0;
  angle = 0;
  layer: IonoLayer = LAYER_F2;

  constructor(
    private readonly path: PathGeometry,
    private readonly map: FourierMaps,
  ) {}

  computeCircuitMuf(profiles: readonly IonoProfile[]): void {
    // SELECT CONTROLLING SAMPLE AREA
    const profile = selectProfile(profiles);
    this.profile = profile;

    // CALCULATE ELECTRON DENSITY PROFILE
    profile.computeElDensityProfile();

    const mi: MufInfo[] = [newMufInfo(), newMufInfo(), newMufInfo()];
    // E LAYER MUF
    mi[LAYER_E] = this.computeMufE();
    // F2 LAYER MUF
    mi[LAYER_F2] = this.computeMufF2();
    // F1 LAYER MUF
    mi[LAYER_F1] = profile.f1.fo === 0 ? copyMufInfo(mi[LAYER_E]) : this.computeMufF1();
    this.mufInfo = mi;

    // CIRCUIT MUF. NOTE THAT ES IS NOT INCLUDED HERE
    this.fot = Math.max(mi[LAYER_E].fot, mi[LAYER_F1].fot, mi[LAYER_F2].fot);
    this.muf = Math.max(mi[LAYER_E].muf, mi[LAYER_F1].muf, mi[LAYER_F2].muf);
    this.hpf = Math.max(mi[LAYER_E].hpf, mi[LAYER_F1].hpf, mi[LAYER_F2].hpf);

    if (mi[LAYER_E].muf >= this.muf) {
      this.angle = mi[LAYER_E].ref.elevation;
      this.layer = LAYER_E;
    } else if (mi[LAYER_F1].muf >= this.muf) {
      this.angle = mi[LAYER_F1].ref.elevation;
      this.layer = LAYER_F1;
    } else {
      this.angle = mi[LAYER_F2].ref.elevation;
      this.layer = LAYER_F2;
    }
  }

  private get prof(): IonoProfile {
    if (!this.profile) throw new Error('CircuitMuf: no profile');
    return this.profile;
  }

  private computeMufE(): MufInfo {
    const r = newMufInfo();
    // TANGENT FREQUENCIES
    r.ref.vertFreq = this.prof.e.fo / Math.sqrt(1 + (0.5 * YmE) / HmE);
    this.computeFirstEstimate(r);
    // DISTRIBUTION FOR E LAYER MUF
    r.sigLo = Math.max(0.01, 0.1 * r.muf);
    r.sigHi = r.sigLo;
    // DECILES
    r.fot = r.muf - NORM_DECILE * r.sigLo;
    r.hpf = r.muf + NORM_DECILE * r.sigHi;
    // THE DEVIATIVE LOSS FACTOR FOR THE E LAYER
    r.ref.devLoss = 0;
    return r;
  }

  private computeMufF2(): MufInfo {
    const BEX = 9.5;
    const p = this.prof;
    const r = newMufInfo();
    // TANGENT FREQUENCIES
    const xtF2 = 1 / Math.sqrt(1 + (0.5 * p.f2.ym) / p.f2.hm);
    r.ref.vertFreq = p.f2.fo * xtF2;

    // FORCE F2MUF TO APPROACH MUF(0)
    if (this.path.dist < Rad_2000Km) {
      const beta = 1 + (1 / xtF2 - 1) * Math.exp((-BEX * this.path.dist) / Rad_2000Km);
      r.ref.vertFreq = r.ref.vertFreq * beta;
    }

    this.computeFirstEstimate(r);
    this.refineEstimate(r, p.f2.fo);

    // F2 MUF DISTRIBUTION FROM THE F2 M(3000) TABLES
    r.sigLo = Math.max(0.01, this.map.computeF2Deviation(r.muf, p.lat, p.localTimeF2, false));
    r.sigHi = Math.max(0.01, this.map.computeF2Deviation(r.muf, p.lat, p.localTimeF2, true));

    r.fot = r.muf - NORM_DECILE * r.sigLo;
    r.hpf = r.muf + NORM_DECILE * r.sigHi;
    r.ref.devLoss = 0;
    return r;
  }

  private computeMufF1(): MufInfo {
    const p = this.prof;
    const r = newMufInfo();
    // TANGENT FREQUENCIES
    r.ref.vertFreq = p.f1.fo / Math.sqrt(1 + (0.5 * p.f1.ym) / p.f1.hm);
    this.computeFirstEstimate(r);
    this.refineEstimate(r, p.f1.fo);

    r.sigLo = Math.max(0.01, 0.1 * r.muf);
    r.sigHi = r.sigLo;

    r.fot = r.muf - NORM_DECILE * r.sigLo;
    r.hpf = r.muf + NORM_DECILE * r.sigHi;
    r.ref.devLoss = 0;
    return r;
  }

  private computeFirstEstimate(r: MufInfo): void {
    const p = this.prof;
    // height
    r.ref.trueHeight = p.getTrueHeight(r.ref.vertFreq);
    r.ref.virtHeight = p.getVirtualHeightGauss(r.ref.vertFreq);
    // hops
    r.hopCount = this.path.hopCount(this.minAngle, r.ref.virtHeight);
    this.hopDist = this.path.dist / r.hopCount;
    // elevation angle
    r.ref.elevation = calcElevationAngle(this.hopDist, r.ref.virtHeight);
    // muf
    this.sinISqr = sqr(sinOfIncidence(r.ref.elevation, r.ref.trueHeight));
    r.muf = r.ref.vertFreq / Math.sqrt(1 - this.sinISqr);
  }

  private refineEstimate(r: MufInfo, layerFo: number): void {
    const origHeight = r.ref.virtHeight;
    const corr0 = corrToMartynsTheorem(r.ref);

    // iteration for MufF2.Muf, HPX2. allows 4 tries to obtain epsilon of 0.1
    for (let i = 1; i <= 4; i++) {
      const prevMuf = r.muf;
      // CORRECTION TO MARTYN'S THEOREM
      const corr = corr0 * sqr(prevMuf / layerFo) * this.sinISqr;
      // CORRECTED VIRTUAL HEIGHT
      r.ref.virtHeight = origHeight + corr;
      // new elevation angle and MUF
      r.ref.elevation = calcElevationAngle(this.hopDist, r.ref.virtHeight);
      this.sinISqr = sqr(sinOfIncidence(r.ref.elevation, r.ref.trueHeight));
      r.muf = r.ref.vertFreq / Math.sqrt(1 - this.sinISqr);
      // CORRECTION IS SUFFICIENT
      if (Math.abs(r.muf - prevMuf) <= FQDEL) break;
    }
  }
}

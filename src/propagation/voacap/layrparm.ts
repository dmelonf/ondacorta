// -----------------------------------------------------------------------------
// TypeScript port of DVOACAP (unit LayrParm.pas).
//
// DVOACAP - an HF propagation prediction engine based on the VOACAP algorithms.
// Copyright (C) 2013-2025 Alex Shovkoplyas, VE3NEA.
// Distributed under the MIT License (https://github.com/VE3NEA/DVOACAP).
// Translated to TypeScript for the Onda Corta project; numerical behaviour is
// kept identical to the original. See THIRD_PARTY_NOTICES.md for the license.
// -----------------------------------------------------------------------------

import { RinD, voaSign, type ControlPoint } from './types';
import { FM_YMF2, VM_ER, VM_ESL, VM_ESM, VM_ESU, VM_F2, VM_FM3, type FourierMaps } from './frmaps';

/** Compute retardation; adjust the F1 layer if necessary. */
function computeF2Retardation(pnt: ControlPoint): number {
  const DELZ = 2 * RinD;
  const XF1 = 1.1;

  // E LAYER RETARDATION
  const fc = 0.834 * pnt.f2.fo;
  let fec = Math.max(1.1, fc / pnt.e.fo);
  let result = fec * Math.log((fec + 1) / (fec - 1));
  result = (result - 2) * pnt.e.ym;

  // FORCE MERGER OF F1 LAYER INTO F2 LAYER. CHECK IF F1 IS AT TWILIGHT
  if (pnt.f1.fo > 0) {
    fec = Math.max(XF1, fc / pnt.f1.fo);
    fec = fec * Math.log((fec + 1) / (fec - 1));
    const zn = pnt.zenMax - DELZ;
    let rft: number;

    if (pnt.zenAngle <= zn) {
      // daytime
      rft = 0.5 * pnt.f1.ym * (fec - 2);
    } else {
      // twilight: force F1 up into F2 and retardation to zero from ZN to ZMAX
      const sz = (pnt.zenAngle - zn) / DELZ;
      const hn = 165 + (0.6428 / RinD) * zn;
      const yn = (hn * pnt.f1.ym) / pnt.f1.hm;
      rft = 0.5 * yn * (fec - 2) * (1 - sz);

      // F2 WITHOUT F1
      const hm = pnt.hpF2 - result;
      const ym = hm / pnt.rat;
      let dH = hm - ym - (hn - yn);

      if (dH > 0) {
        // BOTTOM OF F1 GOES TO BOTTOM OF F2
        dH = dH * (1 - sz);
        pnt.f1.hm = hm - ym - dH + pnt.f1.ym;

        if (pnt.f1.fo > fc) {
          // F1 IS ALSO CLOSE TO F2 IN FREQUENCY, FORCE F1 YM TO F2 YM
          const y1Max = yn + ((ym - yn) * (pnt.f1.fo / pnt.f2.fo - 0.834)) / 0.166;
          pnt.f1.ym = yn + (y1Max - yn) * sz;
          pnt.f1.hm = hm - ym - dH + pnt.f1.ym;
        }
      }
    }
    result = result + rft;
  }
  return result;
}

/** Ionospheric layer parameters at a control point (ComputeIonoParams). */
export function computeIonoParams(pnt: ControlPoint, map: FourierMaps): void {
  const PSC4 = 0.7;
  const BETAE = 5.5;
  const BETAF1 = 4.0;
  const cosLat = Math.cos(pnt.loc.lat);

  // E layer
  let v = map.computeVarMap(VM_ER, pnt.loc.lat, pnt.eastLon, cosLat);
  if (v < 0.36) v = 0.36 * Math.sqrt(1 + 0.0098 * map.ssn);
  pnt.e.fo = v;
  pnt.e.hm = 110;
  pnt.e.ym = 110 / BETAE;
  // never used, overwritten in SIGDIS
  pnt.absorp = -0.04 * Math.exp(-2.937 + 0.8445 * pnt.e.fo);

  // F1 layer
  pnt.zenMax = map.computeZenMax(pnt.magDip);
  if (pnt.zenAngle <= pnt.zenMax) {
    pnt.f1.fo = map.computeFoF1(pnt.zenAngle);
    pnt.f1.hm = 165 + (0.6428 / RinD) * pnt.zenAngle;
    pnt.f1.ym = pnt.f1.hm / BETAF1;
  } else {
    pnt.f1.fo = 0;
  }

  // F2 layer
  const gm = Math.abs(pnt.magLat) - 0.25 * Math.PI;
  const z = pnt.zenAngle * voaSign(pnt.localTime - 0.5) + Math.PI;
  pnt.rat = Math.max(2, map.computeFixedMap(FM_YMF2, gm, z));
  pnt.f2m3 = map.computeVarMap(VM_FM3, pnt.magDip, pnt.eastLon, cosLat);
  pnt.hpF2 = 1490 / pnt.f2m3 - 176;

  pnt.f2.fo = map.computeVarMap(VM_F2, pnt.magDip, pnt.eastLon, cosLat);
  pnt.f2.fo = pnt.f2.fo + 0.5 * pnt.gyroFreq;
  pnt.f1.fo = Math.min(pnt.f1.fo, pnt.f2.fo - 0.2); // F1 MUST BE LESS THAN F2

  pnt.f2.hm = pnt.hpF2 - computeF2Retardation(pnt);
  pnt.f2.ym = pnt.f2.hm / pnt.rat;

  // Es layer (computed for completeness; not used by the DVOACAP engine)
  pnt.es.fo = map.computeVarMap(VM_ESM, pnt.magDip, pnt.eastLon, cosLat) * PSC4;
  pnt.esFoLo = map.computeVarMap(VM_ESL, pnt.magDip, pnt.eastLon, cosLat) * PSC4;
  pnt.esFoHi = map.computeVarMap(VM_ESU, pnt.magDip, pnt.eastLon, cosLat) * PSC4;
  pnt.es.hm = 110;
}

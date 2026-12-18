// -----------------------------------------------------------------------------
// TypeScript port of DVOACAP (unit SinCos.pas).
//
// DVOACAP - an HF propagation prediction engine based on the VOACAP algorithms.
// Copyright (C) 2013-2025 Alex Shovkoplyas, VE3NEA.
// Distributed under the MIT License (https://github.com/VE3NEA/DVOACAP).
// Translated to TypeScript for the Onda Corta project; numerical behaviour is
// kept identical to the original. See THIRD_PARTY_NOTICES.md for the license.
// -----------------------------------------------------------------------------

/** Sines and cosines of x, 2x, ... (len-1)x computed with the same recurrence as DVOACAP. */
export interface SinCosArray {
  sn: Float64Array;
  cs: Float64Array;
}

export function makeSinCosArray(x: number, len: number): SinCosArray {
  const sn = new Float64Array(len);
  const cs = new Float64Array(len);
  sn[0] = 0;
  cs[0] = 1;
  sn[1] = Math.sin(x);
  cs[1] = Math.cos(x);
  for (let i = 2; i < len; i++) {
    sn[i] = sn[1] * cs[i - 1] + cs[1] * sn[i - 1];
    cs[i] = cs[1] * cs[i - 1] - sn[1] * sn[i - 1];
  }
  return { sn, cs };
}

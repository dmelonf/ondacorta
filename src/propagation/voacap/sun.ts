// -----------------------------------------------------------------------------
// TypeScript port of DVOACAP (unit Sun.pas).
//
// DVOACAP - an HF propagation prediction engine based on the VOACAP algorithms.
// Copyright (C) 2013-2025 Alex Shovkoplyas, VE3NEA.
// Distributed under the MIT License (https://github.com/VE3NEA/DVOACAP).
// Translated to TypeScript for the Onda Corta project; numerical behaviour is
// kept identical to the original. See THIRD_PARTY_NOTICES.md for the license.
// -----------------------------------------------------------------------------

import { RinD, TWO_PI, type GeoPoint, frac } from './types';

/** Sub-solar latitude at the start and end of each month (VOACAP table). */
const SunLat: readonly (readonly [number, number])[] = [
  [-23.05 * RinD, -17.31 * RinD],
  [-17.3 * RinD, -7.89 * RinD],
  [-7.88 * RinD, 4.21 * RinD],
  [4.26 * RinD, 14.8 * RinD],
  [14.84 * RinD, 21.93 * RinD],
  [21.93 * RinD, 23.45 * RinD],
  [23.15 * RinD, 18.23 * RinD],
  [18.2 * RinD, 8.68 * RinD],
  [8.55 * RinD, -2.86 * RinD],
  [-2.9 * RinD, -14.16 * RinD],
  [-14.2 * RinD, -21.68 * RinD],
  [-21.66 * RinD, -23.45 * RinD],
];

/**
 * Solar zenith angle (radians) at point P. `utc` is the UTC time as a fraction of a day.
 * As in VOACAP, the sub-solar latitude is the one of the two month-end values that is
 * closer to the point's latitude.
 */
export function computeZenithAngle(p: GeoPoint, utc: number, month: number): number {
  const sunLon = Math.PI - utc * TWO_PI;
  const pair = SunLat[month - 1];
  const sunLat = Math.abs(p.lat - pair[0]) > Math.abs(p.lat - pair[1]) ? pair[0] : pair[1];
  const c =
    Math.sin(p.lat) * Math.sin(sunLat) + Math.cos(p.lat) * Math.cos(sunLat) * Math.cos(p.lon - sunLon);
  return Math.acos(c);
}

/** Local mean solar time as a fraction of a day (VOACAP uses 1..24 h, never 0 h). */
export function computeLocalTime(utc: number, lon: number): number {
  let r = frac(utc + 1 + lon / TWO_PI);
  if (r < 1e-4) r = 1;
  return r;
}

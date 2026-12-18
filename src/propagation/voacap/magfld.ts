// -----------------------------------------------------------------------------
// TypeScript port of DVOACAP (unit MagFld.pas).
//
// DVOACAP - an HF propagation prediction engine based on the VOACAP algorithms.
// Copyright (C) 2013-2025 Alex Shovkoplyas, VE3NEA.
// Distributed under the MIT License (https://github.com/VE3NEA/DVOACAP).
// Translated to TypeScript for the Onda Corta project; numerical behaviour is
// kept identical to the original. See THIRD_PARTY_NOTICES.md for the license.
// -----------------------------------------------------------------------------

import { HALF_PI, MAX_NON_POLE_LAT, RinD, sqr, voaSign, type ControlPoint } from './types';
import { makeSinCosArray } from './sincos';

/** Geomagnetic North Pole used by VOACAP. */
export const MagPole = { lat: 79.5 * RinD, lon: -69.0 * RinD };

const CT: readonly (readonly number[])[] = [
  [0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0],
  [0.33333333, 0, 0, 0, 0, 0, 0],
  [0.26666667, 0.2, 0, 0, 0, 0, 0],
  [0.25714286, 0.22857142, 0.14285714, 0, 0, 0, 0],
  [0.25396825, 0.23809523, 0.19047619, 0.11111111, 0, 0, 0],
  [0.25252525, 0.24242424, 0.21212121, 0.16161616, 0.09090909, 0, 0],
];

const G: readonly (readonly number[])[] = [
  [0, 0, 0, 0, 0, 0, 0],
  [0.304112, 0.021474, 0, 0, 0, 0, 0],
  [0.024035, -0.051253, -0.013381, 0, 0, 0, 0],
  [-0.031518, 0.06213, -0.024898, -0.006496, 0, 0, 0],
  [-0.041794, -0.045298, -0.021795, 0.007008, -0.002044, 0, 0],
  [0.016256, -0.034407, -0.019447, -0.000608, 0.002775, 0.000697, 0],
  [-0.019523, -0.004853, 0.003212, 0.021413, 0.001051, 0.000227, 0.001115],
];

const H: readonly (readonly number[])[] = [
  [0, 0.0, 0, 0, 0, 0, 0],
  [0, -0.057989, 0, 0, 0, 0, 0],
  [0, 0.033124, -0.001579, 0, 0, 0, 0],
  [0, 0.01487, -0.004075, 0.00021, 0, 0, 0],
  [0, -0.011825, 0.010006, 0.00043, 0.001385, 0, 0],
  [0, -0.000796, -0.002, 0.004597, 0.002421, -0.001218, 0],
  [0, -0.005758, -0.008735, -0.003406, -0.000118, -0.001116, -0.000325],
];

/** Magnetic field model of VOACAP (spherical harmonics, degree 6, at 300 km). */
export class GeoMagneticField {
  private readonly mSin = Math.sin(MagPole.lat);
  private readonly mCos = Math.cos(MagPole.lat);
  private readonly P: Float64Array[] = Array.from({ length: 7 }, () => new Float64Array(7));
  private readonly DP: Float64Array[] = Array.from({ length: 7 }, () => new Float64Array(7));
  private X = 0;
  private Y = 0;
  private Z = 0;

  /** Sets magLat, gyroFreq and magDip (modified dip) of the control point. */
  compute(pnt: ControlPoint): void {
    this.computeXYZ(pnt);
    const X = this.X;
    const Y = this.Y;
    const Z = this.Z;
    const mag2 = Math.sqrt(sqr(X) + sqr(Y));
    const mag3 = Math.sqrt(sqr(X) + sqr(Y) + sqr(Z));

    // magnetic latitude
    let qCos =
      this.mSin * Math.sin(pnt.loc.lat) +
      this.mCos * Math.cos(pnt.loc.lat) * Math.cos(pnt.loc.lon - MagPole.lon);
    if (Math.abs(qCos) > 1) qCos = voaSign(qCos);
    pnt.magLat = HALF_PI - Math.acos(qCos);

    // gyrofrequency
    pnt.gyroFreq = 2.8 * mag3;

    // modified magnetic dip
    const gob = Math.max(0.000001, Math.cos(pnt.loc.lat));
    pnt.magDip = Math.atan(Math.atan(-Z / mag2) / Math.sqrt(gob));
  }

  private computeXYZ(pnt: ControlPoint): void {
    const earthR = 6371200; // meters
    const height = 300000; // meters
    const AR = earthR / (earthR + height);

    let lat: number;
    let lon: number;
    // avoid poles where Cos(Lat) = 0
    if (pnt.loc.lat > MAX_NON_POLE_LAT) {
      lat = MAX_NON_POLE_LAT;
      lon = 0;
    } else if (pnt.loc.lat < -MAX_NON_POLE_LAT) {
      lat = -MAX_NON_POLE_LAT;
      lon = 0;
    } else {
      lat = pnt.loc.lat;
      lon = pnt.eastLon;
    }

    const C = Math.sin(lat);
    const S = Math.cos(lat);
    const W = makeSinCosArray(lon, 7);
    const P = this.P;
    const DP = this.DP;

    let pwrAR = sqr(AR);
    P[0][0] = 1;
    DP[0][0] = 0;
    let Z = 0;
    let Y = 0;
    let X = 0;

    for (let n = 1; n <= 6; n++) {
      let sumZ = 0;
      let sumY = 0;
      let sumX = 0;
      for (let m = 0; m <= n; m++) {
        if (m === n) {
          P[n][n] = S * P[n - 1][n - 1];
          DP[n][n] = S * DP[n - 1][n - 1] + C * P[n - 1][n - 1];
        } else if (n === 1) {
          P[1][0] = C;
          DP[1][0] = -S;
        } else {
          P[n][m] = C * P[n - 1][m] - CT[n][m] * P[n - 2][m];
          DP[n][m] = C * DP[n - 1][m] - S * P[n - 1][m] - CT[n][m] * DP[n - 2][m];
        }
        const temp = G[n][m] * W.cs[m] + H[n][m] * W.sn[m];
        sumZ += P[n][m] * temp;
        sumY += DP[n][m] * temp;
        sumX += m * P[n][m] * (-G[n][m] * W.sn[m] + H[n][m] * W.cs[m]);
      }
      pwrAR *= AR;
      Z = Z - pwrAR * (n + 1) * sumZ;
      Y = Y - pwrAR * sumY;
      X = X + pwrAR * sumX;
    }
    X = X / S;
    this.X = X;
    this.Y = Y;
    this.Z = Z;
  }
}

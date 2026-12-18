// -----------------------------------------------------------------------------
// TypeScript port of DVOACAP (unit PathGeom.pas).
//
// DVOACAP - an HF propagation prediction engine based on the VOACAP algorithms.
// Copyright (C) 2013-2025 Alex Shovkoplyas, VE3NEA.
// Distributed under the MIT License (https://github.com/VE3NEA/DVOACAP).
// Translated to TypeScript for the Onda Corta project; numerical behaviour is
// kept identical to the original. See THIRD_PARTY_NOTICES.md for the license.
// -----------------------------------------------------------------------------

import {
  EarthR,
  HALF_PI,
  MAX_NON_POLE_LAT,
  MIN_NON_POLE_COSLAT,
  MIN_RXTX_DIST,
  MIN_RXTX_DIST2,
  TWO_PI,
  mathSign,
  sqr,
  type GeoPoint,
} from './types';

// Note: in PathGeom.pas the identifier `Sign` resolves to Delphi's Math.Sign
// (Math is the last unit in its uses clause), which returns 0 for 0. The port
// keeps that behaviour by using mathSign() in this file.

/** Great-circle geometry of the circuit (short or genuine long path). */
export class PathGeometry {
  longPath = false;
  tx: GeoPoint = { lat: 0, lon: 0 };
  rx: GeoPoint = { lat: 0, lon: 0 };
  /** Path length, radians of arc (2*pi - short distance for the long path). */
  dist = 0;
  /** Azimuth tx -> rx along the selected path, radians clockwise from north. */
  azimTR = 0;
  /** Azimuth rx -> tx along the selected path, radians clockwise from north. */
  azimRT = 0;
  private dLon = 0;

  setTxRx(aTx: GeoPoint, aRx: GeoPoint): void {
    this.tx = { lat: aTx.lat, lon: aTx.lon };
    this.rx = { lat: aRx.lat, lon: aRx.lon };
    const tx = this.tx;
    const rx = this.rx;

    // move Rx away from Tx a little bit
    if (Math.max(Math.abs(rx.lat - tx.lat), Math.abs(rx.lon - tx.lon)) <= MIN_RXTX_DIST) {
      rx.lat = rx.lat - mathSign(rx.lat) * MIN_RXTX_DIST;
    }

    // at poles, force long=0
    if (Math.abs(rx.lat) > MAX_NON_POLE_LAT) rx.lon = 0;
    if (Math.abs(tx.lat) > MAX_NON_POLE_LAT) tx.lon = 0;

    // longitude diff
    let dLon = tx.lon - rx.lon;
    if (Math.abs(dLon) > Math.PI) dLon = dLon - mathSign(dLon) * TWO_PI;
    if (this.longPath) dLon = dLon - mathSign(dLon) * TWO_PI;
    this.dLon = dLon;

    // GC distance
    let qCos = Math.sin(tx.lat) * Math.sin(rx.lat) + Math.cos(tx.lat) * Math.cos(rx.lat) * Math.cos(dLon);
    if (Math.abs(qCos) > 1) qCos = mathSign(qCos);
    this.dist = Math.max(MIN_RXTX_DIST2, Math.acos(qCos));
    if (this.longPath) this.dist = TWO_PI - this.dist;
    const dist = this.dist;

    // azimuth T->R
    if (Math.cos(tx.lat) <= MIN_NON_POLE_COSLAT) {
      this.azimTR = tx.lat <= 0 ? 0 : Math.PI;
    } else {
      qCos = (Math.sin(rx.lat) - Math.sin(tx.lat) * Math.cos(dist)) / (Math.cos(tx.lat) * Math.sin(dist));
      if (Math.abs(qCos) > 1) qCos = mathSign(qCos);
      this.azimTR = Math.acos(qCos);
    }
    if (dLon > 0) this.azimTR = TWO_PI - this.azimTR;

    // azimuth R->T
    if (Math.cos(rx.lat) <= MIN_NON_POLE_COSLAT) {
      this.azimRT = rx.lat <= 0 ? 0 : Math.PI;
    } else {
      qCos = (Math.sin(tx.lat) - Math.sin(rx.lat) * Math.cos(dist)) / (Math.cos(rx.lat) * Math.sin(dist));
      if (Math.abs(qCos) > 1) qCos = mathSign(qCos);
      this.azimRT = Math.acos(qCos);
    }
    if (dLon < 0) this.azimRT = TWO_PI - this.azimRT;
  }

  /** Point on the path at the given distance (radians) from the transmitter. */
  getPointAtDist(aDist: number): GeoPoint {
    const tx = this.tx;
    const result: GeoPoint = { lat: 0, lon: 0 };

    if (Math.cos(tx.lat) < MIN_NON_POLE_COSLAT) {
      // if TX near pole
      result.lat = tx.lat - mathSign(tx.lat) * Math.abs(aDist);
      if (Math.abs(result.lat) > HALF_PI) result.lat = mathSign(result.lat) * HALF_PI;
      result.lon = this.rx.lon;
      return result;
    }

    // RX Lat
    let qCos = Math.cos(aDist) * Math.sin(tx.lat) + Math.sin(aDist) * Math.cos(tx.lat) * Math.cos(this.azimTR);
    if (Math.abs(qCos) > 1) qCos = mathSign(qCos);
    result.lat = HALF_PI - Math.acos(qCos);

    // RX Lon
    if (Math.cos(result.lat) <= MIN_NON_POLE_COSLAT) {
      // if RX near pole
      result.lon = tx.lon;
      return result;
    }
    qCos = (Math.cos(aDist) - Math.sin(result.lat) * Math.sin(tx.lat)) / (Math.cos(result.lat) * Math.cos(tx.lat));
    if (Math.abs(qCos) > 1) qCos = mathSign(qCos);
    result.lon = Math.acos(qCos);
    if (aDist > Math.PI) result.lon = TWO_PI - result.lon;
    result.lon = tx.lon - mathSign(this.dLon) * Math.abs(result.lon);
    if (Math.abs(result.lon) > Math.PI) result.lon = result.lon - mathSign(result.lon) * TWO_PI;
    return result;
  }

  hopCount(elev: number, height: number): number {
    return 1 + Math.trunc(this.dist / hopDistance(elev, height));
  }
}

// ----------------------------------------------------------------------------
//                                 3D path
// ----------------------------------------------------------------------------

/** Ground distance of one hop, radians. */
export function hopDistance(elev: number, height: number): number {
  const r = (Math.cos(elev) * EarthR) / (EarthR + height);
  return 2 * (Math.acos(r) - elev);
}

export function hopLength3D(elev: number, hopDist: number, virtHeight: number): number {
  return (2 * (virtHeight + EarthR * (1 - Math.cos(0.5 * hopDist)))) / Math.sin(0.5 * hopDist + elev);
}

export function calcElevationAngle(hopDist: number, height: number): number {
  const half = 0.5 * hopDist;
  const r = (Math.cos(half) - EarthR / (EarthR + height)) / Math.sin(half);
  return Math.atan(r);
}

export function sinOfIncidence(elev: number, height: number): number {
  return (EarthR * Math.cos(elev)) / (EarthR + height);
}

export function cosOfIncidence(elev: number, height: number): number {
  const r = sinOfIncidence(elev, height);
  return Math.sqrt(Math.max(1e-6, 1 - sqr(r)));
}

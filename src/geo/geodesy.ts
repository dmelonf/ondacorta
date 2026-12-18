/**
 * Spherical-earth geodesy for HF path geometry (accurate to ~0.5 %, ample for propagation work).
 * Angles in degrees at the interface, radians internally. Longitudes positive east.
 */
export const EARTH_RADIUS_KM = 6370; // VOACAP uses 6370 km
export const HALF_CIRCUMFERENCE_KM = Math.PI * EARTH_RADIUS_KM;

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;

export interface LatLon {
  lat: number;
  lon: number;
}

export function normalizeLon(lon: number): number {
  let x = ((lon + 180) % 360 + 360) % 360 - 180;
  if (x === -180 && lon > 0) x = 180;
  return x;
}

/** Central angle between two points (radians), numerically stable (haversine). */
export function centralAngle(a: LatLon, b: LatLon): number {
  const p1 = a.lat * D2R;
  const p2 = b.lat * D2R;
  const dp = p2 - p1;
  const dl = (b.lon - a.lon) * D2R;
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Short-path great-circle distance in km. */
export function distanceKm(a: LatLon, b: LatLon): number {
  return centralAngle(a, b) * EARTH_RADIUS_KM;
}

/** Initial bearing from a to b along the short great circle, degrees clockwise from north. */
export function initialBearing(a: LatLon, b: LatLon): number {
  const p1 = a.lat * D2R;
  const p2 = b.lat * D2R;
  const dl = (b.lon - a.lon) * D2R;
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  const brg = Math.atan2(y, x) * R2D;
  return (brg + 360) % 360;
}

/** Point reached travelling distanceKm from start on the given initial bearing. */
export function destination(start: LatLon, bearingDeg: number, distKm: number): LatLon {
  const d = distKm / EARTH_RADIUS_KM;
  const p1 = start.lat * D2R;
  const l1 = start.lon * D2R;
  const t = bearingDeg * D2R;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(t));
  const l2 = l1 + Math.atan2(Math.sin(t) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return { lat: p2 * R2D, lon: normalizeLon(l2 * R2D) };
}

export interface PathGeometry {
  /** Short-path distance (km). */
  shortKm: number;
  /** Long-path distance (km) = circumference − short path. */
  longKm: number;
  /** Bearing from the transmitter towards the receiver (short path), degrees. */
  txBearing: number;
  /** Bearing from the receiver towards the transmitter (short path), degrees. */
  rxBearing: number;
}

export function pathGeometry(tx: LatLon, rx: LatLon): PathGeometry {
  const shortKm = distanceKm(tx, rx);
  return {
    shortKm,
    longKm: 2 * HALF_CIRCUMFERENCE_KM - shortKm,
    txBearing: initialBearing(tx, rx),
    rxBearing: initialBearing(rx, tx),
  };
}

/** Points along the great circle from a to b (inclusive), for drawing maps. */
export function greatCirclePoints(a: LatLon, b: LatLon, n = 64, longPath = false): LatLon[] {
  const d = distanceKm(a, b);
  const total = longPath ? 2 * HALF_CIRCUMFERENCE_KM - d : d;
  const brg = longPath ? (initialBearing(a, b) + 180) % 360 : initialBearing(a, b);
  const pts: LatLon[] = [];
  for (let i = 0; i <= n; i++) pts.push(destination(a, brg, (total * i) / n));
  return pts;
}

/** Smallest absolute difference between two bearings (0..180). */
export function bearingDiff(a: number, b: number): number {
  const d = Math.abs(((a - b) % 360 + 360) % 360);
  return d > 180 ? 360 - d : d;
}

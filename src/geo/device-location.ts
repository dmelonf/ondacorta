/**
 * The device's position as a receiver location: named after the nearest place in the app's own
 * place list (src/geo/nearest-place.ts), with the time zone from the offline lookup. Nothing is
 * sent anywhere. Loaded only when a new position has to be named, because the time-zone table is
 * large.
 */
import { FOLLOW_DEVICE, type LocationName, type ReceiverLocation } from '../config/app';
import { withLabel } from '../i18n/names';
import { normalizeLon } from './geodesy';
import { nearestPlace, type NearestPlace } from './nearest-place';
import { timeZoneFor } from './timezone';

/**
 * The nearest place when it is within FOLLOW_DEVICE.placeKm ("Heidelberg, Alemania"), "Cerca de …"
 * up to FOLLOW_DEVICE.nearKm, and the coordinates when there is no place that close (open sea).
 */
export function deviceName(near: NearestPlace | null): LocationName {
  if (!near || near.km > FOLLOW_DEVICE.nearKm) return { coords: 'device' };
  const place = { place: near.name, country: near.country };
  return near.km <= FOLLOW_DEVICE.placeKm ? place : { ...place, near: true };
}

/**
 * Rounded to 1e-4° like a place picked on the map. At sea the nautical zone (Etc/GMT±N) is used,
 * as there is no one to ask for a zone each time the position is refreshed.
 */
export async function deviceLocation(lat: number, lon: number): Promise<ReceiverLocation> {
  const p = { lat: Math.round(lat * 1e4) / 1e4, lon: Math.round(normalizeLon(lon) * 1e4) / 1e4 };
  let near: NearestPlace | null = null;
  try {
    near = await nearestPlace(p.lat, p.lon, FOLLOW_DEVICE.nearKm);
  } catch {
    near = null; // offline: the coordinates are shown, and the name is looked up on a later visit
  }
  return withLabel({ ...p, timeZone: timeZoneFor(p.lat, p.lon).zone ?? 'UTC', name: deviceName(near) });
}

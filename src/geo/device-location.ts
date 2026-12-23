/**
 * The device's position as a receiver location: named after the nearest place in the app's own
 * place list (src/geo/nearest-place.ts), with the time zone from the offline lookup. Nothing is
 * sent anywhere. Loaded only when a new position has to be named, because the time-zone table is
 * large.
 */
import { FOLLOW_DEVICE, type ReceiverLocation } from '../config/app';
import { es } from '../i18n/es';
import { formatCoords } from '../i18n/format';
import { isoCountryName } from '../i18n/names';
import { normalizeLon } from './geodesy';
import { nearestPlace, type NearestPlace } from './nearest-place';
import { timeZoneFor } from './timezone';

/**
 * "Heidelberg, Alemania" when the nearest place is within FOLLOW_DEVICE.placeKm, "Cerca de …" up to
 * FOLLOW_DEVICE.nearKm, and the coordinates when there is no place that close (open sea).
 */
export function deviceLabel(near: NearestPlace | null, lat: number, lon: number): string {
  if (!near || near.km > FOLLOW_DEVICE.nearKm) return `${es.myLocation} (${formatCoords(lat, lon)})`;
  const place = `${near.name}, ${isoCountryName(near.country) ?? near.country}`;
  return near.km <= FOLLOW_DEVICE.placeKm ? place : es.location.near(place);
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
  return { ...p, label: deviceLabel(near, p.lat, p.lon), timeZone: timeZoneFor(p.lat, p.lon).zone ?? 'UTC' };
}

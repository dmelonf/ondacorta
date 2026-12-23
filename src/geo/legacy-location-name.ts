/**
 * A name for a location saved before labels followed the interface language: such a location has
 * only its label, always in Spanish ("Múnich, Alemania", "Cerca de Heidelberg, Alemania", "Mi
 * ubicación (49,41° N · 8,69° E)"). The place is the one of the app's own list (the nearest-place
 * tiles) at that point whose Spanish name the label gives. Null when the label names nothing the
 * list has there: the location then keeps showing its saved label.
 */
import { FOLLOW_DEVICE, type LocationName, type ReceiverLocation } from '../config/app';
import { nearestPlace } from './nearest-place';

export async function legacyLocationName(
  loc: ReceiverLocation,
  find: typeof nearestPlace = nearestPlace,
): Promise<LocationName | null> {
  if (loc.label.startsWith('Mi ubicación (')) return { coords: 'device' };
  if (loc.label.startsWith('Ubicación personalizada (')) return { coords: 'custom' };
  const near = await find(loc.lat, loc.lon, FOLLOW_DEVICE.nearKm);
  if (!near) return null;
  const place = { place: near.name, country: near.country };
  if (loc.label.startsWith(`${near.name.es}, `)) return place;
  if (loc.label.startsWith(`Cerca de ${near.name.es}, `)) return { ...place, near: true };
  return null;
}

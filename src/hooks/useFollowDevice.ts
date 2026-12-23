/**
 * Keeps the location on the device's position while Settings.followDevice is on (the default):
 *
 * - the position is asked for when the app opens, and again when it comes back to the foreground
 *   after FOLLOW_DEVICE.retryMs;
 * - the location moves only when the device has moved more than FOLLOW_DEVICE.movedKm, or when the
 *   label has no place name yet; the new position is named offline (src/geo/device-location.ts);
 * - a refusal stops following, so that the browser does not ask again on every visit. The
 *   location stays where it was; "Volver a mi ubicación" follows the device again;
 * - when the position is unavailable or does not come, the location stays where it was.
 *
 * Returns true while the first position is awaited (following, and no position known yet, so the
 * location is still the fallback), for at most FOLLOW_DEVICE.waitMs: the list waits for it rather
 * than showing Mar del Plata for a moment.
 */
import { useEffect, useRef, useState } from 'react';
import { FOLLOW_DEVICE, type ReceiverLocation } from '../config/app';
import { devicePosition, isCoordinateLabel } from '../geo/device-position';
import { distanceKm, type LatLon } from '../geo/geodesy';
import { isDefaultLocation, type Settings } from '../state/settings';

export type SettingsUpdate = (f: (s: Settings) => Partial<Settings> | null) => void;

/**
 * Whether a new position replaces the current location: always while the location is still the
 * fallback or has no place name, otherwise only after a move of more than FOLLOW_DEVICE.movedKm.
 */
export function needsNewLocation(here: ReceiverLocation, position: LatLon): boolean {
  return isDefaultLocation(here) || isCoordinateLabel(here.label) || distanceKm(here, position) > FOLLOW_DEVICE.movedKm;
}

export function useFollowDevice(settings: Settings, update: SettingsUpdate): boolean {
  const following = settings.followDevice;
  const location = useRef(settings.location);
  location.current = settings.location;
  const [waited, setWaited] = useState(false);

  useEffect(() => {
    if (!following) return;
    let alive = true;
    let lastAsked = 0;
    const ask = async () => {
      lastAsked = Date.now();
      const r = await devicePosition();
      if (!alive) return;
      if (!r.ok) {
        if (r.reason === 'denied') update((s) => (s.followDevice ? { followDevice: false } : null));
        setWaited(true);
        return;
      }
      if (needsNewLocation(location.current, r)) {
        try {
          const { deviceLocation } = await import('../geo/device-location');
          const loc = await deviceLocation(r.lat, r.lon);
          // A place chosen meanwhile wins over a position that arrives late.
          if (alive) update((s) => (s.followDevice ? { location: loc } : null));
        } catch {
          /* offline and the module not cached: tried again on the next visit */
        }
      }
      if (alive) setWaited(true);
    };
    void ask();
    const timer = setTimeout(() => setWaited(true), FOLLOW_DEVICE.waitMs);
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastAsked > FOLLOW_DEVICE.retryMs) void ask();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [following, update]);

  return following && isDefaultLocation(settings.location) && !waited;
}

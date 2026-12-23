/**
 * Keeps the location on the device while Settings.followDevice is on (the default), without ever
 * making the browser ask for permission by itself:
 *
 * - when the app opens, and again when it comes back to the foreground after FOLLOW_DEVICE.retryMs,
 *   the browser's permission is checked (Permissions API, which never asks);
 * - if the site may already read the position, it is read, and the location moves when the device
 *   has moved more than FOLLOW_DEVICE.movedKm, or when the location is still a guess or has no place
 *   name; the position is named offline (src/geo/device-location.ts);
 * - otherwise the last location stays. While that is still the fallback (a first visit) or an
 *   earlier guess, the place of the device's time zone is used, marked approximate
 *   (src/geo/zone-location.ts);
 * - the browser asks only when the user taps "Usar mi ubicación" or "Volver a mi ubicación" in
 *   the location sheet (src/ui/LocationDialog.tsx).
 *
 * Returns true while the first place is awaited (following, and the location still the fallback),
 * for at most FOLLOW_DEVICE.waitMs: the list waits for it rather than showing Mar del Plata for a
 * moment.
 */
import { useEffect, useRef, useState } from 'react';
import { FOLLOW_DEVICE, type ReceiverLocation } from '../config/app';
import { devicePosition, geolocationPermission } from '../geo/device-position';
import { distanceKm, type LatLon } from '../geo/geodesy';
import { deviceZoneLocation } from '../geo/zone-location';
import { isDefaultLocation, type Settings } from '../state/settings';

export type SettingsUpdate = (f: (s: Settings) => Partial<Settings> | null) => void;

/**
 * Whether a new position replaces the current location: always while the location is the
 * fallback, a time-zone guess, has no place name or was named before labels followed the
 * interface language, otherwise only after a move of more than FOLLOW_DEVICE.movedKm.
 */
export function needsNewLocation(here: ReceiverLocation, position: LatLon): boolean {
  return (
    isDefaultLocation(here) ||
    here.approximate === true ||
    !here.name ||
    'coords' in here.name ||
    distanceKm(here, position) > FOLLOW_DEVICE.movedKm
  );
}

/** Whether the time zone's place may replace the location: only the fallback or an earlier guess. */
export function zoneGuessReplaces(here: ReceiverLocation): boolean {
  return isDefaultLocation(here) || here.approximate === true;
}

function sameLocation(a: ReceiverLocation, b: ReceiverLocation): boolean {
  return (
    a.lat === b.lat &&
    a.lon === b.lon &&
    a.timeZone === b.timeZone &&
    a.approximate === b.approximate &&
    JSON.stringify(a.name) === JSON.stringify(b.name)
  );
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

    /** The device's position, if the browser gives it without asking; true if a place was set or kept. */
    const fromPosition = async (): Promise<boolean> => {
      if ((await geolocationPermission()) !== 'granted') return false;
      const r = await devicePosition();
      if (!alive || !r.ok) return false;
      if (!needsNewLocation(location.current, r)) return true;
      try {
        const { deviceLocation } = await import('../geo/device-location');
        const loc = await deviceLocation(r.lat, r.lon);
        // A place chosen meanwhile wins over a position that arrives late.
        if (alive) update((s) => (s.followDevice ? { location: loc } : null));
        return true;
      } catch {
        return false; // offline and the module not cached: the time zone's place, if still a guess
      }
    };

    const refresh = async () => {
      lastAsked = Date.now();
      const placed = await fromPosition();
      if (alive && !placed && zoneGuessReplaces(location.current)) {
        const guess = await deviceZoneLocation();
        if (alive && guess) {
          update((s) =>
            s.followDevice && zoneGuessReplaces(s.location) && !sameLocation(s.location, guess) ? { location: guess } : null,
          );
        }
      }
      if (alive) setWaited(true);
    };

    void refresh();
    const timer = setTimeout(() => setWaited(true), FOLLOW_DEVICE.waitMs);
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastAsked > FOLLOW_DEVICE.retryMs) void refresh();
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

/**
 * Names a location saved before labels followed the interface language, once per visit (see
 * src/geo/legacy-location-name.ts); such a location shows its saved Spanish label until then.
 */
export function useLegacyLocationName(location: ReceiverLocation, update: SettingsUpdate): void {
  const tried = useRef(false);
  useEffect(() => {
    if (location.name || tried.current) return;
    tried.current = true;
    const saved = location;
    import('../geo/legacy-location-name')
      .then(({ legacyLocationName }) => legacyLocationName(saved))
      .then((name) => {
        if (!name) return;
        // Unless the location changed meanwhile (the device's position, a place chosen).
        update((s) =>
          s.location.name || s.location.label !== saved.label || s.location.lat !== saved.lat || s.location.lon !== saved.lon
            ? null
            : { location: { ...s.location, name } },
        );
      })
      .catch(() => {
        /* offline: tried again on a later visit */
      });
  }, [location, update]);
}

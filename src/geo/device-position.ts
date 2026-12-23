import { es } from '../i18n/es';

/**
 * The device's position from the browser (Geolocation API). Coarse position (no GPS needed);
 * a position up to 10 minutes old is accepted. It is used on the device only.
 */
export type DevicePosition =
  | { ok: true; lat: number; lon: number }
  | { ok: false; reason: 'denied' | 'unavailable' };

export function devicePosition(): Promise<DevicePosition> {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    return Promise.resolve({ ok: false, reason: 'unavailable' });
  }
  return new Promise((resolve) =>
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ ok: true, lat: pos.coords.latitude, lon: pos.coords.longitude }),
      (err) => resolve({ ok: false, reason: err.code === err.PERMISSION_DENIED ? 'denied' : 'unavailable' }),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 },
    ),
  );
}

/**
 * Whether the browser would give the position without asking (granted), would ask (prompt), or
 * refuses (denied), from the Permissions API. 'unknown' where the API is missing: the app then
 * treats it like 'prompt' and does not ask unless the user taps "Usar mi ubicación".
 */
export async function geolocationPermission(): Promise<PermissionState | 'unknown'> {
  try {
    if (typeof navigator === 'undefined' || !navigator.permissions?.query) return 'unknown';
    return (await navigator.permissions.query({ name: 'geolocation' })).state;
  } catch {
    return 'unknown';
  }
}

/** A device location labelled with its coordinates (no place nearby, or the place tiles could not be loaded). */
export function isCoordinateLabel(label: string): boolean {
  return label.startsWith(`${es.myLocation} (`);
}

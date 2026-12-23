/**
 * User preferences, stored only in this browser (localStorage). Nothing is sent anywhere.
 */
import { APP, DEFAULT_LOCATION, type ReceiverLocation } from '../config/app';
import type { NoiseEnvironment } from '../propagation/reception';
import { isValidTimeZone } from '../i18n/format';

export interface Settings {
  location: ReceiverLocation;
  /**
   * The location follows the device (the default) until a place is chosen by search, map or
   * coordinates; "Volver a mi ubicación" follows it again. Following uses the device's position
   * once the browser may give it, and until then its time zone. See src/hooks/useFollowDevice.ts.
   */
  followDevice: boolean;
  language: 'all' | 'es';
  includeOther: boolean;
  /** Also list stations that may not be on air or whose transmitter location is unknown. */
  includeUncertain: boolean;
  includeUnlikely: boolean;
  noise: NoiseEnvironment;
}

export const DEFAULT_SETTINGS: Settings = {
  location: DEFAULT_LOCATION,
  followDevice: true,
  language: 'all',
  includeOther: false,
  includeUncertain: false,
  includeUnlikely: false,
  noise: 'residential',
};

const KEY = `onda-corta:settings:v${APP.storageVersion}`;

function validLocation(l: unknown): ReceiverLocation | null {
  if (!l || typeof l !== 'object') return null;
  const x = l as Record<string, unknown>;
  const valid =
    typeof x.label === 'string' &&
    typeof x.lat === 'number' &&
    typeof x.lon === 'number' &&
    Math.abs(x.lat) <= 90 &&
    Math.abs(x.lon) <= 180 &&
    typeof x.timeZone === 'string' &&
    isValidTimeZone(x.timeZone);
  if (!valid) return null;
  const loc: ReceiverLocation = { label: x.label as string, lat: x.lat as number, lon: x.lon as number, timeZone: x.timeZone as string };
  return x.approximate === true ? { ...loc, approximate: true } : loc;
}

/**
 * The fallback place (Mar del Plata) at its exact coordinates, which only the app itself saves: a
 * place found by search or picked on the map has other coordinates.
 */
export function isDefaultLocation(l: ReceiverLocation): boolean {
  return l.lat === DEFAULT_LOCATION.lat && l.lon === DEFAULT_LOCATION.lon;
}

export function loadSettings(storage: Pick<Storage, 'getItem'> | null = safeStorage()): Settings {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const s = JSON.parse(raw) as Partial<Settings>;
    const location = validLocation(s.location) ?? DEFAULT_LOCATION;
    return {
      location,
      // The fallback follows the device. Saved before the location followed the device, Mar del
      // Plata was the default; and when the browser asked on opening, a refusal kept it with
      // followDevice false. Any other place was chosen and stays.
      followDevice: isDefaultLocation(location) || s.followDevice === true,
      language: s.language === 'es' ? 'es' : 'all',
      includeOther: s.includeOther === true,
      includeUncertain: s.includeUncertain === true,
      includeUnlikely: s.includeUnlikely === true,
      noise: s.noise && ['quiet', 'rural', 'residential', 'city'].includes(s.noise) ? s.noise : 'residential',
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: Settings, storage: Pick<Storage, 'setItem'> | null = safeStorage()): void {
  try {
    storage?.setItem(KEY, JSON.stringify(s));
  } catch {
    /* private mode or quota: preferences simply are not remembered */
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

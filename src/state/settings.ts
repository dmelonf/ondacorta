/**
 * User preferences, stored only in this browser (localStorage). Nothing is sent anywhere.
 */
import { APP, DEFAULT_LOCATION, type ReceiverLocation } from '../config/app';
import type { NoiseEnvironment } from '../propagation/reception';
import { isValidTimeZone } from '../i18n/format';

export interface Settings {
  location: ReceiverLocation;
  /**
   * The location follows the device's position (the default) until a place is chosen by search,
   * map or coordinates; "Volver a mi ubicación" follows it again. See src/hooks/useFollowDevice.ts.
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

function validLocation(l: unknown): l is ReceiverLocation {
  if (!l || typeof l !== 'object') return false;
  const x = l as Record<string, unknown>;
  return (
    typeof x.label === 'string' &&
    typeof x.lat === 'number' &&
    typeof x.lon === 'number' &&
    Math.abs(x.lat) <= 90 &&
    Math.abs(x.lon) <= 180 &&
    typeof x.timeZone === 'string' &&
    isValidTimeZone(x.timeZone)
  );
}

/** The fallback place (Mar del Plata), as "Volver a Mar del Plata" used to save it. */
export function isDefaultLocation(l: ReceiverLocation): boolean {
  return l.lat === DEFAULT_LOCATION.lat && l.lon === DEFAULT_LOCATION.lon;
}

export function loadSettings(storage: Pick<Storage, 'getItem'> | null = safeStorage()): Settings {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const s = JSON.parse(raw) as Partial<Settings>;
    const location = validLocation(s.location) ? s.location : DEFAULT_LOCATION;
    return {
      location,
      // Saved before the location followed the device: Mar del Plata was the default and now
      // follows the device; any other place was chosen and stays.
      followDevice: typeof s.followDevice === 'boolean' ? s.followDevice : isDefaultLocation(location),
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

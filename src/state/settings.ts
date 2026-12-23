/**
 * User preferences, stored only in this browser (localStorage). Nothing is sent anywhere.
 */
import { APP, DEFAULT_LOCATION, type LocationName, type PlaceName, type ReceiverLocation } from '../config/app';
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
  /** All broadcasts, or only those in the interface language ("En castellano", "In English"). */
  language: 'all' | 'own';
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
  if (x.approximate === true) loc.approximate = true;
  const name = validName(x.name);
  if (name) loc.name = name;
  return loc;
}

function validName(n: unknown): LocationName | undefined {
  if (!n || typeof n !== 'object') return undefined;
  const x = n as Record<string, unknown>;
  if (x.coords === 'device' || x.coords === 'custom') return { coords: x.coords };
  const p = x.place as Record<string, unknown> | null | undefined;
  if (!p || typeof p !== 'object' || typeof p.es !== 'string' || !p.es) return undefined;
  if (typeof x.country !== 'string' || !/^[A-Z]{2}$/.test(x.country)) return undefined;
  const place: PlaceName = typeof p.en === 'string' && p.en ? { es: p.es, en: p.en } : { es: p.es };
  return x.near === true ? { place, country: x.country, near: true } : { place, country: x.country };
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
    // The fallback is always the app's own, also when saved before it had a name.
    const saved = validLocation(s.location);
    const location = saved && !isDefaultLocation(saved) ? saved : DEFAULT_LOCATION;
    return {
      location,
      // The fallback follows the device. Saved before the location followed the device, Mar del
      // Plata was the default; and when the browser asked on opening, a refusal kept it with
      // followDevice false. Any other place was chosen and stays.
      followDevice: isDefaultLocation(location) || s.followDevice === true,
      // 'es' was the Spanish filter, before the interface had another language.
      language: (s.language as string) === 'es' || s.language === 'own' ? 'own' : 'all',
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

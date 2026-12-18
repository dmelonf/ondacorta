/**
 * Time zone for arbitrary coordinates, computed offline with @photostructure/tz-lookup (CC0;
 * boundary data derived from timezone-boundary-builder / OpenStreetMap, ODbL).
 *
 * Over the open ocean the library returns nautical zones ("Etc/GMT+4"), which are not civil time
 * zones; the interface then lets the user choose a zone or use UTC.
 */
import tzlookup from '@photostructure/tz-lookup';

export interface TimeZoneGuess {
  /** IANA zone, or null when none could be determined. */
  zone: string | null;
  /** True for a nautical zone (Etc/GMT±N) or no result: no identifiable civil time zone. */
  nautical: boolean;
}

export function timeZoneFor(lat: number, lon: number): TimeZoneGuess {
  try {
    const z = tzlookup(lat, lon);
    if (!z) return { zone: null, nautical: true };
    return { zone: z, nautical: /^Etc\//.test(z) };
  } catch {
    return { zone: null, nautical: true };
  }
}

/** A short list of zones offered when the point has no civil time zone. */
export function zoneChoices(guess: string | null): string[] {
  const base = [
    'UTC',
    'America/Argentina/Buenos_Aires',
    'America/Montevideo',
    'America/Santiago',
    'America/Sao_Paulo',
    'America/New_York',
    'Europe/London',
    'Europe/Madrid',
    'Africa/Johannesburg',
    'Asia/Tokyo',
    'Australia/Sydney',
    'Pacific/Auckland',
  ];
  return guess && !base.includes(guess) ? [guess, ...base] : base;
}

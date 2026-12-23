/**
 * An approximate location from the device's time zone, without asking for its position: the
 * zone's place in public/geo/zones.json (built by scripts/build-geodata.ts from the IANA time zone
 * database and GeoNames), e.g. Berlín for Europe/Berlin. Used while the location follows the device
 * but the browser has not been allowed to give its position.
 *
 * The time zone comes from the browser's own settings. The file is the same for everyone, so
 * fetching it says nothing about where the device is.
 */
import { DATA_PATHS, type ReceiverLocation } from '../config/app';
import { withLabel } from '../i18n/names';

export interface ZoneTable {
  /** zone -> [place name (in Spanish), country (ISO 3166-1 alpha-2), lat, lon, English name if it differs] */
  zones: Record<string, [string, string, number, number, string?]>;
  /** Older zone names that browsers may still report -> the zone in `zones`. */
  aliases: Record<string, string>;
}

/** The device's IANA time zone, or null when the browser does not give one. */
export function deviceTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

/**
 * The zone's place as an approximate location, or null for a zone without one (UTC, Etc/GMT+3,
 * Antarctic stations). Older names are followed: Chrome reports America/Buenos_Aires for
 * America/Argentina/Buenos_Aires.
 */
export function zoneLocation(table: ZoneTable, zone: string | null): ReceiverLocation | null {
  if (!zone) return null;
  const canonical = Object.hasOwn(table.zones, zone) ? zone : table.aliases[zone];
  const rec = canonical ? table.zones[canonical] : undefined;
  if (!canonical || !rec) return null;
  const [es, country, lat, lon, en] = rec;
  return withLabel({ lat, lon, timeZone: canonical, approximate: true, name: { place: en ? { es, en } : { es }, country } });
}

const base = import.meta.env.BASE_URL;
let tablePromise: Promise<ZoneTable> | null = null;

export function loadZoneTable(): Promise<ZoneTable> {
  tablePromise ??= fetch(base + DATA_PATHS.geoZones).then((r) => {
    if (!r.ok) {
      tablePromise = null; // let a later call try again
      throw new Error('zones');
    }
    return r.json() as Promise<ZoneTable>;
  });
  return tablePromise;
}

/** The device's time zone's place, or null (no zone, a zone without a place, or offline). */
export async function deviceZoneLocation(): Promise<ReceiverLocation | null> {
  const zone = deviceTimeZone();
  if (!zone) return null;
  try {
    return zoneLocation(await loadZoneTable(), zone);
  } catch {
    tablePromise = null;
    return null;
  }
}

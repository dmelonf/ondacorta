/**
 * Central application configuration.
 *
 * The product name lives here (and in index.html <title>/manifest) so it can be
 * changed in one place. The GitHub Pages base path is configured in vite.config.ts.
 */
export const APP = {
  name: 'Onda Corta',
  /** Short tagline shown under the logo in the information sheet. */
  tagline: 'Radios del mundo en onda corta',
  /** Bump when the localStorage schema changes. */
  storageVersion: 1,
} as const;

export interface ReceiverLocation {
  /** Human-readable label, e.g. "Mar del Plata, Argentina". */
  label: string;
  /** Latitude in degrees, positive north. */
  lat: number;
  /** Longitude in degrees, positive east. */
  lon: number;
  /** IANA time zone used to show local times ("UTC" if none applies). */
  timeZone: string;
}

/** Default receiver: Mar del Plata, Buenos Aires, Argentina. */
export const DEFAULT_LOCATION: ReceiverLocation = {
  label: 'Mar del Plata, Argentina',
  lat: -38.0055,
  lon: -57.5426,
  timeZone: 'America/Argentina/Buenos_Aires',
};

/**
 * With the "En castellano" filter, a programme in another language is listed too if one of its
 * frequencies switches to Spanish within this many minutes (shown as "Cambia a castellano a las …").
 */
export const SWITCH_SOON_MIN = 60;

/** How many programmes are shown before "Ver más emisoras". */
export const INITIAL_VISIBLE = 12;
export const MORE_STEP = 12;

/**
 * Frequency range covered by the default results (kHz). VOACAP is valid from 2 to 30 MHz
 * and portable receivers such as the XHDATA D-808 tune shortwave from 1711 kHz to 29999 kHz.
 */
export const SW_RANGE_KHZ = { min: 2000, max: 29999 } as const;

/** Paths of static data relative to the deployed base URL. */
export const DATA_PATHS = {
  schedule: 'data/schedule.json',
  meta: 'data/meta.json',
  spaceWeather: 'data/space-weather.json',
  iono: (month: number) => `iono/month${String(month).padStart(2, '0')}.bin`,
  geoIndex: 'geo/index.json',
  geoShard: (key: string) => `geo/cities-${key}.json`,
  worldMap: 'geo/world.json',
} as const;

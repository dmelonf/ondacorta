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
  /**
   * Guessed from the device's time zone (src/geo/zone-location.ts), not from its position: shown
   * as "(aprox.)" and replaced by the device's position as soon as the browser may give it.
   */
  approximate?: true;
}

/**
 * Fallback receiver: Mar del Plata, Buenos Aires, Argentina. The location follows the device by
 * default (Settings.followDevice); this place is used only when neither the device's position nor
 * its time zone gives a place (src/hooks/useFollowDevice.ts).
 */
export const DEFAULT_LOCATION: ReceiverLocation = {
  label: 'Mar del Plata, Argentina',
  lat: -38.0055,
  lon: -57.5426,
  timeZone: 'America/Argentina/Buenos_Aires',
};

/**
 * Following the device's position (see src/hooks/useFollowDevice.ts):
 *   waitMs     how long the first visit waits for a position or a time-zone place before showing
 *              Mar del Plata;
 *   retryMs    a position is asked for again when the app returns to the foreground after this;
 *   movedKm    the location changes only when the device has moved farther than this. The
 *              position a browser gives without GPS is good to a few hundred metres or a few
 *              kilometres, and a shorter move changes paths of hundreds or thousands of
 *              kilometres very little;
 *   placeKm    the label is the nearest place's name when it is this close ("Heidelberg,
 *              Alemania"), "Cerca de …" up to nearKm, and the coordinates beyond.
 */
export const FOLLOW_DEVICE = { waitMs: 10_000, retryMs: 15 * 60_000, movedKm: 2, placeKm: 15, nearKm: 50 } as const;

/**
 * With the "En castellano" filter, a programme in another language is listed too if one of its
 * frequencies switches to Spanish within this many minutes (shown as "Cambia a castellano a las …").
 */
export const SWITCH_SOON_MIN = 60;

/**
 * Geomagnetic storm notice: Kp 5− (4.67) or more, which NOAA SWPC already counts as a G1 (minor)
 * storm. Kp comes in thirds (4.33 is 4+, 4.67 is 5−), so 4.5 separates them despite rounding.
 */
export const STORM_MIN_KP = 4.5;
/** A storm forecast to start within this many hours of the chosen time is announced in advance. */
export const STORM_LOOKAHEAD_H = 24;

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
  geoNear: (tile: string) => `geo/near/${tile}.json`,
  geoZones: 'geo/zones.json',
  worldMap: 'geo/world.json',
} as const;

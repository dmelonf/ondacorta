/**
 * Normalised broadcasting-schedule data model shared by the ingestion scripts
 * (Node, GitHub Actions) and the browser application.
 *
 * The published JSON uses compact tuples to keep the download small; the helpers in
 * ./schedule-file.ts convert them to and from these objects.
 */
import type { SitePower } from './site-power';

/** Signal categories. Only 'broadcast' is shown by default. */
export type Category =
  | 'broadcast' // ordinary AM broadcast
  | 'digital' // DRM or other digital broadcast (not decodable on ordinary portables)
  | 'utility' // coast, aeronautical, weather fax, military and similar
  | 'time' // time-signal stations
  | 'numbers' // numbers stations
  | 'jammer' // deliberate interference
  | 'pirate'; // unlicensed hobby broadcasters

export type ReceptionMode = 'AM' | 'USB' | 'LSB' | 'DRM' | 'CW' | 'DATA';

export interface TransmitterSite {
  id: number;
  /** ITU-style country code of the host country (EiBi convention, e.g. "ROU", "B", "D"). */
  country: string;
  /** Site code inside the country ("" for the country's default/only site). */
  code: string;
  name: string;
  lat: number;
  lon: number;
  /**
   * 'site': coordinates of the actual site from the source.
   * 'country': the source gives only the country; coordinates are the mean of that country's
   * listed sites and are therefore approximate (see radiusKm).
   * 'unknown': the source says the site is unknown (EiBi "xx"), or the country has no listed
   * sites. The coordinates are only the country's centre and must not be used for propagation.
   */
  precision: 'site' | 'country' | 'unknown';
  /**
   * For 'country' precision: largest distance (km) from the mean position to any of the
   * country's listed sites, i.e. how far off the approximation can be.
   */
  radiusKm?: number;
  /** Nominal transmitter powers written in the source's site name, if any, and the broadcasters they are tied to (see site-power.ts). */
  nominalPowers?: SitePower[];
}

export interface Station {
  id: number;
  /** Name as written in the source database. */
  name: string;
  /** ITU-style code of the broadcaster's home country. */
  country: string;
}

/** One scheduled transmission (one frequency, one daily time window). */
export interface ScheduleEntry {
  /** Stable index inside the published file. */
  id: number;
  khz: number;
  /** Start and end, in minutes after 00:00 UTC. end may be <= start (crosses midnight). */
  startMin: number;
  endMin: number;
  /** Raw day specification as in the source (parsed at runtime with parseDays). */
  days: string;
  stationId: number;
  /** Source language codes (EiBi), e.g. ["S"] or ["E", "F"]. */
  languages: string[];
  /** Source target-area code (EiBi), e.g. "SAm", "Eu", "CHN". */
  target: string;
  /** Transmitter site, or -1 when unknown. */
  siteId: number;
  category: Category;
  mode: ReceptionMode;
  /** ISO dates (YYYY-MM-DD, inclusive) limiting validity, or null. */
  validFrom: string | null;
  validTo: string | null;
  /** Month the source last confirmed the transmission ("YYYY-MM"), or null. */
  lastHeard: string | null;
  /** Which databases contributed this entry. */
  sources: string[];
  /** Technical parameters, present only if a source provides them (see technicalSource). */
  powerKw?: number;
  /** Azimuth of maximum radiation, degrees from true north (directional antennas only). */
  azimuthDeg?: number;
  /** ITU reference antenna code (ITU-R BS.705 types; designation in ScheduleData.antennas). */
  antennaCode?: number;
  /** Frequency the antenna is designed for (kHz), when it differs from the operating frequency. */
  antennaDesignKhz?: number;
  /** Slew of a slewed antenna (deg, clockwise): azimuthDeg minus the antenna's physical orientation. */
  antennaSlewDeg?: number;
  /** Id of the source of powerKw, azimuthDeg and the antenna, e.g. "hfcc". */
  technicalSource?: string;
  /** Notes about conflicting values between sources (for the details view). */
  conflicts?: string[];
}

export interface LanguageInfo {
  code: string;
  /** English description from the source. */
  en: string;
  /** ISO 639-3 code if the source gives one. */
  iso?: string;
}

export interface SourceInfo {
  id: string;
  name: string;
  url: string;
  license: string;
  /** Season or version label of the source file. */
  version: string;
  /** ISO timestamp when the file was downloaded. */
  retrievedAt: string;
}

export interface ScheduleData {
  formatVersion: 1;
  season: { code: string; start: string; end: string };
  generatedAt: string;
  sources: SourceInfo[];
  stations: Station[];
  sites: TransmitterSite[];
  languages: Record<string, LanguageInfo>;
  entries: ScheduleEntry[];
  /**
   * Entries the source marks as inactive (EiBi persistence code 8: "inactive entry"): stations or
   * frequencies off the air for now, kept so the station search can show them as out of service.
   * They are never scheduled, estimated or matched to other sources. Their ids follow those of
   * `entries` (so `entries[id]` does not hold them).
   */
  inactive?: ScheduleEntry[];
  /** ITU designation of each antenna code used by the entries, e.g. { "216": "AHR(S)4/4/0.5" }. */
  antennas?: Record<string, string>;
}

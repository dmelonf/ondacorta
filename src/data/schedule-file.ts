/**
 * Compact on-the-wire representation of ScheduleData (public/data/schedule.json).
 * Entries, stations and sites are stored as positional tuples to keep the file small.
 */
import type {
  Category,
  ReceptionMode,
  ScheduleData,
  ScheduleEntry,
  Station,
  TransmitterSite,
} from './types';
import { sitePowersFromName } from './site-power';

const CATEGORIES: Category[] = ['broadcast', 'digital', 'utility', 'time', 'numbers', 'jammer', 'pirate'];
const MODES: ReceptionMode[] = ['AM', 'USB', 'LSB', 'DRM', 'CW', 'DATA'];

type EntryTuple = [
  number, // khz
  number, // startMin
  number, // endMin
  string, // days
  number, // stationId
  string, // languages, comma separated
  string, // target
  number, // siteId
  number, // category index
  number, // mode index
  string | null, // validFrom
  string | null, // validTo
  string | null, // lastHeard
  string, // sources, comma separated
  number | null, // powerKw
  number | null, // azimuthDeg
  // Present only when a source gives the transmitter's parameters:
  (number | null)?, // antennaCode
  (number | null)?, // antennaDesignKhz
  (string | null)?, // technicalSource
  (number | null)?, // antennaSlewDeg
];

type SiteTuple = [string, string, string, number, number, 0 | 1 | 2, (number | null)?];

const PRECISION_CODE = { site: 1, country: 0, unknown: 2 } as const;
const PRECISION_FROM_CODE: Record<number, TransmitterSite['precision']> = { 1: 'site', 0: 'country', 2: 'unknown' };

export interface ScheduleFile {
  formatVersion: 1;
  season: ScheduleData['season'];
  generatedAt: string;
  sources: ScheduleData['sources'];
  languages: ScheduleData['languages'];
  stations: [string, string][];
  /** [country, code, name, lat, lon, precision (1 site, 0 country, 2 unknown), radiusKm?] */
  sites: SiteTuple[];
  entries: EntryTuple[];
  /** Entries the source marks as inactive (ScheduleData.inactive). */
  inactive?: EntryTuple[];
  /** ITU designation per antenna code used by the entries. */
  antennas?: Record<string, string>;
}

function encodeEntry(e: ScheduleEntry): EntryTuple {
  const t: EntryTuple = [
    e.khz,
    e.startMin,
    e.endMin,
    e.days,
    e.stationId,
    e.languages.join(','),
    e.target,
    e.siteId,
    CATEGORIES.indexOf(e.category),
    MODES.indexOf(e.mode),
    e.validFrom,
    e.validTo,
    e.lastHeard,
    e.sources.join(','),
    e.powerKw ?? null,
    e.azimuthDeg ?? null,
  ];
  if (e.antennaCode !== undefined || e.antennaDesignKhz !== undefined || e.technicalSource !== undefined || e.antennaSlewDeg !== undefined)
    t.push(e.antennaCode ?? null, e.antennaDesignKhz ?? null, e.technicalSource ?? null);
  if (e.antennaSlewDeg !== undefined) t.push(e.antennaSlewDeg);
  return t;
}

export function encodeSchedule(d: ScheduleData): ScheduleFile {
  return {
    formatVersion: 1,
    season: d.season,
    generatedAt: d.generatedAt,
    sources: d.sources,
    languages: d.languages,
    stations: d.stations.map((s) => [s.name, s.country]),
    sites: d.sites.map((s): SiteTuple => {
      const t: SiteTuple = [s.country, s.code, s.name, s.lat, s.lon, PRECISION_CODE[s.precision]];
      if (s.radiusKm !== undefined) t.push(s.radiusKm);
      return t;
    }),
    ...(d.antennas ? { antennas: d.antennas } : {}),
    entries: d.entries.map(encodeEntry),
    ...(d.inactive?.length ? { inactive: d.inactive.map(encodeEntry) } : {}),
  };
}

function decodeEntry(t: EntryTuple, id: number): ScheduleEntry {
  const e: ScheduleEntry = {
    id,
    khz: t[0],
    startMin: t[1],
    endMin: t[2],
    days: t[3],
    stationId: t[4],
    languages: t[5] ? t[5].split(',') : [],
    target: t[6],
    siteId: t[7],
    category: CATEGORIES[t[8]] ?? 'broadcast',
    mode: MODES[t[9]] ?? 'AM',
    validFrom: t[10],
    validTo: t[11],
    lastHeard: t[12],
    sources: t[13] ? t[13].split(',') : [],
  };
  if (t[14] !== null) e.powerKw = t[14];
  if (t[15] !== null) e.azimuthDeg = t[15];
  if (typeof t[16] === 'number') e.antennaCode = t[16];
  if (typeof t[17] === 'number') e.antennaDesignKhz = t[17];
  if (typeof t[18] === 'string') e.technicalSource = t[18];
  if (typeof t[19] === 'number') e.antennaSlewDeg = t[19];
  return e;
}

export function decodeSchedule(f: ScheduleFile): ScheduleData {
  if (f.formatVersion !== 1) throw new Error(`Unsupported schedule format ${String(f.formatVersion)}`);
  const stations: Station[] = f.stations.map(([name, country], id) => ({ id, name, country }));
  const sites: TransmitterSite[] = f.sites.map(([country, code, name, lat, lon, p, radiusKm], id) => {
    const s: TransmitterSite = { id, country, code, name, lat, lon, precision: PRECISION_FROM_CODE[p] ?? 'unknown' };
    if (typeof radiusKm === 'number') s.radiusKm = radiusKm;
    const powers = sitePowersFromName(name);
    if (powers.length) s.nominalPowers = powers;
    return s;
  });
  const entries = f.entries.map((t, id) => decodeEntry(t, id));
  const inactive = (f.inactive ?? []).map((t, i) => decodeEntry(t, entries.length + i));
  return {
    formatVersion: 1,
    season: f.season,
    generatedAt: f.generatedAt,
    sources: f.sources,
    languages: f.languages,
    stations,
    sites,
    entries,
    ...(inactive.length ? { inactive } : {}),
    ...(f.antennas ? { antennas: f.antennas } : {}),
  };
}

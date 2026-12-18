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
];

export interface ScheduleFile {
  formatVersion: 1;
  season: ScheduleData['season'];
  generatedAt: string;
  sources: ScheduleData['sources'];
  languages: ScheduleData['languages'];
  stations: [string, string][];
  sites: [string, string, string, number, number, 0 | 1][];
  entries: EntryTuple[];
}

export function encodeSchedule(d: ScheduleData): ScheduleFile {
  return {
    formatVersion: 1,
    season: d.season,
    generatedAt: d.generatedAt,
    sources: d.sources,
    languages: d.languages,
    stations: d.stations.map((s) => [s.name, s.country]),
    sites: d.sites.map((s) => [s.country, s.code, s.name, s.lat, s.lon, s.precision === 'site' ? 1 : 0]),
    entries: d.entries.map((e) => [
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
    ]),
  };
}

export function decodeSchedule(f: ScheduleFile): ScheduleData {
  if (f.formatVersion !== 1) throw new Error(`Unsupported schedule format ${String(f.formatVersion)}`);
  const stations: Station[] = f.stations.map(([name, country], id) => ({ id, name, country }));
  const sites: TransmitterSite[] = f.sites.map(([country, code, name, lat, lon, exact], id) => ({
    id,
    country,
    code,
    name,
    lat,
    lon,
    precision: exact ? 'site' : 'country',
  }));
  const entries: ScheduleEntry[] = f.entries.map((t, id) => {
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
    return e;
  });
  return {
    formatVersion: 1,
    season: f.season,
    generatedAt: f.generatedAt,
    sources: f.sources,
    languages: f.languages,
    stations,
    sites,
    entries,
  };
}

/**
 * Builds the normalised schedule dataset from source records.
 * Runs in Node (GitHub Actions / local scripts); kept free of Node APIs so it can be unit-tested.
 */
import { classifyEntry } from './classify';
import { ITU_TO_ISO } from './codes/countries';
import { ddmmToIso, parseLastHeard, type Season } from './season';
import { splitSiteField, type EibiReadme, type EibiRow } from './sources/eibi';
import type { ScheduleData, ScheduleEntry, SourceInfo, Station, TransmitterSite } from './types';

export const FREQ_LIMITS_KHZ = { min: 1700, max: 30000 } as const;

export interface BuildOptions {
  season: Season;
  generatedAt: string;
  sources: SourceInfo[];
  /** Approximate coordinates per ISO country, used when a source gives no site at all. */
  countryCenters?: Record<string, [number, number]>;
}

/** Counters reported by a build, for logs and validation. */
export type BuildStats = Record<string, number>;

export function buildFromEibi(
  rows: EibiRow[],
  readme: EibiReadme,
  opts: BuildOptions,
): { data: ScheduleData; stats: BuildStats } {
  const stats: BuildStats = {
    rows: rows.length,
    outOfRange: 0,
    inactive: 0,
    duplicates: 0,
    siteExact: 0,
    siteCountry: 0,
    siteUnknown: 0,
  };

  // --- Sites ---------------------------------------------------------------------------
  const sites: TransmitterSite[] = [];
  const siteIndex = new Map<string, number>(); // "COUNTRY|code" -> id
  const byCountry = new Map<string, TransmitterSite[]>();
  for (const s of readme.sites) {
    const key = `${s.country}|${s.code}`;
    if (siteIndex.has(key)) continue; // keep first definition
    const site: TransmitterSite = {
      id: sites.length,
      country: s.country,
      code: s.code,
      name: s.name,
      lat: round4(s.lat),
      lon: round4(s.lon),
      precision: 'site',
    };
    sites.push(site);
    siteIndex.set(key, site.id);
    const list = byCountry.get(s.country) ?? [];
    list.push(site);
    byCountry.set(s.country, list);
  }
  const countryApprox = new Map<string, number>();
  function approxSite(country: string): number {
    const cached = countryApprox.get(country);
    if (cached !== undefined) return cached;
    const list = (byCountry.get(country) ?? []).filter((s) => s.precision === 'site');
    let lat: number | undefined;
    let lon: number | undefined;
    if (list.length) {
      lat = list.reduce((a, s) => a + s.lat, 0) / list.length;
      lon = list.reduce((a, s) => a + s.lon, 0) / list.length;
    } else {
      const iso = ITU_TO_ISO[country];
      const c = iso ? opts.countryCenters?.[iso] : undefined;
      if (c) [lat, lon] = c;
    }
    let id = -1;
    if (lat !== undefined && lon !== undefined) {
      id = sites.length;
      sites.push({
        id,
        country,
        code: '*',
        name: readme.countries[country] ?? country,
        lat: round4(lat),
        lon: round4(lon),
        precision: 'country',
      });
    }
    countryApprox.set(country, id);
    return id;
  }
  function resolveSite(home: string, field: string): number {
    const { country, code } = splitSiteField(home, field);
    const list = byCountry.get(country) ?? [];
    if (code && code !== 'xx') {
      const id = siteIndex.get(`${country}|${code}`);
      if (id !== undefined) return id;
    } else if (!code) {
      const def = siteIndex.get(`${country}|`);
      if (def !== undefined) return def;
      if (list.length === 1) return list[0].id;
    }
    return approxSite(country);
  }

  // --- Stations and entries ----------------------------------------------------------------
  const stations: Station[] = [];
  const stationIndex = new Map<string, number>();
  const entries: ScheduleEntry[] = [];
  const seen = new Set<string>();
  const usedLanguages = new Set<string>();

  for (const r of rows) {
    if (r.khz < FREQ_LIMITS_KHZ.min || r.khz > FREQ_LIMITS_KHZ.max) {
      stats.outOfRange++;
      continue;
    }
    if (r.persistence === 8) {
      stats.inactive++;
      continue;
    }
    const dupKey = [r.khz, r.startMin, r.endMin, r.days, r.itu, r.station, r.languages.join(','), r.site].join('|');
    if (seen.has(dupKey)) {
      stats.duplicates++;
      continue;
    }
    seen.add(dupKey);

    const sKey = `${r.itu}|${r.station}`;
    let stationId = stationIndex.get(sKey);
    if (stationId === undefined) {
      stationId = stations.length;
      stations.push({ id: stationId, name: r.station, country: r.itu });
      stationIndex.set(sKey, stationId);
    }

    const siteId = resolveSite(r.itu, r.site);
    if (siteId < 0) stats.siteUnknown++;
    else if (sites[siteId].precision === 'site') stats.siteExact++;
    else stats.siteCountry++;

    const { category, mode } = classifyEntry(r.station, r.languages, r.days);
    const startDate = /^\d{4}$/.test(r.start) ? ddmmToIso(r.start, opts.season, 'start') : null;
    const stopDate = /^\d{4}/.test(r.stop) ? ddmmToIso(r.stop.slice(0, 4), opts.season, 'end') : null;
    r.languages.forEach((l) => usedLanguages.add(l));

    entries.push({
      id: entries.length,
      khz: r.khz,
      startMin: r.startMin,
      endMin: r.endMin,
      days: r.days,
      stationId,
      languages: r.languages,
      target: r.target,
      siteId,
      category,
      mode,
      validFrom: startDate,
      validTo: stopDate,
      lastHeard: parseLastHeard(r.stop),
      sources: ['eibi'],
    });
  }

  const languages: ScheduleData['languages'] = {};
  for (const code of [...usedLanguages].sort()) {
    const info = readme.languages[code];
    if (info) languages[code] = info;
  }

  const data: ScheduleData = {
    formatVersion: 1,
    season: {
      code: opts.season.code,
      start: opts.season.start.toISOString(),
      end: opts.season.end.toISOString(),
    },
    generatedAt: opts.generatedAt,
    sources: opts.sources,
    stations,
    sites,
    languages,
    entries,
  };
  stats.entries = entries.length;
  stats.stations = stations.length;
  return { data, stats };
}

function round4(x: number): number {
  return Math.round(x * 1e4) / 1e4;
}

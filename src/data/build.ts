/**
 * Builds the normalised schedule dataset from source records.
 * Runs in Node (GitHub Actions / local scripts); kept free of Node APIs so it can be unit-tested.
 */
import { classifyEntry } from './classify';
import { distanceKm } from '../geo/geodesy';
import { ITU_TO_ISO } from './codes/countries';
import { ddmmToIso, parseLastHeard, type Season } from './season';
import { SITE_CORRECTIONS, siteCorrection, type AppliedSiteCorrection, type SiteCorrection } from './site-corrections';
import { splitSiteField, type EibiReadme, type EibiRow } from './sources/eibi';
import type { ScheduleData, ScheduleEntry, SourceInfo, Station, TransmitterSite } from './types';

export const FREQ_LIMITS_KHZ = { min: 1700, max: 30000 } as const;

/**
 * EiBi persistence codes (README, entry #9): 8 = inactive; 4 = active only in the winter (B)
 * season; 5 = active only in the summer (A) season. Codes 4 and 5 keep both variants of a schedule
 * that moves with daylight-saving time in the same file, so the one for the other season must be
 * skipped. Utility stations may add 90 to the code.
 */
export function activeInSeason(persistence: number, seasonCode: string): boolean {
  const p = persistence >= 90 ? persistence - 90 : persistence;
  if (p === 8) return false;
  const winter = seasonCode.toUpperCase().startsWith('B');
  if (p === 4) return winter;
  if (p === 5) return !winter;
  return true;
}

/** EiBi's "inactive entry" (code 8; 98 for a utility station): listed, but not on the air now. */
export function isInactiveCode(persistence: number): boolean {
  return persistence === 8 || persistence === 98;
}

export interface BuildOptions {
  season: Season;
  generatedAt: string;
  sources: SourceInfo[];
  /** Approximate coordinates per ISO country, used when a source gives no site at all. */
  countryCenters?: Record<string, [number, number]>;
  /** Corrections of EiBi site coordinates (site-corrections.ts); for tests. */
  siteCorrections?: readonly SiteCorrection[];
}

/** Counters reported by a build, for logs and validation. */
export type BuildStats = Record<string, number>;

export function buildFromEibi(
  rows: EibiRow[],
  readme: EibiReadme,
  opts: BuildOptions,
): { data: ScheduleData; stats: BuildStats; siteCorrections: AppliedSiteCorrection[]; warnings: string[] } {
  const stats: BuildStats = {
    rows: rows.length,
    outOfRange: 0,
    inactive: 0,
    otherSeason: 0,
    duplicates: 0,
    siteExact: 0,
    siteCountry: 0,
    siteUnknown: 0,
  };

  // --- Sites ---------------------------------------------------------------------------
  const sites: TransmitterSite[] = [];
  const siteIndex = new Map<string, number>(); // "COUNTRY|code" -> id
  const byCountry = new Map<string, TransmitterSite[]>();
  const corrections = opts.siteCorrections ?? SITE_CORRECTIONS;
  const applied: AppliedSiteCorrection[] = [];
  const used = new Set<SiteCorrection>();
  for (const s of readme.sites) {
    const key = `${s.country}|${s.code}`;
    if (siteIndex.has(key)) continue; // keep first definition
    const fix = siteCorrection(s, corrections);
    if (fix) {
      used.add(fix);
      applied.push({
        country: s.country,
        code: s.code,
        name: s.name,
        from: [round4(s.lat), round4(s.lon)],
        to: [round4(fix.lat), round4(fix.lon)],
        reason: fix.reason,
        evidence: fix.evidence,
        checked: fix.checked,
      });
    }
    const site: TransmitterSite = {
      id: sites.length,
      country: s.country,
      code: s.code,
      name: s.name,
      lat: round4(fix ? fix.lat : s.lat),
      lon: round4(fix ? fix.lon : s.lon),
      precision: 'site',
    };
    sites.push(site);
    siteIndex.set(key, site.id);
    const list = byCountry.get(s.country) ?? [];
    list.push(site);
    byCountry.set(s.country, list);
  }
  // Approximate sites. When the source names only the country, the transmission comes from one
  // of that country's listed sites: use their mean and record how far off that can be. When the
  // source says the site is unknown ("xx"), or the country has no listed sites, the location is
  // unknown: the record keeps the country for display but must not be used for propagation.
  const countryApprox = new Map<string, number>();
  function countrySite(country: string, unknown: boolean): number {
    const cacheKey = `${country}|${unknown ? 'unknown' : 'approx'}`;
    const cached = countryApprox.get(cacheKey);
    if (cached !== undefined) return cached;
    const list = (byCountry.get(country) ?? []).filter((s) => s.precision === 'site');
    const iso = ITU_TO_ISO[country];
    const centre = iso ? opts.countryCenters?.[iso] : undefined;
    let pos: { lat: number; lon: number } | undefined;
    let radiusKm: number | undefined;
    if (list.length && !unknown) {
      pos = {
        lat: list.reduce((a, s) => a + s.lat, 0) / list.length,
        lon: list.reduce((a, s) => a + s.lon, 0) / list.length,
      };
      radiusKm = Math.round(Math.max(...list.map((s) => distanceKm(pos!, s))));
    } else if (centre) {
      pos = { lat: centre[0], lon: centre[1] };
    } else if (list.length) {
      pos = {
        lat: list.reduce((a, s) => a + s.lat, 0) / list.length,
        lon: list.reduce((a, s) => a + s.lon, 0) / list.length,
      };
    }
    let id = -1;
    if (pos) {
      id = sites.length;
      const precision = unknown || radiusKm === undefined ? 'unknown' : 'country';
      sites.push({
        id,
        country,
        code: precision === 'unknown' ? '?' : '*',
        name: readme.countries[country] ?? country,
        lat: round4(pos.lat),
        lon: round4(pos.lon),
        precision,
        ...(precision === 'country' ? { radiusKm } : {}),
      });
    }
    countryApprox.set(cacheKey, id);
    return id;
  }
  function resolveSite(home: string, field: string): number {
    const { country, code } = splitSiteField(home, field);
    const list = byCountry.get(country) ?? [];
    if (code === 'xx') return countrySite(country, true);
    if (code) {
      const id = siteIndex.get(`${country}|${code}`);
      if (id !== undefined) return id;
    } else {
      const def = siteIndex.get(`${country}|`);
      if (def !== undefined) return def;
      if (list.length === 1) return list[0].id;
    }
    return countrySite(country, false);
  }

  // --- Stations and entries ----------------------------------------------------------------
  const stations: Station[] = [];
  const stationIndex = new Map<string, number>();
  const entries: ScheduleEntry[] = [];
  const inactive: ScheduleEntry[] = [];
  const seen = new Set<string>();
  const seenInactive = new Set<string>();
  const usedLanguages = new Set<string>();

  for (const r of rows) {
    if (r.khz < FREQ_LIMITS_KHZ.min || r.khz > FREQ_LIMITS_KHZ.max) {
      stats.outOfRange++;
      continue;
    }
    // EiBi's inactive entries (code 8) are kept apart, for the station search only (see
    // ScheduleData.inactive); entries for the other season are dropped.
    const isInactive = isInactiveCode(r.persistence);
    if (!isInactive && !activeInSeason(r.persistence, opts.season.code)) {
      stats.otherSeason++;
      continue;
    }
    const dupKey = [r.khz, r.startMin, r.endMin, r.days, r.itu, r.station, r.languages.join(','), r.site].join('|');
    const seenSet = isInactive ? seenInactive : seen;
    if (seenSet.has(dupKey)) {
      stats.duplicates++;
      continue;
    }
    seenSet.add(dupKey);
    if (isInactive) stats.inactive++;

    const sKey = `${r.itu}|${r.station}`;
    let stationId = stationIndex.get(sKey);
    if (stationId === undefined) {
      stationId = stations.length;
      stations.push({ id: stationId, name: r.station, country: r.itu });
      stationIndex.set(sKey, stationId);
    }

    const siteId = resolveSite(r.itu, r.site);
    // The site counters describe the entries on the air (inactive ones are in stats.inactive).
    if (!isInactive) {
      if (siteId < 0 || sites[siteId].precision === 'unknown') stats.siteUnknown++;
      else if (sites[siteId].precision === 'site') stats.siteExact++;
      else stats.siteCountry++;
    }

    const { category, mode } = classifyEntry(r.station, r.languages, r.days);
    const startDate = /^\d{4}$/.test(r.start) ? ddmmToIso(r.start, opts.season, 'start') : null;
    const stopDate = /^\d{4}/.test(r.stop) ? ddmmToIso(r.stop.slice(0, 4), opts.season, 'end') : null;
    r.languages.forEach((l) => usedLanguages.add(l));

    (isInactive ? inactive : entries).push({
      // Inactive entries are numbered when the file is decoded, after the active ones.
      id: isInactive ? -1 : entries.length,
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
    ...(inactive.length ? { inactive } : {}),
  };
  stats.entries = entries.length;
  stats.stations = stations.length;
  stats.sitesCorrected = applied.length;
  const warnings = corrections
    .filter((c) => !used.has(c))
    .map(
      (c) =>
        `site correction ${c.country} ${c.code} no longer applies: EiBi no longer gives ` +
        `${c.eibi.lat}, ${c.eibi.lon} for that site (remove it from src/data/site-corrections.ts if EiBi fixed it)`,
    );
  return { data, stats, siteCorrections: applied, warnings };
}

function round4(x: number): number {
  return Math.round(x * 1e4) / 1e4;
}

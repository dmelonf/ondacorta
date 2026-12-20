/**
 * Schedule update logic, independent of the network and file system so it can be tested.
 *
 * Contract: a new dataset is produced only if the downloaded files pass validation. Otherwise
 * the caller keeps the previously published file, and the returned metadata records the failure
 * (status 'failed', lastError) while preserving the last successful update time.
 *
 * The HFCC schedule only adds transmitter parameters to EiBi entries. If it cannot be downloaded
 * or does not validate, the parameters of the previously published dataset (the last ones that
 * did validate) are kept for the entries that are still the same transmission, and
 * meta.schedule.hfcc records why and how many were kept.
 */
import { buildFromEibi, type BuildStats } from '../../src/data/build';
import { enrichFromHfcc, type HfccMatchStats } from '../../src/data/hfcc-match';
import { parseHfccAntennas, parseHfccSchedule, parseHfccSites } from '../../src/data/sources/hfcc';
import type { DataMeta } from '../../src/data/meta';
import type { AppliedSiteCorrection } from '../../src/data/site-corrections';
import { nextSeason, seasonByCode, seasonForDate, type Season } from '../../src/data/season';
import { parseEibiCsv, parseEibiReadme } from '../../src/data/sources/eibi';
import type { ScheduleData, ScheduleEntry } from '../../src/data/types';

export interface SeasonFiles {
  csv: string;
  readme: string;
}

/** Text of the three HFCC files that are read: the schedule and the site and antenna tables. */
export interface HfccFiles {
  schedule: string;
  sites: string;
  antennas: string;
}

/** Minimum sizes that a genuine EiBi season file and README always exceed. */
export interface ValidationLimits {
  minRows: number;
  minSites: number;
  minLanguages: number;
}

export const DEFAULT_LIMITS: ValidationLimits = { minRows: 1000, minSites: 200, minLanguages: 100 };

/** Minimum sizes that a genuine HFCC season file and its tables always exceed. */
export interface HfccLimits {
  minRecords: number;
  minSites: number;
  minAntennas: number;
}

export const DEFAULT_HFCC_LIMITS: HfccLimits = { minRecords: 500, minSites: 100, minAntennas: 100 };

export interface ScheduleUpdateOptions {
  now: Date;
  /** Season code such as "B26" to force, instead of the season of `now`. */
  forcedSeason?: string;
  load: (season: Season) => Promise<SeasonFiles>;
  /** Loads the HFCC files of a season; without it, no transmitter parameters are added. */
  loadHfcc?: (season: Season) => Promise<HfccFiles>;
  meta: DataMeta;
  /** The currently published dataset, whose HFCC parameters are kept if the HFCC files cannot be used. */
  previous?: ScheduleData;
  countryCenters?: Record<string, [number, number]>;
  limits?: ValidationLimits;
  hfccLimits?: HfccLimits;
}

export interface ScheduleUpdateResult {
  /** The new dataset, or undefined if every candidate season failed. */
  data?: ScheduleData;
  stats?: BuildStats;
  /**
   * Outcome of adding HFCC parameters, when attempted: match statistics, or the reason it failed
   * and the parameters kept from the previous dataset.
   */
  hfcc?: { stats: HfccMatchStats } | { error: string; retained?: { entries: number; retrievedAt: string } };
  meta: DataMeta;
  warnings: string[];
  errors: string[];
}

/** Seasons to try, most preferred first: the next season once it is less than 7 days away. */
export function candidateSeasons(now: Date, forced?: string): Season[] {
  if (forced) return [seasonByCode(forced)];
  const current = seasonForDate(now);
  const next = nextSeason(current);
  return next.start.getTime() - now.getTime() < 7 * 86400_000 ? [next, current] : [current];
}

export const EIBI_SOURCE = {
  id: 'eibi',
  name: 'EiBi – Eike Bierwirth, shortwave schedules',
  url: 'http://www.eibispace.de/',
  license:
    'Free to download, use, copy and distribute, including within third-party software (EiBi README, "Conditions of use")',
} as const;

export const HFCC_SOURCE = {
  id: 'hfcc',
  name: 'HFCC – High Frequency Coordination Conference, public operational schedule',
  url: 'http://www.hfcc.org/data/',
  license:
    'Published by the HFCC for free public access (© HFCC, all rights reserved). Only the power, azimuth and antenna of transmissions also listed by EiBi are used, with attribution; the HFCC database itself is not redistributed.',
} as const;

/**
 * Parse and validate the HFCC files, then write their transmitter parameters into the matching
 * entries of `data` and add HFCC to its sources. Throws (leaving `data` unchanged) if the files
 * look incomplete.
 */
export function addHfccParameters(
  data: ScheduleData,
  files: HfccFiles,
  retrievedAt: string,
  limits: HfccLimits = DEFAULT_HFCC_LIMITS,
): HfccMatchStats {
  const schedule = parseHfccSchedule(files.schedule);
  const sites = parseHfccSites(files.sites);
  const antennas = parseHfccAntennas(files.antennas);
  if (schedule.records.length < limits.minRecords || sites.size < limits.minSites || antennas.size < limits.minAntennas) {
    throw new Error(
      `HFCC files look incomplete (${schedule.records.length} records, ${sites.size} sites, ${antennas.size} antennas)`,
    );
  }
  const stats = enrichFromHfcc(data, { records: schedule.records, sites, antennas });
  const version = schedule.processed ? `${data.season.code}, processed ${schedule.processed}` : data.season.code;
  data.sources = [...data.sources, { ...HFCC_SOURCE, version, retrievedAt }];
  return stats;
}

/** What identifies a transmission across two builds of the schedule: station, site, frequency, times, days and dates. */
function transmissionKey(d: ScheduleData, e: ScheduleEntry): string {
  const site = d.sites[e.siteId];
  const where = site ? [site.country, site.code, site.name, site.lat.toFixed(2), site.lon.toFixed(2)].join('/') : '?';
  return [d.stations[e.stationId]?.name, where, e.khz, e.startMin, e.endMin, e.days, e.validFrom, e.validTo, e.category].join('|');
}

/**
 * Copy the HFCC parameters of the previously published dataset of the same season into the
 * entries of `data` that are the same transmission (transmissionKey) and have none, and add the
 * previous HFCC source with its own retrieval time. A transmission that the previous dataset lists
 * more than once with different parameters is left without. Returns null when the previous
 * dataset has no HFCC parameters for this season.
 */
export function retainHfccParameters(
  data: ScheduleData,
  previous: ScheduleData,
): { entries: number; retrievedAt: string } | null {
  const source = previous.sources.find((s) => s.id === HFCC_SOURCE.id);
  if (!source || previous.season.code !== data.season.code) return null;
  const params = (e: ScheduleEntry) =>
    JSON.stringify([e.powerKw, e.azimuthDeg, e.antennaSlewDeg, e.antennaCode, e.antennaDesignKhz]);
  const byKey = new Map<string, ScheduleEntry | null>();
  for (const e of previous.entries) {
    if (e.technicalSource !== HFCC_SOURCE.id) continue;
    const k = transmissionKey(previous, e);
    const seen = byKey.get(k);
    byKey.set(k, seen === undefined ? e : seen && params(seen) === params(e) ? seen : null);
  }
  let entries = 0;
  const codes = new Set<number>();
  for (const e of data.entries) {
    if (e.powerKw !== undefined || e.azimuthDeg !== undefined || e.antennaCode !== undefined) continue;
    const p = byKey.get(transmissionKey(data, e));
    if (!p) continue;
    if (p.powerKw !== undefined) e.powerKw = p.powerKw;
    if (p.azimuthDeg !== undefined) e.azimuthDeg = p.azimuthDeg;
    if (p.antennaSlewDeg !== undefined) e.antennaSlewDeg = p.antennaSlewDeg;
    if (p.antennaCode !== undefined && previous.antennas?.[p.antennaCode]) {
      e.antennaCode = p.antennaCode;
      codes.add(p.antennaCode);
    }
    if (p.antennaDesignKhz !== undefined) e.antennaDesignKhz = p.antennaDesignKhz;
    e.technicalSource = HFCC_SOURCE.id;
    if (!e.sources.includes(HFCC_SOURCE.id)) e.sources = [...e.sources, HFCC_SOURCE.id];
    entries++;
  }
  if (!entries) return null;
  if (codes.size) {
    data.antennas = { ...(data.antennas ?? {}) };
    for (const c of [...codes].sort((a, b) => a - b)) data.antennas[c] = previous.antennas![c];
  }
  data.sources = [...data.sources, source];
  return { entries, retrievedAt: source.retrievedAt };
}

export function validateAndBuild(
  files: SeasonFiles,
  season: Season,
  retrievedAt: string,
  countryCenters: Record<string, [number, number]> | undefined,
  limits: ValidationLimits = DEFAULT_LIMITS,
): { data: ScheduleData; stats: BuildStats; siteCorrections: AppliedSiteCorrection[]; warnings: string[] } {
  const parsed = parseEibiCsv(files.csv);
  if (parsed.rows.length < limits.minRows) {
    throw new Error(`only ${parsed.rows.length} rows parsed (minimum ${limits.minRows})`);
  }
  const readme = parseEibiReadme(files.readme);
  if (readme.sites.length < limits.minSites || Object.keys(readme.languages).length < limits.minLanguages) {
    throw new Error(
      `README tables look incomplete (${readme.sites.length} sites, ${Object.keys(readme.languages).length} languages)`,
    );
  }
  const { data, stats, siteCorrections, warnings } = buildFromEibi(parsed.rows, readme, {
    season,
    generatedAt: retrievedAt,
    countryCenters,
    sources: [{ ...EIBI_SOURCE, version: season.code, retrievedAt }],
  });
  if (data.entries.length === 0) throw new Error('no usable entries');
  return { data, stats, siteCorrections, warnings: [...warnings, ...parsed.warnings] };
}

export async function updateSchedule(opts: ScheduleUpdateOptions): Promise<ScheduleUpdateResult> {
  const retrievedAt = opts.now.toISOString();
  const errors: string[] = [];
  for (const season of candidateSeasons(opts.now, opts.forcedSeason)) {
    try {
      const files = await opts.load(season);
      const { data, stats, siteCorrections, warnings } = validateAndBuild(files, season, retrievedAt, opts.countryCenters, opts.limits);
      let hfcc: ScheduleUpdateResult['hfcc'];
      let hfccMeta: NonNullable<DataMeta['schedule']>['hfcc'];
      if (opts.loadHfcc) {
        try {
          const hfccStats = addHfccParameters(data, await opts.loadHfcc(season), retrievedAt, opts.hfccLimits);
          hfcc = { stats: hfccStats };
          hfccMeta = { status: 'ok', updatedAt: retrievedAt, lastAttempt: retrievedAt, matched: hfccStats.matched };
        } catch (err) {
          const message = (err as Error).message;
          const retained = opts.previous ? retainHfccParameters(data, opts.previous) : null;
          hfcc = { error: message, ...(retained ? { retained } : {}) };
          hfccMeta = {
            status: 'failed',
            lastAttempt: retrievedAt,
            lastError: message,
            ...(retained ? { retained: retained.entries, retainedFrom: retained.retrievedAt } : {}),
          };
        }
      }
      return {
        data,
        stats,
        ...(hfcc ? { hfcc } : {}),
        warnings,
        errors,
        meta: {
          ...opts.meta,
          schedule: {
            status: 'ok',
            season: season.code,
            seasonStart: data.season.start,
            seasonEnd: data.season.end,
            updatedAt: retrievedAt,
            lastAttempt: retrievedAt,
            sources: data.sources.map((s) => s.id),
            entries: data.entries.length,
            ...(siteCorrections.length ? { siteCorrections } : {}),
            ...(hfccMeta ? { hfcc: hfccMeta } : {}),
          },
        },
      };
    } catch (err) {
      errors.push(`${season.code}: ${(err as Error).message}`);
    }
  }
  return {
    errors,
    warnings: [],
    meta: {
      ...opts.meta,
      schedule: { ...(opts.meta.schedule ?? {}), status: 'failed', lastAttempt: retrievedAt, lastError: errors.join('; ') },
    },
  };
}

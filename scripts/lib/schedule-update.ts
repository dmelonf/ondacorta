/**
 * Schedule update logic, independent of the network and file system so it can be tested.
 *
 * Contract: a new dataset is produced only if the downloaded files pass validation. Otherwise
 * the caller keeps the previously published file, and the returned metadata records the failure
 * (status 'failed', lastError) while preserving the last successful update time.
 *
 * The HFCC schedule only adds transmitter parameters to EiBi entries. If it cannot be downloaded
 * or does not validate, the EiBi dataset is published without them and meta.schedule.hfcc records
 * why.
 */
import { buildFromEibi, type BuildStats } from '../../src/data/build';
import { enrichFromHfcc, type HfccMatchStats } from '../../src/data/hfcc-match';
import { parseHfccAntennas, parseHfccSchedule, parseHfccSites } from '../../src/data/sources/hfcc';
import type { DataMeta } from '../../src/data/meta';
import { nextSeason, seasonByCode, seasonForDate, type Season } from '../../src/data/season';
import { parseEibiCsv, parseEibiReadme } from '../../src/data/sources/eibi';
import type { ScheduleData } from '../../src/data/types';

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
  countryCenters?: Record<string, [number, number]>;
  limits?: ValidationLimits;
  hfccLimits?: HfccLimits;
}

export interface ScheduleUpdateResult {
  /** The new dataset, or undefined if every candidate season failed. */
  data?: ScheduleData;
  stats?: BuildStats;
  /** Outcome of adding HFCC parameters, when attempted: match statistics or the reason it failed. */
  hfcc?: { stats: HfccMatchStats } | { error: string };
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

export function validateAndBuild(
  files: SeasonFiles,
  season: Season,
  retrievedAt: string,
  countryCenters: Record<string, [number, number]> | undefined,
  limits: ValidationLimits = DEFAULT_LIMITS,
): { data: ScheduleData; stats: BuildStats; warnings: string[] } {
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
  const { data, stats } = buildFromEibi(parsed.rows, readme, {
    season,
    generatedAt: retrievedAt,
    countryCenters,
    sources: [{ ...EIBI_SOURCE, version: season.code, retrievedAt }],
  });
  if (data.entries.length === 0) throw new Error('no usable entries');
  return { data, stats, warnings: parsed.warnings };
}

export async function updateSchedule(opts: ScheduleUpdateOptions): Promise<ScheduleUpdateResult> {
  const retrievedAt = opts.now.toISOString();
  const errors: string[] = [];
  for (const season of candidateSeasons(opts.now, opts.forcedSeason)) {
    try {
      const files = await opts.load(season);
      const { data, stats, warnings } = validateAndBuild(files, season, retrievedAt, opts.countryCenters, opts.limits);
      let hfcc: ScheduleUpdateResult['hfcc'];
      let hfccMeta: NonNullable<DataMeta['schedule']>['hfcc'];
      if (opts.loadHfcc) {
        try {
          const hfccStats = addHfccParameters(data, await opts.loadHfcc(season), retrievedAt, opts.hfccLimits);
          hfcc = { stats: hfccStats };
          hfccMeta = { status: 'ok', updatedAt: retrievedAt, lastAttempt: retrievedAt, matched: hfccStats.matched };
        } catch (err) {
          const message = (err as Error).message;
          hfcc = { error: message };
          hfccMeta = { status: 'failed', lastAttempt: retrievedAt, lastError: message };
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

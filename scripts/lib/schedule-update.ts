/**
 * Schedule update logic, independent of the network and file system so it can be tested.
 *
 * Contract: a new dataset is produced only if the downloaded files pass validation. Otherwise
 * the caller keeps the previously published file, and the returned metadata records the failure
 * (status 'failed', lastError) while preserving the last successful update time.
 */
import { buildFromEibi, type BuildStats } from '../../src/data/build';
import type { DataMeta } from '../../src/data/meta';
import { nextSeason, seasonByCode, seasonForDate, type Season } from '../../src/data/season';
import { parseEibiCsv, parseEibiReadme } from '../../src/data/sources/eibi';
import type { ScheduleData } from '../../src/data/types';

export interface SeasonFiles {
  csv: string;
  readme: string;
}

/** Minimum sizes that a genuine EiBi season file and README always exceed. */
export interface ValidationLimits {
  minRows: number;
  minSites: number;
  minLanguages: number;
}

export const DEFAULT_LIMITS: ValidationLimits = { minRows: 1000, minSites: 200, minLanguages: 100 };

export interface ScheduleUpdateOptions {
  now: Date;
  /** Season code such as "B26" to force, instead of the season of `now`. */
  forcedSeason?: string;
  load: (season: Season) => Promise<SeasonFiles>;
  meta: DataMeta;
  countryCenters?: Record<string, [number, number]>;
  limits?: ValidationLimits;
}

export interface ScheduleUpdateResult {
  /** The new dataset, or undefined if every candidate season failed. */
  data?: ScheduleData;
  stats?: BuildStats;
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
      return {
        data,
        stats,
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
            sources: ['eibi'],
            entries: data.entries.length,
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

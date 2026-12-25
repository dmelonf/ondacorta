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
 *
 * WRMI's own schedule corrects and completes the EiBi entries of WRMI's site (src/data/wrmi-merge.ts),
 * before the HFCC parameters are matched. The facts read from it are published as
 * public/data/wrmi.json; if the spreadsheet cannot be downloaded or read, that previous extract is
 * applied again as long as it is for the same season, and meta.schedule.wrmi records the failure.
 */
import { buildFromEibi, type BuildStats } from '../../src/data/build';
import { enrichFromHfcc, type HfccMatchStats } from '../../src/data/hfcc-match';
import { parseHfccAntennas, parseHfccSchedule, parseHfccSites, type HfccRecord } from '../../src/data/sources/hfcc';
import type { DataMeta } from '../../src/data/meta';
import { applyScheduleCorrections, type AppliedScheduleCorrection } from '../../src/data/schedule-corrections';
import { checkSuspensions } from '../../src/data/suspension-check';
import { TRANSMITTER_FACTS, factForEntry } from '../../src/data/transmitter-facts';
import type { AppliedSiteCorrection } from '../../src/data/site-corrections';
import { nextSeason, seasonByCode, seasonForDate, type Season } from '../../src/data/season';
import { parseEibiCsv, parseEibiReadme } from '../../src/data/sources/eibi';
import { parseWrmiSheet } from '../../src/data/sources/wrmi';
import { parseCellBorders, parseSharedStrings, parseSheet } from '../../src/data/sources/xlsx';
import type { LanguageInfo, ScheduleData, ScheduleEntry } from '../../src/data/types';
import { extractWrmi, type WrmiExtract } from '../../src/data/wrmi-extract';
import { addWrmiAzimuths, mergeWrmi, type WrmiMergeStats } from '../../src/data/wrmi-merge';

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

/** The parts of WRMI's spreadsheet that are read: its first worksheet, the shared strings, the styles (cell borders). */
export interface WrmiFiles {
  sheet: string;
  sharedStrings: string;
  styles: string;
}

/** Minimum sizes that WRMI's schedule has always exceeded (B26: 13 transmitters, 153 on-air hours, 9 tables, 47 relays). */
export interface WrmiLimits {
  minCarriers: number;
  minOnAirHours: number;
  minTables: number;
  minRelays: number;
}

export const DEFAULT_WRMI_LIMITS: WrmiLimits = { minCarriers: 8, minOnAirHours: 60, minTables: 5, minRelays: 10 };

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
  /** Loads WRMI's schedule spreadsheet; without it, WRMI's schedule is not used. */
  loadWrmi?: () => Promise<WrmiFiles>;
  /** The WRMI extract of the previous update (public/data/wrmi.json), used if the spreadsheet cannot be. */
  previousWrmi?: WrmiExtract;
  wrmiLimits?: WrmiLimits;
}

export interface WrmiOutcome {
  /** The extract applied (null: none), and whether it was read in this update. */
  extract: WrmiExtract | null;
  fresh: boolean;
  /** What the merge changed, when WRMI's site was found. */
  stats?: WrmiMergeStats;
  /** Entries given the azimuth of WRMI's beam. */
  azimuths?: number;
  /** Relays and transmitters that changed since the previous extract. */
  changes: string[];
  error?: string;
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
  /** Outcome of applying WRMI's schedule, when attempted. */
  wrmi?: WrmiOutcome;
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

export const WRMI_SOURCE = {
  id: 'wrmi',
  name: 'WRMI – Radio Miami International, transmission schedule and technical facilities',
  url: 'https://wrmi.net/schedule/',
  license:
    'Public web pages of WRMI (© WRMI Radio Miami International), which publish no terms of use. Only facts are taken (frequencies, beams and on-air hours of its transmitters; times, days and languages of the relays of a few broadcasters and of WRMI programmes whose labels name their language), with attribution; WRMI\'s spreadsheet and texts are not redistributed.',
} as const;

/** Read WRMI's spreadsheet and reduce it to the facts used (wrmi-extract.ts). Throws if it looks incomplete. */
export function readWrmiSchedule(
  files: WrmiFiles,
  retrievedAt: string,
  limits: WrmiLimits = DEFAULT_WRMI_LIMITS,
): ReturnType<typeof extractWrmi> {
  const cells = parseSheet(files.sheet, parseSharedStrings(files.sharedStrings), parseCellBorders(files.styles));
  const sheet = parseWrmiSheet(cells);
  if (!sheet) throw new Error('WRMI schedule grid not recognised');
  const r = extractWrmi(sheet, retrievedAt);
  const onAir = r.extract.carriers.reduce((n, c) => n + c.onAirHours.length, 0);
  if (
    r.extract.carriers.length < limits.minCarriers ||
    onAir < limits.minOnAirHours ||
    r.stats.tables < limits.minTables ||
    r.extract.relays.length < limits.minRelays
  ) {
    throw new Error(
      `WRMI schedule looks incomplete (${r.extract.carriers.length} transmitters, ${onAir} on-air hours, ${r.stats.tables} tables, ${r.extract.relays.length} relays)`,
    );
  }
  return { ...r, warnings: [...sheet.warnings, ...r.warnings] };
}

/** What changed between two WRMI extracts: relays added or dropped, transmitters retuned or rescheduled. */
export function wrmiChanges(previous: WrmiExtract | undefined, next: WrmiExtract): string[] {
  if (!previous) return [];
  const relay = (r: WrmiExtract['relays'][number]) =>
    `${r.khz} kHz ${String(Math.floor(r.startMin / 60)).padStart(2, '0')}${String(r.startMin % 60).padStart(2, '0')} ${r.days || 'daily'} ${r.station} (${r.languages.join(',') || '?'})`;
  const before = new Set(previous.relays.map(relay));
  const after = new Set(next.relays.map(relay));
  const out = [
    ...[...after].filter((r) => !before.has(r)).map((r) => `new relay: ${r}`),
    ...[...before].filter((r) => !after.has(r)).map((r) => `relay dropped: ${r}`),
  ];
  const carrier = (c: WrmiExtract['carriers'][number]) => `${c.azimuthDeg ?? '?'}° ${c.target} ${c.onAirHours.join(',')}`;
  const old = new Map(previous.carriers.map((c) => [c.khz, carrier(c)]));
  for (const c of next.carriers) {
    if (!old.has(c.khz)) out.push(`new transmitter frequency: ${c.khz} kHz`);
    else if (old.get(c.khz) !== carrier(c)) out.push(`${c.khz} kHz: beam or on-air hours changed`);
    old.delete(c.khz);
  }
  for (const khz of old.keys()) out.push(`frequency no longer in the grid: ${khz} kHz`);
  return out;
}

/**
 * Read WRMI's schedule (or fall back to the previous extract of the same season) and merge it
 * into `data`. Never throws: a failure is reported in the outcome.
 */
async function applyWrmi(
  data: ScheduleData,
  season: Season,
  languages: Record<string, LanguageInfo>,
  retrievedAt: string,
  opts: ScheduleUpdateOptions,
  warnings: string[],
): Promise<WrmiOutcome> {
  let extract: WrmiExtract | null = null;
  let fresh = false;
  let error: string | undefined;
  try {
    const r = readWrmiSchedule(await opts.loadWrmi!(), retrievedAt, opts.wrmiLimits);
    if (r.extract.season !== season.code) throw new Error(`WRMI's schedule is for season ${r.extract.season}, not ${season.code}`);
    extract = r.extract;
    fresh = true;
    warnings.push(...r.warnings.map((w) => `WRMI: ${w}`));
  } catch (err) {
    error = (err as Error).message;
    if (opts.previousWrmi?.formatVersion === 1 && opts.previousWrmi.season === season.code) extract = opts.previousWrmi;
  }
  const outcome: WrmiOutcome = { extract, fresh, changes: fresh && extract ? wrmiChanges(opts.previousWrmi, extract) : [] };
  if (error) outcome.error = error;
  if (!extract) return outcome;
  const merged = mergeWrmi(data, extract, languages, retrievedAt);
  warnings.push(...merged.warnings.map((w) => `WRMI: ${w}`));
  if (merged.siteId < 0) {
    outcome.error = [outcome.error, 'no EiBi site at WRMI\'s coordinates'].filter(Boolean).join('; ');
    return outcome;
  }
  outcome.stats = merged.stats;
  const version = `${extract.season}, effective ${extract.effective ?? '?'}`;
  data.sources = [...data.sources, { ...WRMI_SOURCE, version, retrievedAt: extract.retrievedAt }];
  return outcome;
}

function wrmiMeta(o: WrmiOutcome, retrievedAt: string, previous: DataMeta): NonNullable<DataMeta['schedule']>['wrmi'] {
  const s = o.stats;
  const counts = s
    ? {
        added: s.added,
        corrected: s.corrected,
        confirmed: s.confirmed,
        trimmed: s.trimmed,
        removed: s.removed,
        superseded: s.superseded,
        expired: s.expired,
        ...(o.azimuths !== undefined ? { azimuths: o.azimuths } : {}),
      }
    : {};
  const about = o.extract ? { season: o.extract.season, ...(o.extract.effective ? { effective: o.extract.effective } : {}) } : {};
  if (!o.error)
    return { status: 'ok', updatedAt: retrievedAt, lastAttempt: retrievedAt, ...about, ...counts, changes: o.changes.length };
  const last = previous.schedule?.wrmi?.updatedAt;
  return {
    status: 'failed',
    ...(last ? { updatedAt: last } : {}),
    lastAttempt: retrievedAt,
    lastError: o.error,
    ...about,
    ...counts,
    ...(o.extract && !o.fresh ? { retainedFrom: o.extract.retrievedAt } : {}),
  };
}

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
  const stats = enrichFromHfcc(data, { records: schedule.records, sites, antennas }, hfccEligible);
  const version = schedule.processed ? `${data.season.code}, processed ${schedule.processed}` : data.season.code;
  data.sources = [...data.sources, { ...HFCC_SOURCE, version, retrievedAt }];
  return stats;
}

/**
 * The entries HFCC's parameters may be given to: those EiBi lists. The HFCC agreed to the use of
 * its data for the transmissions also listed by EiBi (THIRD_PARTY_NOTICES.md, "HFCC"); entries
 * only WRMI's schedule lists are outside that description, so they get none until the HFCC agrees.
 */
export const hfccEligible = (e: ScheduleEntry): boolean => e.sources.includes(EIBI_SOURCE.id);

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
    if (e.powerKw !== undefined || e.azimuthDeg !== undefined || e.antennaCode !== undefined || !hfccEligible(e)) continue;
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

/**
 * Facts about transmitters (src/data/transmitter-facts.ts) are applied when the app runs, by
 * station name, EiBi site and frequency. One that matches no entry any more (EiBi renamed the
 * station or the site, or dropped the frequency) is reported, so that it can be updated or removed.
 */
export function unmatchedFacts(data: ScheduleData): string[] {
  return TRANSMITTER_FACTS.filter((f) => !data.entries.some((e) => factForEntry(data, e, [f]))).map(
    (f) => `transmitter fact ${f.id} matches no entry (check src/data/transmitter-facts.ts)`,
  );
}

export function validateAndBuild(
  files: SeasonFiles,
  season: Season,
  retrievedAt: string,
  countryCenters: Record<string, [number, number]> | undefined,
  limits: ValidationLimits = DEFAULT_LIMITS,
): {
  data: ScheduleData;
  stats: BuildStats;
  siteCorrections: AppliedSiteCorrection[];
  /** Corrections of EiBi entries applied (src/data/schedule-corrections.ts). */
  scheduleCorrections: AppliedScheduleCorrection[];
  warnings: string[];
  /** EiBi's whole table of language codes (data.languages keeps only those in use). */
  languages: Record<string, LanguageInfo>;
} {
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
  const corrected = applyScheduleCorrections(data);
  return {
    data,
    stats,
    siteCorrections,
    scheduleCorrections: corrected.applied,
    warnings: [...warnings, ...corrected.warnings, ...parsed.warnings],
    languages: readme.languages,
  };
}

export async function updateSchedule(opts: ScheduleUpdateOptions): Promise<ScheduleUpdateResult> {
  const retrievedAt = opts.now.toISOString();
  const errors: string[] = [];
  for (const season of candidateSeasons(opts.now, opts.forcedSeason)) {
    try {
      const files = await opts.load(season);
      const { data, stats, siteCorrections, scheduleCorrections, warnings, languages } = validateAndBuild(
        files,
        season,
        retrievedAt,
        opts.countryCenters,
        opts.limits,
      );
      // WRMI's schedule first, so that the HFCC parameters are matched to the merged entries.
      const wrmi = opts.loadWrmi ? await applyWrmi(data, season, languages, retrievedAt, opts, warnings) : undefined;
      let hfcc: ScheduleUpdateResult['hfcc'];
      let hfccMeta: NonNullable<DataMeta['schedule']>['hfcc'];
      // The HFCC's records, also read for registrations of suspended frequencies (suspension-check.ts).
      let hfccRecords: HfccRecord[] | undefined;
      if (opts.loadHfcc) {
        try {
          const hfccFiles = await opts.loadHfcc(season);
          const hfccStats = addHfccParameters(data, hfccFiles, retrievedAt, opts.hfccLimits);
          hfccRecords = parseHfccSchedule(hfccFiles.schedule).records;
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
      if (wrmi?.extract && wrmi.stats) wrmi.azimuths = addWrmiAzimuths(data, wrmi.extract, warnings);
      warnings.push(...unmatchedFacts(data));
      // Documented suspensions (src/data/suspensions.ts): signs of a return, and checks that are due.
      const suspensions = checkSuspensions(data, { today: retrievedAt.slice(0, 10), hfccRecords });
      warnings.push(...suspensions.warnings);
      return {
        data,
        stats,
        ...(hfcc ? { hfcc } : {}),
        ...(wrmi ? { wrmi } : {}),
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
            ...(scheduleCorrections.length ? { scheduleCorrections } : {}),
            ...(suspensions.report.length ? { suspensions: suspensions.report } : {}),
            ...(hfccMeta ? { hfcc: hfccMeta } : {}),
            ...(wrmi ? { wrmi: wrmiMeta(wrmi, retrievedAt, opts.meta) } : {}),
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

/**
 * Selection, grouping and ranking of transmissions. Pure functions: the propagation estimate is
 * injected so this module can be tested without the engine.
 */
import { SW_RANGE_KHZ } from '../config/app';
import type { Category, ScheduleData, ScheduleEntry } from '../data/types';
import { cachedDaySpec, isContinuous, occurrenceAt } from '../schedule/occurrence';
import type { ReceptionEstimate } from '../propagation/reception';
import { suspendedEntries } from '../data/suspensions';
import { hiddenByDefault, listingFlags, locationUsable, onAirStatus, type OnAirStatus } from './certainty';
import { nextLanguage, type LanguageSwitch } from './languages';

export interface SelectOptions {
  time: Date;
  /** Include digital, utility, time-signal, numbers, jammer and pirate signals. */
  includeOther: boolean;
  /**
   * Include listings that may not be on air (irregular or long unconfirmed) or whose transmitter
   * location is unknown. See ./certainty.ts.
   */
  includeUncertain?: boolean;
}

export interface ActiveTransmission {
  entry: ScheduleEntry;
  startUtc: number;
  /** End of the continuous run on this frequency (ms), or null if it never stops. */
  endUtc: number | null;
  /** The station continues on this frequency in another language at endUtc (see ./languages.ts). */
  next: LanguageSwitch | null;
  onAir: OnAirStatus;
  /** False when the transmitter location is unknown, so no reception estimate is possible. */
  locationKnown: boolean;
}

const DEFAULT_CATEGORIES: ReadonlySet<Category> = new Set(['broadcast']);

function runKey(e: ScheduleEntry): string {
  return `${e.stationId}|${e.khz}|${e.languages.join(',')}`;
}

export function activeTransmissions(data: ScheduleData, opts: SelectOptions): ActiveTransmission[] {
  // A documented suspension (src/data/suspensions.ts): the transmitter is off the air, so the
  // entry is neither listed nor used to extend another listing's run.
  const suspended = suspendedEntries(data);
  const runs = new Map<string, ScheduleEntry[]>();
  for (const e of data.entries) {
    if (suspended.has(e.id)) continue;
    const k = runKey(e);
    const list = runs.get(k);
    if (list) list.push(e);
    else runs.set(k, [e]);
  }
  const flags = listingFlags(data);
  const out: ActiveTransmission[] = [];
  for (const e of data.entries) {
    if (suspended.has(e.id)) continue;
    if (e.khz < SW_RANGE_KHZ.min || e.khz > SW_RANGE_KHZ.max) continue;
    if (!opts.includeOther && !DEFAULT_CATEGORIES.has(e.category)) continue;
    const spec = cachedDaySpec(e.days);
    if (spec.kind === 'alternative' || spec.kind === 'unknown') continue;
    const occ = occurrenceAt(e, opts.time);
    if (!occ) continue;
    const onAir = onAirStatus(e, opts.time, flags);
    const locationKnown = locationUsable(e.siteId >= 0 ? data.sites[e.siteId] : undefined);
    if (!opts.includeUncertain && hiddenByDefault(onAir, locationKnown)) continue;
    const endUtc = extendRun(e, occ.end, runs.get(runKey(e)) ?? []);
    out.push({
      entry: e,
      startUtc: occ.start.getTime(),
      endUtc,
      next: nextLanguage(data, e, endUtc),
      onAir,
      locationKnown,
    });
  }
  return out;
}

/**
 * Alternative frequencies (EiBi day code "alt": "Alternative frequency, not usually in use") whose
 * time slot contains `opts.time`, on a day within their validity dates. They are not broadcasts
 * on air, so they are never listed or ranked; `groupProgrammes` attaches them to the programme of
 * the same station and languages, as `standby`. The other filters are those of
 * `activeTransmissions`.
 */
export function standbyTransmissions(data: ScheduleData, opts: SelectOptions): ActiveTransmission[] {
  const suspended = suspendedEntries(data);
  const flags = listingFlags(data);
  const out: ActiveTransmission[] = [];
  for (const e of data.entries) {
    if (cachedDaySpec(e.days).kind !== 'alternative' || suspended.has(e.id)) continue;
    if (e.khz < SW_RANGE_KHZ.min || e.khz > SW_RANGE_KHZ.max) continue;
    if (!opts.includeOther && !DEFAULT_CATEGORIES.has(e.category)) continue;
    // The slot as if it ran every day: "alt" says when the frequency would be used, not on which days.
    const occ = occurrenceAt({ ...e, days: '' }, opts.time);
    if (!occ) continue;
    const onAir = onAirStatus(e, opts.time, flags);
    const locationKnown = locationUsable(e.siteId >= 0 ? data.sites[e.siteId] : undefined);
    if (!opts.includeUncertain && hiddenByDefault(onAir, locationKnown)) continue;
    out.push({ entry: e, startUtc: occ.start.getTime(), endUtc: occ.end.getTime(), next: null, onAir, locationKnown });
  }
  return out;
}

/** Follow back-to-back entries of the same programme on the same frequency ("1300-1400", "1400-1500"). */
function extendRun(e: ScheduleEntry, end: Date, siblings: ScheduleEntry[]): number | null {
  if (isContinuous(e)) return null;
  let t = end;
  for (let i = 0; i < 48; i++) {
    let next: Date | null = null;
    for (const s of siblings) {
      if (isContinuous(s) && occurrenceAt(s, t)) return null;
      const occ = occurrenceAt(s, t);
      if (occ && occ.start.getTime() === t.getTime() && occ.end > t) {
        if (!next || occ.end > next) next = occ.end;
      }
    }
    if (!next) break;
    t = next;
    if (t.getTime() - end.getTime() >= 86400_000) return null; // runs for a whole day or more
  }
  return t.getTime();
}

export interface RankedTransmission {
  entryId: number;
  khz: number;
  startUtc: number;
  endUtc: number | null;
  next: LanguageSwitch | null;
  estimate: ReceptionEstimate | null;
  onAir: OnAirStatus;
  locationKnown: boolean;
}

export interface Programme {
  key: string;
  stationId: number;
  languages: string[];
  best: RankedTransmission;
  /** Other frequencies carrying the same programme now, best first. */
  alternatives: RankedTransmission[];
  /**
   * The programme's alternative frequencies for this time (see `standbyTransmissions`), not
   * usually in use, best first. Their estimates say how they would be received if on air.
   */
  standby: RankedTransmission[];
}

/**
 * Sort key: the predicted median SNR (VOACAP's, which already accounts for the chance that the
 * frequency is above the MUF); transmissions without an estimate go last.
 */
export function rankScore(t: RankedTransmission): number {
  const s = t.estimate?.snrDb;
  return s === undefined || !Number.isFinite(s) ? -1e9 : s;
}

export function toRanked(a: ActiveTransmission, estimate: ReceptionEstimate | null): RankedTransmission {
  return {
    entryId: a.entry.id,
    khz: a.entry.khz,
    startUtc: a.startUtc,
    endUtc: a.endUtc,
    next: a.next,
    estimate,
    onAir: a.onAir,
    locationKnown: a.locationKnown,
  };
}

function byScore(a: Programme, b: Programme): number {
  return rankScore(b.best) - rankScore(a.best) || a.best.khz - b.best.khz;
}

/** Sort programmes as the list shows them: best predicted reception first. */
export function sortProgrammes(list: Programme[]): Programme[] {
  return list.sort(byScore);
}

/**
 * For a language filter: the programme reduced to those of its frequencies on which the station
 * switches to a wanted language within `withinMs` of `nowMs` (best reception first), or null if
 * none does.
 */
export function switchingProgramme(
  p: Programme,
  wanted: (languages: string[]) => boolean,
  nowMs: number,
  withinMs: number,
): Programme | null {
  const hits = [p.best, ...p.alternatives].filter((t) => t.next && wanted(t.next.languages) && t.next.startUtc - nowMs <= withinMs);
  if (!hits.length) return null;
  return { ...p, best: hits[0], alternatives: hits.slice(1) };
}

function programmeKey(e: ScheduleEntry): string {
  return `${e.stationId}|${e.languages.join(',')}`;
}

/** One transmission per frequency (e.g. the same kHz from two sites: the better estimate), best first. */
function bestPerFrequency(items: RankedTransmission[]): RankedTransmission[] {
  const byKhz = new Map<number, RankedTransmission>();
  for (const t of items) {
    const prev = byKhz.get(t.khz);
    if (!prev || rankScore(t) > rankScore(prev)) byKhz.set(t.khz, t);
  }
  return [...byKhz.values()].sort((a, b) => rankScore(b) - rankScore(a) || a.khz - b.khz);
}

/**
 * The DRM programme an analogue alternative frequency backs up, when its own station has no
 * programme in its languages on air. EiBi lists some broadcasters' DRM transmissions under a
 * station of their own ("Radio Romania DIGITAL"), while their analogue alternatives stay under
 * the main station: RRI's English at 18–19 UTC is on 9570 kHz in DRM, with 9770 kHz (AM) as
 * the alternative. The match is a DRM programme on air now with a transmission from the same
 * site, in the same languages, to the same target, by a station of the same country; if there
 * is not exactly one, null. DRM programmes are listed only with the other signals, so the AM
 * list is unaffected.
 */
function drmProgrammeFor(alt: ScheduleEntry, groups: Map<string, RankedTransmission[]>, data: ScheduleData): string | null {
  if (alt.mode !== 'AM' || alt.siteId < 0) return null;
  const country = data.stations[alt.stationId]?.country;
  const langs = alt.languages.join(',');
  const keys: string[] = [];
  for (const [key, items] of groups) {
    const match = items.some((t) => {
      const e = data.entries[t.entryId];
      return (
        e.mode === 'DRM' &&
        e.siteId === alt.siteId &&
        e.target === alt.target &&
        e.languages.join(',') === langs &&
        data.stations[e.stationId]?.country === country
      );
    });
    if (match) keys.push(key);
  }
  return keys.length === 1 ? keys[0] : null;
}

/**
 * Group simultaneous transmissions of the same station in the same language(s) into one
 * programme; the frequency with the best predicted reception becomes the main entry. Alternative
 * frequencies (`standby`, from `standbyTransmissions`) join the programme of their station and
 * languages, or else the DRM programme they back up (`drmProgrammeFor`), unless the programme
 * already broadcasts on that frequency; those without such a programme are dropped.
 */
export function groupProgrammes(list: RankedTransmission[], data: ScheduleData, standby: RankedTransmission[] = []): Programme[] {
  const groups = new Map<string, RankedTransmission[]>();
  for (const t of list) {
    const key = programmeKey(data.entries[t.entryId]);
    const g = groups.get(key);
    if (g) g.push(t);
    else groups.set(key, [t]);
  }
  const spares = new Map<string, RankedTransmission[]>();
  for (const t of standby) {
    const own = programmeKey(data.entries[t.entryId]);
    const key = groups.has(own) ? own : drmProgrammeFor(data.entries[t.entryId], groups, data);
    if (!key) continue;
    const g = spares.get(key);
    if (g) g.push(t);
    else spares.set(key, [t]);
  }
  const programmes: Programme[] = [];
  for (const [key, items] of groups) {
    const sorted = bestPerFrequency(items);
    const onAir = new Set(sorted.map((t) => t.khz));
    const e = data.entries[sorted[0].entryId];
    programmes.push({
      key,
      stationId: e.stationId,
      languages: e.languages,
      best: sorted[0],
      alternatives: sorted.slice(1),
      standby: bestPerFrequency((spares.get(key) ?? []).filter((t) => !onAir.has(t.khz))),
    });
  }
  return sortProgrammes(programmes);
}

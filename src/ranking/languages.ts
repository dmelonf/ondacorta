/**
 * Language changes on one frequency of one station.
 *
 * EiBi lists one entry per time slot, each with its language(s). Many international stations run
 * several languages back to back on the same frequency (e.g. Portuguese 01:00–01:30 UTC, then
 * Spanish 01:30–02:00 UTC). These helpers answer two questions from those entries:
 *
 *  - What comes next on the frequency a listener has tuned (`nextLanguage`)?
 *  - Which language is on the frequency at each time of the coming hours (`frequencyTimeline`)?
 *
 * Both work on actual dates, so weekday-dependent slots and validity dates are respected.
 */
import type { ScheduleData, ScheduleEntry } from '../data/types';
import { suspendedEntries } from '../data/suspensions';
import { occurrencesBetween } from '../schedule/occurrence';
import { hiddenByDefault, listingFlags, locationUsable, onAirStatus, type OnAirStatus } from './certainty';

const MIN = 60_000;

/** A pause of up to this many minutes between two slots still counts as a direct change of language. */
export const MAX_SWITCH_GAP_MIN = 5;

export interface LanguageSwitch {
  /** EiBi language codes of the following slot. */
  languages: string[];
  /** When the following slot starts (ms, UTC). */
  startUtc: number;
  entryId: number;
}

const indexCache = new WeakMap<ScheduleData, Map<string, ScheduleEntry[]>>();

/**
 * Entries of one station on one frequency and category (computed once per data set), without
 * those whose transmitter is documented out of service (src/data/suspensions.ts).
 */
function sameCarrier(data: ScheduleData, e: ScheduleEntry): ScheduleEntry[] {
  let index = indexCache.get(data);
  if (!index) {
    index = new Map();
    const suspended = suspendedEntries(data);
    for (const x of data.entries) {
      if (suspended.has(x.id)) continue;
      const k = `${x.stationId}|${x.khz}|${x.category}`;
      (index.get(k) ?? index.set(k, []).get(k)!).push(x);
    }
    indexCache.set(data, index);
  }
  return index.get(`${e.stationId}|${e.khz}|${e.category}`) ?? [];
}

const langKey = (codes: string[]) => codes.join(',');

/**
 * The slot that directly follows a transmission on the same frequency, if it is in another
 * language: same station, starting at `endUtc` or up to MAX_SWITCH_GAP_MIN minutes later.
 *
 * When several entries could follow (different sites, or a schedule contradiction), entries from
 * the same transmitter site are preferred. The result is null when:
 *  - nothing follows, or the next slot is in the same language;
 *  - the candidates still disagree on the language;
 *  - the following slot would itself be hidden by default (irregular, unconfirmed, or from a
 *    transmitter of unknown location), so it is not announced.
 */
export function nextLanguage(data: ScheduleData, e: ScheduleEntry, endUtc: number | null): LanguageSwitch | null {
  if (endUtc === null) return null;
  const from = new Date(endUtc);
  const candidates: { entry: ScheduleEntry; start: number }[] = [];
  for (const c of sameCarrier(data, e)) {
    if (c.id === e.id || c.languages.length === 0) continue;
    for (const o of occurrencesBetween(c, from, 1)) {
      const start = o.start.getTime();
      if (start >= endUtc && start <= endUtc + MAX_SWITCH_GAP_MIN * MIN) candidates.push({ entry: c, start });
    }
  }
  if (!candidates.length) return null;
  const sameSite = candidates.filter((c) => c.entry.siteId === e.siteId);
  const pool = sameSite.length ? sameSite : candidates;
  const keys = new Set(pool.map((c) => langKey(c.entry.languages)));
  if (keys.size !== 1) return null;
  const chosen = pool[0];
  if (langKey(chosen.entry.languages) === langKey(e.languages)) return null;
  const flags = listingFlags(data);
  const visible = pool.find(
    (c) =>
      !hiddenByDefault(
        onAirStatus(c.entry, new Date(c.start), flags),
        locationUsable(c.entry.siteId >= 0 ? data.sites[c.entry.siteId] : undefined),
      ),
  );
  if (!visible) return null;
  return { languages: visible.entry.languages, startUtc: visible.start, entryId: visible.entry.id };
}

export interface TimelineRow {
  start: number;
  end: number;
  languages: string[];
  entryId: number;
  siteId: number;
  onAir: OnAirStatus;
  locationKnown: boolean;
}

/**
 * What the station broadcasts on one frequency during [fromMs, fromMs + hours), including the slot
 * in progress at fromMs. Back-to-back slots in the same language from the same site are merged.
 * Slots that overlap (two sites, or a schedule contradiction) are kept as separate rows.
 */
export function frequencyTimeline(data: ScheduleData, e: ScheduleEntry, fromMs: number, hours = 24): TimelineRow[] {
  const flags = listingFlags(data);
  const until = fromMs + hours * 3600_000;
  const rows: TimelineRow[] = [];
  for (const c of sameCarrier(data, e)) {
    const site = c.siteId >= 0 ? data.sites[c.siteId] : undefined;
    for (const o of occurrencesBetween(c, new Date(fromMs), hours)) {
      const start = o.start.getTime();
      const end = o.end.getTime();
      if (end <= fromMs || start >= until) continue;
      rows.push({
        start,
        end,
        languages: c.languages,
        entryId: c.id,
        siteId: c.siteId,
        onAir: onAirStatus(c, new Date(Math.max(start, fromMs)), flags),
        locationKnown: locationUsable(site),
      });
    }
  }
  rows.sort((a, b) => a.start - b.start || a.siteId - b.siteId || a.entryId - b.entryId);
  const merged: TimelineRow[] = [];
  for (const r of rows) {
    const prev = [...merged]
      .reverse()
      .find((m) => m.siteId === r.siteId && langKey(m.languages) === langKey(r.languages) && m.onAir === r.onAir);
    if (prev && r.start <= prev.end) prev.end = Math.max(prev.end, r.end);
    else merged.push({ ...r });
  }
  return merged.sort((a, b) => a.start - b.start || a.siteId - b.siteId);
}

/** True if the rows carry more than one language (only then is a language timeline informative). */
export function hasLanguageChange(rows: TimelineRow[]): boolean {
  return new Set(rows.map((r) => langKey(r.languages))).size > 1;
}

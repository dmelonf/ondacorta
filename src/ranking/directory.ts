/**
 * The station search ("Todas las emisoras"): every station in the schedule, whatever the chosen
 * time and the predicted reception, with its schedule in the listener's local time.
 *
 * A station is found by its name, its country or a language it broadcasts in, as in the list of
 * stations on the air (the same text is searched). When only a language matches, the station is
 * shown with its broadcasts in that language.
 *
 * The schedule is shown as rows: one frequency, one local time window, one language, and the
 * local weekdays on which it starts. Rows come from the actual dates of the coming week, so that
 * EiBi's UTC days ("Sa 0100-0200") become the listener's days (Friday 22:00 in Argentina) and a
 * clock change shows as it happens. Entries that differ only in their transmitter site or that
 * repeat a row are merged ("evitar duplicados").
 *
 * Besides the schedule's own statuses (./certainty.ts), a row can be:
 *  - 'inactive': EiBi marks the entry as inactive (ScheduleData.inactive), EiBi's own judgement
 *    that it is not on the air for now;
 *  - 'suspended': a documented suspension (src/data/suspensions.ts).
 * Neither has upcoming broadcasts or a reception estimate. A station in no current schedule
 * (`suspendedStations`) is shown with its last known schedule.
 */
import { SW_RANGE_KHZ } from '../config/app';
import { suspendedStations, suspensionFor, type SuspendedStation, type Suspension } from '../data/suspensions';
import type { ReceptionMode, ScheduleData, ScheduleEntry } from '../data/types';
import { normalizeForSearch } from '../geo/search-normalize';
import { localDateParts } from '../i18n/format';
import { ui } from '../i18n';
import { countryName, inOwnLanguage, languageList, stationDisplayName } from '../i18n/names';
import { cachedDaySpec, occurrencesBetween, type TimedEntry } from '../schedule/occurrence';
import { listingFlags, locationUsable, onAirStatus, type OnAirStatus } from './certainty';

const DAY = 86400_000;

export type RowStatus = OnAirStatus | 'inactive' | 'suspended';

/** How certain a status is, most certain first (used to merge duplicates). */
const STATUS_RANK: Record<RowStatus, number> = {
  scheduled: 0,
  conflict: 1,
  irregular: 2,
  unconfirmed: 3,
  inactive: 4,
  suspended: 5,
};

/** One station as the search shows it: EiBi stations with the same displayed name and country are one. */
export interface StationGroup {
  key: string;
  name: string;
  /** ITU-style country code of the broadcaster. */
  country: string;
  stationIds: number[];
  /** Active and inactive entries of the station, within the shortwave range. */
  entries: ScheduleEntry[];
  /** A suspended station that no current schedule lists (its last known schedule). */
  suspended?: SuspendedStation;
  /** Normalised text searched for the station itself: names and country. */
  hay: string;
}

export interface ScheduleRow {
  key: string;
  khz: number;
  languages: string[];
  mode: ReceptionMode;
  /** The entry the row stands for: the most certain one, with a known site if possible. */
  entryId: number;
  /** Local start and end, "HH:MM". */
  start: string;
  end: string;
  /** Minutes after local midnight of the start, for sorting. */
  startMin: number;
  /** On the air around the clock, every day. */
  allDay: boolean;
  /** Local weekdays (1 = Monday … 7 = Sunday) on which the row starts, in a week of its schedule. */
  weekdays: number[];
  /** Specific dates instead of a weekly pattern ("1.Sa", "24Dec"): the next starts (ms). */
  dates: number[] | null;
  /** The broadcast in progress or the next one (ms); null for inactive, suspended or ended rows. */
  next: { start: number; end: number } | null;
  /** Validity limits from the source that still lie ahead (ISO dates, UTC days). */
  validFrom: string | null;
  validTo: string | null;
  status: RowStatus;
  locationKnown: boolean;
  /** The documented suspension, for status 'suspended'. */
  suspension: Suspension | null;
}

interface Index {
  groups: StationGroup[];
}

const indexCache = new WeakMap<ScheduleData, Index>();

function inRange(e: ScheduleEntry): boolean {
  return e.khz >= SW_RANGE_KHZ.min && e.khz <= SW_RANGE_KHZ.max;
}

/** Stations grouped for the search (computed once per data set). */
export function stationIndex(data: ScheduleData): Index {
  const cached = indexCache.get(data);
  if (cached) return cached;
  const byKey = new Map<string, StationGroup>();
  const groups: StationGroup[] = [];
  const groupOf = (stationId: number): StationGroup => {
    const st = data.stations[stationId];
    const name = stationDisplayName(st.name);
    const key = `${normalizeForSearch(name)}|${st.country}`;
    let g = byKey.get(key);
    if (!g) {
      g = { key, name, country: st.country, stationIds: [], entries: [], hay: '' };
      byKey.set(key, g);
      groups.push(g);
    }
    if (!g.stationIds.includes(stationId)) g.stationIds.push(stationId);
    return g;
  };
  for (const e of [...data.entries, ...(data.inactive ?? [])]) {
    if (!inRange(e)) continue;
    groupOf(e.stationId).entries.push(e);
  }
  for (const s of suspendedStations(data)) {
    const key = `suspended|${s.id}`;
    const g: StationGroup = { key, name: stationDisplayName(s.name), country: s.country, stationIds: [], entries: [], suspended: s, hay: '' };
    byKey.set(key, g);
    groups.push(g);
  }
  for (const g of groups) {
    const names = g.suspended
      ? [g.name, g.suspended.name]
      : [g.name, ...g.stationIds.map((id) => data.stations[id].name)];
    g.hay = normalizeForSearch([...new Set(names)].join(' ') + ' ' + countryName(g.country));
  }
  const index = { groups };
  indexCache.set(data, index);
  return index;
}

export interface SearchOptions {
  /** Include digital, utility, time-signal, numbers, jammer and pirate signals. */
  includeOther: boolean;
  /** Only broadcasts in the interface language ("En castellano", "In English"). */
  ownLanguageOnly: boolean;
}

export interface StationMatch {
  group: StationGroup;
  /** The station's entries that match the search (all of them when its name or country matches). */
  entries: ScheduleEntry[];
  /** Matched by name or country (not only by a language). */
  byName: boolean;
  /** Some matching entry is neither inactive nor suspended. */
  active: boolean;
}

const langHayCache = new WeakMap<ScheduleData, Map<string, string>>();
function langHay(data: ScheduleData, codes: string[]): string {
  let m = langHayCache.get(data);
  if (!m) langHayCache.set(data, (m = new Map()));
  const k = codes.join(',');
  let h = m.get(k);
  if (h === undefined) m.set(k, (h = normalizeForSearch(languageList(codes, data.languages))));
  return h;
}

function isInactiveEntry(data: ScheduleData, e: ScheduleEntry): boolean {
  return e.id >= data.entries.length;
}

/**
 * Stations matching a search, in display order: those found by name or country first, then those
 * found by a language; stations with something on the schedule before those inactive or out of
 * service; then by name. With nothing searched, every station, in alphabetical order.
 */
export function searchStations(data: ScheduleData, query: string, opts: SearchOptions): StationMatch[] {
  const q = normalizeForSearch(query);
  const out: StationMatch[] = [];
  for (const g of stationIndex(data).groups) {
    if (g.suspended) {
      const s = g.suspended;
      if (opts.ownLanguageOnly && !inOwnLanguage(s.languages)) continue;
      const byName = !q || g.hay.includes(q);
      if (!byName && !`${g.hay} ${langHay(data, s.languages)}`.includes(q)) continue;
      out.push({ group: g, entries: [], byName, active: false });
      continue;
    }
    const byName = !q || g.hay.includes(q);
    const entries = g.entries.filter((e) => {
      if (!opts.includeOther && e.category !== 'broadcast') return false;
      if (opts.ownLanguageOnly && !inOwnLanguage(e.languages)) return false;
      const spec = cachedDaySpec(e.days).kind;
      if (spec === 'alternative' || spec === 'unknown') return false;
      return byName || `${g.hay} ${langHay(data, e.languages)}`.includes(q);
    });
    if (!entries.length) continue;
    const active = entries.some((e) => !isInactiveEntry(data, e) && !suspensionFor(data, e));
    out.push({ group: g, entries, byName, active });
  }
  const collator = new Intl.Collator(ui.locale, { sensitivity: 'base' });
  if (!q) return out.sort((a, b) => collator.compare(a.group.name, b.group.name));
  return out.sort(
    (a, b) =>
      Number(b.byName) - Number(a.byName) || Number(b.active) - Number(a.active) || collator.compare(a.group.name, b.group.name),
  );
}

/** Local weekday (1 = Monday … 7 = Sunday) of an instant. */
function localWeekday(ms: number, tz: string): number {
  const p = localDateParts(ms, tz);
  const w = new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
  return w === 0 ? 7 : w;
}

function hhmm(ms: number, tz: string): { text: string; min: number } {
  const p = localDateParts(ms, tz);
  return { text: `${String(p.hh).padStart(2, '0')}:${String(p.mm).padStart(2, '0')}`, min: p.hh * 60 + p.mm };
}

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const dayStartMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

interface Source {
  entry: TimedEntry & { khz: number; languages: string[]; mode: ReceptionMode };
  entryId: number;
  status: RowStatus;
  locationKnown: boolean;
  suspension: Suspension | null;
  /** When to look at the weekly pattern (ms): the coming week, or a past period's first week. */
  refMs: number;
  /** Whether the row can have upcoming broadcasts. */
  live: boolean;
}

function sourceStatus(data: ScheduleData, e: ScheduleEntry, nowMs: number): { status: RowStatus; suspension: Suspension | null } {
  if (isInactiveEntry(data, e)) return { status: 'inactive', suspension: null };
  const s = suspensionFor(data, e);
  if (s) return { status: 'suspended', suspension: s };
  return { status: onAirStatus(e, new Date(nowMs), listingFlags(data)), suspension: null };
}

function entryMinutes(hhmmUtc: string): number {
  return Number(hhmmUtc.slice(0, 2)) * 60 + Number(hhmmUtc.slice(2, 4));
}

/** The sources of a station's rows: its matching entries, or a suspended station's last schedule. */
function sourcesOf(data: ScheduleData, m: Pick<StationMatch, 'group' | 'entries'>, nowMs: number): Source[] {
  const s = m.group.suspended;
  if (s) {
    const from = dayStartMs(s.lastSchedule.period.from);
    return s.lastSchedule.slots.map((slot, i) => ({
      entry: {
        khz: s.khz[0],
        languages: s.languages,
        mode: s.mode,
        startMin: entryMinutes(slot.startUtc),
        endMin: entryMinutes(slot.endUtc),
        days: slot.days,
        validFrom: s.lastSchedule.period.from,
        validTo: s.lastSchedule.period.to,
      },
      entryId: -1 - i,
      status: 'suspended' as const,
      locationKnown: true,
      suspension: s,
      refMs: from,
      live: false,
    }));
  }
  const today = isoDay(nowMs);
  const out: Source[] = [];
  for (const e of m.entries) {
    if (e.validTo && e.validTo < today) continue; // over for this season
    const { status, suspension } = sourceStatus(data, e, nowMs);
    const live = status !== 'inactive' && status !== 'suspended';
    const from = e.validFrom && e.validFrom > today ? dayStartMs(e.validFrom) : nowMs;
    out.push({
      entry: e,
      entryId: e.id,
      status,
      locationKnown: locationUsable(e.siteId >= 0 ? data.sites[e.siteId] : undefined),
      suspension,
      refMs: live ? from : nowMs,
      live,
    });
  }
  return out;
}

/** Days ahead searched for the next broadcast of an entry on specific dates ("1.Sa", "24Dec"). */
const DATES_HORIZON_DAYS = 120;

/**
 * The schedule rows of a station (its matching entries), sorted by local start time.
 * `nowMs` is the actual time; times and weekdays are local to `tz`.
 */
export function stationRows(
  data: ScheduleData,
  m: Pick<StationMatch, 'group' | 'entries'>,
  nowMs: number,
  tz: string,
): ScheduleRow[] {
  const rows = new Map<string, ScheduleRow & { _rank: number }>();
  const seasonEnd = isoDay(Date.parse(data.season.end) - DAY);
  for (const src of sourcesOf(data, m, nowMs)) {
    const e = src.entry;
    const kind = cachedDaySpec(e.days).kind;
    const datesOnly = kind === 'dates' || kind === 'nthWeekday';
    // The weekly pattern, from a week of occurrences; validity limits are applied separately.
    const pattern = { ...e, validFrom: null, validTo: null };
    const occ = datesOnly
      ? occurrencesBetween(e, new Date(src.refMs), DATES_HORIZON_DAYS * 24).slice(0, 3)
      : occurrencesBetween(pattern, new Date(src.refMs), 7 * 24).filter((o) => o.start.getTime() < src.refMs + 7 * DAY);
    // The broadcast in progress or the next one.
    let next: ScheduleRow['next'] = null;
    if (src.live) {
      const from = Math.max(nowMs, e.validFrom ? dayStartMs(e.validFrom) : nowMs);
      const span = datesOnly ? DATES_HORIZON_DAYS * 24 : 8 * 24;
      const o = occurrencesBetween(e, new Date(from), span).find((x) => x.end.getTime() > nowMs);
      if (o) next = { start: o.start.getTime(), end: o.end.getTime() };
    }
    const allDay = e.endMin === e.startMin || (e.endMin - e.startMin + 1440) % 1440 === 0;
    // One row per local time window (two during a week with a clock change).
    const byWindow = new Map<string, { start: string; end: string; startMin: number; weekdays: Set<number>; dates: number[] }>();
    for (const o of occ) {
      const s = hhmm(o.start.getTime(), tz);
      const en = hhmm(o.end.getTime(), tz);
      const k = windowKey(o.start.getTime(), o.end.getTime(), tz, allDay);
      let w = byWindow.get(k);
      if (!w) byWindow.set(k, (w = { start: s.text, end: en.text, startMin: allDay ? -1 : s.min, weekdays: new Set(), dates: [] }));
      w.weekdays.add(localWeekday(o.start.getTime(), tz));
      w.dates.push(o.start.getTime());
    }
    const today = isoDay(nowMs);
    const nextWindow = next ? windowKey(next.start, next.end, tz, allDay) : null;
    for (const [k, w] of byWindow) {
      const key = `${e.khz}|${e.languages.join(',')}|${e.mode}|${w.start}|${w.end}|${src.status}|${src.locationKnown ? 1 : 0}`;
      const rank = STATUS_RANK[src.status] * 2 + (src.locationKnown ? 0 : 1);
      const prev = rows.get(key);
      // The row's next broadcast is the next one in this window (with a clock change ahead, the
      // other window's broadcasts belong to the other row).
      const nextHere = nextWindow === k ? next : null;
      if (prev) {
        for (const d of w.weekdays) prev.weekdays.push(d);
        prev.weekdays = [...new Set(prev.weekdays)].sort((a, b) => a - b);
        if (prev.dates) prev.dates = [...new Set([...prev.dates, ...w.dates])].sort((a, b) => a - b);
        if (nextHere && (!prev.next || nextHere.start < prev.next.start)) {
          prev.next = nextHere;
          prev.entryId = src.entryId;
        }
        prev.validFrom = earliest(prev.validFrom, futureDate(e.validFrom, today));
        prev.validTo = latest(prev.validTo, endAhead(e.validTo, today, seasonEnd));
        continue;
      }
      rows.set(key, {
        _rank: rank,
        key,
        khz: e.khz,
        languages: e.languages,
        mode: e.mode,
        entryId: src.entryId,
        start: w.start,
        end: w.end,
        startMin: w.startMin,
        allDay: allDay && w.weekdays.size === 7 && !datesOnly,
        weekdays: [...w.weekdays].sort((a, b) => a - b),
        dates: datesOnly ? w.dates : null,
        next: nextHere,
        validFrom: futureDate(e.validFrom, today),
        validTo: endAhead(e.validTo, today, seasonEnd),
        status: src.status,
        locationKnown: src.locationKnown,
        suspension: src.suspension,
      });
    }
  }
  // The same broadcast listed again with a less certain status (another source, an old entry):
  // keep only the more certain row when it covers all of the other's days.
  const list = [...rows.values()];
  const kept = list.filter(
    (r) =>
      !list.some(
        (o) =>
          o !== r &&
          o._rank < r._rank &&
          o.khz === r.khz &&
          o.start === r.start &&
          o.end === r.end &&
          o.languages.join(',') === r.languages.join(',') &&
          r.weekdays.every((d) => o.weekdays.includes(d)),
      ),
  );
  return kept
    .map(({ _rank, ...r }) => (void _rank, r))
    .sort((a, b) => a.startMin - b.startMin || a.khz - b.khz || a.end.localeCompare(b.end));
}

function windowKey(start: number, end: number, tz: string, allDay: boolean): string {
  return allDay ? 'allday' : `${hhmm(start, tz).text}-${hhmm(end, tz).text}`;
}

function futureDate(iso: string | null, today: string): string | null {
  return iso && iso > today ? iso : null;
}
/** An end date worth showing: still ahead, and before the end of the season. */
function endAhead(iso: string | null, today: string, seasonEnd: string): string | null {
  return iso && iso >= today && iso < seasonEnd ? iso : null;
}
function earliest(a: string | null, b: string | null): string | null {
  return a && b ? (a < b ? a : b) : null;
}
function latest(a: string | null, b: string | null): string | null {
  return a && b ? (a > b ? a : b) : null;
}

/**
 * Broadcasts of a station starting at the same time in the same language(s), on one or more
 * frequencies: the card shows the one with the best estimate.
 */
export interface UpcomingSlot {
  start: number;
  languages: string[];
  rows: ScheduleRow[];
}

/** The next `limit` broadcast times of the rows (each with its frequencies), those in progress first. */
export function upcomingSlots(rows: ScheduleRow[], limit: number): UpcomingSlot[] {
  const slots = new Map<string, UpcomingSlot>();
  for (const r of rows) {
    if (!r.next) continue;
    const k = `${r.next.start}|${r.languages.join(',')}`;
    const s = slots.get(k);
    if (s) s.rows.push(r);
    else slots.set(k, { start: r.next.start, languages: r.languages, rows: [r] });
  }
  return [...slots.values()].sort((a, b) => a.start - b.start).slice(0, limit);
}

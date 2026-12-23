/**
 * How certain a listing is, kept separate from how well it would be received.
 *
 * The reception estimate answers "if this transmitter is on air, how well would I hear it?".
 * Two other questions come first, and the schedule data can only partly answer them:
 *
 *  - Is it on air? EiBi marks some transmissions as irregular ("irr", "tent", "test"), and notes
 *    the month a transmission was last confirmed by a listener. Listings without a confirmation
 *    for a long time are often stations that have closed, unless the operator's own current
 *    schedule lists them (OPERATOR_SCHEDULES). A cited source may also say that a station is off
 *    the air or unlicensed (src/data/transmitter-facts.ts, `possiblyInactive`). These are all
 *    "Sin confirmar": nobody has shown the listing to be on the air lately. A documented
 *    suspension, where a source reports the transmitter out of service, is a different case: such
 *    entries are not listed at all (src/data/suspensions.ts) and are skipped here.
 *  - Where is the transmitter? Without its location there is no propagation path to compute.
 *
 * Listings that fail either test are hidden by default and shown on request, with a label. They
 * are never given an invented location or a penalty on their reception estimate.
 *
 * Two internal contradictions of the schedule are also recognised (see `listingFlags`):
 *
 *  - Two different stations listed on the same transmitter and frequency at the same time, for at
 *    least an hour, without one being a programme inside the other's longer slot. One carrier can
 *    take only one programme, so at least one listing is wrong. The frequency is in use, so both
 *    stay visible, labelled as unconfirmed ("conflict").
 *  - A station listed around the clock on more frequencies at once, from one site, than any
 *    operator plausibly runs (MAX_ALL_DAY_FREQUENCIES). Those unconfirmed entries look like
 *    registered frequencies rather than broadcasts and are treated as unconfirmed, and so are
 *    the station's other unconfirmed listings at that site (part of the day, or not every day).
 *    Listings a listener has logged, or that an operator schedule gives, are exempt.
 */
import { suspendedEntries } from '../data/suspensions';
import { factsByEntry } from '../data/transmitter-facts';
import type { ScheduleData, ScheduleEntry, TransmitterSite } from '../data/types';
import type { Localized } from '../i18n';
import type { DaySpec } from '../schedule/days';
import { cachedDaySpec } from '../schedule/occurrence';

/**
 * A country-level location is used for propagation only if every listed site of that country
 * lies within this distance of the assumed position. At typical shortwave distances that keeps
 * the path-length error within roughly one hop.
 */
export const MAX_APPROX_RADIUS_KM = 500;

/** A listing whose most recent confirmed log is older than this is "unconfirmed". */
export const UNCONFIRMED_AFTER_MONTHS = 24;

/**
 * Sources that are a transmitter operator's own current schedule (WRMI's, src/data/wrmi-merge.ts).
 * A listing one of them gives is on the air as scheduled, however long ago a listener last logged it.
 */
export const OPERATOR_SCHEDULES: ReadonlySet<string> = new Set(['wrmi']);

function operatorListed(e: ScheduleEntry): boolean {
  return e.sources.some((s) => OPERATOR_SCHEDULES.has(s));
}

/**
 * A station listed around the clock on more than this many frequencies at once, from one site, is
 * implausible: it would need that many transmitters running day and night. (The largest such
 * operator in the data, a former 14-transmitter international site, lists 3.)
 */
export const MAX_ALL_DAY_FREQUENCIES = 3;

/** Two listings of one carrier contradict each other if they overlap for at least this long. */
export const MIN_CONFLICT_OVERLAP_MIN = 60;

export type OnAirStatus = 'scheduled' | 'irregular' | 'unconfirmed' | 'conflict';

/** Statuses hidden unless the user asks for uncertain listings. */
export function hiddenByDefault(onAir: OnAirStatus, locationKnown: boolean): boolean {
  return !locationKnown || onAir === 'irregular' || onAir === 'unconfirmed';
}

/** True if the transmitter location is known well enough to compute a propagation path. */
export function locationUsable(site: TransmitterSite | undefined): boolean {
  if (!site) return false;
  if (site.precision === 'site') return true;
  return site.precision === 'country' && site.radiusKm !== undefined && site.radiusKm <= MAX_APPROX_RADIUS_KM;
}

/** Months between a "YYYY-MM" month and the month of `now` (UTC). */
function monthsSince(yyyyMm: string, now: Date): number {
  const [y, m] = yyyyMm.split('-').map(Number);
  if (!y || !m) return 0;
  return (now.getUTCFullYear() - y) * 12 + (now.getUTCMonth() + 1 - m);
}

export function onAirStatus(e: ScheduleEntry, now: Date, flags?: ListingFlags): OnAirStatus {
  if (cachedDaySpec(e.days).kind === 'irregular') return 'irregular';
  if (e.lastHeard && monthsSince(e.lastHeard, now) > UNCONFIRMED_AFTER_MONTHS && !operatorListed(e)) return 'unconfirmed';
  if (flags?.registrations.has(e.id)) return 'unconfirmed';
  if (flags?.reportedInactive.has(e.id)) return 'unconfirmed';
  if (flags?.conflicts.has(e.id)) return 'conflict';
  return 'scheduled';
}

/** Listings shown by default: a usable location and not irregular or unconfirmed. */
export function isCertain(e: ScheduleEntry, site: TransmitterSite | undefined, now: Date, flags?: ListingFlags): boolean {
  return !hiddenByDefault(onAirStatus(e, now, flags), locationUsable(site));
}

export interface ListingFlags {
  /** Entry id → ids of other stations' entries listed on the same carrier at the same time. */
  conflicts: Map<number, number[]>;
  /** Entries that look like registered frequencies rather than broadcasts. */
  registrations: Set<number>;
  /** Entry id → why a cited source suggests it is not on the air (in each language; transmitter-facts.ts). */
  reportedInactive: Map<number, Localized>;
}

const flagCache = new WeakMap<ScheduleData, ListingFlags>();

/** Contradictions inside the schedule (computed once per data set). */
export function listingFlags(data: ScheduleData): ListingFlags {
  const cached = flagCache.get(data);
  if (cached) return cached;
  const flags: ListingFlags = { conflicts: new Map(), registrations: new Set(), reportedInactive: new Map() };
  for (const [id, fact] of factsByEntry(data)) if (fact.possiblyInactive) flags.reportedInactive.set(id, fact.possiblyInactive);

  // Same carrier: exact site and frequency.
  const byCarrier = new Map<string, ScheduleEntry[]>();
  // Around-the-clock listings of one station at one site, and all its listings there.
  const allDay = new Map<string, ScheduleEntry[]>();
  const atSite = new Map<string, ScheduleEntry[]>();
  const suspended = suspendedEntries(data);
  for (const e of data.entries) {
    // Broadcasts only: utility services legitimately run many frequencies around the clock.
    if (e.siteId < 0 || e.category !== 'broadcast') continue;
    // A transmitter out of service carries nothing, so it contradicts no other listing.
    if (suspended.has(e.id)) continue;
    const spec = cachedDaySpec(e.days);
    if (data.sites[e.siteId]?.precision === 'site' && weekdaysOf(spec)) {
      const k = `${e.siteId}|${e.khz}`;
      (byCarrier.get(k) ?? byCarrier.set(k, []).get(k)!).push(e);
    }
    const k = `${e.stationId}|${e.siteId}`;
    (atSite.get(k) ?? atSite.set(k, []).get(k)!).push(e);
    if (durationMin(e) >= 1440 && spec.kind === 'daily') (allDay.get(k) ?? allDay.set(k, []).get(k)!).push(e);
  }

  for (const list of byCarrier.values()) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        if (a.stationId === b.stationId || !datesOverlap(a, b)) continue;
        const da = weekdaysOf(cachedDaySpec(a.days))!;
        const db = weekdaysOf(cachedDaySpec(b.days))!;
        if (!da.some((d) => db.includes(d))) continue;
        if (within(a, b) || within(b, a)) continue; // a programme inside another's slot (time-brokered)
        if (overlapMin(a, b) < MIN_CONFLICT_OVERLAP_MIN) continue;
        (flags.conflicts.get(a.id) ?? flags.conflicts.set(a.id, []).get(a.id)!).push(b.id);
        (flags.conflicts.get(b.id) ?? flags.conflicts.set(b.id, []).get(b.id)!).push(a.id);
      }
    }
  }

  for (const [k, list] of allDay) {
    const freqs = new Set(list.map((e) => e.khz));
    if (freqs.size <= MAX_ALL_DAY_FREQUENCIES) continue;
    // The station's other listings at that site (part of the day, or not every day) are no more
    // likely to be broadcasts than its around-the-clock ones: same exemptions.
    for (const e of atSite.get(k)!) if (!e.lastHeard && !operatorListed(e)) flags.registrations.add(e.id);
  }

  flagCache.set(data, flags);
  return flags;
}

/** Weekdays (0–6) on which a regular schedule runs, or null for special dates and the like. */
function weekdaysOf(spec: DaySpec): number[] | null {
  if (spec.kind === 'daily') return [0, 1, 2, 3, 4, 5, 6];
  if (spec.kind === 'weekdays') return spec.days;
  return null;
}

function durationMin(e: ScheduleEntry): number {
  const d = (e.endMin - e.startMin + 1440) % 1440;
  return d === 0 ? 1440 : d;
}

/** True if a's daily window lies entirely inside b's. */
function within(a: ScheduleEntry, b: ScheduleEntry): boolean {
  const offset = (a.startMin - b.startMin + 1440) % 1440;
  return offset + durationMin(a) <= durationMin(b);
}

function overlapMin(a: ScheduleEntry, b: ScheduleEntry): number {
  let n = 0;
  for (let t = 0; t < 1440; t += 5) {
    if ((t - a.startMin + 1440) % 1440 < durationMin(a) && (t - b.startMin + 1440) % 1440 < durationMin(b)) n += 5;
  }
  return n;
}

function datesOverlap(a: ScheduleEntry, b: ScheduleEntry): boolean {
  const from = [a.validFrom, b.validFrom].filter(Boolean).sort().pop();
  const to = [a.validTo, b.validTo].filter(Boolean).sort()[0];
  return !from || !to || from <= to;
}

/**
 * Applies WRMI's own schedule (wrmi-extract.ts) to the EiBi entries of WRMI's transmitting site.
 *
 * Precedence. WRMI runs the transmitters, so for its site its schedule decides when a transmitter
 * is on the air (the grid, dated with the season) and, for the broadcasts its tables give, on
 * which days, at what times and in which language: EiBi is a listing compiled from many sources,
 * and HFCC registrations describe what may be transmitted, not what is. Authority is weighed
 * against age: several of WRMI's tables are dated years before the grid, so a table does not
 * change an EiBi entry that a listener logged after the table's date (the relay is then not used,
 * and EiBi's entry is kept as it is). EiBi is also kept for everything WRMI's schedule does not
 * settle: other programmes, the language of WRMI's own listing, irregular and dated broadcasts.
 * HFCC gives the transmitter parameters of the entries EiBi lists (matched afterwards, by
 * frequency and time, to the entries as merged here); entries only WRMI lists get none.
 *
 * Steps, on the entries of the site (any EiBi site within WRMI_SITE_KM of WRMI's coordinates):
 *  1. On-air hours. A weekly entry on a frequency of WRMI's grid loses the hours in which the grid
 *     shows that transmitter off the air (an entry entirely off the air is removed). Entries for
 *     particular dates are left alone: special broadcasts need not follow the grid.
 *  2. Relays. For each relay:
 *     - An entry of the same broadcaster with the same times and a compatible language is the
 *       same broadcast: WRMI's days (and validity) replace EiBi's, and EiBi's language is kept
 *       (it may be more specific: EiBi's "Mandarin" for WRMI's "Chinese"). EiBi's only entry of
 *       the broadcaster at those times, in another language, is the same broadcast too, when WRMI
 *       gives one language for it: WRMI's language replaces EiBi's.
 *     - Not when EiBi's entry was logged after the date of WRMI's table (lastHeard later than the
 *       table's month, or any log when the table has no date), and the relay would change its
 *       days or language, or cut it or another logged entry: the relay is then superseded and
 *       the entries are kept as EiBi lists them. EiBi's "irregular" names no days, so WRMI's
 *       days refine it rather than contradict it.
 *     - Otherwise a new entry is added, in WRMI's language; when WRMI's labels do not give the
 *       language, the language of EiBi's entry for that broadcaster in that slot is used, and
 *       without one the relay is not used.
 *     - Other entries overlapping the relay give way to it: an entry of the same broadcaster on
 *       every day (WRMI's table gives the slot for the whole week), any other entry on the
 *       relay's days. An entry spanning a longer slot that contains the relay's is kept as it is
 *       (as EiBi lists WRMI's own schedule: a long entry with the programmes inside it).
 *  3. Confirmation. An entry gets WRMI as a source when WRMI's schedule shows it: for WRMI's own
 *     listing, the transmitter on the air at all its hours; for a broadcaster the grid names, the
 *     grid naming it in every hour of the entry (in a compatible language, or none). Its language
 *     is then still EiBi's.
 *  4. Beam (addWrmiAzimuths, after the HFCC parameters): an entry of the site without transmitter
 *     parameters gets the azimuth of its transmitter's beam from WRMI's grid, or, where the grid
 *     gives the beam no azimuth, the one WRMI gave by email for that season (wrmi-facility.ts).
 *
 * US clock changes. WRMI's grid and its Eastern Time tables hold for one US time period (a B
 * season's grid: Eastern Standard Time, until the day before daylight saving time starts in
 * March, two weeks before the season ends). Given the date of the update (`asOf`), relays whose
 * validity has ended are not applied, and once the grid's period has ended its on-air hours no
 * longer cut EiBi's entries: programmes scheduled in Eastern Time are then an hour earlier in UTC,
 * so the grid could remove broadcasts that are on the air. Both are reported in the warnings, and
 * from 14 days before the period ends, so are the relays that will end with it.
 *
 * Kept free of Node APIs so it can be unit-tested.
 */
import { distanceKm } from '../geo/geodesy';
import { parseDays } from '../schedule/days';
import type { LanguageInfo, ScheduleData, ScheduleEntry } from './types';
import { BROADCASTERS, WRMI_STATION, formatWeekdays, type WrmiCarrier, type WrmiExtract, type WrmiRelay } from './wrmi-extract';
import { WRMI_SITE, WRMI_SITE_KM, emailBeamAzimuth } from './wrmi-facility';

export const WRMI_SOURCE_ID = 'wrmi';

/** Languages WRMI may name in general terms, with the more specific EiBi codes they include. */
const GENERAL_LANGUAGES: Record<string, string[]> = { C: ['M', 'CA'] };

export interface WrmiMergeStats {
  /** Relays EiBi does not list for that broadcaster at that time: new entries. */
  added: number;
  /** Relays EiBi lists for that broadcaster with other days, times or language, now WRMI's. */
  corrected: number;
  /** EiBi entries WRMI's schedule confirms as they are. */
  confirmed: number;
  /** EiBi entries shortened or split (off-air hours, or a relay in part of their slot). */
  trimmed: number;
  /** EiBi entries removed (entirely off the air, or entirely replaced by relays). */
  removed: number;
  /** Relays not used: no language from WRMI or EiBi, or a validity that does not cover EiBi's. */
  unused: number;
  /** Relays not used because they contradict EiBi entries logged after their table's date. */
  superseded: number;
  /** Relays not used because their validity (an Eastern Time period) had ended by the update. */
  expired: number;
}

/** Days before the end of the grid's US time period from which the relays it ends are reported. */
export const EASTERN_TIME_NOTICE_DAYS = 14;

/** The last day of the grid's US time period; from the Eastern Time relays for older extracts. */
function easternTimeUntil(extract: WrmiExtract): string | null {
  if (extract.easternTimeUntil !== undefined) return extract.easternTimeUntil;
  const ends = extract.relays.filter((r) => r.basis === 'ET' && r.validTo).map((r) => r.validTo!);
  return ends.length ? ends.sort()[ends.length - 1] : null;
}

const describeRelay = (r: WrmiRelay) =>
  `${r.khz} kHz ${String(Math.floor(r.startMin / 60)).padStart(2, '0')}${String(r.startMin % 60).padStart(2, '0')} ${r.days || 'daily'} ${r.station}`;

export interface WrmiMergeResult {
  stats: WrmiMergeStats;
  /** Id of WRMI's site in data.sites, or -1 when the schedule has none. */
  siteId: number;
  warnings: string[];
}

const ALL_DAYS = [1, 2, 3, 4, 5, 6, 7];
const WEEK = 7 * 1440;

/** Days on which a weekly entry may run (irregular ones: any), or null for dated or unknown schedules. */
function weekdays(days: string): number[] | null {
  const spec = parseDays(days);
  if (spec.kind === 'daily' || spec.kind === 'irregular') return ALL_DAYS;
  if (spec.kind === 'weekdays') return spec.days;
  return null;
}

function duration(e: { startMin: number; endMin: number }): number {
  const d = (e.endMin - e.startMin + 1440) % 1440;
  return d === 0 ? 1440 : d;
}

/** True if a's daily window lies inside b's and is shorter. */
function strictlyWithin(a: { startMin: number; endMin: number }, b: { startMin: number; endMin: number }): boolean {
  const offset = (a.startMin - b.startMin + 1440) % 1440;
  return offset + duration(a) <= duration(b) && duration(a) < duration(b);
}

function sameWindow(a: { startMin: number; endMin: number }, b: { startMin: number; endMin: number }): boolean {
  return a.startMin === b.startMin && duration(a) === duration(b);
}

/** Minutes of the week (from Monday 00:00 UTC) covered by a daily window on some days. */
function weekMask(window: { startMin: number; endMin: number }, days: number[]): Uint8Array {
  const mask = new Uint8Array(WEEK);
  const d = duration(window);
  for (const day of days) {
    const base = (day - 1) * 1440 + window.startMin;
    for (let m = 0; m < d; m++) mask[(base + m) % WEEK] = 1;
  }
  return mask;
}

function overlaps(e: ScheduleEntry, mask: Uint8Array): boolean {
  const own = weekdays(e.days);
  if (!own) return false;
  const d = duration(e);
  for (const day of own) {
    const base = (day - 1) * 1440 + e.startMin;
    for (let m = 0; m < d; m++) if (mask[(base + m) % WEEK]) return true;
  }
  return false;
}

/**
 * The entry without the minutes in `removed`: itself if none of its minutes are, otherwise the
 * pieces that remain, each with the days on which it remains (irregular entries stay irregular).
 */
function subtract(e: ScheduleEntry, removed: Uint8Array): ScheduleEntry[] {
  const own = weekdays(e.days);
  if (!own) return [e];
  const d = duration(e);
  const pieces = new Map<string, { start: number; length: number; days: number[] }>();
  let touched = false;
  for (const day of own) {
    const base = (day - 1) * 1440 + e.startMin;
    let run = -1;
    for (let m = 0; m <= d; m++) {
      const keep = m < d && !removed[(base + m) % WEEK];
      if (m < d && !keep) touched = true;
      if (keep && run < 0) run = m;
      if (!keep && run >= 0) {
        const key = `${run}|${m - run}`;
        const p = pieces.get(key) ?? pieces.set(key, { start: run, length: m - run, days: [] }).get(key)!;
        p.days.push(day);
        run = -1;
      }
    }
  }
  if (!touched) return [e];
  const irregular = parseDays(e.days).kind === 'irregular';
  return [...pieces.values()].map((p) => {
    const startMin = (e.startMin + p.start) % 1440;
    return {
      ...e,
      startMin,
      endMin: (startMin + p.length) % 1440,
      days: irregular || p.days.length === own.length ? e.days : formatWeekdays(p.days),
      sources: [...e.sources],
    };
  });
}

/** Same weekdays; an irregular entry is never the same as a regular schedule. */
function sameDays(a: string, b: string): boolean {
  const irregular = (d: string) => parseDays(d).kind === 'irregular';
  if (irregular(a) || irregular(b)) return irregular(a) && irregular(b);
  return weekdays(a)?.join() === weekdays(b)?.join();
}

function compatible(wrmi: string[], eibi: string[]): boolean {
  if (wrmi.length !== 1 || eibi.length !== 1) return wrmi.length === eibi.length && wrmi.every((l) => eibi.includes(l));
  return wrmi[0] === eibi[0] || (GENERAL_LANGUAGES[wrmi[0]] ?? []).includes(eibi[0]);
}

/** Whether a relay's validity covers an entry's (so the relay can change it). */
function validityCovers(r: WrmiRelay, e: ScheduleEntry): boolean {
  return (!r.validFrom || (!!e.validFrom && e.validFrom >= r.validFrom)) && (!r.validTo || (!!e.validTo && e.validTo <= r.validTo));
}

/** The UTC hours of the day an entry's window touches. */
function hoursOf(e: { startMin: number; endMin: number }): number[] {
  const out: number[] = [];
  const d = duration(e);
  for (let t = Math.floor(e.startMin / 60) * 60; t < e.startMin + d; t += 60) out.push((t / 60) % 24);
  return out;
}

function addSource(e: ScheduleEntry): boolean {
  if (e.sources.includes(WRMI_SOURCE_ID)) return false;
  e.sources = [...e.sources, WRMI_SOURCE_ID];
  return true;
}

/** WRMI's site in the schedule: the closest site with exact coordinates within WRMI_SITE_KM. */
export function findWrmiSite(data: ScheduleData): number {
  let best = -1, bestKm = WRMI_SITE_KM;
  for (const s of data.sites) {
    if (s.precision !== 'site') continue;
    const km = distanceKm(s, WRMI_SITE);
    if (km <= bestKm) {
      best = s.id;
      bestKm = km;
    }
  }
  return best;
}

/**
 * Merge WRMI's schedule into `data` (in place; entry ids are renumbered). `languages` is EiBi's
 * table of language codes, for codes the merged entries use that EiBi's entries do not. `asOf`
 * (ISO) is the time of the update; without it, validity periods are not checked against it.
 */
export function mergeWrmi(
  data: ScheduleData,
  extract: WrmiExtract,
  languages: Record<string, LanguageInfo> = {},
  asOf?: string,
): WrmiMergeResult {
  const stats: WrmiMergeStats = { added: 0, corrected: 0, confirmed: 0, trimmed: 0, removed: 0, unused: 0, superseded: 0, expired: 0 };
  const warnings: string[] = [];
  const siteId = findWrmiSite(data);
  if (siteId < 0) {
    warnings.push('no site in the schedule at WRMI\'s coordinates; WRMI\'s schedule not used');
    return { stats, siteId, warnings };
  }
  const carriers = new Map<number, WrmiCarrier>(extract.carriers.map((c) => [c.khz, c]));
  const stationName = (e: ScheduleEntry) => data.stations[e.stationId]?.name;
  const atSite = (khz?: number) => data.entries.filter((e) => e.siteId === siteId && (khz === undefined || e.khz === khz));
  // Each piece of a cut entry remembers the EiBi entry it comes from.
  const origin = new Map<ScheduleEntry, ScheduleEntry>();
  const cutOrigins = new Set<ScheduleEntry>();

  /** Replace an entry by the pieces left after removing some minutes. */
  const cut = (e: ScheduleEntry, mask: Uint8Array): void => {
    const pieces = subtract(e, mask);
    if (pieces.length === 1 && pieces[0] === e) return;
    const o = origin.get(e) ?? e;
    cutOrigins.add(o);
    for (const p of pieces) origin.set(p, o);
    data.entries.splice(data.entries.indexOf(e), 1, ...pieces);
  };

  // The grid's US time period, against the date of the update.
  const today = asOf?.slice(0, 10);
  const until = easternTimeUntil(extract);
  const pastPeriod = !!today && !!until && today > until;
  if (today && until) {
    const ending = extract.relays.filter((r) => r.validTo === until);
    const list = ending.map(describeRelay).join('; ');
    const days = (Date.parse(until) - Date.parse(today)) / 86400_000;
    if (pastPeriod)
      warnings.push(
        `the US time period of WRMI's ${extract.season} grid ended on ${until} (clocks changed): its on-air hours are no longer applied, ` +
          `and ${ending.length} relays from Eastern Time tables have ended${ending.length ? ` (${list})` : ''}; WRMI's schedule for the new period is needed`,
      );
    else if (days <= EASTERN_TIME_NOTICE_DAYS && ending.length)
      warnings.push(
        `${ending.length} relays from Eastern Time tables end on ${until}, when US clocks change, and the grid's on-air hours stop being applied then (${list}); ` +
          `WRMI's schedule for the new period is needed to keep them`,
      );
  }

  // 1. On-air hours (not once the grid's time period has ended).
  for (const e of pastPeriod ? [] : atSite()) {
    const c = carriers.get(e.khz);
    if (!c || !weekdays(e.days)) continue;
    const off = new Uint8Array(WEEK);
    for (let h = 0; h < 24; h++) {
      if (c.onAirHours.includes(h)) continue;
      for (let day = 0; day < 7; day++) off.fill(1, day * 1440 + h * 60, day * 1440 + h * 60 + 60);
    }
    cut(e, off);
  }

  // 2. Relays.
  const stationId = (r: WrmiRelay): number => {
    const s = data.stations.find((x) => x.name === r.station && x.country === r.country) ?? data.stations.find((x) => x.name === r.station);
    if (s) return s.id;
    warnings.push(`EiBi has no station "${r.station}"; added`);
    data.stations.push({ id: data.stations.length, name: r.station, country: r.country });
    return data.stations.length - 1;
  };
  const fromRelays = new Set<ScheduleEntry>();
  /** EiBi entries kept against a WRMI table: not confirmed by WRMI either. */
  const keptAgainst = new Set<ScheduleEntry>();
  /** How many relays WRMI gives for a broadcaster's slot on a frequency (in different languages or days). */
  const slotKey = (x: { khz: number; startMin: number; endMin: number }, station: string) => `${x.khz}|${x.startMin}|${x.endMin}|${station}`;
  const relaysInSlot = new Map<string, number>();
  for (const r of extract.relays) relaysInSlot.set(slotKey(r, r.station), (relaysInSlot.get(slotKey(r, r.station)) ?? 0) + 1);
  for (const r of extract.relays) {
    const days = weekdays(r.days);
    const carrier = carriers.get(r.khz);
    if (!days || !carrier) continue;
    if (today && r.validTo && r.validTo < today) {
      stats.expired++;
      continue;
    }
    const mask = weekMask(r, days);
    const slotMask = weekMask(r, ALL_DAYS);
    const nearby = atSite(r.khz).filter((e) => !fromRelays.has(e) && overlaps(e, slotMask));
    const same = nearby.filter((e) => stationName(e) === r.station);
    let langs = r.languages;
    if (!langs.length) {
      const options = new Set(same.filter((e) => !strictlyWithin(r, e)).map((e) => e.languages.join(',')));
      if (options.size !== 1) {
        stats.unused++;
        continue;
      }
      langs = [...options][0].split(',');
    }
    let match = same.find((e) => sameWindow(e, r) && compatible(langs, e.languages));
    // EiBi's only listing of the broadcaster in that slot, in another language than the one WRMI
    // gives for the whole slot: the same broadcast, with WRMI's language.
    let relabel = false;
    if (!match && r.languages.length && relaysInSlot.get(slotKey(r, r.station)) === 1) {
      const window = same.filter((e) => sameWindow(e, r) && weekdays(e.days));
      if (window.length === 1) [match, relabel] = [window[0], true];
    }
    // The same broadcast, on the same days: confirmed, whatever the validity.
    if (match && !relabel && sameDays(match.days, r.days)) {
      if (addSource(match)) stats.confirmed++;
      fromRelays.add(match);
      continue;
    }
    const ownSchedule = r.station !== WRMI_STATION.station;
    const giving = nearby.filter((e) => {
      if (e === match) return false;
      const sameBroadcaster = ownSchedule && stationName(e) === r.station;
      if (!sameBroadcaster && strictlyWithin(r, e)) return false; // a longer listing containing the relay
      return overlaps(e, sameBroadcaster ? slotMask : mask);
    });
    if ([match, ...giving].some((e) => e && !validityCovers(r, e))) {
      warnings.push(`${r.khz} kHz ${r.station}: WRMI's times are valid ${r.validFrom ?? ''}–${r.validTo ?? ''} only; EiBi's listing kept`);
      stats.unused++;
      continue;
    }
    // A table older than a listener's log of an entry it would change does not change it.
    const tableMonth = r.tableEffective?.slice(0, 7) ?? '';
    const loggedSince = (e: ScheduleEntry) => !!e.lastHeard && e.lastHeard > tableMonth;
    const changesMatch = !!match && (relabel || (!sameDays(match.days, r.days) && parseDays(match.days).kind !== 'irregular'));
    const contradicted = [...(match && changesMatch ? [match] : []), ...giving].filter(loggedSince);
    if (contradicted.length) {
      const e = contradicted[0];
      warnings.push(
        `${r.khz} kHz ${r.station} ${r.days || 'daily'}: WRMI's System ${r.system} table (${r.tableEffective ?? 'undated'}) ` +
          `contradicts EiBi's ${data.stations[e.stationId]?.name ?? '?'} ${e.days || 'daily'}, logged ${e.lastHeard}; EiBi's listing kept`,
      );
      [match, ...giving].forEach((x) => x && keptAgainst.add(x));
      stats.superseded++;
      continue;
    }
    for (const e of giving) {
      const sameBroadcaster = ownSchedule && stationName(e) === r.station;
      cut(e, sameBroadcaster ? slotMask : mask);
    }
    if (match) {
      match.days = r.days;
      match.validFrom = r.validFrom;
      match.validTo = r.validTo;
      if (relabel) {
        match.languages = [...r.languages];
        for (const l of r.languages) if (!data.languages[l] && languages[l]) data.languages[l] = languages[l];
      }
      addSource(match);
      fromRelays.add(match);
      stats.corrected++;
      continue;
    }
    for (const l of langs) {
      if (!data.languages[l] && languages[l]) data.languages[l] = languages[l];
      if (!data.languages[l]) warnings.push(`language code ${l} is not in EiBi's table`);
    }
    const entry: ScheduleEntry = {
      id: -1,
      khz: r.khz,
      startMin: r.startMin,
      endMin: r.endMin,
      days: r.days,
      stationId: stationId(r),
      languages: langs,
      target: carrier.target,
      siteId,
      category: 'broadcast',
      mode: 'AM',
      validFrom: r.validFrom,
      validTo: r.validTo,
      lastHeard: null,
      sources: [WRMI_SOURCE_ID],
    };
    data.entries.push(entry);
    fromRelays.add(entry);
    // Replacing EiBi's listing of the same broadcaster in that slot corrects it; otherwise it is new.
    if (same.some((e) => giving.includes(e))) stats.corrected++;
    else stats.added++;
  }

  // 3. Confirmation by the grid.
  const named = new Set(BROADCASTERS.map((b) => b.station));
  for (const e of atSite()) {
    if (e.sources.includes(WRMI_SOURCE_ID) || keptAgainst.has(e) || !weekdays(e.days)) continue;
    const c = carriers.get(e.khz);
    const name = stationName(e);
    if (!c || !name) continue;
    const hours = hoursOf(e);
    if (!hours.every((h) => c.onAirHours.includes(h))) continue;
    const shown =
      name === WRMI_STATION.station ||
      (named.has(name) &&
        hours.every((h) =>
          extract.mentions.some(
            (m) => m.khz === e.khz && m.hour === h && m.station === name && (!m.languages.length || compatible(m.languages, e.languages)),
          ),
        ));
    if (shown && addSource(e)) stats.confirmed++;
  }

  const surviving = new Set(data.entries.map((e) => origin.get(e) ?? e));
  stats.trimmed = [...cutOrigins].filter((o) => surviving.has(o)).length;
  stats.removed = [...cutOrigins].filter((o) => !surviving.has(o)).length;
  data.entries.forEach((e, i) => (e.id = i));
  return { stats, siteId, warnings };
}

/**
 * Give entries of WRMI's site that have no transmitter parameters the azimuth of their
 * transmitter's beam (technicalSource "wrmi"): the grid's, or, for a beam the grid gives without
 * one, the azimuth WRMI gave by email for the extract's season. Entries with HFCC parameters keep
 * them; a different azimuth is reported. Returns the number of entries given an azimuth.
 */
export function addWrmiAzimuths(data: ScheduleData, extract: WrmiExtract, warnings: string[] = []): number {
  const siteId = findWrmiSite(data);
  if (siteId < 0) return 0;
  const carriers = new Map<number, WrmiCarrier>(extract.carriers.map((c) => [c.khz, c]));
  let n = 0;
  const disagree = new Set<number>();
  for (const e of data.entries) {
    if (e.siteId !== siteId) continue;
    const carrier = carriers.get(e.khz);
    const az = carrier ? (carrier.azimuthDeg ?? emailBeamAzimuth(extract.season, carrier.khz)) : undefined;
    if (az === undefined) continue;
    if (e.azimuthDeg !== undefined) {
      if (e.azimuthDeg !== az) disagree.add(e.khz);
      continue;
    }
    if (e.technicalSource !== undefined || e.powerKw !== undefined || e.antennaCode !== undefined) continue;
    e.azimuthDeg = az;
    e.technicalSource = WRMI_SOURCE_ID;
    addSource(e);
    n++;
  }
  for (const khz of disagree) {
    const az = carriers.get(khz)!.azimuthDeg ?? emailBeamAzimuth(extract.season, khz);
    warnings.push(`${khz} kHz: the schedule's azimuth differs from WRMI's beam (${az}°); kept`);
  }
  return n;
}

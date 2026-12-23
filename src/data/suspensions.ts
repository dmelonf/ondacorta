/**
 * Documented suspensions: shortwave transmitters that the operator, or a source quoting it,
 * reports out of service, with no reception reported since.
 *
 * This says more than "Sin confirmar" (src/ranking/certainty.ts), which means only that nobody
 * has logged a listing lately, or that a source gives a reason to doubt it. A suspended
 * transmission is known to be off the air. While the suspension lasts:
 *
 *  - the app generates no broadcasts for it, now or later, and no reception estimate: it never
 *    reaches the list of stations on the air, the forecast, the language switches or the
 *    contradiction checks (`isSuspended`);
 *  - the search of all stations lists it as "Fuera de servicio" with `reason`, its last known
 *    frequency, mode, language, site and schedule.
 *
 * A suspension applies in one of two ways:
 *
 *  - SUSPENSIONS: the station is still in EiBi (Radio Northern Star). Its EiBi entries are
 *    suspended, and their schedule is the last one known.
 *  - SUSPENDED_STATIONS: the station is in no current schedule (LRA36). The record carries its
 *    last known schedule, with that schedule's own dates. It is not added to the schedule
 *    data, so no broadcast can be generated from it.
 *
 * A suspension ends on its own when a source logs the station after `lastHeard`: EiBi's
 * last-heard month for an entry later than ours makes that entry an ordinary listing again. If
 * EiBi lists a SUSPENDED_STATIONS station again, its new entries are suspended until such a log,
 * and the record yields to them (`suspendedStations`). The daily update warns in each case, and
 * when the HFCC registers a watched frequency or the sources are due for a check
 * (src/data/suspension-check.ts). The evidence for each suspension is in suspension-evidence.ts,
 * kept out of the app bundle; docs/DATA.md lists the suspensions.
 */
import type { Localized } from '../i18n';
import type { ReceptionMode, ScheduleData, ScheduleEntry } from './types';

export interface Suspension {
  /** Also the id of its evidence in suspension-evidence.ts. */
  id: string;
  /** Station name as EiBi writes it (any later spelling should match too). */
  station: RegExp;
  /** EiBi transmitter site (ITU country and site code). */
  site: { country: string; code: string };
  /** Frequencies (kHz, matched within 1 kHz). */
  khz: readonly number[];
  /** Month the transmitter went off the air (YYYY-MM). */
  since: string;
  /** Last month a source reports the station heard (YYYY-MM). A later log ends the suspension. */
  lastHeard: string;
  /** Why the transmitter is out of service, as the app shows it in each language. */
  reason: Localized;
  /** When the sources were last checked (ISO date). */
  checked: string;
  /**
   * Whether an HFCC registration of one of the frequencies would be news (the update warns).
   * False when the frequency stays registered through the outage.
   */
  watchHfcc: boolean;
}

/** One slot of a schedule, in EiBi's notation: days "Mo-Fr", "Tu", "" = daily; times "HHMM" UTC. */
export interface ScheduleSlot {
  days: string;
  startUtc: string;
  endUtc: string;
  /** EiBi target-area code, when the source gives one. */
  target?: string;
}

/** A suspended station that no current schedule lists, with what was last known about it. */
export interface SuspendedStation extends Suspension {
  /** Name as EiBi wrote it; the app shows it as stationDisplayName does (src/i18n/names.ts). */
  name: string;
  /** Broadcaster's country (ITU code, EiBi convention). */
  country: string;
  /** Transmitter site with its coordinates (EiBi README). */
  site: Suspension['site'] & { name: string; lat: number; lon: number };
  mode: ReceptionMode;
  /** EiBi language codes. */
  languages: string[];
  /** The last schedule the station kept, and the dates it applied (ISO, inclusive). */
  lastSchedule: {
    period: { from: string; to: string };
    slots: readonly ScheduleSlot[];
    /** Where the schedule comes from (shown with it). */
    source: Localized;
  };
}

/** Suspensions of stations that EiBi still lists. */
export const SUSPENSIONS: readonly Suspension[] = [
  {
    id: 'northern-star-5895',
    station: /^Radio Northern Star/,
    site: { country: 'NOR', code: 'be' },
    khz: [5895],
    since: '2026-01',
    lastHeard: '2025-12',
    reason: {
      es:
        'La emisora informó que su transmisor de onda corta se dañó en enero de 2026. En octubre dijo que había ' +
        'conseguido uno de reemplazo y que 5895 kHz volvería «pronto», pero no encontramos informes de su regreso.',
      en:
        'The station reported that its shortwave transmitter was damaged in January 2026. In October it said it had ' +
        'found a replacement and that 5895 kHz would be back “soon”, but we have found no reports of its return.',
    },
    checked: '2026-12-22',
    // The HFCC registers 5895 kHz for Norway every season, through the outage too.
    watchHfcc: false,
  },
];

/** Suspended stations that no current schedule lists. */
export const SUSPENDED_STATIONS: readonly SuspendedStation[] = [
  {
    id: 'lra36-15476',
    name: 'LRA36 RN Arcangel',
    station: /LRA ?36|Arc[aá]ngel San Gabriel/i,
    country: 'ATA',
    site: { country: 'ATA', code: 'e', name: 'Base Esperanza', lat: -63.4, lon: -57 },
    khz: [15476],
    mode: 'USB',
    languages: ['S'],
    since: '2024-07',
    lastHeard: '2024-06',
    reason: {
      es:
        'Radio Nacional informó en julio de 2024 que el transmisor de onda corta de la Base Esperanza estaba fuera de ' +
        'servicio y, en mayo de 2025, que había tenido una falla que no se podía reparar en la Antártida y que lo ' +
        'estaban reparando en General Pacheco (Buenos Aires). No encontramos informes de su regreso.',
      en:
        'Radio Nacional reported in July 2024 that the shortwave transmitter at Base Esperanza was out of service and, ' +
        'in May 2025, that it had suffered a fault that could not be repaired in Antarctica and that it was being ' +
        'repaired in General Pacheco (Buenos Aires). We have found no reports of its return.',
    },
    checked: '2026-12-22',
    watchHfcc: true,
    lastSchedule: {
      period: { from: '2024-05-01', to: '2024-07-17' },
      slots: [
        { days: 'Tu', startUtc: '1300', endUtc: '1500', target: 'LAm' },
        { days: 'Th', startUtc: '1800', endUtc: '2000', target: 'Eu' },
        { days: 'Fr', startUtc: '1200', endUtc: '1500', target: 'LAm' },
        { days: 'Sa', startUtc: '1800', endUtc: '2100', target: 'Eu' },
      ],
      source: { es: 'EiBi, temporada A24, y Radio Nacional (mayo de 2024)', en: 'EiBi, season A24, and Radio Nacional (May 2024)' },
    },
  },
];

/** True if the suspension describes this entry, whatever its last-heard month. */
export function suspensionMatches(data: ScheduleData, e: ScheduleEntry, s: Suspension): boolean {
  const site = e.siteId >= 0 ? data.sites[e.siteId] : undefined;
  if (!s.khz.some((k) => Math.abs(k - e.khz) < 1)) return false;
  const name = data.stations[e.stationId]?.name ?? '';
  const atSite = site?.country === s.site.country && site.code === s.site.code;
  return s.station.test(name) && (atSite || !site || site.precision !== 'site');
}

/** True if a source logged the entry after the suspension's last report: the suspension no longer holds. */
export function heardSince(e: ScheduleEntry, s: Suspension): boolean {
  return !!e.lastHeard && e.lastHeard > s.lastHeard;
}

const ALL: readonly Suspension[] = [...SUSPENSIONS, ...SUSPENDED_STATIONS];
const indexes = new WeakMap<ScheduleData, Map<number, Suspension>>();

/** Entry id → the suspension in force for it, computed once per data set. */
export function suspendedEntries(data: ScheduleData): Map<number, Suspension> {
  let ix = indexes.get(data);
  if (!ix) {
    ix = new Map();
    for (const e of data.entries) {
      const s = ALL.find((x) => suspensionMatches(data, e, x));
      if (s && !heardSince(e, s)) ix.set(e.id, s);
    }
    indexes.set(data, ix);
  }
  return ix;
}

/** The suspension in force for an entry, if any. */
export function suspensionFor(data: ScheduleData, e: ScheduleEntry): Suspension | undefined {
  return suspendedEntries(data).get(e.id);
}

/** True if the entry's transmitter is out of service: generate no broadcasts or estimates for it. */
export function isSuspended(data: ScheduleData, e: ScheduleEntry): boolean {
  return suspendedEntries(data).has(e.id);
}

/**
 * The SUSPENDED_STATIONS to list: those the schedule does not list again. When EiBi lists one
 * again, its own entries take the record's place (suspended until a log says otherwise).
 */
export function suspendedStations(data: ScheduleData): SuspendedStation[] {
  return SUSPENDED_STATIONS.filter((s) => !data.entries.some((e) => suspensionMatches(data, e, s)));
}

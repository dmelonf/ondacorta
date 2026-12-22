/**
 * Checks, in the daily update, for signs that a suspended transmitter (suspensions.ts) is back
 * on the air, or that a suspension needs attention. Each finding is a warning in the update log;
 * meta.json reports the state of every suspension (`schedule.suspensions`).
 *
 *  - EiBi logs a suspended entry after the suspension's last report: the entry is listed as on
 *    the air again (the suspension lapses on its own), and the warning asks for the suspension
 *    to be ended.
 *  - EiBi lists a station of SUSPENDED_STATIONS again, or lists another station on its frequency
 *    at its site: a return may have been announced. The new entries stay suspended until EiBi
 *    logs them.
 *  - The HFCC registers a watched frequency (`watchHfcc`).
 *  - No EiBi entry matches a suspension of SUSPENSIONS: EiBi dropped the station, which would
 *    then no longer be findable.
 *  - The sources have not been checked for RECHECK_AFTER_DAYS.
 *
 * Only the update scripts and the tests use this module.
 */
import type { HfccRecord } from './sources/hfcc';
import { SUSPENDED_STATIONS, SUSPENSIONS, heardSince, suspensionMatches, type Suspension } from './suspensions';
import type { ScheduleData, ScheduleEntry } from './types';

/** Check the sources of a suspension again after this many days. */
export const RECHECK_AFTER_DAYS = 120;

export interface SuspensionReport {
  id: string;
  khz: number[];
  since: string;
  lastHeard: string;
  checked: string;
  /** Entries suspended in this build. */
  suspended: number;
  /** Entries a source logged after the suspension's last report, listed as on the air again. */
  heardSince: number;
  /** For a station in no schedule: true while the app lists it from its record (EiBi does not list it). */
  listedFromRecord?: boolean;
}

const hhmm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}${String(min % 60).padStart(2, '0')}`;

function describe(data: ScheduleData, e: ScheduleEntry): string {
  const name = data.stations[e.stationId]?.name ?? '?';
  const days = e.days ? ` ${e.days}` : '';
  return `${name} ${e.khz} kHz ${hhmm(e.startMin)}-${hhmm(e.endMin)}${days}${e.lastHeard ? ` [heard ${e.lastHeard}]` : ''}`;
}

function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(`${toIso.slice(0, 10)}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86400_000);
}

export function checkSuspensions(
  data: ScheduleData,
  opts: { today: string; hfccRecords?: readonly HfccRecord[] },
  suspensions: readonly Suspension[] = SUSPENSIONS,
  stations: readonly Suspension[] = SUSPENDED_STATIONS,
): { report: SuspensionReport[]; warnings: string[] } {
  const warnings: string[] = [];
  const report: SuspensionReport[] = [];
  const recordIds = new Set(stations.map((s) => s.id));
  for (const s of [...suspensions, ...stations]) {
    const fromRecord = recordIds.has(s.id);
    const matched = data.entries.filter((e) => suspensionMatches(data, e, s));
    const heard = matched.filter((e) => heardSince(e, s));
    const where = `${s.khz.join('/')} kHz`;

    if (heard.length) {
      const latest = heard.map((e) => e.lastHeard!).sort().pop();
      warnings.push(
        `suspension ${s.id}: EiBi logged ${where} in ${latest}, after the last report the suspension rests on ` +
          `(${s.lastHeard}), so ${heard.length} entr${heard.length === 1 ? 'y is' : 'ies are'} listed as on the air again ` +
          `(${heard.map((e) => describe(data, e)).join('; ')}). Check the sources and end the suspension in ` +
          'src/data/suspensions.ts.',
      );
    }
    if (!fromRecord && matched.length === 0) {
      warnings.push(
        `suspension ${s.id}: no EiBi entry matches, so the station is no longer findable. If it is still out of ` +
          'service, move it to SUSPENDED_STATIONS with its last schedule; otherwise remove it (src/data/suspensions.ts).',
      );
    }
    if (fromRecord && matched.length > heard.length) {
      const pending = matched.filter((e) => !heardSince(e, s));
      warnings.push(
        `suspension ${s.id}: EiBi lists the station again (${pending.map((e) => describe(data, e)).join('; ')}). ` +
          'A return may have been announced; these entries stay suspended until EiBi logs them after ' +
          `${s.lastHeard}. Check the sources and update src/data/suspensions.ts.`,
      );
    }
    // Another name on the same frequency at the same site: possibly the station under a new spelling.
    const others = data.entries.filter((e) => {
      const site = e.siteId >= 0 ? data.sites[e.siteId] : undefined;
      return (
        site?.country === s.site.country &&
        site.code === s.site.code &&
        s.khz.some((k) => Math.abs(k - e.khz) < 1) &&
        !suspensionMatches(data, e, s)
      );
    });
    if (others.length) {
      warnings.push(
        `suspension ${s.id}: EiBi lists ${others.map((e) => describe(data, e)).join('; ')} on the suspended ` +
          'frequency at the same site, under another name. Check whether it is the same station.',
      );
    }
    if (s.watchHfcc && opts.hfccRecords) {
      const regs = opts.hfccRecords.filter((r) => s.khz.some((k) => Math.abs(k - r.khz) < 1));
      if (regs.length) {
        const list = regs
          .slice(0, 5)
          .map((r) => `${r.khz} kHz ${hhmm(r.startMin)}-${hhmm(r.endMin)} site ${r.site} ${r.validFrom} to ${r.validTo}`);
        warnings.push(
          `suspension ${s.id}: the HFCC registers ${where} (${list.join('; ')}${regs.length > 5 ? '; …' : ''}), a sign ` +
            'that broadcasts may resume. Check the sources.',
        );
      }
    }
    const age = daysBetween(s.checked, opts.today);
    if (age > RECHECK_AFTER_DAYS) {
      warnings.push(
        `suspension ${s.id}: its sources were last checked on ${s.checked}, ${age} days ago. Check them again (recheck ` +
          'in src/data/suspension-evidence.ts) and update `checked` in src/data/suspensions.ts.',
      );
    }

    report.push({
      id: s.id,
      khz: [...s.khz],
      since: s.since,
      lastHeard: s.lastHeard,
      checked: s.checked,
      suspended: matched.length - heard.length,
      heardSince: heard.length,
      ...(fromRecord ? { listedFromRecord: matched.length === 0 } : {}),
    });
  }
  return { report, warnings };
}

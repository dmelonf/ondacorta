/**
 * Corrections of EiBi schedule entries that a regulator or the operator shows to be wrong.
 *
 * A correction applies only while EiBi still gives the value it replaces: if EiBi corrects the
 * entry or changes it otherwise, the correction stops applying and the build warns, so that it
 * can be removed. Every correction applied is listed in meta.json (`schedule.scheduleCorrections`),
 * with its reason and evidence; docs/DATA.md documents them.
 */
import type { ScheduleData } from './types';

export interface ScheduleCorrection {
  /** EiBi's station name, ITU country and site code, and frequency (kHz, within 1 kHz). */
  station: string;
  country: string;
  code: string;
  khz: number;
  /** EiBi's days, which are replaced ("" = daily), and the corrected days, in EiBi's notation. */
  eibiDays: string;
  days: string;
  reason: string;
  evidence: string[];
  /** When the evidence was checked (ISO date). */
  checked: string;
}

/** A correction as applied to a build, for meta.json. */
export interface AppliedScheduleCorrection {
  station: string;
  khz: number;
  entries: number;
  from: { days: string };
  to: { days: string };
  reason: string;
  evidence: string[];
  checked: string;
}

export const SCHEDULE_CORRECTIONS: readonly ScheduleCorrection[] = [
  {
    station: 'Radio Ambience',
    country: 'FIN',
    code: 'lp',
    khz: 6095,
    eibiDays: '',
    days: 'SaSu',
    reason:
      'EiBi lists the station every day; its licence covers weekends only. Traficom grants such licences for weekend ' +
      'dates and not for consecutive periods.',
    evidence: [
      'Traficom open data (CC BY 4.0), https://opendata.traficom.fi/api/v13/Radioasematiedot: licence BC2019529, ' +
        'Lappeenranta, 6095 kHz, 30 W, weekend dates from 31 Oct 2026 into January 2027.',
    ],
    checked: '2026-12-22',
  },
];

/** Applies the corrections to a freshly built dataset; returns what was applied and a warning for each one that no longer applies. */
export function applyScheduleCorrections(
  data: ScheduleData,
  corrections: readonly ScheduleCorrection[] = SCHEDULE_CORRECTIONS,
): { applied: AppliedScheduleCorrection[]; warnings: string[] } {
  const applied: AppliedScheduleCorrection[] = [];
  const warnings: string[] = [];
  for (const c of corrections) {
    let n = 0;
    for (const e of data.entries) {
      const site = e.siteId >= 0 ? data.sites[e.siteId] : undefined;
      if (
        site?.country === c.country &&
        site.code === c.code &&
        Math.abs(e.khz - c.khz) < 1 &&
        data.stations[e.stationId]?.name === c.station &&
        e.days === c.eibiDays
      ) {
        e.days = c.days;
        n++;
      }
    }
    if (n)
      applied.push({
        station: c.station,
        khz: c.khz,
        entries: n,
        from: { days: c.eibiDays },
        to: { days: c.days },
        reason: c.reason,
        evidence: c.evidence,
        checked: c.checked,
      });
    else
      warnings.push(
        `schedule correction ${c.station} ${c.khz} kHz no longer applies: EiBi no longer gives days "${c.eibiDays}" ` +
          'for it (remove it from src/data/schedule-corrections.ts if EiBi corrected it)',
      );
  }
  return { applied, warnings };
}

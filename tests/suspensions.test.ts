import { describe, expect, it } from 'vitest';
import { listingFlags } from '../src/ranking/certainty';
import { frequencyTimeline, nextLanguage } from '../src/ranking/languages';
import { activeTransmissions } from '../src/ranking/rank';
import { RECHECK_AFTER_DAYS, checkSuspensions } from '../src/data/suspension-check';
import { SUSPENSION_EVIDENCE } from '../src/data/suspension-evidence';
import {
  SUSPENDED_STATIONS,
  SUSPENSIONS,
  isSuspended,
  suspendedStations,
  suspensionFor,
} from '../src/data/suspensions';
import { parseDays } from '../src/schedule/days';
import type { HfccRecord } from '../src/data/sources/hfcc';
import type { ScheduleEntry, Station, TransmitterSite } from '../src/data/types';
import { dataset, entry } from './fixtures/dataset';
import { stationDisplayName } from '../src/i18n/names';

const stations: Station[] = [
  { id: 0, name: 'Radio Northern Star', country: 'NOR' },
  { id: 1, name: 'Radio Uno', country: 'ARG' },
  { id: 2, name: 'LRA36 RN Arcangel', country: 'ATA' },
  { id: 3, name: 'Radio Otra', country: 'ATA' },
];
const sites: TransmitterSite[] = [
  { id: 0, country: 'NOR', code: 'be', name: 'Bergen', lat: 60.4, lon: 5.3, precision: 'site' },
  { id: 1, country: 'ARG', code: 'b', name: 'Buenos Aires', lat: -34.62, lon: -58.36, precision: 'site' },
  { id: 2, country: 'ATA', code: 'e', name: 'Base Esperanza', lat: -63.4, lon: -57, precision: 'site' },
];
const data = (entries: ScheduleEntry[]) => dataset(entries, { stations, sites });

/** Radio Northern Star as EiBi B26 lists it: 5895 kHz daily, last logged in December 2025. */
const northernStar = (p: Partial<ScheduleEntry> = {}) =>
  entry({ id: 0, khz: 5895, startMin: 359, endMin: 1385, stationId: 0, siteId: 0, languages: ['NO'], lastHeard: '2025-12', ...p });
const other = entry({ id: 1, khz: 6000, startMin: 0, endMin: 1440, stationId: 1, siteId: 1 });

describe('documented suspensions: what the app shows', () => {
  it('suspends Radio Northern Star while EiBi has logged it no later than December 2025', () => {
    const d = data([northernStar(), other]);
    expect(suspensionFor(d, d.entries[0])?.id).toBe('northern-star-5895');
    expect(isSuspended(d, d.entries[1])).toBe(false);
  });

  it('generates no broadcast for a suspended entry, even among uncertain listings', () => {
    const d = data([northernStar(), other]);
    for (const includeUncertain of [false, true]) {
      const a = activeTransmissions(d, { time: new Date('2026-12-22T12:00:00Z'), includeOther: true, includeUncertain });
      expect(a.map((x) => x.entry.id)).toEqual([1]);
    }
  });

  it('ends the suspension as soon as EiBi logs the station after its last report', () => {
    const d = data([northernStar({ lastHeard: '2027-01' }), other]);
    expect(isSuspended(d, d.entries[0])).toBe(false);
    const a = activeTransmissions(d, { time: new Date('2027-01-10T12:00:00Z'), includeOther: false });
    expect(a.map((x) => x.entry.id)).toEqual([0, 1]);
  });

  it('keeps suspended slots out of language switches and the frequency timeline', () => {
    // Northern Star back on the air in English (logged in 2027), followed by a slot EiBi last logged in 2025.
    const d = data([
      entry({ id: 0, khz: 5895, startMin: 600, endMin: 660, stationId: 0, siteId: 0, languages: ['E'], lastHeard: '2027-01' }),
      northernStar({ id: 1, startMin: 660, endMin: 720 }),
    ]);
    expect(isSuspended(d, d.entries[0])).toBe(false);
    expect(isSuspended(d, d.entries[1])).toBe(true);
    expect(nextLanguage(d, d.entries[0], Date.parse('2027-01-10T11:00:00Z'))).toBeNull();
    const rows = frequencyTimeline(d, d.entries[0], Date.parse('2027-01-10T10:00:00Z'), 24);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.entryId === 0)).toBe(true);
  });

  it('does not count a suspended entry as contradicting another listing', () => {
    const d = data([
      northernStar({ startMin: 600, endMin: 720 }),
      entry({ id: 1, khz: 5895, startMin: 600, endMin: 720, stationId: 1, siteId: 0, lastHeard: '2026-11' }),
    ]);
    expect(listingFlags(d).conflicts.size).toBe(0);
  });

  it('lists LRA36 from its record while no schedule lists it, with its 2024 schedule', () => {
    const d = data([other]);
    const [lra] = suspendedStations(d);
    expect(lra.id).toBe('lra36-15476');
    expect(stationDisplayName(lra.name)).toBe('LRA36 Radio Nacional Arcángel San Gabriel (Antártida Argentina)');
    expect(lra.khz).toEqual([15476]);
    expect(lra.mode).toBe('USB');
    expect(lra.languages).toEqual(['S']);
    expect(lra.site).toMatchObject({ name: 'Base Esperanza', lat: -63.4, lon: -57 });
    expect(lra.lastSchedule.period).toEqual({ from: '2024-05-01', to: '2024-07-17' });
    expect(lra.lastSchedule.slots.map((s) => `${s.days} ${s.startUtc}-${s.endUtc}`)).toEqual([
      'Tu 1300-1500',
      'Th 1800-2000',
      'Fr 1200-1500',
      'Sa 1800-2100',
    ]);
    for (const s of lra.lastSchedule.slots) expect(parseDays(s.days).kind).toBe('weekdays');
    // Not schedule data: nothing can generate a broadcast from it.
    expect(d.entries.some((e) => e.khz === 15476)).toBe(false);
  });

  it('gives way to EiBi when EiBi lists LRA36 again, keeping the new entries suspended until logged', () => {
    const relisted = entry({ id: 1, khz: 15476, startMin: 720, endMin: 900, days: 'Fr', stationId: 2, siteId: 2, mode: 'USB' });
    const d = data([other, relisted]);
    expect(suspendedStations(d)).toEqual([]);
    expect(suspensionFor(d, d.entries[1])?.id).toBe('lra36-15476');
    const logged = data([other, { ...relisted, lastHeard: '2027-01' }]);
    expect(isSuspended(logged, logged.entries[1])).toBe(false);
  });
});

describe('documented suspensions: warnings in the daily update', () => {
  const today = '2026-12-23';

  it('is quiet when nothing has changed', () => {
    const { warnings, report } = checkSuspensions(data([northernStar(), other]), { today, hfccRecords: [] });
    expect(warnings).toEqual([]);
    expect(report.find((r) => r.id === 'northern-star-5895')).toMatchObject({ suspended: 1, heardSince: 0 });
    expect(report.find((r) => r.id === 'lra36-15476')).toMatchObject({ suspended: 0, listedFromRecord: true });
  });

  it('warns when EiBi logs a suspended station again', () => {
    const { warnings } = checkSuspensions(data([northernStar({ lastHeard: '2027-01' }), other]), { today });
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/northern-star-5895: EiBi logged 5895 kHz in 2027-01.*on the air again/);
  });

  it('warns when EiBi no longer lists a suspended station', () => {
    const { warnings } = checkSuspensions(data([other]), { today });
    expect(warnings.some((w) => /northern-star-5895: no EiBi entry matches/.test(w))).toBe(true);
  });

  it('warns when EiBi lists LRA36 again, or another name on its frequency at Base Esperanza', () => {
    const relisted = entry({ id: 2, khz: 15476, startMin: 720, endMin: 900, days: 'Fr', stationId: 2, siteId: 2 });
    const renamed = entry({ id: 2, khz: 15476, startMin: 720, endMin: 900, days: 'Fr', stationId: 3, siteId: 2 });
    const a = checkSuspensions(data([northernStar(), other, relisted]), { today }).warnings;
    expect(a).toHaveLength(1);
    expect(a[0]).toMatch(/lra36-15476: EiBi lists the station again \(LRA36 RN Arcangel 15476 kHz 1200-1500 Fr\)/);
    const b = checkSuspensions(data([northernStar(), other, renamed]), { today }).warnings;
    expect(b).toHaveLength(1);
    expect(b[0]).toMatch(/lra36-15476: EiBi lists Radio Otra 15476 kHz.*under another name/);
  });

  it('warns when the HFCC registers a watched frequency, and only then', () => {
    const rec = (khz: number): HfccRecord => ({
      khz,
      startMin: 780,
      endMin: 900,
      site: 'ESP',
      powerKw: 10,
      azimuthDeg: 0,
      slewDeg: 0,
      antennaCode: 0,
      designKhz: null,
      days: [5],
      validFrom: '2027-01-01',
      validTo: '2027-03-27',
    });
    const d = data([northernStar(), other]);
    expect(checkSuspensions(d, { today, hfccRecords: [rec(15475), rec(5895)] }).warnings).toEqual([]);
    const w = checkSuspensions(d, { today, hfccRecords: [rec(15476)] }).warnings;
    expect(w).toHaveLength(1);
    expect(w[0]).toMatch(/lra36-15476: the HFCC registers 15476 kHz \(15476 kHz 1300-1500 site ESP/);
  });

  it('asks for the sources to be checked again when they are due', () => {
    const d = data([northernStar(), other]);
    const due = new Date(Date.parse('2026-12-22T00:00:00Z') + (RECHECK_AFTER_DAYS + 1) * 86400_000).toISOString();
    const w = checkSuspensions(d, { today: due }).warnings;
    expect(w.filter((x) => /last checked on 2026-12-22/.test(x))).toHaveLength(2);
  });
});

describe('documented suspensions: evidence', () => {
  it('has evidence, with dated sources and where to look again, for every suspension', () => {
    const ids = [...SUSPENSIONS, ...SUSPENDED_STATIONS].map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(SUSPENSION_EVIDENCE.map((e) => e.id).sort()).toEqual([...ids].sort());
    for (const ev of SUSPENSION_EVIDENCE) {
      expect(ev.sources.some((s) => s.kind === 'operator')).toBe(true);
      for (const s of ev.sources) expect(s.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(ev.recheck.length).toBeGreaterThan(0);
    }
    for (const s of [...SUSPENSIONS, ...SUSPENDED_STATIONS]) {
      expect(s.since > s.lastHeard).toBe(true);
      expect(s.reason.es).toMatch(/\.$/);
      expect(s.reason.en).toMatch(/\.$/);
    }
  });
});

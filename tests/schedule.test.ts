import { describe, expect, it } from 'vitest';
import { parseDays, runsOnUtcDay } from '../src/schedule/days';
import { durationMin, isContinuous, occurrenceAt, occurrencesBetween, type TimedEntry } from '../src/schedule/occurrence';
import { ddmmToIso, lastSundayUTC, parseLastHeard, seasonByCode, seasonForDate } from '../src/data/season';

const utc = (s: string) => new Date(`${s}Z`);
const entry = (startMin: number, endMin: number, days = '', validFrom: string | null = null, validTo: string | null = null): TimedEntry => ({
  startMin,
  endMin,
  days,
  validFrom,
  validTo,
});

describe('parseDays', () => {
  it('parses weekday names, ranges, lists and concatenations', () => {
    expect(parseDays('')).toEqual({ kind: 'daily' });
    expect(parseDays('Mo-Fr')).toEqual({ kind: 'weekdays', days: [1, 2, 3, 4, 5] });
    expect(parseDays('Tu,Th')).toEqual({ kind: 'weekdays', days: [2, 4] });
    expect(parseDays('SaSu')).toEqual({ kind: 'weekdays', days: [6, 7] });
    // Ranges wrap around the end of the week.
    expect(parseDays('We-Mo')).toEqual({ kind: 'weekdays', days: [1, 3, 4, 5, 6, 7] });
    expect(parseDays('Fr-Mo')).toEqual({ kind: 'weekdays', days: [1, 5, 6, 7] });
    expect(parseDays('Mo-Su')).toEqual({ kind: 'daily' });
  });
  it('parses digit notation and special forms', () => {
    expect(parseDays('1245')).toEqual({ kind: 'weekdays', days: [1, 2, 4, 5] });
    expect(parseDays('1.Sa')).toEqual({ kind: 'nthWeekday', n: 1, weekday: 6 });
    expect(parseDays('Last7')).toEqual({ kind: 'nthWeekday', n: -1, weekday: 7 });
    expect(parseDays('24Dec')).toEqual({ kind: 'dates', dates: [{ month: 12, day: 24 }] });
    expect(parseDays('irr')).toEqual({ kind: 'irregular' });
    expect(parseDays('alt')).toEqual({ kind: 'alternative' });
    expect(parseDays('USB')).toEqual({ kind: 'daily' });
    expect(parseDays('Ram').kind).toBe('unknown');
  });
  it('evaluates nth and last weekdays of a month', () => {
    const firstSat = parseDays('1.Sa');
    expect(runsOnUtcDay(firstSat, utc('2026-12-05T00:00:00'))).toBe(true);
    expect(runsOnUtcDay(firstSat, utc('2026-12-12T00:00:00'))).toBe(false);
    const lastSun = parseDays('Last7');
    expect(runsOnUtcDay(lastSun, utc('2026-12-27T00:00:00'))).toBe(true);
    expect(runsOnUtcDay(lastSun, utc('2026-12-20T00:00:00'))).toBe(false);
  });
});

describe('occurrences', () => {
  it('handles ordinary windows', () => {
    const e = entry(13 * 60, 14 * 60);
    expect(occurrenceAt(e, utc('2026-12-18T13:30:00'))).not.toBeNull();
    expect(occurrenceAt(e, utc('2026-12-18T14:00:00'))).toBeNull(); // end is exclusive
    expect(occurrenceAt(e, utc('2026-12-18T12:59:59'))).toBeNull();
  });

  it('handles transmissions that cross midnight UTC', () => {
    const e = entry(23 * 60, 1 * 60); // 2300-0100
    expect(durationMin(e)).toBe(120);
    const late = occurrenceAt(e, utc('2026-12-18T23:30:00'));
    expect(late?.start.toISOString()).toBe('2026-12-18T23:00:00.000Z');
    expect(late?.end.toISOString()).toBe('2026-12-19T01:00:00.000Z');
    const early = occurrenceAt(e, utc('2026-12-19T00:30:00'));
    expect(early?.start.toISOString()).toBe('2026-12-18T23:00:00.000Z');
    expect(occurrenceAt(e, utc('2026-12-19T01:30:00'))).toBeNull();
  });

  it('applies day restrictions to the UTC start day', () => {
    // Friday-only 2300-0100: active Saturday 00:30 UTC (started Friday), not Friday 00:30 UTC.
    const e = entry(23 * 60, 60, 'Fr');
    expect(occurrenceAt(e, utc('2026-12-19T00:30:00'))).not.toBeNull(); // Sat 00:30, started Fri
    expect(occurrenceAt(e, utc('2026-12-18T00:30:00'))).toBeNull(); // Fri 00:30, would have started Thu
  });

  it('treats 0000-2400 as continuous and 24-hour', () => {
    const e = entry(0, 1440);
    expect(durationMin(e)).toBe(1440);
    expect(isContinuous(e)).toBe(true);
    expect(occurrenceAt(e, utc('2026-12-18T23:59:00'))).not.toBeNull();
    expect(isContinuous(entry(0, 1440, 'Sa'))).toBe(false);
  });

  it('respects validity dates', () => {
    const e = entry(10 * 60, 11 * 60, '', '2026-11-01', '2027-02-28');
    expect(occurrenceAt(e, utc('2026-10-31T10:30:00'))).toBeNull();
    expect(occurrenceAt(e, utc('2026-12-18T10:30:00'))).not.toBeNull();
    expect(occurrenceAt(e, utc('2027-03-01T10:30:00'))).toBeNull();
  });

  it('lists occurrences in a time span', () => {
    const e = entry(22 * 60, 2 * 60, 'Mo-Fr');
    const occ = occurrencesBetween(e, utc('2026-12-14T00:00:00'), 7 * 24);
    // Starts Sunday 13 Dec 22:00 is excluded (Sunday); Mon..Fri starts are included.
    expect(occ.map((o) => o.start.toISOString().slice(0, 10))).toEqual([
      '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18',
    ]);
  });
});

describe('seasons', () => {
  it('computes last Sundays and season codes', () => {
    expect(lastSundayUTC(2026, 10).toISOString()).toBe('2026-10-25T01:00:00.000Z');
    expect(lastSundayUTC(2027, 3).toISOString()).toBe('2027-03-28T01:00:00.000Z');
    expect(seasonForDate(utc('2026-12-18T12:00:00')).code).toBe('B26');
    expect(seasonForDate(utc('2027-02-01T12:00:00')).code).toBe('B26');
    expect(seasonForDate(utc('2027-04-01T12:00:00')).code).toBe('A27');
    expect(seasonForDate(utc('2026-10-25T00:59:00')).code).toBe('A26');
  });
  it('maps EiBi DDMM dates into the season', () => {
    const b26 = seasonByCode('B26');
    expect(ddmmToIso('0111', b26, 'start')).toBe('2026-11-01');
    expect(ddmmToIso('2802', b26, 'end')).toBe('2027-02-28');
    // Informational start date outside the season: already passed.
    expect(ddmmToIso('1505', b26, 'start')).toBe('2026-05-15');
    // End date outside the season: still to come.
    expect(ddmmToIso('3004', b26, 'end')).toBe('2027-04-30');
    expect(ddmmToIso('3110', b26, 'end')).toBe('2026-10-31');
    expect(parseLastHeard('3108[0626]')).toBe('2026-06');
  });
});

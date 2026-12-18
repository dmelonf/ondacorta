/**
 * International broadcasting seasons (HFCC/EiBi convention).
 *
 * A season ("Summer") starts on the last Sunday of March, B season ("Winter") on the last
 * Sunday of October, both at 01:00 UTC (the European clock change).
 */

export interface Season {
  /** e.g. "B26" (winter 2026/27) or "A27" (summer 2027). */
  code: string;
  start: Date;
  end: Date;
}

export function lastSundayUTC(year: number, month1: number): Date {
  const lastDay = new Date(Date.UTC(year, month1, 0)); // day 0 of next month
  const back = lastDay.getUTCDay(); // 0 = Sunday
  return new Date(Date.UTC(year, month1 - 1, lastDay.getUTCDate() - back, 1, 0, 0));
}

function seasonA(year: number): Season {
  return {
    code: `A${String(year % 100).padStart(2, '0')}`,
    start: lastSundayUTC(year, 3),
    end: lastSundayUTC(year, 10),
  };
}

function seasonB(year: number): Season {
  return {
    code: `B${String(year % 100).padStart(2, '0')}`,
    start: lastSundayUTC(year, 10),
    end: lastSundayUTC(year + 1, 3),
  };
}

export function seasonForDate(d: Date): Season {
  const y = d.getUTCFullYear();
  const a = seasonA(y);
  if (d >= a.start && d < a.end) return a;
  if (d >= a.end) return seasonB(y);
  return seasonB(y - 1);
}

export function seasonByCode(code: string): Season {
  const m = /^([AB])(\d{2})$/.exec(code);
  if (!m) throw new Error(`Invalid season code: ${code}`);
  const year = 2000 + Number(m[2]);
  return m[1] === 'A' ? seasonA(year) : seasonB(year);
}

export function nextSeason(s: Season): Season {
  return seasonForDate(new Date(s.end.getTime() + 3600_000));
}

function iso(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/**
 * Convert an EiBi "DDMM" date to an ISO date relative to a season.
 *
 * EiBi date windows repeat every year (entries are carried over from season to season).
 * A date inside the season maps to that occurrence. Otherwise a start date is taken as already
 * passed (the occurrence before the season) and an end date as still to come (the occurrence
 * after the season), so that informational dates do not disable an entry.
 */
export function ddmmToIso(ddmm: string, season: Season, role: 'start' | 'end'): string | null {
  const m = /^(\d{2})(\d{2})$/.exec(ddmm.trim());
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const y0 = season.start.getUTCFullYear();
  for (const y of [y0, y0 + 1]) {
    const t = Date.UTC(y, month - 1, day);
    const dayStart = Date.UTC(
      season.start.getUTCFullYear(),
      season.start.getUTCMonth(),
      season.start.getUTCDate(),
    );
    if (t >= dayStart && t < season.end.getTime()) return iso(y, month, day);
  }
  if (role === 'start') {
    // Most recent occurrence before the season start.
    const y = Date.UTC(y0, month - 1, day) <= season.start.getTime() ? y0 : y0 - 1;
    return iso(y, month, day);
  }
  const yEnd = season.end.getUTCFullYear();
  const y = Date.UTC(yEnd, month - 1, day) >= season.end.getTime() ? yEnd : yEnd + 1;
  return iso(y, month, day);
}

/** "[1026]" (last heard October 2026) -> "2026-10". */
export function parseLastHeard(s: string): string | null {
  const m = /\[(\d{2})(\d{2})\]/.exec(s);
  if (!m) return null;
  const month = Number(m[1]);
  if (month < 1 || month > 12) return null;
  return `20${m[2]}-${m[1]}`;
}

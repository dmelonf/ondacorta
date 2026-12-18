/**
 * Parsing and evaluation of EiBi day specifications ("Mo-Fr", "1245", "1.Sa", "24Dec", "irr"...).
 *
 * Weekdays are numbered ISO-style: 1 = Monday ... 7 = Sunday. Day restrictions refer to the UTC
 * day on which a transmission *starts* (EiBi convention), which matters for transmissions that
 * cross midnight UTC.
 */

export type DaySpec =
  | { kind: 'daily' }
  | { kind: 'weekdays'; days: number[] }
  | { kind: 'nthWeekday'; n: number; weekday: number } // n = 1..5, or -1 for "last"
  | { kind: 'dates'; dates: { month: number; day: number }[] }
  | { kind: 'irregular' }
  | { kind: 'alternative' } // alternative frequency, not normally in use
  | { kind: 'unknown'; raw: string };

const DAY_ABBR: Record<string, number> = { Mo: 1, Tu: 2, We: 3, Th: 4, Fr: 5, Sa: 6, Su: 7 };
const MONTH_ABBR: Record<string, number> = {
  Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12,
};

function weekdayRange(a: number, b: number): number[] {
  const out: number[] = [];
  let d = a;
  for (let i = 0; i < 7; i++) {
    out.push(d);
    if (d === b) break;
    d = (d % 7) + 1;
  }
  return out;
}

/** Parse a sequence like "Mo,We", "SaSu", "We-Mo", "Mo-Fr,Su". Returns null if not weekday syntax. */
function parseWeekdayList(s: string): number[] | null {
  const days = new Set<number>();
  // Tokens are either "Xx" or "Xx-Yy", optionally separated by commas or nothing ("SaSu").
  const re = /([A-Z][a-z])(?:-([A-Z][a-z]))?,?/gy;
  let consumed = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) !== null) {
    const a = DAY_ABBR[m[1]];
    if (a === undefined) return null;
    if (m[2] !== undefined) {
      const b = DAY_ABBR[m[2]];
      if (b === undefined) return null;
      for (const d of weekdayRange(a, b)) days.add(d);
    } else {
      days.add(a);
    }
    consumed = re.lastIndex;
  }
  if (consumed !== s.length || days.size === 0) return null;
  return [...days].sort((x, y) => x - y);
}

export function parseDays(raw: string): DaySpec {
  const s = raw.trim();
  if (s === '' || s === 'USB' || s === 'LSB') return { kind: 'daily' };
  if (s === 'irr' || s === 'tent' || s === 'test') return { kind: 'irregular' };
  if (s === 'alt') return { kind: 'alternative' };

  // Digits: "1245" = Monday, Tuesday, Thursday, Friday.
  if (/^[1-7]+$/.test(s)) {
    return { kind: 'weekdays', days: [...new Set(s.split('').map(Number))].sort((a, b) => a - b) };
  }
  // "1.Sa" = first Saturday of the month.
  let m = /^([1-5])\.([A-Z][a-z])$/.exec(s);
  if (m && DAY_ABBR[m[2]] !== undefined) {
    return { kind: 'nthWeekday', n: Number(m[1]), weekday: DAY_ABBR[m[2]] };
  }
  // "Last7" = last Sunday of the month.
  m = /^Last([1-7])$/.exec(s);
  if (m) return { kind: 'nthWeekday', n: -1, weekday: Number(m[1]) };
  // "24Dec" = only on 24 December.
  m = /^(\d{1,2})([A-Z][a-z]{2})$/.exec(s);
  if (m && MONTH_ABBR[m[2]] !== undefined) {
    return { kind: 'dates', dates: [{ month: MONTH_ABBR[m[2]], day: Number(m[1]) }] };
  }
  const wd = parseWeekdayList(s);
  if (wd) return wd.length === 7 ? { kind: 'daily' } : { kind: 'weekdays', days: wd };
  return { kind: 'unknown', raw: s };
}

/** ISO weekday (1 = Monday ... 7 = Sunday) of a UTC date. */
export function isoWeekdayUTC(d: Date): number {
  const w = d.getUTCDay();
  return w === 0 ? 7 : w;
}

/**
 * Whether a transmission with this day specification runs on the given UTC calendar day.
 * 'irregular' entries are treated as possibly active (callers flag them); 'alternative' and
 * 'unknown' entries are treated as not active.
 */
export function runsOnUtcDay(spec: DaySpec, utcDay: Date): boolean {
  switch (spec.kind) {
    case 'daily':
    case 'irregular':
      return true;
    case 'alternative':
    case 'unknown':
      return false;
    case 'weekdays':
      return spec.days.includes(isoWeekdayUTC(utcDay));
    case 'dates':
      return spec.dates.some(
        (x) => x.month === utcDay.getUTCMonth() + 1 && x.day === utcDay.getUTCDate(),
      );
    case 'nthWeekday': {
      if (isoWeekdayUTC(utcDay) !== spec.weekday) return false;
      const dom = utcDay.getUTCDate();
      if (spec.n > 0) return Math.ceil(dom / 7) === spec.n;
      const daysInMonth = new Date(
        Date.UTC(utcDay.getUTCFullYear(), utcDay.getUTCMonth() + 1, 0),
      ).getUTCDate();
      return dom + 7 > daysInMonth;
    }
  }
}

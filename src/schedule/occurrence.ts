/**
 * Time windows of scheduled transmissions. All computations are in UTC; conversion to the
 * receiver's local time happens only when formatting for display.
 */
import { parseDays, runsOnUtcDay, type DaySpec } from './days';

const MIN = 60_000;
const DAY = 86_400_000;

export interface TimedEntry {
  startMin: number;
  endMin: number;
  days: string;
  validFrom: string | null;
  validTo: string | null;
}

export interface Occurrence {
  start: Date;
  end: Date;
}

/** Duration in minutes; windows with end <= start cross midnight UTC ("2300-0100"). */
export function durationMin(e: { startMin: number; endMin: number }): number {
  let d = e.endMin - e.startMin;
  if (d <= 0) d += 1440;
  return d;
}

export function utcMidnight(t: Date | number): Date {
  const x = new Date(t);
  return new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate()));
}

function isoDayString(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Validity dates are inclusive and refer to the UTC day on which an occurrence starts. */
export function withinValidity(e: Pick<TimedEntry, 'validFrom' | 'validTo'>, startDay: Date): boolean {
  const s = isoDayString(startDay);
  if (e.validFrom && s < e.validFrom) return false;
  if (e.validTo && s > e.validTo) return false;
  return true;
}

const specCache = new Map<string, DaySpec>();
export function cachedDaySpec(raw: string): DaySpec {
  let s = specCache.get(raw);
  if (!s) {
    s = parseDays(raw);
    specCache.set(raw, s);
  }
  return s;
}

/** The occurrence that contains instant t (start <= t < end), or null. */
export function occurrenceAt(e: TimedEntry, t: Date): Occurrence | null {
  const spec = cachedDaySpec(e.days);
  const dur = durationMin(e);
  const today = utcMidnight(t).getTime();
  // A transmission active now started today or (if it crosses midnight) yesterday.
  for (const dayStart of [today, today - DAY]) {
    const start = dayStart + e.startMin * MIN;
    const end = start + dur * MIN;
    if (start <= t.getTime() && t.getTime() < end) {
      const day = new Date(dayStart);
      if (runsOnUtcDay(spec, day) && withinValidity(e, day)) {
        return { start: new Date(start), end: new Date(end) };
      }
    }
  }
  return null;
}

/** Occurrences that overlap [from, from + spanHours), including one already in progress at `from`. */
export function occurrencesBetween(e: TimedEntry, from: Date, spanHours: number): Occurrence[] {
  const spec = cachedDaySpec(e.days);
  const dur = durationMin(e);
  const out: Occurrence[] = [];
  const first = utcMidnight(from).getTime() - DAY;
  const last = from.getTime() + spanHours * 3600_000;
  for (let dayStart = first; dayStart <= last; dayStart += DAY) {
    const start = dayStart + e.startMin * MIN;
    const end = start + dur * MIN;
    if (end <= from.getTime() || start >= last) continue;
    const day = new Date(dayStart);
    if (runsOnUtcDay(spec, day) && withinValidity(e, day)) {
      out.push({ start: new Date(start), end: new Date(end) });
    }
  }
  return out;
}

/** Whether a daily-24h, every-day entry (no meaningful end time). */
export function isContinuous(e: TimedEntry): boolean {
  const spec = cachedDaySpec(e.days);
  return durationMin(e) >= 1440 && spec.kind === 'daily' && !e.validTo;
}

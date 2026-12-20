/** Spanish (Argentina) formatting of numbers, times, distances and coordinates. */
import { geomagneticScale, type StormNotice } from '../spaceweather';
import { es } from './es';

const L = es.locale;

const khzFmt = new Intl.NumberFormat(L, { useGrouping: 'always', maximumFractionDigits: 1 } as Intl.NumberFormatOptions);
const intFmt = new Intl.NumberFormat(L, { maximumFractionDigits: 0 });
const dec1Fmt = new Intl.NumberFormat(L, { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const dec2Fmt = new Intl.NumberFormat(L, { maximumFractionDigits: 2, minimumFractionDigits: 2 });

/** "13.760", "9.650", "6.765,1". */
export function formatKhz(khz: number): string {
  return khzFmt.format(khz);
}

/** Plain value for the clipboard ("13760", "6765.1"). */
export function khzForClipboard(khz: number): string {
  return String(khz);
}

export function formatInt(n: number): string {
  return intFmt.format(n);
}
export function formatDec1(n: number): string {
  return dec1Fmt.format(n);
}

/** Distances: nearest km below 1000 km, nearest 10 km beyond (great-circle precision is not the point). */
export function formatKm(km: number): string {
  return `${intFmt.format(km < 1000 ? Math.round(km) : Math.round(km / 10) * 10)} km`;
}

export function formatCoords(lat: number, lon: number): string {
  const la = `${dec2Fmt.format(Math.abs(lat))}° ${lat < 0 ? 'S' : 'N'}`;
  const lo = `${dec2Fmt.format(Math.abs(lon))}° ${lon < 0 ? 'O' : 'E'}`;
  return `${la} · ${lo}`;
}

const timeFmtCache = new Map<string, Intl.DateTimeFormat>();
function timeFmt(tz: string): Intl.DateTimeFormat {
  let f = timeFmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat(L, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: tz });
    timeFmtCache.set(tz, f);
  }
  return f;
}

/** "18:30" in the given time zone. */
export function formatTime(ms: number, tz: string): string {
  return timeFmt(tz).format(new Date(ms));
}

const partsCache = new Map<string, Intl.DateTimeFormat>();
/** Calendar date (y, m, d) of an instant in a time zone. */
export function localDateParts(ms: number, tz: string): { y: number; m: number; d: number; hh: number; mm: number } {
  let f = partsCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    partsCache.set(tz, f);
  }
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day), hh: Number(p.hour), mm: Number(p.minute) };
}

function dayNumber(ms: number, tz: string): number {
  const p = localDateParts(ms, tz);
  return Date.UTC(p.y, p.m - 1, p.d) / 86400_000;
}

/** Calendar-day difference between two instants in a time zone (0 = same local day). */
export function dayOffset(ms: number, nowMs: number, tz: string): number {
  return dayNumber(ms, tz) - dayNumber(nowMs, tz);
}

/** Offset (ms) of a time zone at an instant: local wall time − UTC. */
export function tzOffsetMs(ms: number, tz: string): number {
  const p = localDateParts(ms, tz);
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm);
  return asUtc - Math.floor(ms / 60_000) * 60_000;
}

/** Instant for a wall-clock time in a time zone (handles DST by iterating the offset). */
export function zonedTimeToUtc(y: number, m: number, d: number, hh: number, mm: number, tz: string): number {
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  let t = guess - tzOffsetMs(guess, tz);
  t = guess - tzOffsetMs(t, tz);
  return t;
}

const weekdayFmt = new Map<string, Intl.DateTimeFormat>();
function weekday(ms: number, tz: string): string {
  let f = weekdayFmt.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat(L, { weekday: 'long', timeZone: tz });
    weekdayFmt.set(tz, f);
  }
  return f.format(new Date(ms));
}

/** "Hasta las 19:00", "Hasta la medianoche", "Hasta mañana a las 02:00", "Hasta el sábado a las 10:00", "Las 24 horas". */
export function endLabel(endUtc: number | null, nowMs: number, tz: string): string {
  if (endUtc === null) return es.allDay;
  const days = dayNumber(endUtc, tz) - dayNumber(nowMs, tz);
  const hhmm = formatTime(endUtc, tz);
  if (days <= 0) return `${es.until} ${hhmm}`;
  if (days === 1 && hhmm === '00:00') return es.untilMidnight;
  if (days === 1) return `${es.untilTomorrow} ${hhmm}`;
  return es.untilWeekday(weekday(endUtc, tz), hhmm);
}

/**
 * A language change on the same frequency: "Cambia a castellano a las 22:30", "… a la medianoche",
 * "… mañana a las 00:30", "… el sábado a las 10:00". `language` is already mid-sentence case.
 */
export function switchLabel(language: string, startUtc: number, nowMs: number, tz: string): string {
  const days = dayNumber(startUtc, tz) - dayNumber(nowMs, tz);
  const hhmm = formatTime(startUtc, tz);
  if (days <= 0) return es.switchesTo(language, es.atTime(hhmm));
  if (days === 1 && hhmm === '00:00') return es.switchesTo(language, es.atMidnight);
  if (days === 1) return es.switchesTo(language, es.atTomorrow(hhmm));
  return es.switchesTo(language, es.atWeekday(weekday(startUtc, tz), hhmm));
}

/** A time after "desde"/"hasta": "las 19:00", "la medianoche", "mañana a las 07:00", "el lunes a las 04:00". */
function pointInTime(ms: number, nowMs: number, tz: string): string {
  const days = dayNumber(ms, tz) - dayNumber(nowMs, tz);
  const hhmm = formatTime(ms, tz);
  if (days <= 0) return es.pointToday(hhmm);
  if (days === 1 && hhmm === '00:00') return es.pointMidnight;
  if (days === 1) return es.pointTomorrow(hhmm);
  return es.pointWeekday(weekday(ms, tz), hhmm);
}

/**
 * The storm notice at the time `nowMs`, qualified by NOAA's scale (leve, moderada, fuerte…):
 *  - "Hay una tormenta geomagnética leve en curso (índice Kp 5,3); se pronostica que siga hasta las 22:00. …"
 *  - "Se pronostica una tormenta geomagnética moderada hasta mañana a las 07:00 (índice Kp previsto: hasta 6,0). …"
 *  - "Se pronostica una tormenta geomagnética leve desde las 19:00 hasta mañana a las 07:00 (…). …"
 * The end is left out when the storm lasts until the end of NOAA's forecast.
 */
export function stormLabel(storm: StormNotice, nowMs: number, tz: string): string {
  const to = storm.endMs === null ? null : pointInTime(storm.endMs, nowMs, tz);
  // A forecast is qualified by its highest Kp, a storm under way by its current one.
  const kind = (kp: number) => es.stormKind[geomagneticScale(kp)];
  if (storm.kind === 'ahead') {
    return es.stormAhead(kind(storm.maxKp), pointInTime(storm.startMs, nowMs, tz), to, formatDec1(storm.maxKp));
  }
  return storm.kp.kind === 'predicted'
    ? es.stormForecast(kind(storm.maxKp), formatDec1(storm.maxKp), to)
    : es.stormNotice(kind(storm.kp.kp), formatDec1(storm.kp.kp), to);
}

/** "hoy a las 22:00" / "mañana a las 07:00" relative to now, in the location's time zone. */
export function relativeDayTime(ms: number, nowMs: number, tz: string): string {
  const days = dayNumber(ms, tz) - dayNumber(nowMs, tz);
  const hhmm = formatTime(ms, tz);
  if (days === 0) return es.atToday(hhmm);
  if (days === 1) return es.atTomorrow(hhmm);
  return es.atWeekday(weekday(ms, tz), hhmm);
}

/** "2025-07" → "julio de 2025". */
export function formatMonth(yyyyMm: string): string {
  const [y, m] = yyyyMm.split('-').map(Number);
  if (!y || !m) return yyyyMm;
  return new Intl.DateTimeFormat(L, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(Date.UTC(y, m - 1, 15));
}

export function formatDate(ms: number, tz = 'UTC'): string {
  return new Intl.DateTimeFormat(L, { day: 'numeric', month: 'long', year: 'numeric', timeZone: tz }).format(new Date(ms));
}

/** International broadcast meter band for a frequency, if any. */
export function meterBand(khz: number): number | null {
  const bands: [number, number, number][] = [
    [120, 2300, 2495], [90, 3200, 3400], [75, 3900, 4000], [60, 4750, 5060], [49, 5900, 6200],
    [41, 7200, 7450], [31, 9400, 9900], [25, 11600, 12100], [22, 13570, 13870], [19, 15100, 15800],
    [16, 17480, 17900], [15, 18900, 19020], [13, 21450, 21850], [11, 25670, 26100],
  ];
  for (const [m, a, b] of bands) if (khz >= a && khz <= b) return m;
  return null;
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

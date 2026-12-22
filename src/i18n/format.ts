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

/** Weekdays (1 = Monday … 7 = Sunday) as a row of a schedule: "Todos los días", "Lunes a viernes", "Martes y jueves". */
export function weekdaysLabel(days: readonly number[]): string {
  const S = es.search;
  const set = [...new Set(days)].sort((a, b) => a - b);
  if (set.length === 7) return S.allDays;
  if (set.length === 0) return '';
  const names = S.dayNames;
  // A run of three or more consecutive days, possibly through Sunday ("Viernes a lunes").
  if (set.length >= 3) {
    const start = set.find((d) => !set.includes(d === 1 ? 7 : d - 1));
    if (start !== undefined) {
      let n = 1;
      while (n < set.length && set.includes(((start - 1 + n) % 7) + 1)) n++;
      if (n === set.length) return S.dayRange(names[start], names[((start - 2 + n) % 7) + 1]);
    }
  }
  const list = set.map((d, i) => (i === 0 ? names[d] : names[d].toLocaleLowerCase(L)));
  if (list.length === 1) return list[0];
  return `${list.slice(0, -1).join(', ')} y ${list[list.length - 1]}`;
}

/** "7 de enero" (a calendar date given as an ISO day, or an instant in a time zone). */
export function formatDayMonth(date: string | number, tz = 'UTC'): string {
  const ms = typeof date === 'string' ? Date.parse(`${date}T12:00:00Z`) : date;
  return new Intl.DateTimeFormat(L, { day: 'numeric', month: 'long', timeZone: typeof date === 'string' ? 'UTC' : tz }).format(ms);
}

/** "7 de enero de 2024". */
export function formatIsoDate(iso: string): string {
  return formatDate(Date.parse(`${iso}T12:00:00Z`));
}

/** Specific dates of a schedule row: "Solo el 2 de enero", "Solo el 2 de enero y el 6 de febrero". */
export function datesLabel(starts: readonly number[], tz: string): string {
  const parts = starts.map((ms) => `el ${formatDayMonth(ms, tz)}`);
  const list = parts.length <= 1 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`;
  return es.search.onlyDates(list);
}

/**
 * When a broadcast is, from now: "Ahora, hasta las 22:00", "Hoy, 21:00–22:00", "Mañana, 06:00–07:00",
 * "Jueves, 14:00–15:00", "7 de enero, 14:00–15:00"; "Ahora, las 24 horas" for a round-the-clock one.
 */
export function broadcastWhen(start: number, end: number, allDay: boolean, nowMs: number, tz: string): string {
  const S = es.search;
  if (start <= nowMs && nowMs < end) {
    if (allDay) return S.nowAllDay;
    const until = endLabel(end, nowMs, tz);
    return S.nowUntil(until.charAt(0).toLocaleLowerCase(L) + until.slice(1));
  }
  const days = dayOffset(start, nowMs, tz);
  const window = allDay ? es.allDay.toLocaleLowerCase(L) : timeWindow(formatTime(start, tz), formatTime(end, tz));
  let day: string;
  if (days <= 0) day = S.today;
  else if (days === 1) day = S.tomorrow;
  else if (days < 7) {
    const w = weekday(start, tz);
    day = w.charAt(0).toLocaleUpperCase(L) + w.slice(1);
  } else day = formatDayMonth(start, tz);
  return `${day},\u00a0${window}`; // the day stays with its time
}

/** "21:00–22:00", kept on one line (word joiners around the dash). */
export function timeWindow(start: string, end: string): string {
  return `${start}\u2060–\u2060${end}`;
}

/** A period of dates: "del 1 de mayo al 17 de julio de 2024", "del 3 de noviembre de 2024 al 2 de marzo de 2025". */
export function formatPeriod(fromIso: string, toIso: string): string {
  if (fromIso.slice(0, 4) === toIso.slice(0, 4)) return `del ${formatDayMonth(fromIso)} al ${formatIsoDate(toIso)}`;
  return `del ${formatIsoDate(fromIso)} al ${formatIsoDate(toIso)}`;
}

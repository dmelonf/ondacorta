/**
 * Solar and geomagnetic indices used by the propagation model.
 *
 * The ionospheric coefficient maps used by VOACAP (CCIR/URSI numerical maps) are parameterised by
 * the 12-month smoothed sunspot number R12 on the original (version 1) Zürich scale. SILSO revised
 * the sunspot series in 2015 (version 2), which inflates modern values by roughly 40 %. To avoid
 * mixing scales we derive R12 from the 12-month smoothed 10.7 cm solar radio flux Φ12 using the
 * ITU-R P.371 relation, which was established on the version-1 scale:
 *
 *     Φ12 = 63.7 + 0.728·R12 + 0.00089·R12²
 *
 * For dates within 45 days of a recent measurement the flux used is the measured 90-day mean
 * F10.7 (a nowcast proxy that follows the actual state of the solar cycle better than a forecast);
 * otherwise NOAA SWPC's predicted smoothed F10.7 for the month in question, or the observed
 * monthly means when no prediction exists. If no snapshot is available at all the model
 * falls back to an explicitly labelled assumption (R12 = 50, moderate activity).
 */

export interface SpaceWeatherSnapshot {
  formatVersion: 1;
  retrievedAt: string;
  source: { name: string; url: string; license: string };
  /** Observed monthly means (most recent last). */
  observed: { month: string; ssn: number | null; f107: number | null }[];
  /** Predicted smoothed values (SWPC solar-cycle prediction). */
  predicted: { month: string; ssn: number | null; f107: number | null }[];
  /** Latest daily 10.7 cm flux and its 90-day mean. */
  daily?: { time: string; flux: number; mean90: number | null };
  /**
   * Planetary Kp index, 3-hour values in time order; `time` is the start of the interval. Recent
   * measured values, NOAA's estimate for the current interval and its forecast for the next
   * three days. Snapshots written before forecasts were kept have no `kind` (all measured).
   */
  kp: { time: string; kp: number; kind?: KpKind }[];
}

/** How a Kp value was obtained, as NOAA SWPC labels it. */
export type KpKind = 'observed' | 'estimated' | 'predicted';

export interface KpValue {
  kp: number;
  kind: KpKind;
}

/**
 * NOAA SWPC geomagnetic storm scale from Kp: G1 (minor) Kp 5, G2 (moderate) Kp 6, G3 (strong)
 * Kp 7, G4 (severe) Kp 8 including 9−, G5 (extreme) Kp 9; 0 below a storm. Kp comes in thirds
 * (5− = 4.67, 5+ = 5.33, 9− = 8.67), so the thresholds sit between them.
 */
export function geomagneticScale(kp: number): 0 | 1 | 2 | 3 | 4 | 5 {
  if (kp >= 8.83) return 5;
  if (kp >= 7.5) return 4;
  if (kp >= 6.5) return 3;
  if (kp >= 5.5) return 2;
  if (kp >= 4.5) return 1;
  return 0;
}

/** The part of a snapshot needed for Kp: the values and when they were downloaded. */
export type KpSeries = Pick<SpaceWeatherSnapshot, 'retrievedAt' | 'kp'>;

export type SolarBasis = 'observed-f107-90d' | 'predicted-f107' | 'observed-f107' | 'assumed';

export interface SolarIndex {
  /** 12-month smoothed sunspot number on the scale expected by the coefficient maps. */
  r12: number;
  /** 10.7 cm flux used (sfu), if any. */
  f107: number | null;
  basis: SolarBasis;
  /** Month the value refers to ("YYYY-MM"). */
  month: string | null;
  /** True when the snapshot is older than 45 days relative to the prediction time. */
  stale: boolean;
}

export const ASSUMED_R12 = 50;

/** Invert Φ12 = 63.7 + 0.728·R + 0.00089·R² (ITU-R P.371). Clamped to the model range 0..250. */
export function r12FromF107(phi: number): number {
  const a = 0.00089;
  const b = 0.728;
  const c = 63.7 - phi;
  const disc = b * b - 4 * a * c;
  const r = disc <= 0 ? 0 : (-b + Math.sqrt(disc)) / (2 * a);
  return Math.min(250, Math.max(0, r));
}

export function f107FromR12(r: number): number {
  return 63.7 + 0.728 * r + 0.00089 * r * r;
}

function monthKey(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function solarIndexFor(date: Date, snap: SpaceWeatherSnapshot | null): SolarIndex {
  if (!snap) return { r12: ASSUMED_R12, f107: null, basis: 'assumed', month: null, stale: true };
  const key = monthKey(date);
  const stale = date.getTime() - Date.parse(snap.retrievedAt) > 45 * 86400_000;

  if (snap.daily?.mean90 != null && snap.daily.mean90 > 0) {
    const t = Date.parse(snap.daily.time.endsWith('Z') ? snap.daily.time : `${snap.daily.time}Z`);
    if (Math.abs(date.getTime() - t) <= 45 * 86400_000) {
      return {
        r12: round1(r12FromF107(snap.daily.mean90)),
        f107: snap.daily.mean90,
        basis: 'observed-f107-90d',
        month: key,
        stale: false,
      };
    }
  }

  const pred = snap.predicted.find((p) => p.month === key);
  if (pred?.f107 != null && pred.f107 > 0) {
    return { r12: round1(r12FromF107(pred.f107)), f107: pred.f107, basis: 'predicted-f107', month: key, stale };
  }
  // Closest month with a predicted flux (e.g. the date is past the end of the prediction table).
  const withFlux = snap.predicted.filter((p) => p.f107 != null && p.f107 > 0);
  if (withFlux.length) {
    const nearest = withFlux.reduce((best, p) =>
      Math.abs(monthDiff(p.month, key)) < Math.abs(monthDiff(best.month, key)) ? p : best,
    );
    if (Math.abs(monthDiff(nearest.month, key)) <= 6) {
      return {
        r12: round1(r12FromF107(nearest.f107 as number)),
        f107: nearest.f107,
        basis: 'predicted-f107',
        month: nearest.month,
        stale,
      };
    }
  }
  // Average of the last observed monthly fluxes (up to 6) as a rough smoothed value.
  const obs = snap.observed.filter((o) => o.f107 != null && o.f107 > 0).slice(-6);
  if (obs.length) {
    const mean = obs.reduce((s, o) => s + (o.f107 as number), 0) / obs.length;
    return { r12: round1(r12FromF107(mean)), f107: round1(mean), basis: 'observed-f107', month: obs[obs.length - 1].month, stale };
  }
  return { r12: ASSUMED_R12, f107: null, basis: 'assumed', month: null, stale: true };
}

const KP_INTERVAL_MS = 3 * 3600_000;

/**
 * Kp for the 3-hour interval containing the given time: measured, estimated or forecast. Without
 * a value for that interval, the most recent value at or before it, if it is less than 6 hours
 * old; otherwise null.
 *
 * NOAA labels every remaining interval of the current day "estimated", including those that had
 * not started when the snapshot was downloaded; those are forecasts and are reported as such.
 */
export function kpAt(date: Date, snap: KpSeries | null): KpValue | null {
  if (!snap?.kp.length) return null;
  const now = date.getTime();
  const retrieved = Date.parse(snap.retrievedAt);
  const value = (k: SpaceWeatherSnapshot['kp'][number], start: number): KpValue => ({
    kp: k.kp,
    kind: k.kind === 'estimated' && start > retrieved ? 'predicted' : (k.kind ?? 'observed'),
  });
  let best: { k: SpaceWeatherSnapshot['kp'][number]; t: number } | null = null;
  for (const k of snap.kp) {
    const t = Date.parse(k.time.endsWith('Z') ? k.time : `${k.time}Z`);
    if (t <= now && now < t + KP_INTERVAL_MS) return value(k, t);
    if (t <= now && now - t < 6 * 3600_000) best = { k, t };
  }
  return best ? value(best.k, best.t) : null;
}

/**
 * What to tell the listener about geomagnetic storms at a given time (the app uses the actual
 * time, not a later time picked by the listener): a storm in the 3-hour
 * interval of that time (`kp`: measured, estimated or forecast), or one forecast to start within
 * `lookaheadMs`. `endMs` is the end of the run of consecutive storm intervals, or null when the
 * run lasts until the end of NOAA's forecast; `maxKp` is the highest Kp from the chosen time (or
 * the start) to that end.
 */
export type StormNotice =
  | { kind: 'now'; kp: KpValue; endMs: number | null; maxKp: number }
  | { kind: 'ahead'; startMs: number; endMs: number | null; maxKp: number };

export function stormNotice(
  date: Date,
  snap: KpSeries | null,
  minKp: number,
  lookaheadMs: number,
): StormNotice | null {
  if (!snap?.kp.length) return null;
  const now = date.getTime();
  const rows = snap.kp
    .map((k) => ({ t: Date.parse(k.time.endsWith('Z') ? k.time : `${k.time}Z`), kp: k.kp }))
    .sort((a, b) => a.t - b.t);
  /** The run of consecutive storm intervals starting at rows[first]. */
  const run = (first: number) => {
    let last = first;
    while (last + 1 < rows.length && rows[last + 1].t === rows[last].t + KP_INTERVAL_MS && rows[last + 1].kp >= minKp) last++;
    return {
      endMs: last + 1 < rows.length ? rows[last].t + KP_INTERVAL_MS : null,
      maxKp: Math.max(...rows.slice(first, last + 1).map((r) => r.kp)),
    };
  };
  const current = kpAt(date, snap);
  if (current && current.kp >= minKp) {
    const i = rows.findIndex((r) => r.t <= now && now < r.t + KP_INTERVAL_MS);
    // Without a value for this very interval (an older value still counts), no end is known.
    return { kind: 'now', kp: current, ...(i >= 0 ? run(i) : { endMs: null, maxKp: current.kp }) };
  }
  const first = rows.findIndex((r) => r.t > now && r.t < now + lookaheadMs && r.kp >= minKp);
  return first < 0 ? null : { kind: 'ahead', startMs: rows[first].t, ...run(first) };
}

function monthDiff(a: string, b: string): number {
  const [ya, ma] = a.split('-').map(Number);
  const [yb, mb] = b.split('-').map(Number);
  return (ya - yb) * 12 + (ma - mb);
}

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

/**
 * Space-weather snapshot construction, independent of the network so it can be tested.
 * Input: the raw JSON documents of the four NOAA SWPC products (see update-space-weather.ts).
 * Values that are missing, negative or non-numeric become null; nothing is filled in.
 */
import type { DataMeta } from '../../src/data/meta';
import type { KpKind, SpaceWeatherSnapshot } from '../../src/spaceweather/index';

export interface SwpcDocuments {
  observed: unknown;
  predicted: unknown;
  flux: unknown;
  kp: unknown;
}

const num = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : null);
const rows = (x: unknown): Record<string, unknown>[] =>
  Array.isArray(x) ? (x.filter((r) => r && typeof r === 'object' && !Array.isArray(r)) as Record<string, unknown>[]) : [];

type KpRow = SpaceWeatherSnapshot['kp'][number];

const KP_KINDS: readonly unknown[] = ['observed', 'estimated', 'predicted'] satisfies KpKind[];
const kpKind = (x: unknown): KpKind | undefined => (KP_KINDS.includes(x) ? (x as KpKind) : undefined);

/**
 * Kp rows from either NOAA product (the measured index, or the measured index with NOAA's
 * estimate and 3-day forecast), as an array of objects or (older format) rows with a header row.
 * The forecast product labels each row "observed", "estimated" or "predicted"; that label is kept.
 */
export function parseKp(kp: unknown): KpRow[] {
  const out: KpRow[] = [];
  if (!Array.isArray(kp)) return out;
  for (const row of kp) {
    if (Array.isArray(row)) {
      const k = Number(row[1]);
      if (typeof row[0] === 'string' && row[1] !== null && row[1] !== '' && Number.isFinite(k)) {
        const kind = kpKind(row[2]);
        out.push({ time: row[0].replace(' ', 'T'), kp: k, ...(kind ? { kind } : {}) });
      }
    } else if (row && typeof row === 'object') {
      const r = row as Record<string, unknown>;
      const raw = r.Kp ?? r.kp_index ?? r.kp;
      const k = Number(raw);
      if (typeof r.time_tag === 'string' && raw !== null && raw !== undefined && Number.isFinite(k)) {
        const kind = kpKind(r.observed);
        out.push({ time: r.time_tag, kp: k, ...(kind ? { kind } : {}) });
      }
    }
  }
  return out;
}

/** Measured Kp older than this before the download is dropped; forecasts are all kept. */
const KP_HISTORY_MS = 48 * 3600_000;

function recentKp(rows: KpRow[], retrievedAt: string): KpRow[] {
  const ret = Date.parse(retrievedAt);
  if (!Number.isFinite(ret)) return rows.slice(-40);
  return rows.filter((r) => Date.parse(r.time.endsWith('Z') ? r.time : `${r.time}Z`) >= ret - KP_HISTORY_MS);
}

export function buildSnapshot(docs: SwpcDocuments, retrievedAt: string): SpaceWeatherSnapshot {
  const observed = rows(docs.observed);
  const predicted = rows(docs.predicted);
  if (observed.length < 12 || predicted.length < 1) throw new Error('unexpected solar-cycle data');
  const flux = rows(docs.flux);
  const daily = flux.find((f) => num(f.ninety_day_mean) !== null) ?? flux[0];
  return {
    formatVersion: 1,
    retrievedAt,
    source: {
      name: 'NOAA Space Weather Prediction Center (SWPC)',
      url: 'https://www.swpc.noaa.gov/',
      license: 'Public domain (U.S. Government work)',
    },
    observed: observed.slice(-24).map((o) => ({ month: String(o['time-tag']), ssn: num(o.ssn), f107: num(o['f10.7']) })),
    predicted: predicted.map((p) => ({
      month: String(p['time-tag']),
      ssn: num(p.predicted_ssn),
      f107: num(p['predicted_f10.7']),
    })),
    ...(daily && num(daily.flux) !== null
      ? { daily: { time: String(daily.time_tag), flux: num(daily.flux) as number, mean90: num(daily.ninety_day_mean) } }
      : {}),
    kp: recentKp(parseKp(docs.kp), retrievedAt),
  };
}

export function metaAfterSpaceWeather(meta: DataMeta, now: string, error?: string): DataMeta {
  return error
    ? { ...meta, spaceWeather: { ...(meta.spaceWeather ?? {}), status: 'failed', lastAttempt: now, lastError: error } }
    : { ...meta, spaceWeather: { status: 'ok', updatedAt: now, lastAttempt: now } };
}

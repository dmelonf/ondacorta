/**
 * Coverage maps: the reception of one transmission at every node of a grid (coverage-grid.ts),
 * computed exactly as the point predictions are (src/worker/engine-host.ts, forecast): one VOACAP
 * run at 1 kW from the transmitter to the node at the operating frequency, with the documented
 * antenna's pattern inside VOACAP when there is one (voacapTxGain), then the transmission's
 * power and the generic antenna added (estimateFromReference). The long path is evaluated beyond
 * LONG_PATH_MIN_KM, as for any receiver. The map is a set of point predictions; it adds no
 * physics of its own (no interpolation, no ray tracing).
 *
 * What does not depend on the receiving point is reused across the grid: the month's ionospheric
 * coefficients (loaded once per worker) and the antenna pattern (txPattern's cache).
 */
import type { LatLon } from '../geo/geodesy';
import { targetPoint, voacapTxGain, type AntennaModel } from './antenna';
import {
  BANDWIDTH_DB,
  NOISE_ENVIRONMENTS,
  ReceptionModel,
  estimateFromReference,
  snrExceedance,
  type NoiseEnvironment,
  type PowerInput,
  type ReceptionEstimate,
  type TxGainInput,
} from './reception';
import {
  COVERAGE_FIELDS,
  EXTRA_THRESHOLDS_DBHZ,
  smallestRegionContaining,
  type CoverageChunk,
  type CoverageField,
  type RegionId,
} from './coverage-grid';

/** Everything a coverage computation needs besides the receiving points; structured-cloneable. */
export interface CoverageJob {
  tx: LatLon;
  freqMHz: number;
  antenna: AntennaModel;
  power: PowerInput;
  month: number;
  ssn: number;
  /** UTC hour of the evaluation (the middle of the hour shown: h + 0.5). */
  utcHour: number;
  noise: NoiseEnvironment;
}

/** The node values of one estimate (NaN everywhere without an estimate). */
export function estimateValues(est: ReceptionEstimate | null): Record<CoverageField, number> & { mode: string } {
  const out = {} as Record<CoverageField, number> & { mode: string };
  if (!est) {
    for (const f of COVERAGE_FIELDS) out[f] = NaN;
    out.mode = '';
    return out;
  }
  const has = Number.isFinite(est.snrDb);
  const rel = (dbHz: number) =>
    has ? snrExceedance(est.snrDb, est.voacapLowerDecileDb, est.voacapUpperDecileDb, dbHz - BANDWIDTH_DB) : 0;
  out.snrDb = est.snrDb;
  out.reliability = est.reliability;
  out.reliabilityVoacap = est.reliabilityVoacap;
  out.rel46 = rel(EXTRA_THRESHOLDS_DBHZ.rel46);
  out.rel67 = rel(EXTRA_THRESHOLDS_DBHZ.rel67);
  out.rel73 = rel(EXTRA_THRESHOLDS_DBHZ.rel73);
  out.lowerDecileDb = has ? est.voacapLowerDecileDb : NaN;
  out.upperDecileDb = has ? est.voacapUpperDecileDb : NaN;
  out.signalDbw = est.signalDbw;
  out.fieldDbuV = est.fieldDbuV;
  out.noiseDbw = est.noiseDbw;
  out.takeoffDeg = est.takeoffDeg;
  out.distanceKm = est.distanceKm;
  out.mufMHz = est.mufMHz;
  out.mufDay = est.mufDay;
  out.txGainDbi = est.txGainDbi;
  out.longPath = est.path === 'long' ? 1 : 0;
  out.mode = est.mode;
  return out;
}

/** The point prediction for one receiving point, as the forecast computes it. */
export function coverageEstimate(model: ReceptionModel, job: CoverageJob, rx: LatLon): ReceptionEstimate | null {
  const f = job.freqMHz;
  const g = voacapTxGain(job.antenna);
  const txGains = g ? new Map<number, TxGainInput>([[f, { key: g.key, gainDbi: g.gainDbi }]]) : undefined;
  try {
    const ref = model.reference({
      tx: job.tx,
      rx,
      month: job.month,
      ssn: job.ssn,
      utcHour: job.utcHour,
      freqsMHz: [f],
      noiseDbwAt3MHz: NOISE_ENVIRONMENTS[job.noise],
      ...(txGains ? { txGains } : {}),
    });
    return estimateFromReference(ref, f, job.antenna, job.power);
  } catch {
    // A receiving point VOACAP cannot handle (e.g. at the transmitter itself): no value.
    return null;
  }
}

/** Values at the given nodes (their coordinates in lats/lons). The model must hold the job's month. */
export function computeCoverageChunk(
  model: ReceptionModel,
  job: CoverageJob,
  nodes: Int32Array,
  lats: Float64Array,
  lons: Float64Array,
): CoverageChunk {
  const n = nodes.length;
  const values = {} as Record<CoverageField, Float32Array>;
  for (const f of COVERAGE_FIELDS) values[f] = new Float32Array(n);
  const modes: string[] = new Array<string>(n);
  for (let k = 0; k < n; k++) {
    const v = estimateValues(coverageEstimate(model, job, { lat: lats[k], lon: lons[k] }));
    for (const f of COVERAGE_FIELDS) values[f][k] = v[f];
    modes[k] = v.mode;
  }
  return { nodes, values, modes };
}

/**
 * The region shown first: the smallest predefined region containing the representative point of
 * the transmission's target area; for a target without one (a domestic or worldwide service),
 * the one containing the transmitter.
 */
export function defaultRegionFor(target: string, tx: LatLon): RegionId {
  const p = target && target !== 'Glo' ? targetPoint(target) : null;
  if (target === 'Glo') return 'world';
  return smallestRegionContaining(p ?? tx);
}

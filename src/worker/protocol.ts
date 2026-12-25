/** Messages exchanged between the UI and the prediction worker. */
import type { NoiseEnvironment, QualityLevel } from '../propagation/reception';
import type { Programme } from '../ranking/rank';
import type { KpSeries, KpValue, SolarIndex } from '../spaceweather';
import type { AntennaModel, PowerAssumption } from '../propagation/antenna';
import type { CoverageChunk } from '../propagation/coverage-grid';
import type { CoverageJob } from '../propagation/coverage';

export interface RankRequest {
  type: 'rank';
  reqId: number;
  timeMs: number;
  rx: { lat: number; lon: number };
  noise: NoiseEnvironment;
  includeOther: boolean;
  /** Also list irregular, long-unconfirmed and unknown-location transmissions. */
  includeUncertain?: boolean;
}

export interface ForecastRequest {
  type: 'forecast';
  reqId: number;
  entryId: number;
  fromMs: number;
  rx: { lat: number; lon: number };
  noise: NoiseEnvironment;
}

/** Estimated reception for broadcasts at given times (the station search). */
export interface SlotsRequest {
  type: 'slots';
  reqId: number;
  /** Broadcasts: an entry of ScheduleData.entries and one occurrence of it (ms, UTC). */
  items: { entryId: number; startMs: number; endMs: number }[];
  rx: { lat: number; lon: number };
  noise: NoiseEnvironment;
}

/**
 * The programme a broadcast belongs to at a given time, as the listing at that time would show it
 * (the station search opens the same details as the listing).
 */
export interface ProgrammeRequest {
  type: 'programme';
  reqId: number;
  entryId: number;
  timeMs: number;
  rx: { lat: number; lon: number };
  noise: NoiseEnvironment;
  includeOther: boolean;
}

/**
 * What a coverage map of one transmission needs from the schedule and the space weather, for the
 * 24 hours of the UTC day containing timeMs (EngineHost.coverageSetup).
 */
export interface CoverageSetupRequest {
  type: 'coverageSetup';
  reqId: number;
  entryId: number;
  timeMs: number;
}

export interface InitRequest {
  type: 'init';
  baseUrl: string;
}

export type WorkerRequest = InitRequest | RankRequest | ForecastRequest | SlotsRequest | ProgrammeRequest | CoverageSetupRequest;

export interface TransmissionAssumptions {
  antenna: AntennaModel;
  power: PowerAssumption;
}

/** What the details of a programme need besides the programme: its time and how it was predicted. */
export interface RankContext {
  timeMs: number;
  /** Assumptions per entry id used for the programmes. */
  assumptions: Record<number, TransmissionAssumptions>;
  solar: SolarIndex;
  /** Kp for the requested time (measured, estimated or forecast), if known. */
  kp: KpValue | null;
}

export interface RankResponse extends RankContext {
  type: 'rank';
  reqId: number;
  programmes: Programme[];
  /**
   * NOAA's Kp values (measured, estimated, forecast), for the storm notice. That notice follows
   * the actual time, not the requested one, so the page computes it from its own clock.
   */
  kpSeries: KpSeries | null;
  elapsedMs: number;
}

export interface ForecastHour {
  timeMs: number;
  /** The station is on this frequency during some part of the hour, in any language. */
  onAir: boolean;
  /** The parts of the hour on air, as [start, end) fractions of the hour, sorted and merged. */
  onAirSpans: [number, number][];
  snrDb: number | null;
  quality: QualityLevel | null;
}

export interface ForecastResponse {
  type: 'forecast';
  reqId: number;
  entryId: number;
  hours: ForecastHour[];
}

/**
 * The range of the hourly predictions over one broadcast (see EngineHost.slots): the best and
 * the worst level, and the best median SNR (dB in 5 kHz).
 */
export interface SlotEstimate {
  best: QualityLevel;
  worst: QualityLevel;
  snrDb: number;
  /** Lowest and highest probability of reception over the broadcast (VOACAP's reliability, 0–1); NaN without one. */
  relMin: number;
  relMax: number;
}

export interface ProgrammeResponse extends RankContext {
  type: 'programme';
  reqId: number;
  /** null when the broadcast is not on the air at that time. */
  programme: Programme | null;
}

export interface SlotsResponse {
  type: 'slots';
  reqId: number;
  /** One per requested item, in order; null when no estimate is possible. */
  estimates: (SlotEstimate | null)[];
}

/** One hour of a coverage map's day. */
export interface CoverageHour {
  /** Start of the hour (ms, UTC); the map is evaluated at its middle. */
  timeMs: number;
  utcHour: number;
  month: number;
  /** Smoothed sunspot number used (R12, as for the point predictions at that time). */
  ssn: number;
  /**
   * Whether the physical transmission (same site, frequency and antenna, any programme) is on air
   * during some part of the hour, and which parts.
   */
  onAir: boolean;
  onAirSpans: [number, number][];
}

export interface CoverageSetupResponse {
  type: 'coverageSetup';
  reqId: number;
  entryId: number;
  /** null when the transmitter's location is not usable (no map). */
  setup: {
    tx: { lat: number; lon: number };
    freqMHz: number;
    assumptions: TransmissionAssumptions;
    /** Key of the documented pattern used inside VOACAP, or null for the generic antenna. */
    patternKey: string | null;
    dayStartMs: number;
    hours: CoverageHour[];
  } | null;
}

export interface ReadyResponse {
  type: 'ready';
}

export interface ErrorResponse {
  type: 'error';
  reqId?: number;
  message: string;
}

export type WorkerResponse =
  | ReadyResponse
  | RankResponse
  | ForecastResponse
  | SlotsResponse
  | ProgrammeResponse
  | CoverageSetupResponse
  | ErrorResponse;

// --- Coverage workers (src/worker/coverage.worker.ts) ------------------------------------------

/** Nodes of a coverage grid to compute: their indices and coordinates. */
export interface CoverageChunkRequest {
  type: 'chunk';
  jobId: number;
  chunkId: number;
  job: CoverageJob;
  nodes: Int32Array;
  lats: Float64Array;
  lons: Float64Array;
}

export type CoverageWorkerRequest = { type: 'init'; baseUrl: string } | CoverageChunkRequest;

export type CoverageWorkerResponse =
  | { type: 'ready' }
  | { type: 'chunk'; jobId: number; chunkId: number; chunk: CoverageChunk; elapsedMs: number }
  | { type: 'error'; jobId?: number; chunkId?: number; message: string };

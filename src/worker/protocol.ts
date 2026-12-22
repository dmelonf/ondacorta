/** Messages exchanged between the UI and the prediction worker. */
import type { NoiseEnvironment, QualityLevel } from '../propagation/reception';
import type { Programme } from '../ranking/rank';
import type { KpSeries, KpValue, SolarIndex } from '../spaceweather';
import type { AntennaModel, PowerAssumption } from '../propagation/antenna';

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

export interface InitRequest {
  type: 'init';
  baseUrl: string;
}

export type WorkerRequest = InitRequest | RankRequest | ForecastRequest | SlotsRequest;

export interface TransmissionAssumptions {
  antenna: AntennaModel;
  power: PowerAssumption;
}

export interface RankResponse {
  type: 'rank';
  reqId: number;
  timeMs: number;
  programmes: Programme[];
  /** Assumptions per entry id used for the programmes above. */
  assumptions: Record<number, TransmissionAssumptions>;
  solar: SolarIndex;
  /** Kp for the requested time (measured, estimated or forecast), if known. */
  kp: KpValue | null;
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
}

export interface SlotsResponse {
  type: 'slots';
  reqId: number;
  /** One per requested item, in order; null when no estimate is possible. */
  estimates: (SlotEstimate | null)[];
}

export interface ReadyResponse {
  type: 'ready';
}

export interface ErrorResponse {
  type: 'error';
  reqId?: number;
  message: string;
}

export type WorkerResponse = ReadyResponse | RankResponse | ForecastResponse | SlotsResponse | ErrorResponse;

/** Messages exchanged between the UI and the prediction worker. */
import type { NoiseEnvironment, QualityLevel } from '../propagation/reception';
import type { Programme } from '../ranking/rank';
import type { KpValue, SolarIndex, StormNotice } from '../spaceweather';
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

export interface InitRequest {
  type: 'init';
  baseUrl: string;
}

export type WorkerRequest = InitRequest | RankRequest | ForecastRequest;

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
  /** Geomagnetic storm at the requested time, or forecast within STORM_LOOKAHEAD_H hours. */
  storm: StormNotice | null;
  elapsedMs: number;
}

export interface ForecastHour {
  timeMs: number;
  onAir: boolean;
  snrDb: number | null;
  quality: QualityLevel | null;
}

export interface ForecastResponse {
  type: 'forecast';
  reqId: number;
  entryId: number;
  hours: ForecastHour[];
}

export interface ReadyResponse {
  type: 'ready';
}

export interface ErrorResponse {
  type: 'error';
  reqId?: number;
  message: string;
}

export type WorkerResponse = ReadyResponse | RankResponse | ForecastResponse | ErrorResponse;

/** React bindings for the prediction worker and the static data files. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { DATA_PATHS } from '../config/app';
import { decodeSchedule, type ScheduleFile } from '../data/schedule-file';
import type { ScheduleData } from '../data/types';
import type { DataMeta } from '../data/meta';
import type { NoiseEnvironment } from '../propagation/reception';
import type {
  CoverageSetupResponse,
  ForecastResponse,
  ProgrammeRequest,
  ProgrammeResponse,
  RankResponse,
  SlotsRequest,
  SlotsResponse,
  WorkerRequest,
  WorkerResponse,
} from '../worker/protocol';

const base = import.meta.env.BASE_URL;

type Pending = { resolve: (r: WorkerResponse) => void; reject: (e: Error) => void };
type Addressed = Extract<WorkerRequest, { reqId: number }>;
type WithoutReqId<T> = T extends unknown ? Omit<T, 'reqId'> : never;

class WorkerClient {
  private readonly worker: Worker;
  private readonly pending = new Map<number, Pending>();
  private nextId = 1;
  readonly ready: Promise<void>;

  constructor() {
    this.worker = new Worker(new URL('../worker/predict.worker.ts', import.meta.url), { type: 'module' });
    let resolveReady!: () => void;
    let rejectReady!: (e: Error) => void;
    this.ready = new Promise((res, rej) => {
      resolveReady = res;
      rejectReady = rej;
    });
    this.worker.onmessage = (ev: MessageEvent<WorkerResponse>) => {
      const m = ev.data;
      if (m.type === 'ready') return resolveReady();
      if (m.type === 'error' && m.reqId === undefined) return rejectReady(new Error(m.message));
      const id = 'reqId' in m ? m.reqId : undefined;
      if (id === undefined) return;
      const p = this.pending.get(id);
      if (!p) return;
      this.pending.delete(id);
      if (m.type === 'error') p.reject(new Error(m.message));
      else p.resolve(m);
    };
    this.worker.onerror = (e) => rejectReady(new Error(e.message || 'worker error'));
    this.post({ type: 'init', baseUrl: new URL(base, location.href).href });
  }

  private post(m: WorkerRequest): void {
    this.worker.postMessage(m);
  }

  request<T extends WorkerResponse>(m: WithoutReqId<Addressed>): Promise<T> {
    const reqId = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(reqId, { resolve: resolve as (r: WorkerResponse) => void, reject });
      this.post({ ...m, reqId } as Addressed);
    });
  }
}

let client: WorkerClient | null = null;
function getClient(): WorkerClient {
  client ??= new WorkerClient();
  return client;
}

export function useScheduleData(): { data: ScheduleData | null; meta: DataMeta | null; error: boolean; retry: () => void } {
  const [data, setData] = useState<ScheduleData | null>(null);
  const [meta, setMeta] = useState<DataMeta | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    setError(false);
    Promise.all([
      fetch(base + DATA_PATHS.schedule).then((r) => {
        if (!r.ok) throw new Error('schedule');
        return r.json() as Promise<ScheduleFile>;
      }),
      fetch(base + DATA_PATHS.meta)
        .then((r) => (r.ok ? (r.json() as Promise<DataMeta>) : null))
        .catch(() => null),
    ])
      .then(([file, m]) => {
        if (!alive) return;
        setData(decodeSchedule(file));
        setMeta(m);
      })
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, [attempt]);
  return { data, meta, error, retry: () => setAttempt((a) => a + 1) };
}

export interface RankParams {
  timeMs: number;
  rx: { lat: number; lon: number };
  noise: NoiseEnvironment;
  includeOther: boolean;
  includeUncertain: boolean;
}

/** Latest ranking for the given parameters; stale responses are discarded. */
export function useRanking(params: RankParams | null): { result: RankResponse | null; busy: boolean; error: string | null } {
  const [result, setResult] = useState<RankResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  const key = params ? JSON.stringify(params) : '';
  useEffect(() => {
    if (!params) return;
    const my = ++seq.current;
    setBusy(true);
    const c = getClient();
    c.ready
      .then(() => c.request<RankResponse>({ type: 'rank', ...params }))
      .then((r) => {
        if (my !== seq.current) return;
        setResult(r);
        setError(null);
      })
      .catch((e: Error) => my === seq.current && setError(e.message))
      .finally(() => my === seq.current && setBusy(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { result, busy, error };
}

export function useForecast(): (entryId: number, fromMs: number, rx: { lat: number; lon: number }, noise: NoiseEnvironment) => Promise<ForecastResponse> {
  return useCallback((entryId, fromMs, rx, noise) => {
    const c = getClient();
    return c.ready.then(() => c.request<ForecastResponse>({ type: 'forecast', entryId, fromMs, rx, noise }));
  }, []);
}

export type SlotItem = SlotsRequest['items'][number];

/** Estimated reception for broadcasts at given times (the station search). */
export function useSlotEstimates(): (items: SlotItem[], rx: { lat: number; lon: number }, noise: NoiseEnvironment) => Promise<SlotsResponse> {
  return useCallback((items, rx, noise) => {
    const c = getClient();
    return c.ready.then(() => c.request<SlotsResponse>({ type: 'slots', items, rx, noise }));
  }, []);
}

/** The programme of a broadcast at a time, as the listing then would show it (the station search's details). */
export function requestProgramme(req: Omit<ProgrammeRequest, 'type' | 'reqId'>): Promise<ProgrammeResponse> {
  const c = getClient();
  return c.ready.then(() => c.request<ProgrammeResponse>({ type: 'programme', ...req }));
}

/** What a coverage map of a transmission needs (the prediction worker's EngineHost.coverageSetup). */
export function requestCoverageSetup(entryId: number, timeMs: number): Promise<CoverageSetupResponse> {
  const c = getClient();
  return c.ready.then(() => c.request<CoverageSetupResponse>({ type: 'coverageSetup', entryId, timeMs }));
}

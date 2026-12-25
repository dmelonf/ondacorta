/**
 * The coverage workers (src/worker/coverage.worker.ts) and the jobs given to them.
 *
 * A map is computed in chunks of nodes, coarse passes first (coverage-grid.ts), spread over a few
 * workers that each take the next chunk when they finish one, so the first, rough map appears
 * after a small fraction of the work. A new request supersedes the running one: its remaining
 * chunks are dropped, and the chunks already being computed (a few tens of milliseconds) are
 * ignored when they come back. Finished maps are kept (least recently used first out), so
 * going back to an hour or a region shows it at once.
 */
import {
  emptyResult,
  mergeChunk,
  nodeLatLon,
  progressiveOrder,
  type CoverageGridResult,
  type GridSpec,
} from '../../propagation/coverage-grid';
import type { CoverageJob } from '../../propagation/coverage';
import type { CoverageWorkerRequest, CoverageWorkerResponse } from '../../worker/protocol';

/** Nodes per chunk: small in the first pass for a quick first map, larger afterwards. */
const FIRST_PASS_CHUNK = 48;
const CHUNK = 192;
/** Finished maps kept (about 1 MB each for the world at 2°). */
const CACHE_SIZE = 24;

interface Slot {
  worker: Worker;
  ready: Promise<void>;
  busy: boolean;
}

interface Running {
  jobId: number;
  key: string;
  job: CoverageJob;
  result: CoverageGridResult;
  queue: { nodes: Int32Array; lats: Float64Array; lons: Float64Array }[];
  inFlight: number;
  onProgress: (r: CoverageGridResult) => void;
  resolve: (r: CoverageGridResult) => void;
  reject: (e: Error) => void;
  computeMs: number;
  startedMs: number;
}

export interface CoverageTiming {
  /** Wall-clock time of the last finished map (ms), the summed worker time, and the worker count. */
  wallMs: number;
  workerMs: number;
  workers: number;
}

export class CoveragePool {
  private readonly slots: Slot[] = [];
  private readonly cache = new Map<string, CoverageGridResult>();
  private running: Running | null = null;
  private nextJob = 1;
  lastTiming: CoverageTiming | null = null;

  constructor(size = defaultPoolSize()) {
    const baseUrl = new URL(import.meta.env.BASE_URL, location.href).href;
    for (let i = 0; i < size; i++) {
      const worker = new Worker(new URL('../../worker/coverage.worker.ts', import.meta.url), { type: 'module' });
      let resolveReady!: () => void;
      const slot: Slot = { worker, ready: new Promise<void>((r) => (resolveReady = r)), busy: false };
      worker.onmessage = (ev: MessageEvent<CoverageWorkerResponse>) => {
        const m = ev.data;
        if (m.type === 'ready') return resolveReady();
        slot.busy = false;
        this.receive(m);
        this.dispatch();
      };
      worker.onerror = (e) => {
        slot.busy = false;
        this.fail(new Error(e.message || 'coverage worker error'));
      };
      worker.postMessage({ type: 'init', baseUrl } satisfies CoverageWorkerRequest);
      this.slots.push(slot);
    }
  }

  get size(): number {
    return this.slots.length;
  }

  /** A finished map, if it is in the cache. */
  cached(key: string): CoverageGridResult | undefined {
    const r = this.cache.get(key);
    if (r) {
      this.cache.delete(key);
      this.cache.set(key, r);
    }
    return r;
  }

  /**
   * Computes a map (or returns it from the cache), calling onProgress as chunks arrive. Supersedes
   * any running map, whose promise is rejected with an AbortError.
   */
  run(key: string, job: CoverageJob, grid: GridSpec, onProgress: (r: CoverageGridResult) => void): Promise<CoverageGridResult> {
    const hit = this.cached(key);
    this.cancel();
    if (hit) return Promise.resolve(hit);
    const { order, passStart } = progressiveOrder(grid);
    const queue: Running['queue'] = [];
    const first = passStart[1] ?? order.length;
    for (let k = 0; k < order.length; ) {
      const size = k < first ? FIRST_PASS_CHUNK : CHUNK;
      const end = Math.min(order.length, k < first ? Math.min(first, k + size) : k + size);
      const nodes = order.slice(k, end);
      const lats = new Float64Array(nodes.length), lons = new Float64Array(nodes.length);
      nodes.forEach((n, j) => {
        const p = nodeLatLon(grid, n);
        lats[j] = p.lat;
        lons[j] = p.lon;
      });
      queue.push({ nodes, lats, lons });
      k = end;
    }
    return new Promise<CoverageGridResult>((resolve, reject) => {
      this.running = {
        jobId: this.nextJob++,
        key,
        job,
        result: emptyResult(grid),
        queue,
        inFlight: 0,
        onProgress,
        resolve,
        reject,
        computeMs: 0,
        startedMs: performance.now(),
      };
      this.dispatch();
    });
  }

  /** Stops the running map (its promise is rejected with an AbortError). */
  cancel(): void {
    const r = this.running;
    if (!r) return;
    this.running = null;
    r.reject(new DOMException('superseded', 'AbortError'));
  }

  dispose(): void {
    this.cancel();
    for (const s of this.slots) s.worker.terminate();
    this.slots.length = 0;
  }

  private dispatch(): void {
    const r = this.running;
    if (!r) return;
    for (const slot of this.slots) {
      if (slot.busy || !r.queue.length) continue;
      const c = r.queue.shift()!;
      slot.busy = true;
      r.inFlight++;
      const msg: CoverageWorkerRequest = { type: 'chunk', jobId: r.jobId, chunkId: 0, job: r.job, ...c };
      void slot.ready.then(() => slot.worker.postMessage(msg));
    }
  }

  private receive(m: Exclude<CoverageWorkerResponse, { type: 'ready' }>): void {
    const r = this.running;
    if (!r || m.jobId !== r.jobId) return;
    if (m.type === 'error') return this.fail(new Error(m.message));
    r.inFlight--;
    r.computeMs += m.elapsedMs;
    mergeChunk(r.result, m.chunk);
    r.onProgress(r.result);
    if (!r.queue.length && r.inFlight === 0) {
      this.running = null;
      this.lastTiming = { wallMs: performance.now() - r.startedMs, workerMs: r.computeMs, workers: this.slots.length };
      this.cache.set(r.key, r.result);
      while (this.cache.size > CACHE_SIZE) this.cache.delete(this.cache.keys().next().value!);
      r.resolve(r.result);
    }
  }

  private fail(e: Error): void {
    const r = this.running;
    if (!r) return;
    this.running = null;
    r.reject(e);
  }
}

/** One worker per spare core, at most four (the interface keeps the main thread). */
export function defaultPoolSize(): number {
  const cores = typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 2;
  return Math.max(1, Math.min(4, cores - 1));
}

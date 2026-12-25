/// <reference lib="webworker" />
/**
 * Coverage worker: computes the nodes of a coverage map (src/propagation/coverage.ts). Several run
 * in parallel (src/ui/coverage/pool.ts); each needs only the month's ionospheric coefficients,
 * not the schedule, since the request carries the transmission's antenna and power assumptions as
 * the prediction worker gave them.
 */
import { DATA_PATHS } from '../config/app';
import { computeCoverageChunk } from '../propagation/coverage';
import { ReceptionModel } from '../propagation/reception';
import { parseIonoMonth } from '../propagation/voacap';
import type { CoverageWorkerRequest, CoverageWorkerResponse } from './protocol';

const model = new ReceptionModel();
const loading = new Map<number, Promise<void>>();
let base = '';

const post = (m: CoverageWorkerResponse) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m);

function ensureMonth(month: number): Promise<void> {
  if (model.hasMonth(month)) return Promise.resolve();
  let p = loading.get(month);
  if (!p) {
    p = fetch(base + DATA_PATHS.iono(month))
      .then((r) => {
        if (!r.ok) throw new Error(`${DATA_PATHS.iono(month)}: HTTP ${r.status}`);
        return r.arrayBuffer();
      })
      .then((buf) => model.addMonth(parseIonoMonth(buf)));
    p.catch(() => loading.delete(month));
    loading.set(month, p);
  }
  return p;
}

self.onmessage = async (ev: MessageEvent<CoverageWorkerRequest>) => {
  const msg = ev.data;
  if (msg.type === 'init') {
    base = msg.baseUrl.endsWith('/') ? msg.baseUrl : `${msg.baseUrl}/`;
    post({ type: 'ready' });
    return;
  }
  try {
    await ensureMonth(msg.job.month);
    const t0 = performance.now();
    const chunk = computeCoverageChunk(model, msg.job, msg.nodes, msg.lats, msg.lons);
    post({ type: 'chunk', jobId: msg.jobId, chunkId: msg.chunkId, chunk, elapsedMs: performance.now() - t0 });
  } catch (err) {
    post({ type: 'error', jobId: msg.jobId, chunkId: msg.chunkId, message: (err as Error).message });
  }
};

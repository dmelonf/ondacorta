/// <reference lib="webworker" />
/** Web Worker entry: runs all propagation calculations off the main thread. */
import { EngineHost } from './engine-host';
import type { WorkerRequest, WorkerResponse } from './protocol';

let host: EngineHost | null = null;
let ready: Promise<void> | null = null;

const post = (m: WorkerResponse) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m);

self.onmessage = async (ev: MessageEvent<WorkerRequest>) => {
  const msg = ev.data;
  try {
    if (msg.type === 'init') {
      const base = msg.baseUrl.endsWith('/') ? msg.baseUrl : `${msg.baseUrl}/`;
      host = new EngineHost(
        async <T>(path: string) => {
          const r = await fetch(base + path);
          if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
          return (await r.json()) as T;
        },
        async (path: string) => {
          const r = await fetch(base + path);
          if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
          return r.arrayBuffer();
        },
      );
      ready = host.init();
      await ready;
      post({ type: 'ready' });
      return;
    }
    if (!host || !ready) throw new Error('worker not initialised');
    await ready;
    if (msg.type === 'rank') post(await host.rank(msg));
    else if (msg.type === 'forecast') post(await host.forecast(msg));
    else if (msg.type === 'slots') post(await host.slots(msg));
    else if (msg.type === 'programme') post(await host.programme(msg));
    else if (msg.type === 'coverageSetup') post(await host.coverageSetup(msg));
  } catch (err) {
    post({ type: 'error', reqId: 'reqId' in msg ? msg.reqId : undefined, message: (err as Error).message });
  }
};

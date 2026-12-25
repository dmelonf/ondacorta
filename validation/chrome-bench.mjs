/**
 * Drives validation/coverage-bench.html in headless Chrome over the DevTools protocol, with CPU
 * throttling (1×, 4×, 6×), and prints the timings. Needs the dev server (npx vite --port 5199)
 * and Google Chrome.
 *
 *   node validation/chrome-bench.mjs [--port 5199]
 */
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const port = process.argv.includes('--port') ? process.argv[process.argv.indexOf('--port') + 1] : '5199';
const debugPort = 9333;
const profile = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'oc-chrome-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function target() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(200);
  }
  throw new Error('no Chrome');
}

const ws = new WebSocket(await target());
await new Promise((r) => (ws.onopen = r));
let id = 0;
const pending = new Map();
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    pending.get(m.id)(m);
    pending.delete(m.id);
  }
};
const send = (method, params = {}, sessionId) =>
  new Promise((resolve) => {
    const i = ++id;
    pending.set(i, resolve);
    ws.send(JSON.stringify({ id: i, method, params, ...(sessionId ? { sessionId } : {}) }));
  });

async function run(rate, what, khz) {
  await send('Emulation.setCPUThrottlingRate', { rate });
  await send('Page.navigate', { url: `http://localhost:${port}/ondacorta/validation/coverage-bench.html?what=${what}&khz=${khz}` });
  for (let i = 0; i < 600; i++) {
    await sleep(500);
    const r = await send('Runtime.evaluate', { expression: 'JSON.stringify(window.__bench ?? null)', returnByValue: true });
    const v = r.result?.result?.value;
    if (v && v !== 'null') return JSON.parse(v);
  }
  throw new Error('timeout');
}

await send('Page.enable');
await send('Runtime.enable');
const cores = (await send('Runtime.evaluate', { expression: 'navigator.hardwareConcurrency', returnByValue: true })).result.result.value;
console.log(`Chrome headless, ${cores} logical cores`);
for (const rate of [1, 4, 6]) {
  const r = await run(rate, 'main', 15770);
  console.log(`CPU ×${rate} main thread: ${Object.entries(r).filter(([k]) => k !== 'memoryMB').map(([k, v]) => `${k} ${v.nodes} nodes ${v.ms.toFixed(0)} ms (${v.msPerNode.toFixed(3)} ms/node)`).join('; ')}; heap ${r.memoryMB?.toFixed(1)} MB`);
}
for (const rate of [1, 4]) {
  const r = await run(rate, 'pool', 15770);
  console.log(`CPU ×${rate} worker pool: ${Object.entries(r).filter(([k]) => k !== 'memoryMB').map(([k, v]) => `${k} (${v.workers} workers) ${v.nodes} nodes: first ${v.firstMs?.toFixed(0)} ms, all ${v.ms.toFixed(0)} ms, worker time ${v.workerMs?.toFixed(0)} ms`).join('; ')}`);
}
ws.close();
chrome.kill();

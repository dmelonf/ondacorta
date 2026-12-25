/**
 * Coverage-map timing and memory in Node (one thread, as one coverage worker): world 2° and
 * regional 1° grids for WRMI transmissions from the published schedule, with the app's antenna
 * and power assumptions.
 *
 *   npx tsx validation/coverage-bench.ts [--khz 15770,17790,5850] [--hour 22] [--date 2026-12-18]
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { targetPoint } from '../src/propagation/antenna';
import { gridSpec, nodeCount, smallestRegionContaining, type RegionId } from '../src/propagation/coverage-grid';
import type { CoverageJob } from '../src/propagation/coverage';
import { EngineHost } from '../src/worker/engine-host';

const ROOT = join(import.meta.dirname, '..');
const arg = (n: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const khzs = (arg('khz') ?? '15770,17790,5850').split(',').map(Number);
const hour = Number(arg('hour') ?? 22);
const date = arg('date') ?? '2026-12-18';

const host = new EngineHost(
  async <T>(p: string) => JSON.parse(readFileSync(join(ROOT, 'public', p), 'utf8')) as T,
  async (p: string) => {
    const b = readFileSync(join(ROOT, 'public', p));
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  },
);
await host.init();
const data = host.data!;
const okee = data.sites.findIndex((s) => /okeechobee/i.test(s.name));
const timeMs = Date.parse(`${date}T${String(hour).padStart(2, '0')}:10:00Z`);

const mb = () => process.memoryUsage().heapUsed / 2 ** 20;
console.log(`schedule ${data.generatedAt}; WRMI site ${okee}; ${date} ${hour}:30 UTC; heap ${mb().toFixed(0)} MB`);
for (const khz of khzs) {
  const e = data.entries.find((x) => x.siteId === okee && Math.round(x.khz) === khz);
  if (!e) {
    console.log(`${khz}: no entry`);
    continue;
  }
  const s = (await host.coverageSetup({ type: 'coverageSetup', reqId: 0, entryId: e.id, timeMs })).setup!;
  const h = s.hours[hour];
  const job: CoverageJob = {
    tx: s.tx,
    freqMHz: s.freqMHz,
    antenna: s.assumptions.antenna,
    power: s.assumptions.power,
    month: h.month,
    ssn: h.ssn,
    utcHour: hour + 0.5,
    noise: 'residential',
  };
  for (const [region, step] of [['world', 2], [smallestRegionContaining(targetPoint(e.target) ?? s.tx), undefined], ['world', 4]] as [RegionId, number | undefined][]) {
    const g = gridSpec(region, step);
    await host.coverageGrid(job, gridSpec(region, 8)); // warm-up (month, pattern)
    const before = mb();
    const t0 = performance.now();
    const r = await host.coverageGrid(job, g);
    const ms = performance.now() - t0;
    const longPaths = Array.from(r.values.longPath).filter((x) => x === 1).length;
    console.log(
      `${khz} kHz ${s.assumptions.antenna.pattern ? 'pattern' : 'generic'} ${region} ${g.stepDeg}°: ${nodeCount(g)} nodes, ${ms.toFixed(0)} ms (${(ms / nodeCount(g)).toFixed(3)} ms/node), long path at ${longPaths}, heap +${(mb() - before).toFixed(1)} MB, result ${((nodeCount(g) * 17 * 4) / 2 ** 20).toFixed(2)} MB`,
    );
  }
}

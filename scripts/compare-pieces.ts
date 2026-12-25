/**
 * What each separable piece of the transmitter model (src/propagation/model-pieces.ts) changes in
 * the ranking: the pieces are switched on one after the other, starting from the model without
 * any of them, and every listed programme's best estimate is compared step by step.
 *
 *   npx tsx scripts/compare-pieces.ts
 *   npx tsx scripts/compare-pieces.ts --schedule path/to/schedule.json --date 2026-12-20 \
 *     --hours 0,3,6,9,12,15,18,21 --rx "Heidelberg:49.3988,8.6724;Mar del Plata:-38.0055,-57.5426" \
 *     --threshold 6 --json out.json
 *
 * Steps are cumulative, so the changes of a programme add up to its total change. A piece that
 * only adds an uncertainty changes the reliability, not the median SNR or the level. The last
 * step, operatorAntennas, replaces the schedule's antennas of WRMI's transmitters by WRMI's
 * assignments (src/data/operator-antennas.ts).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { es } from '../src/i18n/es';
import { stationDisplayName } from '../src/i18n/names';
import { TX_MODEL_PIECES } from '../src/propagation/model-pieces';
import type { QualityLevel } from '../src/propagation/reception';
import { EngineHost } from '../src/worker/engine-host';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

type Piece = keyof typeof TX_MODEL_PIECES;
const STEPS: { piece: Piece; label: string }[] = [
  { piece: 'documentedPatterns', label: 'pattern' },
  { piece: 'orientationAverage', label: 'orient.' },
  { piece: 'screenBackSigma', label: 'screen σ' },
  { piece: 'narrowScreenFtbr', label: 'narrow FTBR' },
  { piece: 'siblingPower', label: 'borrowed' },
  { piece: 'operatorPowerRange', label: 'operator kW' },
  { piece: 'operatorAntennas', label: 'WRMI ant.' },
];
const LEVELS: QualityLevel[] = ['unlikely', 'weak', 'fair', 'good', 'veryGood', 'excellent'];

interface Best {
  entryId: number;
  khz: number;
  snrDb: number;
  reliability: number;
  level: QualityLevel;
}
type Run = Map<string, Map<string, Best>>; // case → programme → best estimate

async function rankAll(schedulePath: string, cases: { name: string; rx: { lat: number; lon: number }; timeMs: number }[]) {
  const load = <T>(p: string) =>
    JSON.parse(readFileSync(p.endsWith('schedule.json') ? schedulePath : join(ROOT, 'public', p), 'utf8')) as T;
  const host = new EngineHost(
    async <T>(p: string) => load<T>(p),
    async (p: string) => {
      const b = readFileSync(join(ROOT, 'public', p));
      return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
    },
  );
  await host.init();
  const run: Run = new Map();
  const names = new Map<string, string>();
  let ms = 0;
  for (const c of cases) {
    const t0 = performance.now();
    const r = await host.rank({ type: 'rank', reqId: 1, timeMs: c.timeMs, rx: c.rx, noise: 'residential', includeOther: false, includeUncertain: false });
    ms += performance.now() - t0;
    const m = new Map<string, Best>();
    for (const p of r.programmes) {
      const e = p.best.estimate;
      if (!e) continue;
      const key = `${p.stationId}|${p.languages.join(',')}`;
      m.set(key, { entryId: p.best.entryId, khz: p.best.khz, snrDb: e.snrDb, reliability: e.reliability, level: e.quality });
      names.set(key, `${stationDisplayName(host.data!.stations[p.stationId].name)} (${p.languages.join(',') || '—'})`);
    }
    run.set(c.name, m);
  }
  return { run, names, ms };
}

async function main() {
  const schedulePath = resolve(arg('schedule') ?? join(ROOT, 'public', 'data', 'schedule.json'));
  const date = arg('date') ?? '2026-12-20';
  const hours = (arg('hours') ?? '0,3,6,9,12,15,18,21').split(',').map(Number);
  const rxs = (arg('rx') ?? 'Heidelberg:49.3988,8.6724;Mar del Plata:-38.0055,-57.5426').split(';').map((s) => {
    const [name, ll] = s.split(':');
    const [lat, lon] = ll.split(',').map(Number);
    return { name, rx: { lat, lon } };
  });
  const threshold = Number(arg('threshold') ?? 6);
  const cases = rxs.flatMap((r) =>
    hours.map((h) => ({ name: `${r.name} ${String(h).padStart(2, '0')} UTC`, rx: r.rx, timeMs: Date.parse(`${date}T${String(h).padStart(2, '0')}:00:00Z`) })),
  );

  // Step 0: every piece off; then switch them on one at a time.
  const saved = { ...TX_MODEL_PIECES };
  for (const s of STEPS) TX_MODEL_PIECES[s.piece] = false;
  const runs: Awaited<ReturnType<typeof rankAll>>[] = [await rankAll(schedulePath, cases)];
  for (const s of STEPS) {
    TX_MODEL_PIECES[s.piece] = true;
    runs.push(await rankAll(schedulePath, cases));
  }
  Object.assign(TX_MODEL_PIECES, saved);
  const names = runs.at(-1)!.names;

  console.log(`Schedule ${schedulePath}, ${date}, hours ${hours.join(',')} UTC, residential noise.`);
  console.log(`Ranking time for all ${cases.length} cases: ${runs.map((r, i) => `${i ? STEPS[i - 1].label : 'none'} ${r.ms.toFixed(0)} ms`).join(', ')}\n`);

  const rows: Record<string, unknown>[] = [];
  const perPiece = STEPS.map(() => ({ over1: 0, over3: 0, levelChanges: 0 }));
  console.log('Case                        listed  level changed  up  down');
  for (const c of cases) {
    const before = runs[0].run.get(c.name)!, after = runs.at(-1)!.run.get(c.name)!;
    let changed = 0, up = 0, down = 0;
    for (const [key, a] of after) {
      const b = before.get(key);
      if (!b) continue;
      const d = LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level);
      if (d) changed++;
      if (d > 0) up++;
      if (d < 0) down++;
      const steps = runs.map((r) => r.run.get(c.name)!.get(key)!);
      const dSnr = steps.slice(1).map((s, i) => s.snrDb - steps[i].snrDb);
      const dRel = steps.slice(1).map((s, i) => s.reliability - steps[i].reliability);
      dSnr.forEach((x, i) => {
        if (Math.abs(x) > 1) perPiece[i].over1++;
        if (Math.abs(x) > 3) perPiece[i].over3++;
        if (steps[i + 1].level !== steps[i].level) perPiece[i].levelChanges++;
      });
      rows.push({
        case: c.name,
        programme: names.get(key),
        entryBefore: b.entryId,
        entryAfter: a.entryId,
        khzBefore: b.khz,
        khzAfter: a.khz,
        levelBefore: b.level,
        levelAfter: a.level,
        snrBefore: b.snrDb,
        snrAfter: a.snrDb,
        relBefore: b.reliability,
        relAfter: a.reliability,
        dSnr,
        dRel,
      });
    }
    console.log(`${c.name.padEnd(28)}${String(after.size).padStart(6)}  ${String(changed).padStart(13)}  ${String(up).padStart(2)}  ${String(down).padStart(4)}`);
  }
  const total = rows.length, changedAll = rows.filter((r) => r.levelBefore !== r.levelAfter).length;
  console.log(`All cases: ${total} programme listings, ${changedAll} change level (${((100 * changedAll) / total).toFixed(0)} %).\n`);

  console.log('Per piece (cumulative step): listings it moves by more than 1 dB / 3 dB, and level changes it causes');
  STEPS.forEach((s, i) => console.log(`  ${s.label.padEnd(9)} ${String(perPiece[i].over1).padStart(5)} ${String(perPiece[i].over3).padStart(5)} ${String(perPiece[i].levelChanges).padStart(5)}`));

  const big = rows
    .filter((r) => {
      const dl = Math.abs(LEVELS.indexOf(r.levelAfter as QualityLevel) - LEVELS.indexOf(r.levelBefore as QualityLevel));
      return Math.abs((r.snrAfter as number) - (r.snrBefore as number)) >= threshold || dl >= 2;
    })
    .sort((a, b) => Math.abs((b.snrAfter as number) - (b.snrBefore as number)) - Math.abs((a.snrAfter as number) - (a.snrBefore as number)));
  const q = (l: unknown) => es.quality[l as QualityLevel];
  console.log(`\nLarge changes (|ΔSNR| ≥ ${threshold} dB or two levels or more): ${big.length}`);
  console.log(`Case | programme | kHz | level | ΔSNR (dB) | ${STEPS.map((s) => s.label).join(' | ')} (dB) | Δreliability`);
  for (const r of big) {
    const khz = r.khzBefore === r.khzAfter ? `${r.khzAfter}` : `${r.khzBefore}→${r.khzAfter}`;
    const d = (r.snrAfter as number) - (r.snrBefore as number);
    const parts = (r.dSnr as number[]).map((x) => (Math.abs(x) < 0.05 ? '0' : x.toFixed(1)));
    const rel = `${(100 * (r.relBefore as number)).toFixed(0)}→${(100 * (r.relAfter as number)).toFixed(0)} %`;
    console.log(`${r.case} | ${r.programme} | ${khz} | ${q(r.levelBefore)}→${q(r.levelAfter)} | ${d.toFixed(1)} | ${parts.join(' | ')} | ${rel}`);
  }
  const out = arg('json');
  if (out) writeFileSync(out, JSON.stringify({ steps: STEPS, rows }, null, 1));
}

void main();

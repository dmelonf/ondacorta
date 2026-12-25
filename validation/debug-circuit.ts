/**
 * One circuit, hour by hour, voacapl next to our engine: for diagnosing a disagreement found by
 * verify-engine.ts.
 *
 *   npx tsx validation/debug-circuit.ts --voacapl BIN --itshfbc DIR --rx LAT,LON --month 12 --ssn 60 \
 *     --freqs 5.01,7.57 [--hours 9,10] [--mode A|W] [--rows SNR,MUFDAY,SIG_LW]
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ionoMonthFileName, parseIonoMonth, VoacapPredictor } from '../src/propagation/voacap';
import { SYSTEM, TX } from './lib/cases';
import { p2pDeck, parseP2p, runDeck, voacaplEnv, workerTrees } from './lib/voacapl';

const argv = process.argv;
const arg = (n: string) => {
  const i = argv.indexOf(`--${n}`);
  return i >= 0 ? argv[i + 1] : undefined;
};

async function main() {
  const env = voacaplEnv(argv);
  const [root] = workerTrees(env, 1);
  const [lat, lon] = arg('rx')!.split(',').map(Number);
  const month = Number(arg('month') ?? 12), ssn = Number(arg('ssn') ?? 60);
  const freqs = (arg('freqs') ?? '7.57').split(',').map(Number);
  const hours = arg('hours')?.split(',').map(Number);
  const mode = (arg('mode') ?? 'A') as 'A' | 'W';
  const rows = (arg('rows') ?? 'MODE,TANGLE,V_HITE,MUFDAY,S_DBW,SNR,REL,SIG_LW,SIG_UP,SNR_LW,SNR_UP').split(',');
  const c = { label: 'debug', tx: TX, rx: { lat, lon }, month, ssn, freqs, txPowerKw: 100, txAntenna: { file: 'default/isotrope', beamDeg: 0 }, ...SYSTEM, mode };
  const ref = parseP2p(await runDeck(env, root, 'debug', p2pDeck(c), mode), freqs.length);
  const p = new VoacapPredictor();
  p.addMonthData(parseIonoMonth(readFileSync(resolve('public/iono', ionoMonthFileName(month)))));
  console.log(`VOACAP ${ref.version}, ${ref.distanceKm} km`);
  for (const h of ref.hours) {
    if (hours && !hours.includes(h.hour)) continue;
    const o = p.predict({ tx: TX, rx: { lat, lon }, month, ssn, utcHour: h.hour, frequenciesMHz: freqs, txPowerKw: 100, ...SYSTEM, includeMuf: true });
    const ours = [o.mufResult!, ...o.results];
    console.log(`-- ${h.hour} UT  MUF voacap ${h.muf} ours ${o.mufResult!.frequencyMHz.toFixed(2)}`);
    const get: Record<string, (r: (typeof ours)[number]) => number | string> = {
      MODE: (r) => r.modeLabel, TANGLE: (r) => r.takeoffAngleDeg, V_HITE: (r) => r.virtualHeightKm, MUFDAY: (r) => r.mufDay,
      S_DBW: (r) => r.signalPowerDbw, SNR: (r) => r.snrDb, REL: (r) => r.reliability, SIG_LW: (r) => r.signalLowerDecileDb,
      SIG_UP: (r) => r.signalUpperDecileDb, SNR_LW: (r) => r.snrLowerDecileDb, SNR_UP: (r) => r.snrUpperDecileDb, DBU: (r) => r.fieldStrengthDbuV,
      N_DBW: (r) => r.noisePowerDbw, TGAIN: (r) => r.txGainDbi, DELAY: (r) => r.delayMs,
    };
    for (const k of rows) {
      const v = h.values[k] ?? [];
      console.log(
        `   ${k.padEnd(7)} ` + ours.map((r, i) => {
          const x = get[k](r);
          return `${String(v[i] ?? '-').padStart(7)} | ${typeof x === 'number' ? x.toFixed(2).padStart(7) : String(x).padStart(7)}`;
        }).join('   '),
      );
    }
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});

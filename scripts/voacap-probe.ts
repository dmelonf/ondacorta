/** Debug probe: print raw VOACAP results for one circuit over 24 h. Usage: npx tsx scripts/voacap-probe.ts txLat txLon rxLat rxLon month ssn freqMHz [powerKw] */
import { readFileSync } from 'node:fs';
import { createVoacapEngine, parseIonoMonth, ionoMonthFileName } from '../src/propagation/voacap';

const [txLat, txLon, rxLat, rxLon, month, ssn, f, kw] = process.argv.slice(2).map(Number);
const eng = createVoacapEngine(parseIonoMonth(readFileSync(new URL(`../public/iono/${ionoMonthFileName(month)}`, import.meta.url))));
for (let h = 0; h < 24; h += 2) {
  const p = eng.predict({ tx: { lat: txLat, lon: txLon }, rx: { lat: rxLat, lon: rxLon }, month, ssn, utcHour: h, frequenciesMHz: [f], txPowerKw: kw || 100 });
  const r = p.results[0];
  console.log(
    `${String(h).padStart(2)}h MUF ${p.path.circuitMufMHz.toFixed(1)} ${r.method.padEnd(6)} ${r.modeLabel.padEnd(5)} hops ${r.hops} modes ${r.hasModes} loss ${r.totalLossDb.toFixed(1)} sig ${r.signalPowerDbw.toFixed(1)} noise ${r.noisePowerDbw.toFixed(1)} snr ${r.snrDb.toFixed(1)} rel ${r.reliability.toFixed(2)} mufday ${r.mufDay.toFixed(2)}`,
  );
}

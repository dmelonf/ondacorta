/**
 * WRMI's antennas against the patterns the model uses for its transmissions (docs/MODEL.md,
 * "WRMI's antennas"): for each of WRMI's transmitters, the antennas WRMI's technical page lists for its beam
 * and frequency, the HFCC reference antenna of its transmissions, and, for the double rhomboids,
 * the pattern computed from WRMI's published geometry, with how much it changes when that
 * geometry is a little off.
 *
 *   npx tsx scripts/wrmi-antennas.ts
 *   npx tsx scripts/wrmi-antennas.ts --rx "Heidelberg:49.3988,8.6724;Mar del Plata:-38.0055,-57.5426"
 *
 * Reads public/data/wrmi.json and public/data/schedule.json.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeSchedule, type ScheduleFile } from '../src/data/schedule-file';
import type { WrmiExtract } from '../src/data/wrmi-extract';
import { wrmiAntennasFor } from '../src/data/wrmi-antennas';
import { WRMI_SITE } from '../src/data/wrmi-facility';
import { findWrmiSite } from '../src/data/wrmi-merge';
import { initialBearing } from '../src/geo/geodesy';
import { antennaPattern, type AntennaPatternAtFrequency } from '../src/propagation/antenna-pattern';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

const extract = JSON.parse(readFileSync(join(ROOT, 'public/data/wrmi.json'), 'utf8')) as WrmiExtract;
const data = decodeSchedule(JSON.parse(readFileSync(join(ROOT, 'public/data/schedule.json'), 'utf8')) as ScheduleFile);
const site = findWrmiSite(data);
const receivers = (arg('rx') ?? 'Heidelberg:49.3988,8.6724;Mar del Plata:-38.0055,-57.5426').split(';').map((s) => {
  const [name, ll] = s.split(':');
  const [lat, lon] = ll.split(',').map(Number);
  return { name, bearing: initialBearing(WRMI_SITE, { lat, lon }) };
});

const f1 = (x: number) => x.toFixed(1);
const offset = (bearing: number, az: number) => ((bearing - az + 540) % 360) - 180;

/** Maximum, its elevation and azimuth offset, and the azimuth half-power width around the maximum. */
function summary(p: AntennaPatternAtFrequency): string {
  const el = p.maxElevationDeg;
  let lo = p.maxOffsetDeg, hi = p.maxOffsetDeg;
  while (hi < p.maxOffsetDeg + 180 && p.rawGainDbi(hi, el) >= p.maxGainDbi - 3) hi += 0.25;
  while (lo > p.maxOffsetDeg - 180 && p.rawGainDbi(lo, el) >= p.maxGainDbi - 3) lo -= 0.25;
  return `${f1(p.maxGainDbi)} dBi at ${f1(el)}° elevation, ${f1(p.maxOffsetDeg)}° off axis, half-power width ${f1(hi - lo)}°`;
}

/** Small changes of a double rhomboid's published geometry: ±1° in the angles, ±5 % in the lengths, ±5 m in height. */
function perturbed(designation: string): string[] {
  const [s, bs, l, bl, h] = designation.slice(3).split('/').map(Number);
  const out: string[] = [];
  for (const [ds, dbs, dl, dbl, dh] of [
    [0.95, 0, 1, 0, 0], [1.05, 0, 1, 0, 0], [1, 0, 0.95, 0, 0], [1, 0, 1.05, 0, 0],
    [1, -1, 1, 0, 0], [1, 1, 1, 0, 0], [1, 0, 1, -1, 0], [1, 0, 1, 1, 0], [1, 0, 1, 0, -5], [1, 0, 1, 0, 5],
  ]) {
    out.push(`DRH${+(s * ds).toFixed(1)}/${bs + dbs}/${+(l * dl).toFixed(1)}/${bl + dbl}/${h + dh}`);
  }
  return out;
}

console.log(`WRMI grid ${extract.season} (effective ${extract.effective}); receivers: ${receivers.map((r) => `${r.name} ${f1(r.bearing)}°`).join(', ')}\n`);
for (const c of [...extract.carriers].sort((a, b) => a.khz - b.khz)) {
  const f = c.khz / 1000;
  const designations = new Set(
    data.entries.filter((e) => e.siteId === site && e.khz === c.khz && e.antennaCode !== undefined).map((e) => data.antennas![e.antennaCode!]),
  );
  const azimuths = new Set(data.entries.filter((e) => e.siteId === site && e.khz === c.khz && e.azimuthDeg !== undefined).map((e) => e.azimuthDeg));
  const az = c.azimuthDeg ?? [...azimuths][0];
  console.log(`${c.khz} kHz, beam ${c.azimuthDeg ?? '—'}° ${c.target} (schedule azimuth ${[...azimuths].join('/') || '—'}°)`);
  if (az === undefined) continue;
  const candidates = wrmiAntennasFor(az, f);
  console.log(`  WRMI antennas at ${az}°: ${candidates.map((a) => `${a.ids.join('/')} ${a.model} (stated: ${[a.gainDbi && `${a.gainDbi} dBi`, a.takeOffDeg && `TOA ${a.takeOffDeg}°`, a.azimuthBeamwidthDeg && `HPBW ${a.azimuthBeamwidthDeg}°`].filter(Boolean).join(', ')})`).join('; ') || 'none'}`);
  for (const d of designations) {
    const p = antennaPattern(d, { fMHz: f });
    if (!p) continue;
    console.log(`  HFCC ${d}: ${summary(p)}; towards ${receivers.map((r) => `${r.name} ${f1(p.gainDbi(offset(r.bearing, az), p.maxElevationDeg))}`).join(', ')} dBi`);
  }
  for (const g of new Set(candidates.flatMap((a) => (a.geometry ? [a.geometry] : [])))) {
    const p = antennaPattern(g, { fMHz: f })!;
    const toward = (q: AntennaPatternAtFrequency, b: number) => q.rawGainDbi(offset(b, az), q.maxElevationDeg);
    const spread = receivers.map((r) => {
      const v = perturbed(g).map((x) => toward(antennaPattern(x, { fMHz: f })!, r.bearing));
      return `${r.name} ${f1(toward(p, r.bearing))} (${f1(Math.min(...v))} to ${f1(Math.max(...v))})`;
    });
    console.log(`  WRMI geometry ${g}: ${summary(p)}; towards ${spread.join(', ')} dBi`);
  }
  console.log('');
}

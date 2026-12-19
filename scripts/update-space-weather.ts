/**
 * Downloads solar and geomagnetic indices from NOAA SWPC and writes public/data/space-weather.json.
 *
 * NOAA SWPC data are produced by the U.S. Government and are in the public domain.
 * Endpoints (https://services.swpc.noaa.gov/):
 *   json/solar-cycle/observed-solar-cycle-indices.json  monthly observed SSN and F10.7
 *   json/solar-cycle/predicted-solar-cycle.json         predicted smoothed SSN and F10.7
 *   json/f107_cm_flux.json                              daily F10.7 with 90-day mean
 *   products/noaa-planetary-k-index-forecast.json       3-hourly planetary Kp: the last week
 *                                                       measured, NOAA's estimate for the current
 *                                                       interval and its 3-day forecast
 *   products/noaa-planetary-k-index.json                measured Kp only (fallback)
 *
 * On failure the previous snapshot is kept and the failure is recorded in meta.json.
 * The parsing logic lives in scripts/lib/space-weather-update.ts (unit-tested).
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readMeta, writeMeta } from './lib/meta';
import { buildSnapshot, metaAfterSpaceWeather } from './lib/space-weather-update';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public/data/space-weather.json');
const BASE = 'https://services.swpc.noaa.gov/';

async function getJson(path: string): Promise<unknown> {
  const res = await fetch(BASE + path, {
    headers: { 'User-Agent': 'onda-corta-data-updater (noncommercial; GitHub Actions)' },
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
}

async function main(): Promise<void> {
  const now = new Date().toISOString();
  try {
    const [observed, predicted, flux, kp] = await Promise.all([
      getJson('json/solar-cycle/observed-solar-cycle-indices.json'),
      getJson('json/solar-cycle/predicted-solar-cycle.json'),
      getJson('json/f107_cm_flux.json').catch(() => []),
      getJson('products/noaa-planetary-k-index-forecast.json')
        .catch(() => getJson('products/noaa-planetary-k-index.json'))
        .catch(() => []),
    ]);
    const snap = buildSnapshot({ observed, predicted, flux, kp }, now);
    mkdirSync(dirname(OUT), { recursive: true });
    writeFileSync(OUT, JSON.stringify(snap));
    writeMeta(metaAfterSpaceWeather(readMeta(), now));
    console.log(`Space weather: ${snap.predicted.length} predicted months, Kp rows ${snap.kp.length}`);
  } catch (err) {
    writeMeta(metaAfterSpaceWeather(readMeta(), now, (err as Error).message));
    console.error(`Space-weather update failed (${(err as Error).message}); previous snapshot kept.`);
    if (!existsSync(OUT)) process.exitCode = 1;
  }
}

void main();

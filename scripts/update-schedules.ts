/**
 * Downloads the current EiBi season, validates it and writes public/data/schedule.json.
 *
 *   npm run data:schedules                           # download from eibispace.de
 *   npm run data:schedules -- --season B26           # force a season
 *   npm run data:schedules -- --from data-raw/eibi   # use local files (sked-b26.csv, README.TXT)
 *
 * If the download or validation fails, the previously published dataset is kept and the failure
 * is recorded in public/data/meta.json so the app can say that the data may be outdated.
 * The logic lives in scripts/lib/schedule-update.ts (unit-tested); this file only does I/O.
 *
 * Note: eibispace.de currently serves an expired TLS certificate, so the files are fetched over
 * plain HTTP and validated structurally before use.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeSchedule } from '../src/data/schedule-file';
import type { Season } from '../src/data/season';
import { readMeta, writeMeta } from './lib/meta';
import { updateSchedule, type SeasonFiles } from './lib/schedule-update';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public/data/schedule.json');
const CENTERS = join(ROOT, 'src/data/codes/country-centers.json');
const EIBI_BASE = 'http://www.eibispace.de/dx/';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function fetchLatin1(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'onda-corta-data-updater (noncommercial; GitHub Actions)' },
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return new TextDecoder('latin1').decode(await res.arrayBuffer());
}

function loader(from: string | undefined): (season: Season) => Promise<SeasonFiles> {
  return async (season) => {
    const file = `sked-${season.code.toLowerCase()}.csv`;
    if (from) {
      const dir = resolve(ROOT, from);
      const dec = new TextDecoder('latin1');
      return { csv: dec.decode(readFileSync(join(dir, file))), readme: dec.decode(readFileSync(join(dir, 'README.TXT'))) };
    }
    const [csv, readme] = await Promise.all([fetchLatin1(EIBI_BASE + file), fetchLatin1(EIBI_BASE + 'README.TXT')]);
    return { csv, readme };
  };
}

async function main(): Promise<void> {
  const result = await updateSchedule({
    now: new Date(),
    forcedSeason: arg('season'),
    load: loader(arg('from')),
    meta: readMeta(),
    countryCenters: existsSync(CENTERS)
      ? (JSON.parse(readFileSync(CENTERS, 'utf8')) as Record<string, [number, number]>)
      : undefined,
  });
  for (const e of result.errors) console.warn(`Could not use season ${e}`);
  if (result.data) {
    mkdirSync(dirname(OUT), { recursive: true });
    writeFileSync(OUT, JSON.stringify(encodeSchedule(result.data)));
    console.log(`EiBi ${result.data.season.code}: ${JSON.stringify(result.stats)}`);
    if (result.warnings.length) console.warn(`${result.warnings.length} warnings, e.g. ${result.warnings[0]}`);
  } else {
    console.error('Schedule update failed; the previous dataset was kept.');
    if (!existsSync(OUT)) process.exitCode = 1;
  }
  writeMeta(result.meta);
}

void main();

/**
 * Downloads the current EiBi season, validates it, adds the transmitter parameters of the HFCC
 * public schedule to the entries it shares with EiBi, and writes public/data/schedule.json.
 *
 *   npm run data:schedules                           # download from eibispace.de and hfcc.org
 *   npm run data:schedules -- --season B26           # force a season
 *   npm run data:schedules -- --from data-raw/eibi   # use local files (sked-b26.csv, README.TXT,
 *                                                    # and b26allx2.zip if present)
 *   npm run data:schedules -- --no-hfcc              # EiBi only
 *
 * If the download or validation fails, the previously published dataset is kept and the failure
 * is recorded in public/data/meta.json so the app can say that the data may be outdated. If only
 * the HFCC file fails, the new EiBi data keeps the HFCC parameters of the previous dataset for the
 * transmissions that are still the same.
 * The logic lives in scripts/lib/schedule-update.ts (unit-tested); this file only does I/O.
 *
 * Note: eibispace.de currently serves an expired TLS certificate, and hfcc.org does not answer
 * HTTPS, so the files are fetched over plain HTTP and validated structurally before use. If the
 * HFCC file cannot be used, the EiBi data is published without its parameters.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeSchedule, encodeSchedule, type ScheduleFile } from '../src/data/schedule-file';
import type { Season } from '../src/data/season';
import { readMeta, writeMeta } from './lib/meta';
import { updateSchedule, type HfccFiles, type SeasonFiles } from './lib/schedule-update';
import { readZip } from './lib/zip';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public/data/schedule.json');
const CENTERS = join(ROOT, 'src/data/codes/country-centers.json');
const EIBI_BASE = 'http://www.eibispace.de/dx/';
const HFCC_BASE = 'http://www.hfcc.org/data/';
const USER_AGENT = 'onda-corta-data-updater (noncommercial; GitHub Actions)';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function fetchBytes(url: string): Promise<Buffer> {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

async function fetchLatin1(url: string): Promise<string> {
  return new TextDecoder('latin1').decode(await fetchBytes(url));
}

/**
 * The three HFCC files that are read, from the season's ZIP ("b26allx2.zip"): the schedule
 * ("B26all00.TXT"), site.txt and antenna.txt. The other tables (broadcasters, frequency managers
 * with their contact details, languages, administrations) are not read.
 */
function hfccFilesFromZip(zip: Buffer): HfccFiles {
  const files = readZip(zip);
  const pick = (re: RegExp): string => {
    const name = [...files.keys()].find((n) => re.test(n.split('/').pop()!));
    if (!name) throw new Error(`HFCC archive has no file matching ${re}`);
    return new TextDecoder('latin1').decode(files.get(name));
  };
  return { schedule: pick(/^[AB]\d\dall00\.txt$/i), sites: pick(/^site\.txt$/i), antennas: pick(/^antenna\.txt$/i) };
}

function hfccLoader(from: string | undefined): (season: Season) => Promise<HfccFiles> {
  return async (season) => {
    const file = `${season.code.toLowerCase()}allx2.zip`;
    if (from) return hfccFilesFromZip(readFileSync(join(resolve(ROOT, from), file)));
    return hfccFilesFromZip(await fetchBytes(`${HFCC_BASE}${season.code.toLowerCase()}/${file}`));
  };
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

/** The published dataset, whose HFCC parameters are kept if the HFCC files cannot be used this time. */
function previousDataset() {
  try {
    return existsSync(OUT) ? decodeSchedule(JSON.parse(readFileSync(OUT, 'utf8')) as ScheduleFile) : undefined;
  } catch {
    return undefined;
  }
}

async function main(): Promise<void> {
  const result = await updateSchedule({
    now: new Date(),
    forcedSeason: arg('season'),
    load: loader(arg('from')),
    loadHfcc: process.argv.includes('--no-hfcc') ? undefined : hfccLoader(arg('from')),
    meta: readMeta(),
    previous: previousDataset(),
    countryCenters: existsSync(CENTERS)
      ? (JSON.parse(readFileSync(CENTERS, 'utf8')) as Record<string, [number, number]>)
      : undefined,
  });
  for (const e of result.errors) console.warn(`Could not use season ${e}`);
  if (result.data) {
    mkdirSync(dirname(OUT), { recursive: true });
    writeFileSync(OUT, JSON.stringify(encodeSchedule(result.data)));
    console.log(`EiBi ${result.data.season.code}: ${JSON.stringify(result.stats)}`);
    if (result.hfcc && 'stats' in result.hfcc) console.log(`HFCC parameters: ${JSON.stringify(result.hfcc.stats)}`);
    if (result.hfcc && 'error' in result.hfcc) {
      console.warn(`HFCC parameters not added: ${result.hfcc.error}`);
      if (result.hfcc.retained)
        console.warn(`Kept the parameters of ${result.hfcc.retained.entries} entries from the HFCC data retrieved at ${result.hfcc.retained.retrievedAt}`);
    }
    if (result.warnings.length) console.warn(`${result.warnings.length} warnings, e.g. ${result.warnings[0]}`);
  } else {
    console.error('Schedule update failed; the previous dataset was kept.');
    if (!existsSync(OUT)) process.exitCode = 1;
  }
  writeMeta(result.meta);
}

void main();

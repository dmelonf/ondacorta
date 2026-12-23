/**
 * Command-line ranking, for validation and debugging (same code path as the web worker).
 *
 *   npx tsx scripts/rank-cli.ts                          # Mar del Plata, now
 *   npx tsx scripts/rank-cli.ts --lat 52.5 --lon 13.4 --time 2026-12-18T20:00:00Z --top 30 --es
 *   npx tsx scripts/rank-cli.ts --uncertain     # also irregular, unconfirmed and unknown-site listings
 *   npx tsx scripts/rank-cli.ts --lat 49.4 --lon 8.67 --tz Europe/Berlin   # times of language switches in that zone
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_LOCATION, SWITCH_SOON_MIN } from '../src/config/app';
import { flagForItu } from '../src/data/codes/countries';
import { switchLabel } from '../src/i18n/format';
import { inOwnLanguage, languageList, stationDisplayName } from '../src/i18n/names';
import type { NoiseEnvironment } from '../src/propagation/reception';
import { sortProgrammes, switchingProgramme } from '../src/ranking/rank';
import { EngineHost } from '../src/worker/engine-host';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

async function main() {
  const host = new EngineHost(
    async <T>(p: string) => JSON.parse(readFileSync(join(ROOT, 'public', p), 'utf8')) as T,
    async (p: string) => {
      const b = readFileSync(join(ROOT, 'public', p));
      return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
    },
  );
  await host.init();
  const lat = Number(arg('lat') ?? DEFAULT_LOCATION.lat);
  const lon = Number(arg('lon') ?? DEFAULT_LOCATION.lon);
  const time = arg('time') ? Date.parse(arg('time')!) : Date.now();
  const top = Number(arg('top') ?? 25);
  const noise = (arg('noise') ?? 'residential') as NoiseEnvironment;
  const tz = arg('tz') ?? (arg('lat') ? 'UTC' : DEFAULT_LOCATION.timeZone);
  const res = await host.rank({
    type: 'rank',
    reqId: 1,
    timeMs: time,
    rx: { lat, lon },
    noise,
    includeOther: false,
    includeUncertain: process.argv.includes('--uncertain'),
  });
  const data = host.data!;
  console.log(
    `${new Date(time).toISOString()}  rx ${lat},${lon}  R12=${res.solar.r12} (${res.solar.basis})  ` +
      `${res.programmes.length} programmes  ${res.elapsedMs.toFixed(0)} ms`,
  );
  let list = res.programmes;
  // Same rule as the app's "En castellano" filter (src/App.tsx).
  if (process.argv.includes('--es')) {
    list = sortProgrammes(
      list.flatMap((p) => {
        const v = inOwnLanguage(p.languages) ? p : switchingProgramme(p, inOwnLanguage, time, SWITCH_SOON_MIN * 60_000);
        return v ? [v] : [];
      }),
    );
  }
  for (const p of list.slice(0, top)) {
    const st = data.stations[p.stationId];
    const e = p.best.estimate;
    const site = data.sites[data.entries[p.best.entryId].siteId];
    const as = res.assumptions[p.best.entryId];
    console.log(
      [
        flagForItu(st.country),
        stationDisplayName(st.name).padEnd(34).slice(0, 34),
        String(p.best.khz).padStart(6),
        (e ? `${e.snrDb.toFixed(1)} dB` : 'n/a').padStart(9),
        (e?.quality ?? '-').padEnd(9),
        e ? `${Math.round(e.distanceKm)} km ${e.path} ${e.mode}` : '',
        site ? `${site.name}`.slice(0, 22) : '?',
        as ? `${as.power.kw}kW${as.power.assumed ? '*' : ''} ${as.antenna.kind[0]}${e ? ` G${e.txGainDbi.toFixed(0)}` : ''}` : '',
        languageList(p.languages, data.languages),
        p.best.onAir !== 'scheduled' ? `[${p.best.onAir}]` : '',
        p.best.locationKnown ? '' : '[site unknown]',
        p.best.next ? `→ ${switchLabel(languageList(p.best.next.languages, data.languages, true), p.best.next.startUtc, time, tz)}` : '',
      ].join('  '),
    );
  }
}

void main();

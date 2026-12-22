/**
 * Diagnostic breakdown of reception estimates, for validation and debugging.
 *
 * For every transmission on air at the given time whose station name contains one of the
 * --match strings (case-insensitive), it prints each step of the estimate: schedule metadata,
 * transmitter location and its precision, the antenna and power assumptions, the VOACAP reference
 * result (1 kW into an isotropic antenna, or into the documented antenna's BS.705-2 pattern) and
 * the final SNR.
 *
 *   npx tsx scripts/diagnose-cli.ts --lat 49.3988 --lon 8.6724 --time 2026-12-18T21:23:00Z \
 *     --match "Indy Radio,Radio Europa,Voice of Turkey,China Radio"
 *   npx tsx scripts/diagnose-cli.ts --lat 49.3988 --lon 8.6724 --khz 3265,3955,11975   # by frequency
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_PATHS, DEFAULT_LOCATION } from '../src/config/app';
import { decodeSchedule, type ScheduleFile } from '../src/data/schedule-file';
import { distanceKm, initialBearing } from '../src/geo/geodesy';
import { antennaGainToward, inferAntenna, powerFor, voacapTxGain } from '../src/propagation/antenna';
import { transmissionContext } from '../src/propagation/transmission-context';
import {
  BANDWIDTH_DB,
  NOISE_ENVIRONMENTS,
  ReceptionModel,
  estimateFromReference,
  type NoiseEnvironment,
} from '../src/propagation/reception';
import { parseIonoMonth } from '../src/propagation/voacap';
import { MAX_APPROX_RADIUS_KM, hiddenByDefault, locationUsable } from '../src/ranking/certainty';
import { activeTransmissions } from '../src/ranking/rank';
import { cachedDaySpec } from '../src/schedule/occurrence';
import { solarIndexFor, type SpaceWeatherSnapshot } from '../src/spaceweather';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const json = <T>(p: string) => JSON.parse(readFileSync(join(ROOT, 'public', p), 'utf8')) as T;
const f1 = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : String(x));
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}${String(m % 60).padStart(2, '0')}`;

const DEFAULT_MATCH = [
  'Indy Radio',
  'Radio Europa',
  'China Radio Int',
  'Voice of Turkey',
  'R. Romania Int',
  'KBS World',
  'Channel 292',
  'Shortwave Radio Gold',
  'Voice of America',
  'R. Taiwan Int',
  'Voice of Korea',
  'NHK World',
];

function main() {
  const data = decodeSchedule(json<ScheduleFile>(DATA_PATHS.schedule));
  let sw: SpaceWeatherSnapshot | null = null;
  try {
    sw = json<SpaceWeatherSnapshot>(DATA_PATHS.spaceWeather);
  } catch {
    sw = null;
  }
  const rx = { lat: Number(arg('lat') ?? DEFAULT_LOCATION.lat), lon: Number(arg('lon') ?? DEFAULT_LOCATION.lon) };
  const time = new Date(arg('time') ? Date.parse(arg('time')!) : Date.now());
  const noise = (arg('noise') ?? 'residential') as NoiseEnvironment;
  const match = (arg('match')?.split(',') ?? DEFAULT_MATCH).map((s) => s.trim().toLowerCase()).filter(Boolean);
  const khzList = arg('khz')?.split(',').map(Number).filter(Number.isFinite);
  const includeOther = process.argv.includes('--other');

  const month = time.getUTCMonth() + 1;
  const model = new ReceptionModel();
  const b = readFileSync(join(ROOT, 'public', DATA_PATHS.iono(month)));
  model.addMonth(parseIonoMonth(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer));
  const solar = solarIndexFor(time, sw);
  const utcHour = Math.round((time.getUTCHours() + time.getUTCMinutes() / 60) * 4) / 4;

  console.log(
    `time ${time.toISOString()}  rx ${rx.lat},${rx.lon}  month ${month}  R12 ${solar.r12} (${solar.basis})  ` +
      `noise ${noise} (${NOISE_ENVIRONMENTS[noise]} dBW/Hz at 3 MHz)  AM bandwidth ${BANDWIDTH_DB.toFixed(1)} dB-Hz`,
  );

  // Diagnostics cover every listing on air, including the ones hidden by default.
  const active = activeTransmissions(data, { time, includeOther, includeUncertain: true }).filter((a) => {
    if (khzList) return khzList.includes(a.entry.khz);
    const name = data.stations[a.entry.stationId].name.toLowerCase();
    return match.some((m) => name.includes(m));
  });
  if (!active.length) console.log('No matching transmission on air.');

  for (const a of active) {
    const e = a.entry;
    const st = data.stations[e.stationId];
    const site = e.siteId >= 0 ? data.sites[e.siteId] : undefined;
    console.log(`\n■ ${st.name} (${st.country})  ${e.khz} kHz  ${hhmm(e.startMin)}-${hhmm(e.endMin)} UTC`);
    console.log(
      `  schedule   days "${e.days || 'daily'}" (${cachedDaySpec(e.days).kind})  last heard ${e.lastHeard ?? '—'}  ` +
        `category ${e.category}  target ${e.target || '—'}  languages ${e.languages.join(',')}`,
    );
    console.log(
      `  certainty  on air: ${a.onAir}  location usable: ${a.locationKnown ? 'yes' : 'no'}  ` +
        `→ ${hiddenByDefault(a.onAir, a.locationKnown) ? 'hidden by default' : 'listed by default'}`,
    );
    if (!site || !locationUsable(site)) {
      console.log(
        site
          ? `  site       ${site.name} [${site.country}] precision ${site.precision}` +
              (site.radiusKm !== undefined ? ` (±${site.radiusKm} km > ${MAX_APPROX_RADIUS_KM} km)` : '') +
              ' → no propagation estimate'
          : '  site       unknown → no propagation estimate',
      );
      continue;
    }
    const ctx = transmissionContext(data, e)!;
    const antenna = inferAntenna(ctx);
    const power = powerFor(ctx, antenna);
    const bearing = initialBearing(ctx.tx, rx);
    console.log(
      `  site       ${site.name} [${site.country}${site.code ? '-' + site.code : ''}]  precision ${site.precision}  ` +
        (site.radiusKm !== undefined ? ` ±${site.radiusKm} km` : '') +
        `  ${site.lat.toFixed(2)},${site.lon.toFixed(2)}  ${Math.round(distanceKm(ctx.tx, rx))} km  bearing tx→rx ${bearing.toFixed(0)}°`,
    );
    console.log(
      `  antenna    ${antenna.kind}${antenna.bidirectional ? ' bidirectional' : ''} (${antenna.basis})` +
        (antenna.designation
          ? ` ${antenna.designation} from ${e.antennaCode === undefined ? 'a cited fact' : (e.technicalSource ?? 'the schedule')}`
          : '') +
        (antenna.pattern
          ? `  BS.705-2 pattern at ${antenna.pattern.freqMHz} MHz` +
            (antenna.pattern.designMHz ? ` (design ${antenna.pattern.designMHz} MHz)` : '') +
            (antenna.pattern.slewDeg ? ` slew ${antenna.pattern.slewDeg}°` : '') +
            (antenna.pattern.azimuthDeg === undefined ? ' averaged over azimuth' : '') +
            `  max ${f1(antenna.gainDbi)} dBi at ${f1(antenna.maxElevationDeg ?? NaN)}°`
          : `  ${antenna.gainDbi} dBi main lobe (generic)`) +
        (antenna.azimuthDeg !== undefined ? `  azimuth ${antenna.azimuthDeg.toFixed(0)}°` : '') +
        (antenna.azimuthCandidatesDeg ? `  azimuth disputed: ${antenna.azimuthCandidatesDeg.join('° or ')}°` : '') +
        `  → ${f1(antennaGainToward(antenna, bearing))} dBi towards rx` +
        (antenna.pattern ? ' at the elevation of maximum' : ''),
    );
    console.log(
      `  power      ${f1(power.kw)} kW` +
        (power.source === 'class-prior'
          ? ` assumed (${power.powerClass}${power.classFrom ? `, class from cited fact ${power.classFrom}` : ''}: no source gives it), uncertainty ±${power.sigmaDb} dB`
          : power.source === 'operator'
            ? ` from ${power.documentedBy?.toUpperCase() ?? 'the operator'}'s power levels (${power.documentedKw?.join(', ')} kW), uncertainty ±${f1(power.sigmaDb)} dB`
          : power.source === 'cited'
            ? ` ${power.documentedKw ? 'documented' : 'estimated'} by cited fact ${power.documentedBy}` +
              (power.documentedKw?.length === 2 ? ` (range ${power.documentedKw.join('–')} kW)` : '') +
              `, uncertainty ±${f1(power.sigmaDb)} dB`
          : power.source === 'same-broadcaster-site'
            ? ` inferred from this broadcaster's documented powers at the site (${power.documentedKw?.join(', ')} kW), uncertainty ±${f1(power.sigmaDb)} dB`
            : ` from ${power.source === 'site-name' ? 'the site name' : power.documentedBy ? power.documentedBy.toUpperCase() : 'the schedule'} (${power.documentedKw?.join(', ')} kW` +
            (power.documentedFor ? ` for ${power.documentedFor.join('/')}` : '') +
            ')' +
            (power.sigmaDb > 0 ? `, range → uncertainty ±${f1(power.sigmaDb)} dB` : '')) +
        `  → ${f1(10 * Math.log10(power.kw))} dB rel. 1 kW`,
    );

    const g = voacapTxGain(antenna);
    const ref = model.reference({
      tx: ctx.tx,
      rx,
      month,
      ssn: solar.r12,
      utcHour,
      freqsMHz: [e.khz / 1000],
      noiseDbwAt3MHz: NOISE_ENVIRONMENTS[noise],
      ...(g ? { txGains: new Map([[e.khz / 1000, { key: g.key, gainDbi: g.gainDbi }]]) } : {}),
    });
    const r = ref.shortPath.byFreq.get(e.khz / 1000);
    if (r) {
      console.log(
        `  VOACAP     1 kW ${g ? `into the pattern (gain ${f1(r.txGainDbi)} dBi at the mode's angle)` : 'isotropic'}, ` +
          `short path: MUF ${f1(ref.shortPath.path.circuitMufMHz)} MHz  ` +
          `mode ${r.modeLabel || 'none'}  hops ${r.hops}  takeoff ${f1(r.takeoffAngleDeg)}°  loss ${f1(r.totalLossDb)} dB  ` +
          `signal ${f1(r.signalPowerDbw)} dBW  noise ${f1(r.noisePowerDbw)} dBW  SNR ${f1(r.snrDb)} dB-Hz`,
      );
      console.log(
        `  MUF        P(f below MUF) = MUFday ${r.mufDay.toFixed(2)}  ` +
          `(f/MUF = ${(e.khz / 1000 / ref.shortPath.path.circuitMufMHz).toFixed(2)})  VOACAP REL ${(r.reliability * 100).toFixed(0)}%`,
      );
    }
    const est = estimateFromReference(ref, e.khz / 1000, antenna, power);
    if (est) {
      if (est.powerSigmaDb > 0) console.log(`  spread     VOACAP deciles widened by the power spread ±${f1(est.powerSigmaDb)} dB`);
      if (est.antennaSigmaDb > 0) console.log(`  spread     and by the antenna-gain uncertainty ±${f1(est.antennaSigmaDb)} dB`);
      console.log(
        `  result     signal ${f1(est.signalDbw)} dBW  field ${f1(est.fieldDbuV)} dBµV/m  SNR ${f1(est.snrDb)} dB in 5 kHz ` +
          `(deciles −${f1(est.snrLowerDecileDb)}/+${f1(est.snrUpperDecileDb)})  reliability ${(est.reliability * 100).toFixed(0)}%  → ${est.quality}`,
      );
    }
  }
}

main();

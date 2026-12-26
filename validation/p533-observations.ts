/**
 * The maintainer's own listening observations against two propagation models with the same
 * inputs: VOACAP (this app's engine) and Recommendation ITU-R P.533-14, as computed by the ITU's
 * reference program ITURHFProp (https://github.com/ITU-R-Study-Group-3/ITU-R-HF).
 *
 * Both get the same transmitter and receiver positions, the app's median power, the app's
 * transmitting-antenna gain towards the receiver (for a documented pattern, its gain at every
 * elevation angle, given to ITURHFProp as a type-11 table; otherwise the app's constant gain as
 * an isotropic antenna with a gain offset), the same sunspot number, the residential man-made
 * noise of ITU-R P.372 (the curve the app uses), a 5 kHz bandwidth and an isotropic receiving
 * antenna. Only the propagation model differs. ITURHFProp works in whole UTC hours, so both are
 * run at the whole hours around each observation.
 *
 * ITURHFProp is not part of the website and is never bundled. To build it (macOS or Linux):
 *
 *   git clone https://github.com/ITU-R-Study-Group-3/ITU-R-HF && cd ITU-R-HF
 *   rm -f P533/Linux/*.so P372/Linux/*.so ITURHFProp/Linux/*.so ITURHFProp/Linux/ITURHFProp
 *   make -C Linux            # the repository ships Linux binaries; rebuild them here
 *
 *   npx tsx validation/p533-observations.ts --iturhf path/to/ITU-R-HF [--session ID] [--ssn R12]
 *
 * (or set ITURHF). Without --ssn, R12 is the app's value from data/space-weather.json. Results
 * go to the console and to validation/out/p533-observations.json. Nothing here feeds back into
 * the model.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_PATHS } from '../src/config/app';
import { decodeSchedule, type ScheduleFile } from '../src/data/schedule-file';
import { distanceKm, initialBearing } from '../src/geo/geodesy';
import { antennaGainToward, inferAntenna, powerFor, voacapTxGain } from '../src/propagation/antenna';
import { NOISE_ENVIRONMENTS, QUALITY_THRESHOLDS_DB, ReceptionModel, estimateFromReference } from '../src/propagation/reception';
import { transmissionContext } from '../src/propagation/transmission-context';
import { txPattern } from '../src/propagation/tx-gain';
import { parseIonoMonth } from '../src/propagation/voacap';
import { activeTransmissions } from '../src/ranking/rank';
import { solarIndexFor, type SpaceWeatherSnapshot } from '../src/spaceweather';

const ROOT = resolve(fileURLToPath(import.meta.url), '../..');
const arg = (n: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const ITURHF = arg('iturhf') ?? process.env.ITURHF;
if (!ITURHF) throw new Error('ITURHFProp needed: --iturhf DIR (the built ITU-R-HF checkout) or ITURHF');
const BIN = join(ITURHF, 'ITURHFProp/Linux/ITURHFProp');
const P533_DATA = join(ITURHF, 'P533/Data/');
const LIBS = [join(ITURHF, 'P533/Linux'), join(ITURHF, 'P372/Linux')].join(':');
if (!existsSync(BIN)) throw new Error(`${BIN} not found: build ITURHFProp first (see the header)`);
const WORK = join(ROOT, 'validation/out/p533-work');
const OUT = join(ROOT, 'validation/out/p533-observations.json');
const NOISE = 'residential' as const;

type Heard = 'heard' | 'barely' | 'not heard';
interface Observation {
  khz: number;
  /** Part of the station name in the schedule. */
  station: string;
  heard: Heard;
  note?: string;
}
interface Session {
  id: string;
  receiver: string;
  rx: { lat: number; lon: number };
  /** When the listening took place (UTC). */
  time: string;
  observations: Observation[];
}

/**
 * The maintainer's listening sessions. A session's time is when the frequencies were tried; the
 * schedule in public/data decides which transmission each frequency carried then.
 */
const SESSIONS: Session[] = [
  {
    id: 'heidelberg-2026-12-18',
    receiver: 'Heidelberg, XHDATA D-808 on its whip, indoors',
    rx: { lat: 49.3988, lon: 8.6724 },
    time: '2026-12-18T21:45:00Z',
    observations: [
      { khz: 3955, station: 'KBS World', heard: 'heard' },
      { khz: 3965, station: 'World Music', heard: 'heard' },
      { khz: 5900, station: 'Iran International', heard: 'heard', note: 'Iran International or Brother Stair, same carrier' },
      { khz: 5900, station: 'Brother Stair', heard: 'heard', note: 'Iran International or Brother Stair, same carrier' },
      { khz: 7250, station: 'Romania', heard: 'heard' },
      { khz: 7445, station: 'China Radio', heard: 'heard' },
      { khz: 9600, station: 'China Radio', heard: 'heard' },
      { khz: 3265, station: 'SunDance', heard: 'not heard' },
      { khz: 3995, station: 'HCJB', heard: 'not heard' },
      { khz: 11975, station: 'China Radio', heard: 'not heard' },
    ],
  },
  {
    id: 'heidelberg-2026-12-19',
    receiver: 'Heidelberg, XHDATA D-808 on its whip, indoors',
    rx: { lat: 49.3988, lon: 8.6724 },
    time: '2026-12-19T12:40:00Z',
    observations: [{ khz: 15460, station: 'Romania', heard: 'not heard' }],
  },
  {
    id: 'saladillo-2026-12-25',
    receiver: 'LU5DNP WebSDR, Saladillo, Buenos Aires (town coordinates)',
    rx: { lat: -35.64, lon: -59.78 },
    time: '2026-12-26T01:17:00Z',
    observations: [
      { khz: 6180, station: 'Nacional Amaz', heard: 'heard', note: 'language not identified' },
      { khz: 9590, station: 'China Radio', heard: 'heard' },
      { khz: 15540, station: 'CNR 2', heard: 'heard', note: 'high noise; language not identified' },
      { khz: 7355, station: 'Marti', heard: 'heard' },
      { khz: 11750.3, station: 'Voz Mission', heard: 'barely' },
      { khz: 17715, station: 'Exterior', heard: 'not heard' },
      { khz: 11760, station: 'Habana', heard: 'not heard' },
      { khz: 13855, station: 'Ifrikya', heard: 'not heard' },
      { khz: 15190, station: 'Inconfid', heard: 'not heard' },
      { khz: 9970, station: 'Casa AM', heard: 'not heard' },
      { khz: 6150.1, station: 'Saturno', heard: 'not heard' },
      { khz: 5980.1, station: 'Cusco', heard: 'not heard' },
    ],
  },
];

interface ModelResult {
  mufMHz: number;
  /** P.533 only: the operational MUF. */
  opMufMHz?: number;
  fieldDbuV: number;
  /** Median SNR in 5 kHz (dB). */
  snrDb: number;
  lowerDecileDb: number;
  /** Fraction of days with SNR ≥ the app's "fair" threshold, from the model's own deciles. */
  reliability: number;
  mode: string;
}

const data = decodeSchedule(JSON.parse(readFileSync(join(ROOT, 'public', DATA_PATHS.schedule), 'utf8')) as ScheduleFile);
const sw = JSON.parse(readFileSync(join(ROOT, 'public', DATA_PATHS.spaceWeather), 'utf8')) as SpaceWeatherSnapshot;
const models = new Map<number, ReceptionModel>();
function modelFor(month: number): ReceptionModel {
  let m = models.get(month);
  if (!m) {
    m = new ReceptionModel();
    const b = readFileSync(join(ROOT, 'public', DATA_PATHS.iono(month)));
    m.addMonth(parseIonoMonth(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer));
    models.set(month, m);
  }
  return m;
}

/** Runs ITURHFProp for one circuit and returns the report's columns by name. */
function runP533(name: string, input: Record<string, string | number>): Record<string, string> {
  const inFile = join(WORK, `${name}.in`);
  const outFile = join(WORK, `${name}.txt`);
  const lines = Object.entries(input).map(([k, v]) => `${k} ${v}`);
  writeFileSync(inFile, lines.join('\n') + '\n');
  execFileSync(BIN, ['-s', inFile, outFile], {
    cwd: WORK,
    env: { ...process.env, DYLD_LIBRARY_PATH: LIBS, LD_LIBRARY_PATH: LIBS },
  });
  const text = readFileSync(outFile, 'utf8').split('\n');
  const names = text
    .map((l) => /^Column (\d+): ([^ ]+)( - |\s|$)(.*)/.exec(l))
    .filter((m): m is RegExpExecArray => !!m)
    .map((m) => (m[2] === 'Dominant' ? `Dominant ${m[4]}` : m[2]));
  const row = text.filter((l) => /^\s*\d+,\s*\d+,/.test(l)).pop();
  if (!row) throw new Error(`no result in ${outFile}`);
  const cells = row.split(',').map((c) => c.trim());
  return Object.fromEntries(names.map((n, i) => [n, cells[i]]));
}

const ssnArg = arg('ssn');
const only = arg('session');
mkdirSync(WORK, { recursive: true });
const results: unknown[] = [];

for (const s of SESSIONS.filter((x) => !only || x.id === only)) {
  const time = new Date(s.time);
  const solar = solarIndexFor(time, sw);
  const r12 = ssnArg ? Number(ssnArg) : solar.r12;
  const month = time.getUTCMonth() + 1;
  const h0 = time.getUTCHours();
  const hours = time.getUTCMinutes() === 0 ? [h0] : [h0, (h0 + 1) % 24];
  console.log(`\n${s.id}  ${s.receiver}  ${s.time}  R12 ${r12}${ssnArg ? ' (--ssn)' : ` (${solar.basis})`}`);
  console.log(
    `${'kHz'.padStart(8)}  ${'station'.padEnd(22)} ${'km'.padStart(6)}  UTC | VOACAP: MUF  SNR  rel | P.533: MUF opMUF  SNR  rel | observed`,
  );
  const active = activeTransmissions(data, { time, includeOther: false, includeUncertain: true });
  for (const o of s.observations) {
    const a = active.find((x) => x.entry.khz === o.khz && data.stations[x.entry.stationId].name.includes(o.station));
    if (!a) {
      console.log(`${String(o.khz).padStart(8)}  ${o.station.padEnd(22)} not on air then in the current schedule`);
      continue;
    }
    const e = a.entry;
    const ctx = transmissionContext(data, e);
    if (!ctx) continue;
    const antenna = inferAntenna(ctx);
    const power = powerFor(ctx, antenna);
    const f = e.khz / 1000;
    const bearing = initialBearing(ctx.tx, s.rx);
    const km = distanceKm(ctx.tx, s.rx);
    const stationName = data.stations[e.stationId].name;

    // The transmitting antenna for ITURHFProp: the app's gain towards the receiver.
    const antennaInput: Record<string, string | number> = {};
    const pattern = antenna.pattern ? txPattern(antenna.pattern, antenna.pattern.freqMHz) : null;
    if (pattern) {
      const gains = Array.from({ length: 91 }, (_, el) => Math.max(-40, pattern.gainDbi(bearing, el)));
      const table = [`Onda Corta ${e.khz} kHz towards rx`, ' 3     3 parameters', '  0.00  [ 1] Max Gain dBi..:', '   11    [ 2] Antenna Type..: 91 values', '  0.0   [ 3] Efficiency'];
      for (let i = 0; i < 91; i += 10) table.push(gains.slice(i, i + 10).map((g) => g.toFixed(2).padStart(8)).join(''));
      const file = join(WORK, `${s.id}-${e.id}.ant11`);
      writeFileSync(file, table.join('\n') + '\n');
      Object.assign(antennaInput, { TXAntFilePath: `"${file}"`, TXGOS: 0 });
    } else {
      Object.assign(antennaInput, { TXAntFilePath: '"ISOTROPIC"', TXGOS: antennaGainToward(antenna, bearing).toFixed(2) });
    }

    for (const h of hours) {
      // VOACAP, this app's engine, at the whole hour.
      const g = voacapTxGain(antenna);
      const ref = modelFor(month).reference({
        tx: ctx.tx,
        rx: s.rx,
        month,
        ssn: r12,
        utcHour: h,
        freqsMHz: [f],
        noiseDbwAt3MHz: NOISE_ENVIRONMENTS[NOISE],
        ...(g ? { txGains: new Map([[f, { key: g.key, gainDbi: g.gainDbi }]]) } : {}),
      });
      const est = estimateFromReference(ref, f, antenna, power);
      const mode = ref.shortPath.byFreq.get(f)?.modeLabel ?? '';
      if (!est) continue;
      const voacap: ModelResult = {
        mufMHz: ref.shortPath.path.circuitMufMHz,
        fieldDbuV: est.fieldDbuV,
        snrDb: est.snrDb,
        lowerDecileDb: est.snrLowerDecileDb,
        reliability: est.reliabilityVoacap,
        mode,
      };

      // P.533-14 (ITURHFProp): hours 1–24, 24 being 00 UTC.
      const at = s.rx;
      const p = runP533(`${s.id}-${e.id}-${h}`, {
        PathName: `"${e.khz} kHz"`,
        PathTXName: '"tx"',
        'Path.L_tx.lat': ctx.tx.lat,
        'Path.L_tx.lng': ctx.tx.lon,
        ...antennaInput,
        PathRXName: '"rx"',
        'Path.L_rx.lat': at.lat,
        'Path.L_rx.lng': at.lon,
        RXAntFilePath: '"ISOTROPIC"',
        RXGOS: 0,
        AntennaOrientation: '"TX2RX"',
        'Path.year': time.getUTCFullYear(),
        'Path.month': month,
        'Path.hour': h === 0 ? 24 : h,
        'Path.SSN': Math.round(r12),
        'Path.frequency': f,
        'Path.txpower': (10 * Math.log10(power.kw)).toFixed(2),
        'Path.BW': 5000,
        'Path.SNRr': QUALITY_THRESHOLDS_DB.fair,
        'Path.SNRXXp': 90,
        'Path.ManMadeNoise': `"${NOISE.toUpperCase()}"`,
        'Path.Modulation': '"ANALOG"',
        'Path.SorL': '"SHORTPATH"',
        RptFileFormat: '"RPT_D | RPT_BMUF | RPT_OPMUF | RPT_E | RPT_SNR | RPT_SNRD | RPT_BCR | RPT_DOMMODE"',
        'LL.lat': at.lat,
        'LL.lng': at.lon,
        'LR.lat': at.lat,
        'LR.lng': at.lon,
        'UL.lat': at.lat,
        'UL.lng': at.lon,
        'UR.lat': at.lat,
        'UR.lng': at.lon,
        latinc: 1,
        lnginc: 1,
        DataFilePath: `"${P533_DATA}"`,
        RptFilePath: `"${WORK}/"`,
      });
      const p533: ModelResult = {
        mufMHz: Number(p.BMUF),
        opMufMHz: Number(p.OPMUF),
        fieldDbuV: Number(p.E),
        snrDb: Number(p.SNR),
        lowerDecileDb: Number(p.DlSN),
        reliability: Number(p.BCR) / 100,
        mode: p['Dominant mode'] ?? '',
      };
      results.push({ session: s.id, khz: e.khz, station: stationName, km, utcHour: h, r12, observed: o, voacap, p533 });
      const n = (x: number, w: number) => x.toFixed(1).padStart(w);
      const pc = (x: number) => `${Math.round(x * 100)}%`.padStart(4);
      console.log(
        `${String(e.khz).padStart(8)}  ${stationName.slice(0, 22).padEnd(22)} ${String(Math.round(km)).padStart(6)}  ${String(h).padStart(2, '0')}  |` +
          `  ${n(voacap.mufMHz, 5)} ${n(voacap.snrDb, 5)} ${pc(voacap.reliability)}  |` +
          `  ${n(p533.mufMHz, 5)} ${n(p533.opMufMHz!, 5)} ${n(p533.snrDb, 5)} ${pc(p533.reliability)}  | ${o.heard}${o.note ? ` (${o.note})` : ''}`,
      );
    }
  }
}
writeFileSync(OUT, JSON.stringify(results, null, 1));
console.log(`\nSNR: median in 5 kHz (dB). rel: fraction of days with SNR ≥ ${QUALITY_THRESHOLDS_DB.fair} dB from each model's own deciles (no power uncertainty).\n→ ${OUT}`);

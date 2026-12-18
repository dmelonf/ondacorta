/**
 * Reference predictions from voacapl, the Linux/macOS build of the original VOACAP Fortran
 * program (https://github.com/jawatson/voacapl; VOACAP is a U.S. Government work, voacapl's
 * changes are CC0). Writes tests/fixtures/voacapl-reference.json, which
 * tests/propagation/voacapl.test.ts compares the TypeScript engine against.
 *
 * voacapl is not needed to run the tests, only to regenerate the fixture:
 *
 *   git clone https://github.com/jawatson/voacapl && cd voacapl
 *   ./configure --prefix=$PWD/inst && make && make install   # serial make: Fortran modules
 *   HOME=/some/dir sh inst/bin/makeitshfbc                    # creates /some/dir/itshfbc
 *   npx tsx scripts/voacapl-reference.ts --voacapl voacapl/inst/bin/voacapl --itshfbc /some/dir/itshfbc
 *
 * Options: --mode A|W (force one mode for every case), --out FILE, --only NAME (matching cases,
 * printed instead of written).
 *
 * VOACAP's version string ends in a letter that selects code paths (database/version.w32, or
 * voacapl's --absorption-mode): "W" is the standard program, "A" adds the corrections by
 * A. Shovkoplyas (DVOACAP's author) in CURMUF, SELTXR, SETTXR and SIGDIS. DVOACAP, and so this
 * engine, contains them. The reference is therefore mode A, except on paths of up to 2000 km:
 * there VOACAP has one control point, and the CURMUF correction reads the latitude and local
 * time of a second one (CLAT(2), CLCK(2)) that is never set. DVOACAP takes them from the control
 * point itself, which is what mode W does on those paths; the other three corrections are
 * inactive there (SIGDIS maps index 1 to 1, SELTXR/SETTXR belong to the long model).
 * See docs/PROPAGATION_ENGINE.md, "Validation against VOACAP".
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

export interface ReferenceParams {
  tx: { lat: number; lon: number };
  rx: { lat: number; lon: number };
  month: number;
  ssn: number;
  txPowerKw: number;
  minTakeoffAngleDeg: number;
  manMadeNoiseDbwAt3MHz: number;
  requiredSnrDbHz: number;
  requiredReliability: number;
  longPath?: boolean;
}

interface CaseDef {
  name: string;
  params: ReferenceParams;
  /** Up to 11 frequencies, MHz (written with at most 2 decimals at >= 10 MHz, 3 below). */
  freqs: number[];
}

/** App-like settings: 1 kW isotropic reference, residential noise, 3 deg minimum angle. */
const APP = { txPowerKw: 1, minTakeoffAngleDeg: 3, manMadeNoiseDbwAt3MHz: -145, requiredSnrDbHz: 73, requiredReliability: 0.9 };
const BC = [3.955, 5.9, 7.25, 9.6, 11.975, 13.7, 15.35, 17.73, 21.65, 25.89].map(fix);
const LOW = [2.5, 3.2, 3.955, 4.75, 5.9, 6.07, 7.25, 9.6, 11.975, 15.35].map(fix);

const HEIDELBERG = { lat: 49.4, lon: 8.67 };
const MAR_DEL_PLATA = { lat: -38.01, lon: -57.54 };

const site = (lat: number, lon: number) => ({ lat, lon });
const app = (o: Partial<ReferenceParams> & Pick<ReferenceParams, 'tx' | 'rx' | 'month' | 'ssn'>): ReferenceParams => ({ ...APP, ...o });

/**
 * Circuits the app actually computes (receivers in Heidelberg and Mar del Plata, real broadcast
 * sites), covering every VOACAP distance regime: one control point (< 2000 km), three
 * (2000-4000 km), five (> 4000 km), the short/long-model blend (7000-10000 km), the long model
 * (> 10000 km) and the long path, plus polar and trans-equatorial paths, SSN 0..200, all
 * seasons and three man-made noise levels.
 */
const CASES: CaseDef[] = [
  {
    name: 'Tangier -> Belgrade, Jun, SSN 100, 500 kW, 0.1 deg (SampleIO circuit)',
    params: { tx: site(35.8, -5.9), rx: site(44.9, 20.5), month: 6, ssn: 100, txPowerKw: 500, minTakeoffAngleDeg: 0.1, manMadeNoiseDbwAt3MHz: -145, requiredSnrDbHz: 73, requiredReliability: 0.9 },
    freqs: [6.07, 7.2, 9.7, 11.85, 13.7, 15.35, 17.73, 21.65, 25.89],
  },
  { name: 'Rohrbach -> Heidelberg, Dec, SSN 80', params: app({ tx: site(48.61, 11.55), rx: HEIDELBERG, month: 12, ssn: 80 }), freqs: LOW },
  { name: 'Gen. Pacheco -> Mar del Plata, Jul, SSN 80', params: app({ tx: site(-34.46, -58.62), rx: MAR_DEL_PLATA, month: 7, ssn: 80 }), freqs: LOW },
  { name: 'Woofferton -> Heidelberg, Dec, SSN 80, remote noise', params: app({ tx: site(52.31, -2.72), rx: HEIDELBERG, month: 12, ssn: 80, manMadeNoiseDbwAt3MHz: -164 }), freqs: BC },
  { name: 'Tiganesti -> Heidelberg, Mar, SSN 30', params: app({ tx: site(44.75, 26.1), rx: HEIDELBERG, month: 3, ssn: 30 }), freqs: BC },
  { name: 'Brasilia -> Mar del Plata, Jan, SSN 120, business noise', params: app({ tx: site(-15.6, -47.83), rx: MAR_DEL_PLATA, month: 1, ssn: 120, manMadeNoiseDbwAt3MHz: -140 }), freqs: BC },
  { name: 'Kati -> Heidelberg, Dec, SSN 80', params: app({ tx: site(12.75, -8.08), rx: HEIDELBERG, month: 12, ssn: 80 }), freqs: BC },
  { name: 'Kashi -> Heidelberg, Jun, SSN 200', params: app({ tx: site(39.36, 75.76), rx: HEIDELBERG, month: 6, ssn: 200 }), freqs: BC },
  { name: 'Okeechobee -> Mar del Plata, Jun, SSN 0', params: app({ tx: site(27.46, -80.93), rx: MAR_DEL_PLATA, month: 6, ssn: 0 }), freqs: BC },
  { name: 'Okeechobee -> Heidelberg, Sep, SSN 120', params: app({ tx: site(27.46, -80.93), rx: HEIDELBERG, month: 9, ssn: 120 }), freqs: BC },
  { name: 'Anchor Point -> Heidelberg, Mar, SSN 100 (polar)', params: app({ tx: site(59.75, -151.73), rx: HEIDELBERG, month: 3, ssn: 100 }), freqs: BC },
  { name: 'Meyerton -> Heidelberg, Apr, SSN 50 (trans-equatorial)', params: app({ tx: site(-26.58, 28.13), rx: HEIDELBERG, month: 4, ssn: 50 }), freqs: BC },
  { name: 'Noblejas -> Mar del Plata, Dec, SSN 80', params: app({ tx: site(39.96, -3.43), rx: MAR_DEL_PLATA, month: 12, ssn: 80 }), freqs: BC },
  { name: 'Shepparton -> Heidelberg, Sep, SSN 60', params: app({ tx: site(-36.33, 145.4), rx: HEIDELBERG, month: 9, ssn: 60 }), freqs: BC },
  { name: 'Kashi -> Mar del Plata, Dec, SSN 80 (short path)', params: app({ tx: site(39.36, 75.76), rx: MAR_DEL_PLATA, month: 12, ssn: 80 }), freqs: BC },
  { name: 'Kashi -> Mar del Plata, Dec, SSN 80 (long path)', params: app({ tx: site(39.36, 75.76), rx: MAR_DEL_PLATA, month: 12, ssn: 80, longPath: true }), freqs: BC },
];

/** Round to what the FREQUENCY card's 5-character fields can hold. */
function fix(f: number): number {
  return f >= 10 ? Math.round(f * 100) / 100 : Math.round(f * 1000) / 1000;
}

/** Fixed-width field. Refuses values the field cannot hold exactly: the test feeds the same parameters to the engine. */
const num = (x: number, w: number, d: number) => {
  const s = x.toFixed(d);
  if (s.length > w) throw new Error(`${x} does not fit in ${w} columns`);
  if (Math.abs(Number(s) - x) > 1e-9) throw new Error(`${x} needs more than ${d} decimals`);
  return s.padStart(w);
};
const freqField = (f: number) => {
  const s = String(fix(f));
  const t = s.includes('.') ? s : `${s}.`;
  if (t.length > 5) throw new Error(`frequency ${f} does not fit`);
  return t.padStart(5);
};
/** VOACAP keeps the man-made noise in an INTEGER variable (decred.for: NOISE = XNOISE), so -140.4 would become -140. */
const noiseField = (x: number) => {
  if (!Number.isInteger(x)) throw new Error(`man-made noise ${x}: VOACAP truncates it to whole dB`);
  return `${x}.`.padStart(5);
};
const latField = (lat: number, w: number) => num(Math.abs(lat), w, 2) + (lat >= 0 ? 'N' : 'S');
const lonField = (lon: number) => num(Math.abs(lon), 9, 2) + (lon >= 0 ? 'E' : 'W');

/**
 * VOACAP input deck (formats as in voacapl's areamap.for). On the CIRCUIT card the letter S/L only
 * turns the antenna azimuths; the geometry follows the integer after it (NPSL, decred.for format
 * 1506), so a long path is written "L     1".
 */
export function deck(c: CaseDef): string {
  const p = c.params;
  if (c.freqs.length > 11) throw new Error(`${c.name}: at most 11 frequencies`);
  const card = (name: string) => name.padEnd(10);
  const freqs = [...c.freqs, ...Array<number>(11 - c.freqs.length).fill(0)].map((f) => (f ? freqField(f) : ' 0.00')).join('');
  const iso = '[default/isotrope     ]';
  return [
    `${card('LINEMAX')}   55       number of lines-per-page`,
    `${card('COEFFS')}CCIR`,
    `${card('TIME')}    1   24    1    1`,
    `${card('MONTH')} 2026${num(p.month, 5, 2)}`,
    `${card('SUNSPOT')}${num(p.ssn, 4, 0)}.`,
    `${card('LABEL')}${c.name.slice(0, 20).padEnd(20)}`,
    `${card('CIRCUIT')}${latField(p.tx.lat, 5)}${lonField(p.tx.lon)}${latField(p.rx.lat, 9)}${lonField(p.rx.lon)}  ${p.longPath ? 'L     1' : 'S     0'}`,
    `${card('SYSTEM')}   1.${noiseField(-p.manMadeNoiseDbwAt3MHz)}${num(p.minTakeoffAngleDeg, 5, 2)}${num(p.requiredReliability * 100, 4, 0)}.${num(p.requiredSnrDbHz, 5, 1)} 3.00 0.10`,
    `${card('FPROB')} 1.00 1.00 1.00 0.00`,
    `${card('ANTENNA')}    1    1    2   30     0.000${iso}  0.0${num(p.txPowerKw, 10, 4)}`,
    `${card('ANTENNA')}    2    2    2   30     0.000${iso}  0.0    0.0000`,
    `${card('FREQUENCY')}${freqs}`,
    `${card('METHOD')}   30    0`,
    'EXECUTE',
    'QUIT',
    '',
  ].join('\n');
}

const ROWS: Record<string, string> = {
  MODE: 'MODE',
  TANGLE: 'TANGLE',
  DELAY: 'DELAY',
  'V HITE': 'V_HITE',
  MUFday: 'MUFDAY',
  LOSS: 'LOSS',
  DBU: 'DBU',
  'S DBW': 'S_DBW',
  'N DBW': 'N_DBW',
  SNR: 'SNR',
  RPWRG: 'RPWRG',
  REL: 'REL',
  MPROB: 'MPROB',
  'S PRB': 'SPRB',
  'SIG LW': 'SIG_LW',
  'SIG UP': 'SIG_UP',
  'SNR LW': 'SNR_LW',
  'SNR UP': 'SNR_UP',
  SNRxx: 'SNRXX',
};

export interface ParsedHour {
  hour: number;
  muf: number;
  freqs: number[];
  values: Record<string, (number | string | null)[]>;
}

/** Parse a method-30 voacapx.out: one block per hour, 6-character label column then 5-character fields. */
export function parseOutput(text: string, freqs: number[]): { version: string; distanceKm: number; hours: ParsedHour[] } {
  const version = /VOACAP\s+L\s+(\S+)/.exec(text)?.[1] ?? '?';
  // Header: "... AZIMUTHS  N. MI.  KM" then the coordinates, azimuths and the path length.
  const distanceKm = Number(/([\d.]+)[ \t]*\r?\n[ \t]+XMTR/.exec(text)?.[1]);
  const hours: ParsedHour[] = [];
  let cur: ParsedHour | null = null;
  const ncol = freqs.length + 1;
  for (const line of text.split(/\r?\n/)) {
    const label = line.slice(6 + 12 * 5).trim();
    if (label === 'FREQ') {
      cur = { hour: Number(line.slice(0, 6)), muf: Number(line.slice(6, 11)), freqs, values: {} };
      hours.push(cur);
      continue;
    }
    if (!cur || !(label in ROWS)) continue;
    const key = ROWS[label];
    const cells: (number | string | null)[] = [];
    for (let i = 0; i < ncol; i++) {
      const s = line.slice(6 + 5 * i, 11 + 5 * i).trim();
      if (key === 'MODE') cells.push(s === '-' || s === '' ? null : s.replace(/\s+/g, ''));
      else cells.push(s === '-' || s === '' || /\*/.test(s) ? null : Number(s));
    }
    cur.values[key] = cells;
  }
  if (hours.length !== 24) throw new Error(`expected 24 hours, parsed ${hours.length}`);
  return { version, distanceKm, hours };
}

/**
 * voacapl builds the path of database/north_pole.txt without a separator after the root
 * directory (set_magnetic_pole in voacapw.for), never finds it and silently falls back to the
 * 1960 geomagnetic pole, 78.5 N 69 W. VOACAP for Windows reads 79.5 N 69 W from that file, and
 * DVOACAP uses the same. A copy in the run directory is read first, so put one there.
 */
function ensureNorthPole(itshfbc: string): void {
  const src = readFileSync(join(itshfbc, 'database', 'north_pole.txt'), 'utf8');
  if (!/^\s*79\.5\s+-69\.0\b/.test(src)) throw new Error('unexpected database/north_pole.txt');
  writeFileSync(join(itshfbc, 'run', 'north_pole.txt'), src);
}

function run(voacapl: string, itshfbc: string, c: CaseDef, mode: string): ReturnType<typeof parseOutput> {
  const base = `oc_ref_${mode}`;
  writeFileSync(join(itshfbc, 'run', `${base}.dat`), deck(c));
  execFileSync(voacapl, ['-s', `--absorption-mode=${mode}`, itshfbc, `${base}.dat`, `${base}.out`], { stdio: 'pipe' });
  return parseOutput(readFileSync(join(itshfbc, 'run', `${base}.out`), 'utf8'), c.freqs);
}

/** Paths with one VOACAP control point (GEOM: GCDKM <= 2000.01). */
const ONE_CONTROL_POINT_KM = 2000.01;

function main(): void {
  const voacapl = arg('voacapl');
  const itshfbc = arg('itshfbc');
  if (!voacapl || !itshfbc) throw new Error('usage: --voacapl BIN --itshfbc DIR [--mode A|W] [--out FILE] [--only NAME]');
  const forced = arg('mode');
  if (forced && forced !== 'A' && forced !== 'W') throw new Error('--mode must be A or W');
  ensureNorthPole(itshfbc);
  const release = execFileSync(voacapl, ['-v'], { encoding: 'utf8' }).trim();
  const only = arg('only');
  const cases = (only ? CASES.filter((c) => c.name.includes(only)) : CASES).map((c) => {
    let mode = forced ?? 'A';
    let r = run(voacapl, itshfbc, c, mode);
    if (!forced && r.distanceKm <= ONE_CONTROL_POINT_KM) {
      mode = 'W';
      r = run(voacapl, itshfbc, c, mode);
    }
    return { name: `${c.name} (${Math.round(r.distanceKm)} km)`, voacap: `VOACAP ${r.version}`, params: c.params, hours: r.hours };
  });
  const fixture = {
    note:
      `Reference values printed by ${release} (the VOACAP Fortran program, https://github.com/jawatson/voacapl; VOACAP is a ` +
      'U.S. Government work, voacapl changes are CC0), generated by scripts/voacapl-reference.ts. Isotropic antennas, ' +
      'method 30, hours 1..24 UT, geomagnetic pole 79.5 N 69 W. Version letter A = with the DVOACAP corrections ' +
      '(used above 2000 km), W = standard program (used up to 2000 km, where the two differ only by a CURMUF indexing ' +
      'error in A). Column 0 of every row is the prediction at the circuit MUF, columns 1.. follow `freqs`; ' +
      'null = not printed; mode "NA" = VOACAP does not evaluate a MUF above 30 MHz.',
    cases,
  };
  if (only) {
    console.log(JSON.stringify(fixture, null, 1));
    return;
  }
  const outFile = resolve(arg('out') ?? join(ROOT, 'tests/fixtures/voacapl-reference.json'));
  writeFileSync(outFile, `${JSON.stringify(fixture)}\n`);
  console.log(`wrote ${outFile}: ${cases.length} cases (${cases.map((c) => c.voacap.slice(-1)).join('')})`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();

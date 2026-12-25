/**
 * Running voacapl (the VOACAP Fortran program, https://github.com/jawatson/voacapl) for the
 * validation of docs/VALIDATION.md: input decks with any transmitting antenna, type-13 antenna
 * tables written from our patterns, parallel runs in separate run directories, and parsers for
 * the point-to-point (method 30) and area (.vg1) outputs.
 *
 * voacapl is not part of the website and is never bundled. Build it as
 * scripts/voacapl-reference.ts describes and pass --voacapl BIN --itshfbc DIR (or set VOACAPL and
 * ITSHFBC).
 */
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export interface VoacaplEnv {
  bin: string;
  itshfbc: string;
  /** Directory of per-worker trees and generated antenna files. */
  work: string;
  release: string;
}

export function voacaplEnv(argv: string[] = process.argv, work = resolve('validation/out/voacapl-work')): VoacaplEnv {
  const arg = (n: string) => {
    const i = argv.indexOf(`--${n}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const bin = arg('voacapl') ?? process.env.VOACAPL;
  const itshfbc = arg('itshfbc') ?? process.env.ITSHFBC;
  if (!bin || !itshfbc) throw new Error('voacapl needed: --voacapl BIN --itshfbc DIR (or VOACAPL, ITSHFBC)');
  const release = execFileSync(bin, ['-v'], { encoding: 'utf8' }).trim();
  return { bin: resolve(bin), itshfbc: resolve(itshfbc), work: resolve(work), release };
}

/**
 * The directory where generated antenna files go, as VOACAP names them: "oc/<name>" relative to
 * antennas/. Shared by all workers (written before the runs that read them).
 */
export function antennaDir(env: VoacaplEnv): string {
  const d = join(env.work, 'antennas-oc');
  mkdirSync(d, { recursive: true });
  return d;
}

/**
 * One ITSHFBC tree per worker: links to the shared data, an antennas/ directory with the standard
 * sets and ours, and its own run/ directory (voacapl writes scratch files such as type13.tmp and
 * gain01.dat there, so parallel runs must not share it). database/north_pole.txt is copied into
 * run/, since voacapl does not find it where it looks (scripts/voacapl-reference.ts).
 */
export function workerTrees(env: VoacaplEnv, n: number): string[] {
  const oc = antennaDir(env);
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const root = join(env.work, `tree${i}`);
    if (!existsSync(root)) {
      mkdirSync(join(root, 'run'), { recursive: true });
      mkdirSync(join(root, 'antennas'), { recursive: true });
      for (const e of readdirSync(env.itshfbc)) {
        if (e === 'run' || e === 'antennas') continue;
        symlinkSync(join(env.itshfbc, e), join(root, e));
      }
      for (const e of readdirSync(join(env.itshfbc, 'antennas'))) symlinkSync(join(env.itshfbc, 'antennas', e), join(root, 'antennas', e));
      symlinkSync(oc, join(root, 'antennas', 'oc'));
      const np = readFileSync(join(env.itshfbc, 'database', 'north_pole.txt'), 'utf8');
      if (!/^\s*79\.5\s+-69\.0\b/.test(np)) throw new Error('unexpected database/north_pole.txt');
      writeFileSync(join(root, 'run', 'north_pole.txt'), np);
    }
    out.push(root);
  }
  return out;
}

export function cleanWork(env: VoacaplEnv): void {
  rmSync(env.work, { recursive: true, force: true });
}

// --- Decks ------------------------------------------------------------------------------------

export interface Site {
  lat: number;
  lon: number;
}

export interface TxAntenna {
  /** File relative to antennas/, e.g. "default/isotrope" or "oc/w07f17790.13" (at most 21 characters). */
  file: string;
  /** Azimuth of the beam (deg from north): VOACAP's beam_main. */
  beamDeg: number;
  /** Design frequency (MHz) for the BS.705-type files (types 1–4), 0: the operating frequency. */
  designMHz?: number;
}

export interface P2pCase {
  label: string;
  tx: Site;
  rx: Site;
  month: number;
  ssn: number;
  /** Up to 11 frequencies (MHz). */
  freqs: number[];
  txPowerKw: number;
  txAntenna: TxAntenna;
  minTakeoffAngleDeg: number;
  /** Whole dB (VOACAP keeps it in an integer). */
  manMadeNoiseDbwAt3MHz: number;
  requiredSnrDbHz: number;
  requiredReliability: number;
  longPath?: boolean;
  /** VOACAP version letter: 'A' with the DVOACAP corrections, 'W' the standard program. */
  mode: 'A' | 'W';
}

/** Round a frequency to what the FREQUENCY card's 5-character fields hold. */
export function fixFreq(f: number): number {
  return f >= 10 ? Math.round(f * 100) / 100 : Math.round(f * 1000) / 1000;
}

const num = (x: number, w: number, d: number) => {
  const s = x.toFixed(d);
  if (s.length > w) throw new Error(`${x} does not fit in ${w} columns`);
  if (Math.abs(Number(s) - x) > 1e-9) throw new Error(`${x} needs more than ${d} decimals`);
  return s.padStart(w);
};
const freqField = (f: number) => {
  const s = String(fixFreq(f));
  const t = s.includes('.') ? s : `${s}.`;
  if (t.length > 5) throw new Error(`frequency ${f} does not fit`);
  return t.padStart(5);
};
const noiseField = (x: number) => {
  if (!Number.isInteger(x)) throw new Error(`man-made noise ${x}: VOACAP truncates it to whole dB`);
  return `${x}.`.padStart(5);
};
/** Coordinates are written with 2 decimals: callers must use such values so that the engine gets the same. */
const latField = (lat: number, w: number) => num(Math.abs(lat), w, 2) + (lat >= 0 ? 'N' : 'S');
const lonField = (lon: number) => num(Math.abs(lon), 9, 2) + (lon >= 0 ? 'E' : 'W');
const card = (name: string) => name.padEnd(10);

function antennaCards(a: TxAntenna, powerKw: number): string[] {
  if (a.file.length > 21) throw new Error(`antenna file name too long: ${a.file}`);
  return [
    `${card('ANTENNA')}    1    1    2   30${num(a.designMHz ?? 0, 10, 3)}[${a.file.padEnd(21)}]${num(a.beamDeg, 5, 1)}${num(powerKw, 10, 4)}`,
    `${card('ANTENNA')}    2    2    2   30     0.000[default/isotrope     ]  0.0    0.0000`,
  ];
}

/** Point-to-point (method 30) deck, hours 1–24 UT. On the CIRCUIT card S/L turns the antennas only; the integer after it selects the path. */
export function p2pDeck(c: P2pCase): string {
  if (c.freqs.length > 11) throw new Error(`${c.label}: at most 11 frequencies`);
  const freqs = [...c.freqs, ...Array<number>(11 - c.freqs.length).fill(0)].map((f) => (f ? freqField(f) : ' 0.00')).join('');
  return [
    `${card('LINEMAX')}   55       number of lines-per-page`,
    `${card('COEFFS')}CCIR`,
    `${card('TIME')}    1   24    1    1`,
    `${card('MONTH')} 2026${num(c.month, 5, 2)}`,
    `${card('SUNSPOT')}${num(c.ssn, 4, 0)}.`,
    `${card('LABEL')}${c.label.slice(0, 20).padEnd(20)}`,
    `${card('CIRCUIT')}${latField(c.tx.lat, 5)}${lonField(c.tx.lon)}${latField(c.rx.lat, 9)}${lonField(c.rx.lon)}  ${c.longPath ? 'L     1' : 'S     0'}`,
    `${card('SYSTEM')}   1.${noiseField(-c.manMadeNoiseDbwAt3MHz)}${num(c.minTakeoffAngleDeg, 5, 2)}${num(c.requiredReliability * 100, 4, 0)}.${num(c.requiredSnrDbHz, 5, 1)} 3.00 0.10`,
    `${card('FPROB')} 1.00 1.00 1.00 0.00`,
    ...antennaCards(c.txAntenna, c.txPowerKw),
    `${card('FREQUENCY')}${freqs}`,
    `${card('METHOD')}   30    0`,
    'EXECUTE',
    'QUIT',
    '',
  ].join('\n');
}

// --- Antenna files ----------------------------------------------------------------------------

/**
 * A VOACAP type-13 antenna file: gain (dBi) at azimuth offsets 0–359° clockwise from the beam and
 * elevations 0–90°, at one frequency; read as '(9x,10f7.3)' per azimuth (readant.for). VOACAP
 * adds parameter 1 ("Max Gain") to the table, written here as 0. In point-to-point mode it
 * interpolates linearly in azimuth between the two neighbouring degrees and in elevation between
 * whole degrees (antcalc.for, gain.for).
 */
export function type13File(title: string, fMHz: number, gain: (offsetDeg: number, elevationDeg: number) => number): string {
  const lines = [
    `${title.slice(0, 40).padEnd(20)}:Onda Corta type 13 table`,
    ' 4     4 parameters',
    '  0.00  [ 1] Max Gain dBi..:',
    '  13    [ 2] Antenna Type..: 360 x 91 gain values follow',
    '  0.0   [ 3] Efficiency (for IONCAP)',
    `${fMHz.toFixed(3).padStart(6)}  [ 4] Frequency`,
  ];
  for (let az = 0; az < 360; az++) {
    const v: string[] = [];
    for (let el = 0; el <= 90; el++) {
      const g = Math.max(-99.999, Math.min(999.999, gain(az > 180 ? az - 360 : az, el)));
      v.push(g.toFixed(3).padStart(7));
    }
    for (let i = 0; i < 91; i += 10) lines.push((i === 0 ? String(az).padStart(5) + '    ' : ' '.repeat(9)) + v.slice(i, i + 10).join(''));
  }
  return lines.join('\n') + '\n';
}

/** The table a type-13 file holds, as VOACAP reads it (values rounded to 0.001 dB). */
export function type13Table(gain: (offsetDeg: number, elevationDeg: number) => number): Float64Array {
  const t = new Float64Array(360 * 91);
  for (let az = 0; az < 360; az++)
    for (let el = 0; el <= 90; el++) t[az * 91 + el] = Number(Math.max(-99.999, Math.min(999.999, gain(az > 180 ? az - 360 : az, el))).toFixed(3));
  return t;
}

/**
 * VOACAP's point-to-point evaluation of a type-13 table: linear in the azimuth offset between
 * whole degrees, then linear in elevation between whole degrees (the frequency interpolation of
 * gain.for has no effect: the table is the same at every frequency).
 */
export function voacapType13Gain(t: Float64Array, beamDeg: number): (azimuthDeg: number, elevationDeg: number) => number {
  return (az, el) => {
    // offazim = ztaz − beam_main, +360 when negative; the table index is its integer part.
    let off = az - beamDeg;
    if (off < 0) off += 360;
    // Single precision in VOACAP; here the same formula in double precision.
    const i1 = Math.floor(off) % 360, i2 = (i1 + 1) % 360;
    const fr = off - Math.floor(off);
    const j = Math.min(91, Math.floor(el + 1));
    const jp1 = Math.min(91, j + 1);
    const xd = el - (j - 1);
    const at = (ia: number, jj: number) => t[ia * 91 + jj - 1];
    const g1 = at(i1, j) + fr * (at(i2, j) - at(i1, j));
    const g2 = at(i1, jp1) + fr * (at(i2, jp1) - at(i1, jp1));
    return g1 + xd * (g2 - g1);
  };
}

// --- Running ----------------------------------------------------------------------------------

/** Run one deck in a worker tree; returns the output text. */
export function runDeck(env: VoacaplEnv, root: string, name: string, deckText: string, mode: 'A' | 'W'): Promise<string> {
  writeFileSync(join(root, 'run', `${name}.dat`), deckText);
  return new Promise((ok, fail) => {
    execFile(env.bin, ['-s', `--absorption-mode=${mode}`, root, `${name}.dat`, `${name}.out`], { maxBuffer: 1 << 26 }, (err) => {
      if (err) return fail(err);
      try {
        ok(readFileSync(join(root, 'run', `${name}.out`), 'utf8'));
      } catch (e) {
        fail(e);
      }
    });
  });
}

/** Run jobs on a pool of worker trees. */
export async function runPool<J, R>(trees: string[], jobs: J[], run: (root: string, job: J, i: number) => Promise<R>, progress?: (done: number) => void): Promise<R[]> {
  const out: R[] = new Array(jobs.length);
  let next = 0, done = 0;
  await Promise.all(
    trees.map(async (root) => {
      while (next < jobs.length) {
        const i = next++;
        out[i] = await run(root, jobs[i], i);
        done++;
        if (progress && done % 50 === 0) progress(done);
      }
    }),
  );
  return out;
}

// --- Parsing ----------------------------------------------------------------------------------

/** Rows of the method-30 output, by label. */
export const P2P_ROWS: Record<string, string> = {
  MODE: 'MODE',
  TANGLE: 'TANGLE',
  RANGLE: 'RANGLE',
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
  'TGAIN': 'TGAIN',
  'RGAIN': 'RGAIN',
  SNRxx: 'SNRXX',
};

export interface P2pHour {
  hour: number;
  muf: number;
  /** Column 0: the circuit MUF; 1..: the deck's frequencies. null: not printed. */
  values: Record<string, (number | string | null)[]>;
}

export interface P2pOutput {
  version: string;
  distanceKm: number;
  hours: P2pHour[];
}

/** Parse a method-30 output: one block per hour, a 6-character label column then 5-character fields. */
export function parseP2p(text: string, nFreqs: number): P2pOutput {
  const version = /VOACAP\s+L\s+(\S+)/.exec(text)?.[1] ?? '?';
  const distanceKm = Number(/([\d.]+)[ \t]*\r?\n[ \t]+XMTR/.exec(text)?.[1]);
  const hours: P2pHour[] = [];
  let cur: P2pHour | null = null;
  const ncol = nFreqs + 1;
  for (const line of text.split(/\r?\n/)) {
    const label = line.slice(6 + 12 * 5).trim();
    if (label === 'FREQ') {
      cur = { hour: Number(line.slice(0, 6)), muf: Number(line.slice(6, 11)), values: {} };
      hours.push(cur);
      continue;
    }
    if (!cur || !(label in P2P_ROWS)) continue;
    const key = P2P_ROWS[label];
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

/** Paths with one VOACAP control point (GEOM: GCDKM <= 2000.01). */
export const ONE_CONTROL_POINT_KM = 2000.01;

/**
 * The VOACAP version letter for the reference on a path of this length, as in
 * scripts/voacapl-reference.ts and docs/PROPAGATION_ENGINE.md ("Which VOACAP"): W on paths with one
 * control point, A above. On 2000–4000 km paths A's CURMUF index is right when the first sample
 * area controls the MUF and points 1000 km from the receiver when the second does; a diagnostic
 * build with that index corrected (docs/VALIDATION.md) separates those hours.
 */
export function referenceVersion(distanceKm: number): 'A' | 'W' {
  return distanceKm <= ONE_CONTROL_POINT_KM ? 'W' : 'A';
}

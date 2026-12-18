import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  IONO_FILE_BYTES,
  ionoMonthFileName,
  parseIonoMonth,
  snrExceedanceProbability,
  utcHourToVoacapTime,
  VoacapPredictor,
  type VoacapFrequencyResult,
  type VoacapInput,
  type VoacapPrediction,
} from '../../src/propagation/voacap';
import { encodeIonoMonth, IONO_HEADER_BYTES, COEFF_BLOCK_BYTES } from '../../src/propagation/voacap/ionodata';

// Reference values: DVOACAP SampleIO (MIT License, (c) Alex Shovkoplyas), see the fixture's "note".
interface FixtureHour {
  hour: number;
  muf: number;
  freqs: number[];
  values: Record<string, (number | string)[]>;
}
interface FixtureCase {
  name: string;
  params: Omit<VoacapInput, 'utcHour' | 'frequenciesMHz'>;
  hours: FixtureHour[];
}
const HERE = dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(
  readFileSync(resolve(HERE, '../fixtures/voacap-sampleio.json'), 'utf8'),
) as { cases: FixtureCase[] };

const IONO_DIR = resolve(HERE, '../../public/iono');
const loadMonth = (m: number) => parseIonoMonth(readFileSync(resolve(IONO_DIR, ionoMonthFileName(m))));

const predictor = new VoacapPredictor();
beforeAll(() => {
  for (let m = 1; m <= 12; m++) predictor.addMonthData(loadMonth(m));
});

/** Printed column -> [accessor, number of decimals printed by DVOACAP]. */
const COLUMNS: Record<string, [(r: VoacapFrequencyResult) => number, number]> = {
  TANGLE: [(r) => r.takeoffAngleDeg, 1],
  DELAY: [(r) => r.delayMs, 1],
  V_HITE: [(r) => r.virtualHeightKm, 0],
  MUFDAY: [(r) => r.mufDay, 2],
  LOSS: [(r) => r.totalLossDb, 0],
  DBU: [(r) => r.fieldStrengthDbuV, 0],
  S_DBW: [(r) => r.signalPowerDbw, 0],
  N_DBW: [(r) => r.noisePowerDbw, 0],
  SNR: [(r) => r.snrDb, 0],
  RPWRG: [(r) => r.requiredPowerGainDb, 0],
  REL: [(r) => r.reliability, 2],
  MPROB: [(r) => r.multipathProbability, 2],
  SPRB: [(r) => r.serviceProbability, 2],
  SIG_LW: [(r) => r.signalLowerDecileDb, 1],
  SIG_UP: [(r) => r.signalUpperDecileDb, 1],
  SNR_LW: [(r) => r.snrLowerDecileDb, 1],
  SNR_UP: [(r) => r.snrUpperDecileDb, 1],
  SNRXX: [(r) => r.snrAtRequiredReliabilityDb, 0],
};

describe('DVOACAP SampleIO reproduction', () => {
  for (const c of fixture.cases) {
    it(c.name, () => {
      const maxDev: Record<string, number> = {};
      const failures: string[] = [];
      for (const h of c.hours) {
        const out = predictor.predict({ ...c.params, utcHour: h.hour, frequenciesMHz: h.freqs, includeMuf: true });
        expect(out.mufResult).toBeDefined();
        // DVOACAP prints the circuit MUF with 2 decimals (json) or 1 decimal (txt).
        expect(Math.abs(out.mufResult!.frequencyMHz - h.muf)).toBeLessThanOrEqual(0.051);
        const ours = [out.mufResult!, ...out.results];
        ours.forEach((r, i) => {
          if (r.modeLabel !== h.values.MODE[i]) failures.push(`${h.hour}h col ${i}: MODE ${r.modeLabel} != ${h.values.MODE[i]}`);
          for (const [key, [get, decimals]] of Object.entries(COLUMNS)) {
            const expected = h.values[key][i] as number;
            const dev = Math.abs(get(r) - expected);
            maxDev[key] = Math.max(maxDev[key] ?? 0, dev);
            // Printed values are rounded: allow half a unit of the last digit plus 5% of a unit
            // (DVOACAP computes in single precision, this port in double precision).
            const unit = 10 ** -decimals;
            if (dev > 0.55 * unit + 1e-9) failures.push(`${h.hour}h col ${i}: ${key} ${get(r)} vs ${expected}`);
          }
        });
      }
      expect(failures).toEqual([]);
      // Keep the observed agreement visible in the test log.
      console.info(c.name, 'max |dev|', JSON.stringify(maxDev, (_k, v: unknown) => (typeof v === 'number' ? +v.toFixed(4) : v)));
    });
  }
});

const MADRID = { lat: 40.4, lon: -3.7 };
const base = (o: Partial<VoacapInput> = {}): VoacapInput => ({
  tx: MADRID,
  rx: { lat: 48.9, lon: 2.3 },
  month: 3,
  ssn: 80,
  utcHour: 12,
  frequenciesMHz: [3.5, 5, 7, 10, 14, 21, 28],
  txPowerKw: 100,
  ...o,
});

function expectSane(p: VoacapPrediction): void {
  expect(Number.isFinite(p.path.distanceKm)).toBe(true);
  expect(Number.isFinite(p.path.azimuthTxToRxDeg)).toBe(true);
  expect(p.path.circuitMufMHz).toBeGreaterThan(0);
  expect(p.path.controlPoints.length).toBeGreaterThan(0);
  for (const r of p.results) {
    for (const [k, v] of Object.entries(r)) {
      if (typeof v === 'number') expect(Number.isFinite(v), `${r.frequencyMHz} MHz ${k}`).toBe(true);
    }
    expect(r.reliability).toBeGreaterThanOrEqual(0);
    expect(r.reliability).toBeLessThanOrEqual(1);
    expect(r.mufDay).toBeGreaterThanOrEqual(0);
    expect(r.mufDay).toBeLessThanOrEqual(1);
    expect(r.noisePowerDbw).toBeLessThan(-100);
  }
}

describe('sanity', () => {
  it('mid-latitude 1000 km path: daytime MUF above night-time MUF, F2 mode near the MUF', () => {
    const day = predictor.predict(base());
    const night = predictor.predict(base({ utcHour: 0 }));
    expectSane(day);
    expectSane(night);
    expect(day.path.distanceKm).toBeCloseTo(1057, -1);
    expect(day.path.circuitMufMHz).toBeGreaterThan(night.path.circuitMufMHz);
    const r14 = day.results.find((r) => r.frequencyMHz === 14)!;
    expect(r14.method).toBe('short');
    expect(r14.modeLabel).toBe('1F2');
    expect(r14.reliability).toBeGreaterThan(0.3);
  });

  it('utcHour 0 and 24 are the same time', () => {
    expect(utcHourToVoacapTime(0)).toBe(1);
    expect(utcHourToVoacapTime(24)).toBe(1);
    expect(utcHourToVoacapTime(6)).toBe(0.25);
    expect(predictor.predict(base({ utcHour: 0 }))).toEqual(predictor.predict(base({ utcHour: 24 })));
  });

  it('all-sea path (Hawaii -> Tahiti) has only sea control points', () => {
    const p = predictor.predict(base({ tx: { lat: 21.3, lon: -157.8 }, rx: { lat: -17.5, lon: -149.6 } }));
    expectSane(p);
    expect(p.path.controlPoints.every((cp) => !cp.land)).toBe(true);
  });

  it('polar path (Alert -> Tromso)', () => {
    const p = predictor.predict(base({ tx: { lat: 82.5, lon: -62.3 }, rx: { lat: 69.6, lon: 19.0 } }));
    expectSane(p);
    expect(Math.max(...p.path.controlPoints.map((c) => Math.abs(c.magLatDeg)))).toBeGreaterThan(70);
  });

  it('antipodal path (~20,000 km)', () => {
    const p = predictor.predict(base({ rx: { lat: -40.4, lon: 176.3 } }));
    expectSane(p);
    expect(p.path.distanceKm).toBeGreaterThan(19900);
    expect(p.path.controlPoints).toHaveLength(5);
    expect(Math.min(...p.results.map((r) => r.totalLossDb))).toBeLessThan(250);
  });

  it('100 km path (NVIS): high take-off angles', () => {
    const p = predictor.predict(base({ rx: { lat: 41.3, lon: -3.7 } }));
    expectSane(p);
    expect(p.path.distanceKm).toBeCloseTo(100, -1);
    const r7 = p.results.find((r) => r.frequencyMHz === 7)!;
    expect(r7.takeoffAngleDeg).toBeGreaterThan(60);
    expect(r7.modeLabel).toBe('1F2');
  });

  it('long path: complementary distance and reversed azimuths', () => {
    const rx = { lat: 35.7, lon: 139.7 }; // Tokyo
    const sp = predictor.predict(base({ rx }));
    const lp = predictor.predict(base({ rx, longPath: true }));
    expectSane(sp);
    expectSane(lp);
    expect(lp.path.longPath).toBe(true);
    expect(sp.path.distanceKm + lp.path.distanceKm).toBeCloseTo(2 * Math.PI * 6370, 3);
    const diff = (a: number, b: number) => (((a - b) % 360) + 360) % 360;
    expect(diff(lp.path.azimuthTxToRxDeg, sp.path.azimuthTxToRxDeg)).toBeCloseTo(180, 6);
    expect(diff(lp.path.azimuthRxToTxDeg, sp.path.azimuthRxToTxDeg)).toBeCloseTo(180, 6);
    expect(lp.results.every((r) => r.method !== 'smooth')).toBe(true);
  });

  it('10x transmitter power gives +10 dB signal and SNR', () => {
    const lo = predictor.predict(base({ txPowerKw: 10 }));
    const hi = predictor.predict(base({ txPowerKw: 100 }));
    lo.results.forEach((r, i) => {
      expect(hi.results[i].signalPowerDbw - r.signalPowerDbw).toBeCloseTo(10, 6);
      expect(hi.results[i].snrDb - r.snrDb).toBeCloseTo(10, 6);
      expect(hi.results[i].totalLossDb).toBeCloseTo(r.totalLossDb, 6);
      expect(hi.results[i].reliability).toBeGreaterThanOrEqual(r.reliability);
    });
  });

  it('antenna gain callbacks are applied (degrees in, dBi out)', () => {
    const seen: [number, number, number][] = [];
    const g = predictor.predict(
      base({
        rxGainDbi: (az, el, f) => {
          seen.push([az, el, f]);
          return 6;
        },
      }),
    );
    const iso = predictor.predict(base());
    g.results.forEach((r, i) => {
      expect(r.rxGainDbi).toBe(6);
      expect(r.signalPowerDbw - iso.results[i].signalPowerDbw).toBeCloseTo(6, 6);
    });
    expect(seen.length).toBeGreaterThan(0);
    for (const [az, el] of seen) {
      expect(az).toBeGreaterThanOrEqual(0);
      expect(az).toBeLessThanOrEqual(360);
      expect(el).toBeGreaterThanOrEqual(0);
      expect(el).toBeLessThanOrEqual(90);
    }
  });

  it('frequencies far above the MUF are unreliable', () => {
    const p = predictor.predict(base({ utcHour: 0, frequenciesMHz: [21, 28] }));
    expect(p.path.circuitMufMHz).toBeLessThan(10);
    for (const r of p.results) {
      expect(r.mufDay).toBeLessThan(0.01);
      expect(r.reliability).toBeLessThan(0.01);
    }
  });

  it('daytime D-layer absorption hurts low frequencies more', () => {
    const io = { tx: MADRID, rx: { lat: 55.75, lon: 37.6 }, month: 3, ssn: 120, frequenciesMHz: [4, 6, 9, 12] };
    const day = predictor.predict(base({ ...io, utcHour: 12 }));
    const night = predictor.predict(base({ ...io, utcHour: 24 }));
    const extra = day.results.map((r, i) => r.totalLossDb - night.results[i].totalLossDb);
    for (let i = 1; i < extra.length; i++) expect(extra[i]).toBeLessThan(extra[i - 1]);
    expect(extra[0] - extra[3]).toBeGreaterThan(50);
  });

  it('more man-made noise lowers the SNR', () => {
    const quiet = predictor.predict(base({ manMadeNoiseDbwAt3MHz: -164 }));
    const noisy = predictor.predict(base({ manMadeNoiseDbwAt3MHz: -136 }));
    noisy.results.forEach((r, i) => {
      expect(r.noisePowerDbw).toBeGreaterThan(quiet.results[i].noisePowerDbw);
      expect(r.snrDb).toBeLessThan(quiet.results[i].snrDb);
    });
  });

  it('snrExceedanceProbability reproduces the reliability figure', () => {
    const p = predictor.predict(base({ requiredSnrDbHz: 60 }));
    for (const r of p.results) expect(snrExceedanceProbability(r, 60)).toBeCloseTo(r.reliability, 5);
  });

  it('rejects invalid input', () => {
    expect(() => predictor.predict(base({ month: 13 }))).toThrow(RangeError);
    expect(() => predictor.predict(base({ txPowerKw: 0 }))).toThrow(RangeError);
    expect(() => predictor.predict(base({ frequenciesMHz: [] }))).toThrow(RangeError);
    expect(() => predictor.predict(base({ tx: { lat: 91, lon: 0 } }))).toThrow(RangeError);
    expect(() => new VoacapPredictor().predict(base())).toThrow(/month 3/);
  });
});

describe('ionospheric data files', () => {
  it('parse all 12 months', () => {
    for (let m = 1; m <= 12; m++) {
      const bytes = readFileSync(resolve(IONO_DIR, ionoMonthFileName(m)));
      expect(bytes.byteLength).toBe(IONO_FILE_BYTES);
      const d = parseIonoMonth(bytes);
      expect(d.month).toBe(m);
      // Every F2 coefficient block is non-trivial.
      expect(d.xf2cof.some((v) => v !== 0)).toBe(true);
    }
  });

  it('encode/parse round trip and rejection of corrupt files', () => {
    const bytes = new Uint8Array(readFileSync(resolve(IONO_DIR, ionoMonthFileName(7))));
    const coeff = bytes.subarray(IONO_HEADER_BYTES, IONO_HEADER_BYTES + COEFF_BLOCK_BYTES);
    const fof2 = bytes.subarray(IONO_HEADER_BYTES + COEFF_BLOCK_BYTES);
    expect(encodeIonoMonth(7, coeff, fof2)).toEqual(bytes);

    const bad = bytes.slice();
    bad[0] = 0x58;
    expect(() => parseIonoMonth(bad)).toThrow();
    expect(() => parseIonoMonth(bytes.slice(0, IONO_FILE_BYTES - 4))).toThrow();
  });
});

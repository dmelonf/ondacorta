import { describe, expect, it } from 'vitest';
import {
  aboveMufLossDb,
  closedNightMufRatio,
  mixtureExceedance,
  mixtureQuantile,
  normalQuantile,
} from '../src/propagation/availability';
import { QUALITY_THRESHOLDS_DB, tonightDistribution } from '../src/propagation/reception';
import { snrExceedanceProbability } from '../src/propagation/voacap';

describe('above-the-MUF loss (ITU-R P.533-14 eqs. 25 and 26)', () => {
  it('is zero at or below the basic MUF', () => {
    expect(aboveMufLossDb(0.8)).toBe(0);
    expect(aboveMufLossDb(1)).toBe(0);
  });

  it('follows 36·√(f/fb − 1) dB for F2 modes, at most 62 dB', () => {
    expect(aboveMufLossDb(1.1)).toBeCloseTo(36 * Math.sqrt(0.1), 9);
    expect(aboveMufLossDb(1.25)).toBeCloseTo(18, 9);
    expect(aboveMufLossDb(5)).toBe(62);
  });

  it('follows 130·(f/fb − 1)² dB for E modes, at most 81 dB', () => {
    expect(aboveMufLossDb(1.1, 'E')).toBeCloseTo(1.3, 9);
    expect(aboveMufLossDb(3, 'E')).toBe(81);
  });

  it('is consistent with the night-time operational MUF of ITU-R P.1240 (Rop ≈ 1.30–1.35)', () => {
    // A link with about 20 dB of margin stays usable up to the operational MUF.
    expect(aboveMufLossDb(1.3)).toBeLessThan(20);
    expect(aboveMufLossDb(1.35)).toBeGreaterThan(20);
  });
});

describe('MUF on the nights it is below the working frequency', () => {
  it('normal quantiles', () => {
    expect(normalQuantile(0.5)).toBeCloseTo(0, 9);
    expect(normalQuantile(0.9)).toBeCloseTo(1.2816, 3);
    expect(normalQuantile(0.1)).toBeCloseTo(-1.2816, 3);
    expect(normalQuantile(0.001)).toBeCloseTo(-3.0902, 3);
  });

  it('is never below the frequency (ratio ≥ 1)', () => {
    for (const p of [0, 0.01, 0.3, 0.5, 0.7, 0.99, 1]) {
      for (const f of [3, 3.6, 4, 6]) expect(closedNightMufRatio(f, 3.6, p)).toBeGreaterThanOrEqual(1);
    }
  });

  it('lies further below f than the median MUF does when the path is closed on most nights', () => {
    // A short path at night: 3995 kHz, median MUF 3.6 MHz, open on one night in three.
    expect(closedNightMufRatio(3.995, 3.6, 0.34)).toBeGreaterThan(3.995 / 3.6);
  });

  it('is about f/MUF when the path is practically never open', () => {
    expect(closedNightMufRatio(5.04, 3.6, 0)).toBeCloseTo(1.4, 2);
  });
});

describe("tonight's distribution", () => {
  const base = {
    supportedSnrDb: 40,
    lowerDecileDb: 15,
    upperDecileDb: 9,
    freqMHz: 4,
    mufMHz: 3.6,
    layer: 'F' as const,
    powerSigmaDb: 0,
  };

  it('equals VOACAP when the path is always supported and the power is known', () => {
    const d = tonightDistribution({ ...base, mufDay: 1 });
    expect(d.medianDb).toBeCloseTo(40, 6);
    const voacap = snrExceedanceProbability(
      { snrDb: 40, snrLowerDecileDb: 15, snrUpperDecileDb: 9, hasModes: true },
      QUALITY_THRESHOLDS_DB.fair,
    );
    expect(d.reliability).toBeCloseTo(voacap, 9);
    expect(d.closedNightLossDb).toBe(0);
  });

  it('is never more optimistic than VOACAP alone', () => {
    const v = tonightDistribution({ ...base, mufDay: 1 });
    for (const mufDay of [0, 0.1, 0.34, 0.5, 0.8, 0.99]) {
      const d = tonightDistribution({ ...base, mufDay });
      expect(d.medianDb).toBeLessThanOrEqual(v.medianDb + 1e-6);
      expect(d.reliability).toBeLessThanOrEqual(v.reliability + 1e-9);
    }
  });

  it('gets worse as the frequency rises above the MUF', () => {
    // Consistent inputs: one MUF distribution (median 3.6 MHz, σ = 15 %), frequency rising through it.
    const sigma = 0.15 * 3.6;
    const r = [0.9, 0.6, 0.34, 0.1].map((mufDay) =>
      tonightDistribution({ ...base, freqMHz: 3.6 + sigma * normalQuantile(1 - mufDay), mufDay }),
    );
    for (let i = 1; i < r.length; i++) {
      expect(r[i].medianDb).toBeLessThan(r[i - 1].medianDb);
      expect(r[i].reliability).toBeLessThanOrEqual(r[i - 1].reliability);
    }
  });

  it('widens with an unknown power without moving the median of a supported path', () => {
    const known = tonightDistribution({ ...base, supportedSnrDb: 15, mufDay: 1 });
    const unknown = tonightDistribution({ ...base, supportedSnrDb: 15, mufDay: 1, powerSigmaDb: 10 });
    expect(unknown.medianDb).toBeCloseTo(known.medianDb, 6);
    expect(unknown.lowerDecileDb).toBeGreaterThan(known.lowerDecileDb);
    expect(unknown.reliability).toBeLessThan(known.reliability);
  });

  it('mixture quantiles invert the exceedance probability', () => {
    const c = [
      { weight: 0.3, medianDb: 40, lowerSigmaDb: 12, upperSigmaDb: 7 },
      { weight: 0.7, medianDb: 22, lowerSigmaDb: 12, upperSigmaDb: 7 },
    ];
    for (const q of [0.1, 0.5, 0.9]) expect(1 - mixtureExceedance(c, mixtureQuantile(c, q))).toBeCloseTo(q, 6);
  });
});

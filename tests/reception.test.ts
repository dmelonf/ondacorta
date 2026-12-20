import { describe, expect, it } from 'vitest';
import { estimateFromReference, QUALITY_THRESHOLDS_DB, snrDistribution, BANDWIDTH_DB } from '../src/propagation/reception';
import { snrExceedanceProbability, type VoacapFrequencyResult, type VoacapPathInfo } from '../src/propagation/voacap';
import type { AntennaModel } from '../src/propagation/antenna';

describe('SNR distribution of an estimate', () => {
  const base = { snrDb: 15, lowerDecileDb: 15, upperDecileDb: 9 };

  it("is VOACAP's own distribution when the power is known", () => {
    const d = snrDistribution({ ...base, powerSigmaDb: 0 });
    expect(d.lowerDecileDb).toBe(15);
    expect(d.upperDecileDb).toBe(9);
    const voacap = snrExceedanceProbability(
      { snrDb: 15, snrLowerDecileDb: 15, snrUpperDecileDb: 9, hasModes: true },
      QUALITY_THRESHOLDS_DB.fair,
    );
    expect(d.reliability).toBe(voacap);
  });

  it('adds an unknown power in quadrature to both deciles', () => {
    const d = snrDistribution({ ...base, powerSigmaDb: 10 });
    // A standard deviation σ widens a decile by 1.28·σ in quadrature.
    expect(d.lowerDecileDb).toBeCloseTo(Math.hypot(15, 12.8), 9);
    expect(d.upperDecileDb).toBeCloseTo(Math.hypot(9, 12.8), 9);
  });

  it('makes a link above the threshold less certain, and one below it less hopeless', () => {
    const above = { ...base, snrDb: 20 };
    const below = { ...base, snrDb: 0 };
    expect(snrDistribution({ ...above, powerSigmaDb: 10 }).reliability).toBeLessThan(
      snrDistribution({ ...above, powerSigmaDb: 0 }).reliability,
    );
    expect(snrDistribution({ ...below, powerSigmaDb: 10 }).reliability).toBeGreaterThan(
      snrDistribution({ ...below, powerSigmaDb: 0 }).reliability,
    );
  });

  it('gives a reliability of one half at the "Regular" threshold', () => {
    expect(snrDistribution({ ...base, snrDb: QUALITY_THRESHOLDS_DB.fair, powerSigmaDb: 5 }).reliability).toBeCloseTo(0.5, 9);
  });
});

describe('estimate from the 1 kW isotropic reference', () => {
  const path = { distanceKm: 433, circuitMufMHz: 3.6, azimuthTxToRxDeg: 180 } as VoacapPathInfo;
  const r = {
    frequencyMHz: 3.995,
    hasModes: true,
    snrDb: 64.1,
    snrLowerDecileDb: 18.4,
    snrUpperDecileDb: 12.1,
    signalPowerDbw: -110,
    fieldStrengthDbuV: 30,
    noisePowerDbw: -174.1,
    mufDay: 0.34,
    modeLabel: '1F2',
    hops: 1,
    takeoffAngleDeg: 40,
  } as VoacapFrequencyResult;
  const omni: AntennaModel = { kind: 'omni', gainDbi: 2, basis: 'none' };
  const ref = { shortPath: { path, byFreq: new Map([[3.995, r]]) } };

  it("keeps VOACAP's median, shifted only by power and antenna gain", () => {
    const est = estimateFromReference(ref, 3.995, omni, { kw: 10, sigmaDb: 10 })!;
    expect(est.snrDb).toBeCloseTo(64.1 + 10 + 2 - BANDWIDTH_DB, 9);
    expect(est.snrDbHz).toBeCloseTo(64.1 + 12, 9);
    expect(est.signalDbw).toBeCloseTo(-110 + 12, 9);
    expect(est.fieldDbuV).toBeCloseTo(30 + 12, 9);
    expect(est.mufDay).toBe(0.34);
    expect(est.snrLowerDecileDb).toBeCloseTo(Math.hypot(18.4, 12.8), 9);
  });

  it("equals VOACAP's reliability, at the AM threshold, when the power is known", () => {
    const est = estimateFromReference(ref, 3.995, omni, { kw: 1, sigmaDb: 0 })!;
    const voacap = snrExceedanceProbability(r, QUALITY_THRESHOLDS_DB.fair + BANDWIDTH_DB - 2);
    expect(est.reliability).toBeCloseTo(voacap, 12);
  });
});

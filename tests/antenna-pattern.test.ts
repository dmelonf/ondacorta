/**
 * Transmitting-antenna patterns (antenna-pattern.ts) against the ITU-R reference patterns, and the
 * gain handed to VOACAP with its documented uncertainties (tx-gain.ts).
 *
 * Reference values: ITU-R BS.80-3 (Tables 1–4: numeric patterns of horizontal dipole curtains,
 * design frequency 10 MHz, directivity over real ground) and ITU-R BS.705-2 (11/2025), Annex 1,
 * Attachment 1 (pattern figures and their stated gains, normalised with perfect ground).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  INTEGRATION,
  NORMALISATION,
  REFERENCE_SCREEN,
  computePattern,
  parseAntennaDesignation,
} from '../src/propagation/antenna-pattern';
import { ALL_TX_MODEL_PIECES, TX_MODEL_PIECES } from '../src/propagation/model-pieces';
import { NARROW_SCREEN, SCREEN_BACK_SIGMA_DB, narrowScreen, txPattern } from '../src/propagation/tx-gain';

const P = (d: string) => {
  const g = parseAntennaDesignation(d);
  if (!g) throw new Error(`not parsed: ${d}`);
  return g;
};

describe('ITU antenna designations', () => {
  it('parses the BS.705 families used by HFCC', () => {
    expect(P('AHR(S)4/4/0.5')).toMatchObject({ kind: 'curtain', reflector: 'aperiodic' });
    expect(P('CHR2/2/0.5')).toMatchObject({ kind: 'curtain', reflector: 'tuned' });
    expect(P('CH1/1/0.3')).toMatchObject({ kind: 'curtain', reflector: 'none' });
    expect(P('CT1/2/0.3').kind).toBe('tropical');
    expect(P('HQ1/0.3').kind).toBe('quadrant');
    expect(P('HX0.3').kind).toBe('crossed-dipole');
    expect(P('LPH18/35/30/30/3/26/89').kind).toBe('log-periodic');
    expect(P('RH90/55/15').kind).toBe('rhombic');
    expect(P('VM12.5/12.5/120/3').kind).toBe('monopole');
    expect(parseAntennaDesignation('unknown')).toBeNull();
  });
});

describe('patterns against ITU-R BS.80-3 (directivity over real ground)', () => {
  // BS.80-3's front-to-back ratio (21 dB) corresponds to a screen of 50 wires per wavelength.
  const screen = { ...REFERENCE_SCREEN, wiresPerWavelength: 50 };
  const at = (d: string, fr: number, slewDeg?: number) =>
    computePattern(P(d), { fMHz: 10 * fr, designMHz: 10, screen, ...(slewDeg ? { slewDeg } : {}) })!;
  beforeEach(() => {
    NORMALISATION.mode = 'hemisphere';
  });
  afterEach(() => {
    NORMALISATION.mode = 'perfect-ground';
  });

  it('gives the gain and elevation of Table 1 for aperiodic screens, no reflector and one-bay tuned reflectors', () => {
    const table1: [string, number, number][] = [
      ['AHR4/4/1.0', 22.3, 7],
      ['AHR4/4/0.5', 21.5, 9],
      ['AHR2/4/0.5', 18.8, 9],
      ['CHR1/2/0.5', 14.1, 17],
      ['CHR1/1/0.3', 9.6, 44],
      ['CH2/1/0.5', 10.8, 28],
      ['CH1/1/0.3', 6.9, 47],
    ];
    for (const [d, g, el] of table1) {
      const p = at(d, 1);
      expect(Math.abs(p.maxGainDbi - g), d).toBeLessThan(0.1);
      expect(Math.abs(p.maxElevationDeg - el), d).toBeLessThan(1);
    }
  });

  it('reproduces the vertical pattern of Table 2 (HR(S) 4/4/0.5) across the frequency range', () => {
    const table2: [number, Record<number, number>][] = [
      [0.6, { 3: 9.9, 6: 4.4, 9: 1.7, 12: 0.4, 15: 0.0, 18: 0.3, 21: 1.3, 24: 2.9, 27: 5.2, 30: 8.3 }],
      [1.0, { 3: 6.0, 6: 1.3, 8: 0.2, 9: 0.0, 12: 0.8, 15: 3.5, 18: 8.6 }],
      [1.4, { 3: 3.6, 6: 0.1, 8: 0.3, 9: 1.1, 12: 6.1 }],
    ];
    for (const [fr, rows] of table2) {
      const p = at('AHR(S)4/4/0.5', fr);
      for (const [el, att] of Object.entries(rows)) expect(p.maxGainDbi - p.rawGainDbi(0, Number(el))).toBeCloseTo(att, 0);
    }
  });

  it('reproduces the azimuthal pattern of Table 3a, front to back', () => {
    const table3a: [number, Record<number, number>][] = [
      [0.6, { 10: 0.8, 20: 3.2, 30: 7.5, 180: 23.9 }],
      [1.0, { 5: 0.5, 10: 1.8, 15: 4.3, 20: 8.3, 170: 22.9, 180: 21.0 }],
    ];
    for (const [fr, rows] of table3a) {
      const p = at('AHR(S)4/4/0.5', fr);
      for (const [az, att] of Object.entries(rows))
        expect(Math.abs(p.maxGainDbi - p.rawGainDbi(Number(az), p.maxElevationDeg) - att)).toBeLessThan(0.15);
    }
  });

  it('reproduces the slewed pattern of Table 4 (nominal slew 20°, maximum 17° off the orientation)', () => {
    const p = at('AHR(S)4/4/0.5', 1, 17);
    expect(Math.abs(p.nominalSlewDeg - 20)).toBeLessThan(1);
    const table4: Record<number, number> = { 0: 6.8, 5: 3.1, 10: 1.0, 15: 0.1, 20: 0.1, 25: 0.9, 30: 2.6, 35: 5.1, 40: 8.5 };
    // Table angles are from the physical orientation; pattern offsets are from the azimuth of maximum.
    for (const [a, att] of Object.entries(table4))
      expect(Math.abs(p.maxGainDbi - p.rawGainDbi(Number(a) - 17, p.maxElevationDeg) - att)).toBeLessThan(0.6);
  });
});

describe('patterns against ITU-R BS.705-2 Attachment 1 (normalised with perfect ground)', () => {
  it('gives the stated gain and elevation of maximum of the curtain, tropical and monopole figures', () => {
    // [figure, designation, f (MHz), design f (MHz), slew (deg), gain (dBi), elevation (deg)]
    const figures: [number, string, number, number | undefined, number | undefined, number, number][] = [
      [68, 'CH1/1/0.3', 10, undefined, undefined, 5.9, 47],
      [69, 'CHR2/1/0.5', 10, undefined, undefined, 12.6, 27],
      [70, 'CHR2/2/0.5', 10, undefined, undefined, 15.5, 17],
      [72, 'AHR2/2/0.5', 10, undefined, undefined, 16.0, 17],
      [74, 'AHR4/3/0.5', 10, undefined, undefined, 20.1, 12],
      [75, 'AHR4/4/0.5', 7, 10, undefined, 18.6, 13],
      [76, 'AHR4/4/0.5', 7, 10, 22, 18.4, 13],
      [77, 'AHR4/4/0.5', 10, undefined, undefined, 21.2, 9],
      [78, 'AHR4/4/0.5', 10, undefined, 26, 20.8, 9],
      [79, 'AHR4/4/0.5', 14, 10, undefined, 23.2, 7],
      [81, 'AHR4/4/1.0', 10, undefined, undefined, 22.0, 7],
      [82, 'CT1/2/0.3', 10, undefined, undefined, 7.3, 90],
      [83, 'CT2/2/0.5', 10, undefined, undefined, 6.4, 45],
      [90, 'VM12.5/12.5/120/3', 6, undefined, undefined, 0.6, 24],
    ];
    for (const [fig, d, f, fd, slewDeg, g, el] of figures) {
      const p = computePattern(P(d), { fMHz: f, designMHz: fd, slewDeg })!;
      expect(Math.abs(p.maxGainDbi - g), `Fig. ${fig}`).toBeLessThan(0.15);
      expect(Math.abs(p.maxElevationDeg - el), `Fig. ${fig}`).toBeLessThan(1);
    }
  });

  it('comes within half a decibel of the quadrant and crossed-dipole figures', () => {
    // BS.705-2's own quadrant formula is inconsistent (see MODEL.md); a bent dipole reproduces Fig. 87.
    expect(Math.abs(computePattern(P('HQ1/0.3'), { fMHz: 10 })!.maxGainDbi - 5.3)).toBeLessThan(0.5);
    expect(Math.abs(computePattern(P('HX0.3'), { fMHz: 10 })!.maxGainDbi - 5.8)).toBeLessThan(0.5);
  });

  it('finds the phase slew that points a slewed curtain at its notified azimuth of maximum', () => {
    // Figs. 76 and 78: nominal slew 30°, maximum radiation 22° (7 MHz) and 26° (10 MHz) off the orientation.
    expect(computePattern(P('AHR4/4/0.5'), { fMHz: 7, designMHz: 10, slewDeg: 22 })!.nominalSlewDeg).toBeCloseTo(30, 0);
    const p = computePattern(P('AHR4/4/0.5'), { fMHz: 10, slewDeg: 26 })!;
    expect(p.nominalSlewDeg).toBeCloseTo(30, 0);
    expect(Math.abs(p.maxOffsetDeg)).toBeLessThan(0.5);
  });

  it('reports the two lobes of a rhombic either side of its axis', () => {
    const p = computePattern(P('RH90/55/15'), { fMHz: 10 })!;
    expect(Math.abs(Math.abs(p.maxOffsetDeg) - 20)).toBeLessThan(2);
  });

  it('never goes below the planning floor: 25 dB under the maximum, or 0 dBi for gains above 25 dBi', () => {
    const p = computePattern(P('AHR(S)4/4/0.5'), { fMHz: 10 })!;
    expect(p.floorDbi).toBeCloseTo(p.maxGainDbi - 25, 9);
    for (const [o, e] of [[180, 10], [90, 5], [0, 30], [0, 0]]) expect(p.gainDbi(o, e)).toBeGreaterThanOrEqual(p.floorDbi);
    const big = computePattern(P('AHR(S)8/6/1.0'), { fMHz: 20, designMHz: 15 })!;
    if (big.maxGainDbi >= 25) expect(big.floorDbi).toBe(0);
  });

  it('does not depend on the integration step of the normalisation', () => {
    const saved = { ...INTEGRATION };
    try {
      for (const d of ['AHR(S)8/4/0.5', 'RH90/55/15', 'HQ1/0.3', 'CT1/2/0.3', 'LPH18/35/30/30/3/26/89']) {
        Object.assign(INTEGRATION, { stepElDeg: 2, stepAzDeg: 4 });
        const coarse = computePattern(P(d), { fMHz: 11, designMHz: 10 })!;
        Object.assign(INTEGRATION, { stepElDeg: 1, stepAzDeg: 2 });
        const fine = computePattern(P(d), { fMHz: 11, designMHz: 10 })!;
        expect(Math.abs(coarse.maxGainDbi - fine.maxGainDbi), d).toBeLessThan(0.01);
      }
    } finally {
      Object.assign(INTEGRATION, saved);
    }
  });
});

describe('lowered front-to-back ratio of a screen (option outside BS.705-2)', () => {
  // Largest gain behind the screen (raw, without the floor).
  const backMax = (p: NonNullable<ReturnType<typeof computePattern>>) => {
    let b = -Infinity;
    for (let el = 0.5; el < 90; el += 0.5) for (let off = 90.5; off <= 180; off += 1) b = Math.max(b, p.rawGainDbi(off, el));
    return b;
  };
  const g = P('AHR(S)2/2/0.5');

  it('lowers the ratio by the amount asked, at a small cost in maximum gain', () => {
    for (const fr of [0.8, 1, 1.25]) {
      const p0 = computePattern(g, { fMHz: 9.5 * fr, designMHz: 9.5 })!;
      const p1 = computePattern(g, { fMHz: 9.5 * fr, designMHz: 9.5, screenFtbrReductionDb: 6 })!;
      const ftbr0 = p0.maxGainDbi - backMax(p0), ftbr1 = p1.maxGainDbi - backMax(p1);
      expect(ftbr0 - ftbr1).toBeGreaterThan(5.8);
      expect(ftbr0 - ftbr1).toBeLessThan(6.2);
      // The renormalisation: more power to the back, slightly less gain in the main lobe.
      expect(p1.maxGainDbi - p0.maxGainDbi).toBeLessThan(0);
      expect(p1.maxGainDbi - p0.maxGainDbi).toBeGreaterThan(-0.5);
    }
  });

  it('stays continuous at the plane of the screen', () => {
    const p1 = computePattern(g, { fMHz: 9.5, designMHz: 9.5, screenFtbrReductionDb: 6 })!;
    for (const el of [5, 17, 45]) expect(Math.abs(p1.rawGainDbi(89.9, el) - p1.rawGainDbi(90.1, el))).toBeLessThan(0.05);
  });

  it('is BS.705-2 unchanged when zero or not given', () => {
    const a = computePattern(g, { fMHz: 9.5, designMHz: 9.5 })!;
    const b = computePattern(g, { fMHz: 9.5, designMHz: 9.5, screenFtbrReductionDb: 0 })!;
    for (const [off, el] of [[0, 17], [70, 10], [180, 17]]) expect(b.rawGainDbi(off, el)).toBe(a.rawGainDbi(off, el));
  });
});

describe('documented gain uncertainty', () => {
  it('adds the measured scatter behind an aperiodic screen, and nothing in front of it', () => {
    // Slewed 10°: maximum at 100°, physical orientation 90°.
    const p = txPattern({ designation: 'AHR(S)4/4/0.5', azimuthDeg: 100, slewDeg: 10 }, 9.6)!;
    expect(p.sigmaDb(100, 8)).toBe(0);
    expect(p.sigmaDb(175, 8)).toBe(0);
    expect(p.sigmaDb(185, 8)).toBe(SCREEN_BACK_SIGMA_DB);
    expect(p.sigmaDb(280, 8)).toBe(SCREEN_BACK_SIGMA_DB);
    expect(p.gainDbi(100, p.maxElevationDeg)).toBeCloseTo(p.maxGainDbi, 1);
  });

  it('corrects curtains with one or two dipoles per row, propagating the uncertainty of their ratio', () => {
    expect(['AHR(S)1/1/0.5', 'AHR(S)2/2/0.5', 'AHR(S)2/4/1.0'].map((d) => narrowScreen(P(d)))).toEqual([true, true, true]);
    expect(['AHR(S)4/4/0.5', 'AHR(S)8/4/0.5', 'CHR2/2/0.5', 'CH1/1/0.3'].map((d) => narrowScreen(P(d)))).toEqual([false, false, false, false]);
    const spec = { designation: 'AHR(S)2/2/0.5', azimuthDeg: 100 };
    const p = txPattern(spec, 9.6)!;
    Object.assign(TX_MODEL_PIECES, { narrowScreenFtbr: false });
    let plain: ReturnType<typeof txPattern>;
    try {
      plain = txPattern(spec, 9.6)!;
    } finally {
      Object.assign(TX_MODEL_PIECES, ALL_TX_MODEL_PIECES);
    }
    const el = p.maxElevationDeg;
    // Straight behind: about 6 dB more gain, and nearly the whole uncertainty of the ratio.
    expect(p.gainDbi(280, el) - plain!.gainDbi(280, el)).toBeGreaterThan(5);
    expect(p.sigmaDb(280, el)).toBeGreaterThan(0.85 * NARROW_SCREEN.ftbrSigmaDb);
    expect(p.sigmaDb(280, el)).toBeLessThanOrEqual(NARROW_SCREEN.ftbrSigmaDb);
    // In the main lobe: only the renormalisation.
    expect(p.sigmaDb(100, el)).toBeLessThan(0.5);
    expect(Math.abs(p.gainDbi(100, el) - plain!.gainDbi(100, el))).toBeLessThan(0.5);
    // No step at the plane of the screen (orientation 100°: the plane runs through 10° and 190°).
    for (const e of [5, el, 45]) {
      expect(Math.abs(p.gainDbi(189.9, e) - p.gainDbi(190.1, e))).toBeLessThan(0.05);
      expect(Math.abs(p.sigmaDb(189.9, e) - p.sigmaDb(190.1, e))).toBeLessThan(0.05);
    }
    // Without the correction, the 2.9 dB behind the screen as for any aperiodic screen.
    expect(plain!.sigmaDb(280, el)).toBe(SCREEN_BACK_SIGMA_DB);
  });

  it('leaves curtains with four or more dipoles per row as BS.705-2 calculates them', () => {
    const spec = { designation: 'AHR(S)4/4/0.5', azimuthDeg: 100 };
    const on = txPattern(spec, 9.6)!;
    Object.assign(TX_MODEL_PIECES, { narrowScreenFtbr: false });
    try {
      const off = txPattern(spec, 9.6)!;
      expect(on.key).toBe(off.key);
      for (const az of [100, 190, 280]) expect(on.gainDbi(az, 10)).toBe(off.gainDbi(az, 10));
    } finally {
      Object.assign(TX_MODEL_PIECES, ALL_TX_MODEL_PIECES);
    }
  });

  it('adds none for tuned reflectors, which have no such comparison', () => {
    const p = txPattern({ designation: 'CHR2/2/0.5', azimuthDeg: 0 }, 9.6)!;
    for (const az of [0, 90, 180, 270]) expect(p.sigmaDb(az, 10)).toBe(0);
  });

  it('averages an unknown orientation over azimuth, with its spread as the uncertainty', () => {
    const hq = txPattern({ designation: 'HQ1/0.3' }, 6)!;
    expect(hq.oriented).toBe(false);
    expect(hq.gainDbi(0, 30)).toBe(hq.gainDbi(123, 30));
    expect(hq.sigmaDb(0, 30)).toBeGreaterThan(0);
    const monopole = txPattern({ designation: 'VM12.5/12.5/120/3' }, 6)!;
    expect(monopole.sigmaDb(0, 20)).toBeLessThan(0.01);
  });
});

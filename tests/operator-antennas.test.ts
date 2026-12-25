import { afterEach, describe, expect, it } from 'vitest';
import { OPERATOR_ANTENNA_TABLES, WRMI_ANTENNA_TABLE } from '../src/data/operator-antennas';
import type { ScheduleData, ScheduleEntry } from '../src/data/types';
import { WRMI_SITE } from '../src/data/wrmi-facility';
import { initialBearing } from '../src/geo/geodesy';
import { antennaGainToward, inferAntenna, voacapTxGain } from '../src/propagation/antenna';
import {
  ANTENNA_MODEL_CHOICES,
  OPERATOR_ANTENNA_IDS,
  checkPattern,
  figureModelPattern,
  figuresAt,
  operatorAntennaModel,
  rhombicEnsemble,
  type FigureModel,
} from '../src/propagation/antenna-models';
import { antennaPattern } from '../src/propagation/antenna-pattern';
import { ALL_TX_MODEL_PIECES, TX_MODEL_PIECES } from '../src/propagation/model-pieces';
import { apertureField2, fitAperture, summarizeAperture } from '../src/propagation/spec-pattern';
import { transmissionContext } from '../src/propagation/transmission-context';
import { NARROW_SCREEN, txPattern } from '../src/propagation/tx-gain';

const D2R = Math.PI / 180;
const DEFAULT_CHOICES = { ...ANTENNA_MODEL_CHOICES };
afterEach(() => {
  Object.assign(ANTENNA_MODEL_CHOICES, DEFAULT_CHOICES);
  Object.assign(TX_MODEL_PIECES, ALL_TX_MODEL_PIECES);
});

const figures = (id: string) => operatorAntennaModel(id) as FigureModel;

describe('aperture model fitted to stated figures', () => {
  it('puts the maximum at the take-off angle with the stated beamwidth and front-to-back ratio', () => {
    for (const t of [
      { fMHz: 7.57, takeoffDeg: 14, azimuthBeamwidthDeg: 68, frontToBackDb: 14, element: 'half-wave-dipole' as const, endFire: 'axial' as const },
      { fMHz: 5.01, takeoffDeg: 45, azimuthBeamwidthDeg: 90, frontToBackDb: 14, element: 'half-wave-dipole' as const, endFire: 'axial' as const },
      { fMHz: 17.79, takeoffDeg: 10, azimuthBeamwidthDeg: 15, element: 'none' as const, endFire: 'azimuthal' as const },
    ]) {
      const { params, beamwidthReached } = fitAperture(t);
      expect(beamwidthReached).toBe(true);
      const s = summarizeAperture(params);
      expect(s.takeoffDeg).toBeCloseTo(t.takeoffDeg, 1);
      expect(Math.abs(s.azimuthBeamwidthDeg - t.azimuthBeamwidthDeg)).toBeLessThan(0.2);
      if (t.frontToBackDb !== undefined) expect(s.frontToBackDb).toBeCloseTo(t.frontToBackDb, 1);
    }
  });

  it('reproduces TCI\'s half-power elevations from the take-off angle alone', () => {
    // The ground factor of a horizontal source sets the elevation pattern (spec-pattern.ts):
    // TCI's 516 (10°/21°/33°) and 527 (f0 10°/20°/33°, 25 MHz 6°/13°/20°) within 1.5°.
    for (const [f, toa, lo, hi, bw, ftbr] of [[10, 21, 10, 33, 68, 14], [5.95, 20, 10, 33, 36, 13], [25, 13, 6, 20, 36, 13]]) {
      const { params } = fitAperture({ fMHz: f, takeoffDeg: toa, azimuthBeamwidthDeg: bw, frontToBackDb: ftbr, element: 'half-wave-dipole', endFire: 'axial' });
      const s = summarizeAperture(params);
      expect(Math.abs(s.lowerHalfPowerDeg - lo)).toBeLessThan(1.5);
      expect(Math.abs(s.upperHalfPowerDeg! - hi)).toBeLessThan(1.5);
    }
  });

  it('is symmetric in azimuth and continuous across the back', () => {
    const { params } = fitAperture({ fMHz: 9.4, takeoffDeg: 14, azimuthBeamwidthDeg: 68, frontToBackDb: 14, element: 'half-wave-dipole', endFire: 'axial' });
    for (const off of [10, 60, 120, 179]) expect(apertureField2(params, 14 * D2R, off * D2R)).toBeCloseTo(apertureField2(params, 14 * D2R, -off * D2R), 12);
    expect(apertureField2(params, 14 * D2R, Math.PI)).toBeCloseTo(apertureField2(params, 14 * D2R, -Math.PI), 12);
  });
});

describe('operator antenna models', () => {
  it('have their gain at the take-off angle on the boresight, and nowhere more; never above the directivity', () => {
    for (const id of OPERATOR_ANTENNA_IDS) {
      const m = operatorAntennaModel(id)!;
      if (m.kind !== 'figures') continue;
      const f = m.rangeMHz ? Math.sqrt(m.rangeMHz[0] * m.rangeMHz[1]) : 10;
      const mp = figureModelPattern(m, f)!;
      const p = mp.pattern;
      // The stated gain, or the shape's directivity when that is lower (no more power out than in).
      expect(mp.gainDbi).toBeCloseTo(Math.min(mp.figures.gainDbi, mp.directivityDbi), 9);
      expect(p.gainDbi(0, p.maxElevationDeg)).toBeCloseTo(mp.gainDbi, 6);
      expect(p.maxGainDbi).toBeCloseTo(mp.gainDbi, 6);
      for (let a = -180; a <= 180; a += 5)
        for (let e = 0; e <= 90; e += 1) expect(p.gainDbi(a, e)).toBeLessThanOrEqual(mp.gainDbi + 1e-9);
      // The BS.705-2 planning floor, 25 dB below the maximum.
      expect(p.gainDbi(180, 89)).toBeGreaterThanOrEqual(mp.gainDbi - 25 - 1e-9);
    }
  });

  it('are single-lobed in elevation: no second lobe above the take-off angle, the stated upper half-power elevation', () => {
    const mp = figureModelPattern(figures('TCI 516-6'), 7.57)!;
    const p = mp.pattern;
    expect(p.maxElevationDeg).toBe(14);
    // WRMI's 14° with the data sheet's 12° upper half-width; below, the ground's lower flank (about 7°).
    expect(p.gainDbi(0, 14) - p.gainDbi(0, 26)).toBeCloseTo(3.01, 2);
    expect(Math.abs(p.gainDbi(0, 14) - p.gainDbi(0, 6.9) - 3.01)).toBeLessThan(0.2);
    let prev = Infinity;
    for (let e = 14; e <= 90; e += 0.5) {
      const g = p.rawGainDbi(0, e);
      expect(g).toBeLessThanOrEqual(prev + 1e-9);
      prev = g;
    }
    // The ground form, kept as a sensitivity case, has the second lobe near 47°, about 2 dB down.
    ANTENNA_MODEL_CHOICES.elevation = 'ground';
    const ground = figureModelPattern(figures('TCI 516-6'), 7.57)!.pattern;
    const second = Math.max(...Array.from({ length: 21 }, (_, i) => ground.rawGainDbi(0, 40 + i)));
    expect(ground.rawGainDbi(0, 14) - second).toBeLessThan(3);
  });

  it('use the full half-power width: 3 dB down at ± half the beamwidth', () => {
    const m = figures('TCI 516-6');
    const p = figureModelPattern(m, 9.395)!.pattern;
    const e = p.maxElevationDeg;
    expect(p.gainDbi(0, e) - p.gainDbi(34, e)).toBeCloseTo(3.01, 1);
    expect(p.gainDbi(0, e) - p.gainDbi(-34, e)).toBeCloseTo(3.01, 1);
  });

  it('interpolate tabulated figures in log f and flag frequencies outside the range', () => {
    const m = figures('TCI 527-6');
    expect(figuresAt(m, 12)).toMatchObject({ gainDbi: 17.5, takeoffDeg: 18, extrapolated: false });
    const mid = figuresAt(m, Math.sqrt(12 * 25));
    expect(mid.gainDbi).toBeCloseTo((17.5 + 18.2) / 2, 9);
    expect(mid.takeoffDeg).toBeCloseTo((18 + 13) / 2, 9);
    expect(figuresAt(m, 5.05)).toMatchObject({ gainDbi: 16.5, takeoffDeg: 20, extrapolated: true });
  });

  it('move the data sheet\'s elevation pattern to 14° in the warped 516 variant, keeping its widths', () => {
    ANTENNA_MODEL_CHOICES.tci516 = 'warped';
    const p = figureModelPattern(figures('TCI 516-6'), 7.57)!.pattern;
    expect(p.maxElevationDeg).toBeCloseTo(14, 6);
    const g0 = p.gainDbi(0, 14);
    // TCI's half-power points (10° and 33°, from the fitted 21° pattern) land near 3° and 26°.
    expect(Math.abs(g0 - p.gainDbi(0, 3) - 3)).toBeLessThan(0.8);
    expect(Math.abs(g0 - p.gainDbi(0, 26) - 3)).toBeLessThan(0.8);
  });

  it('keep a stated gain the shape can radiate and lower one it cannot (findings, pinned)', () => {
    // docs/MODEL.md, "Operator antennas": the 516 at WRMI's 14° and the 527 are consistent with
    // their stated gains within 0.15 dB; the 515's 12 dBi exceeds the directivity of its stated
    // beam (10.5 dBi), and so does the 516 data sheet's at TCI's 21° (13.9 dBi).
    const at = (id: string, f: number) => checkPattern(figureModelPattern(figures(id), f)!);
    expect(Math.abs(at('TCI 516-6', 9.395).gainExcessDb)).toBeLessThan(0.15);
    for (const f of [5.95, 12, 25]) expect(at('TCI 527-6', f).gainExcessDb).toBeLessThan(0.15);
    const c515 = at('TCI 515-3', 5.01);
    expect(c515.gainExcessDb).toBeGreaterThan(1.2);
    expect(c515.gainExcessDb).toBeLessThan(1.8);
    expect(c515.gainDbi).toBeCloseTo(c515.directivityDbi, 9);
    ANTENNA_MODEL_CHOICES.tci516 = 'datasheet';
    expect(at('TCI 516-6', 9.395).gainExcessDb).toBeGreaterThan(0.4);
    // With the back radiation as a floor in every direction (sensitivity case) the 527 falls short by about 1 dB.
    Object.assign(ANTENNA_MODEL_CHOICES, DEFAULT_CHOICES, { back: 'floor' });
    expect(at('TCI 527-6', 5.95).gainExcessDb).toBeGreaterThan(0.7);
    // The stated gain kept regardless (sensitivity case).
    Object.assign(ANTENNA_MODEL_CHOICES, DEFAULT_CHOICES, { gain: 'stated' });
    expect(figureModelPattern(figures('TCI 515-3'), 5.01)!.gainDbi).toBe(12);
  });

  it('set the 515\'s and 516\'s front-to-back ratio from the choice (20 dB, above the data sheet\'s 14 dB minimum, by default)', () => {
    expect(ANTENNA_MODEL_CHOICES.minimumSheetFtbr).toBe(20);
    for (const r of [14, 20, 25]) {
      ANTENNA_MODEL_CHOICES.minimumSheetFtbr = r;
      const p = figureModelPattern(figures('TCI 516-6'), 5.95)!.pattern;
      expect(p.gainDbi(0, 14) - p.gainDbi(180, 14)).toBeCloseTo(r, 1);
      // The 515's wide (90°), high (45°) beam alone radiates 17.0 dB below its peak towards the back
      // at the take-off angle: no back lobe is added above that, and a larger ratio changes nothing.
      const q = figureModelPattern(figures('TCI 515-3'), 5.01)!.pattern;
      expect(q.gainDbi(0, 45) - q.gainDbi(180, 45)).toBeCloseTo(Math.min(r, 17.03), 1);
      expect(figures('TCI 516-6').sources.frontToBack).toBe(r === 14 ? 'manufacturer' : 'assumption');
    }
  });
});

describe('TCI 611 curtain', () => {
  it('lowers the front-to-back ratio with the narrow-screen correction (more radiation behind the screen)', () => {
    const fd = ANTENNA_MODEL_CHOICES.tci611DesignMHz;
    const plain = antennaPattern('AHR2/4/1.0', { fMHz: 15.77, designMHz: fd })!;
    const corrected = antennaPattern('AHR2/4/1.0', { fMHz: 15.77, designMHz: fd, screenFtbrReductionDb: NARROW_SCREEN.ftbrReductionDb })!;
    const ftbr = (p: typeof plain) => p.gainDbi(0, p.maxElevationDeg) - p.gainDbi(180, p.maxElevationDeg);
    expect(ftbr(plain)).toBeGreaterThan(18);
    expect(ftbr(plain) - ftbr(corrected)).toBeGreaterThan(4.5);
    expect(ftbr(plain) - ftbr(corrected)).toBeLessThan(7.5);
    expect(corrected.gainDbi(180, corrected.maxElevationDeg)).toBeGreaterThan(plain.gainDbi(180, plain.maxElevationDeg));
  });

  it('keeps BS.705-2\'s ratio (TCI\'s typical 20 dB) by default, the narrow-screen correction as the alternative', () => {
    expect(ANTENNA_MODEL_CHOICES.tci611Ftbr).toBe('bs705');
    expect((operatorAntennaModel('TCI 611 HR 2/4/1') as { narrowScreenFtbr?: boolean }).narrowScreenFtbr).toBe(false);
    ANTENNA_MODEL_CHOICES.tci611Ftbr = 'narrow-screen';
    expect((operatorAntennaModel('TCI 611 HR 2/4/1') as { narrowScreenFtbr?: boolean }).narrowScreenFtbr).toBeUndefined();
  });

  it('separates the two front-to-back ratios in the pattern', () => {
    const spec = { designation: 'AHR2/4/1.0', designMHz: 15.97, azimuthDeg: 44 };
    const withCorrection = txPattern(spec, 15.77)!;
    const without = txPattern({ ...spec, narrowScreenFtbr: false }, 15.77)!;
    expect(without.key).not.toBe(withCorrection.key);
    expect(without.gainDbi(224, 7)).toBeLessThan(withCorrection.gainDbi(224, 7) - 4);
  });
});

describe('WYFR rhombic', () => {
  it('builds the same ensemble every time, with its maximum inside its main lobe', () => {
    const a = rhombicEnsemble('DRH94/52.2/160/37.7/43', 17.79, 8)!;
    const b = rhombicEnsemble('DRH94/52.2/160/37.7/43', 17.79, 8)!;
    expect(a).toBe(b);
    expect(a.peak).toBeLessThanOrEqual(1);
    expect(a.peak).toBeGreaterThan(0.5);
    const i = Math.round(a.peakElevationDeg / 0.5) * 181 + Math.round(a.peakOffsetDeg);
    expect(a.mainLobe[i]).toBe(1);
  });

  it('keeps the engineers\' main lobe and adds secondary lobes only outside the geometry\'s main lobe', () => {
    ANTENNA_MODEL_CHOICES.ensembleSize = 8;
    const m = figures('WYFR rhombic type 1');
    const composite = figureModelPattern(m, 7.73)!;
    ANTENNA_MODEL_CHOICES.rhombic = 'main-lobe';
    const main = figureModelPattern(figures('WYFR rhombic type 1'), 7.73)!;
    // On the boresight around the take-off angle the composite is the main lobe.
    for (const e of [6, 10, 14]) expect(composite.pattern.gainDbi(0, e)).toBeCloseTo(main.pattern.gainDbi(0, e), 6);
    // Elsewhere it is never below it, and somewhere above it (the secondary lobes).
    let above = 0;
    for (let a = 0; a <= 180; a += 5)
      for (let e = 1; e <= 60; e += 3) {
        const d = composite.pattern.gainDbi(a, e) - main.pattern.gainDbi(a, e);
        expect(d).toBeGreaterThanOrEqual(-1e-9);
        if (d > 3) above++;
      }
    expect(above).toBeGreaterThan(10);
    expect(composite.pattern.maxElevationDeg).toBe(10);
  });

  it('radiates no more than is fed in, and has no secondary lobe near the main lobe\'s gain from the main-lobe model', () => {
    for (const [id, f] of [['WYFR rhombic type 1', 7.73], ['WYFR rhombic type 2', 17.79]] as const) {
      const mp = figureModelPattern(figures(id), f)!;
      // WRMI's engineers' 18 dBi is within the composite's directivity: kept.
      expect(mp.directivityDbi).toBeGreaterThan(18);
      expect(mp.gainDbi).toBe(18);
      // Along the beam above the main lobe, nothing within 3 dB of it (the ground form's lobes at
      // 31.5° and 61° were within 0.7 dB).
      for (let e = 25; e <= 70; e += 0.5) expect(mp.pattern.rawGainDbi(0, e)).toBeLessThan(15);
    }
  });
});

// --- The assignment ---------------------------------------------------------------------------

function entry(id: number, over: Partial<ScheduleEntry>): ScheduleEntry {
  return {
    id,
    khz: 5850,
    startMin: 0,
    endMin: 60,
    days: '',
    stationId: 0,
    languages: ['E'],
    target: 'Eu',
    siteId: 0,
    category: 'broadcast',
    mode: 'AM',
    validFrom: null,
    validTo: null,
    lastHeard: '2026-11',
    sources: ['eibi', 'hfcc'],
    ...over,
  };
}

function dataset(season = 'B26'): ScheduleData {
  return {
    formatVersion: 1,
    season: { code: season, start: '2026-10-25T01:00:00.000Z', end: '2027-03-28T01:00:00.000Z' },
    generatedAt: '2026-12-24T05:00:00.000Z',
    sources: [],
    stations: [
      { id: 0, name: 'Radio Prague', country: 'CZE' },
      { id: 1, name: 'WRMI', country: 'USA' },
    ],
    sites: [
      { id: 0, country: 'USA', code: 'o', name: 'Okeechobee, FL (WYFR)', lat: 27.4583, lon: -80.9333, precision: 'site' },
      { id: 1, country: 'USA', code: 'x', name: 'Elsewhere', lat: 35, lon: -90, precision: 'site' },
    ],
    languages: {},
    antennas: { 150: 'LPH18/36.5/32.2/16.7/1.4/13.2/200', 400: 'RH155/68/40' },
    entries: [
      // Leased airtime, HFCC antenna and azimuth: the operator's replace them.
      entry(0, { khz: 5850, azimuthDeg: 315, antennaCode: 150, powerKw: 100, technicalSource: 'hfcc' }),
      // WRMI's own programme on the 17790 transmitter: 142°, not the 160° given earlier.
      entry(1, { khz: 17790, stationId: 1, azimuthDeg: 160, antennaCode: 400, powerKw: 100, technicalSource: 'hfcc', target: 'SAm' }),
      // A frequency WRMI did not list, and another site on a listed frequency: unchanged.
      entry(2, { khz: 6000, azimuthDeg: 90, antennaCode: 400, technicalSource: 'hfcc' }),
      entry(3, { khz: 5850, siteId: 1, azimuthDeg: 300, antennaCode: 150, technicalSource: 'hfcc' }),
      entry(4, { khz: 15770, stationId: 1, azimuthDeg: 44, antennaCode: 400, technicalSource: 'hfcc' }),
    ],
  };
}

describe('operator antenna assignment', () => {
  it('lists each of WRMI\'s 13 transmitters once, with a known model', () => {
    expect(WRMI_ANTENNA_TABLE.assignments).toHaveLength(13);
    expect(new Set(WRMI_ANTENNA_TABLE.assignments.map((a) => a.khz)).size).toBe(13);
    expect(new Set(WRMI_ANTENNA_TABLE.assignments.map((a) => a.transmitter)).size).toBe(13);
    for (const t of OPERATOR_ANTENNA_TABLES) for (const a of t.assignments) expect(operatorAntennaModel(a.model)).toBeDefined();
    expect(WRMI_ANTENNA_TABLE.assignments.find((a) => a.khz === 17790)!.azimuthDeg).toBe(142);
  });

  it('is not used while the switch is off', () => {
    TX_MODEL_PIECES.operatorAntennas = false;
    const d = dataset();
    const c = transmissionContext(d, d.entries[0])!;
    expect(c.operatorAntenna).toBeUndefined();
    expect(c.antennaCode).toBe(150);
  });

  it('replaces the schedule\'s antenna and azimuth at the site, on the listed frequencies, whatever the programme', () => {
    TX_MODEL_PIECES.operatorAntennas = true;
    const d = dataset();
    const leased = transmissionContext(d, d.entries[0])!;
    expect(leased).toMatchObject({ azimuthDeg: 315, operatorAntenna: { model: 'TCI 516-6', source: 'wrmi', transmitter: 12 } });
    expect(leased.antennaCode).toBeUndefined();
    expect(leased.antennaDesignation).toBeUndefined();
    expect(leased.powerKw).toBe(100);
    const own = transmissionContext(d, d.entries[1])!;
    expect(own).toMatchObject({ azimuthDeg: 142, operatorAntenna: { model: 'WYFR rhombic type 2', transmitter: 7 } });
    for (const i of [2, 3]) expect(transmissionContext(d, d.entries[i])!.operatorAntenna).toBeUndefined();
  });

  it('is not carried over to another season', () => {
    TX_MODEL_PIECES.operatorAntennas = true;
    const d = dataset('A27');
    expect(transmissionContext(d, d.entries[0])!.operatorAntenna).toBeUndefined();
  });

  it('gives VOACAP the model\'s pattern, counted once', () => {
    TX_MODEL_PIECES.operatorAntennas = true;
    ANTENNA_MODEL_CHOICES.ensembleSize = 8;
    const d = dataset();
    for (const i of [0, 1, 4]) {
      const a = inferAntenna(transmissionContext(d, d.entries[i])!);
      expect(a.pattern).toBeDefined();
      // No generic beam on top of the pattern.
      expect(a.beamwidthDeg).toBeUndefined();
      expect(a.floorDb).toBeUndefined();
      const g = voacapTxGain(a)!;
      const p = txPattern(a.pattern!, a.pattern!.freqMHz)!;
      expect(g.key).toBe(p.key);
      const az = a.pattern!.azimuthDeg!;
      expect(g.gainDbi(az, p.maxElevationDeg)).toBeCloseTo(a.gainDbi, 6);
      // The bearing wraps: 10° either side of the beam, also across north.
      expect(g.gainDbi((az + 10) % 360, 12)).toBeCloseTo(g.gainDbi((az + 350) % 360, 12), 9);
      // Shown gain towards a place: the pattern at its take-off angle, not added to anything else.
      const rx = { lat: 50, lon: 10 };
      const b = initialBearing(WRMI_SITE, rx);
      expect(antennaGainToward(a, b)).toBeCloseTo(p.gainDbi(b, p.maxElevationDeg), 9);
    }
    // The 611: its BS.705-2 curtain, with BS.705-2's own front-to-back ratio.
    const curtain = inferAntenna(transmissionContext(d, d.entries[4])!);
    expect(curtain.pattern).toMatchObject({ designation: 'AHR2/4/1.0', designMHz: 15.97, azimuthDeg: 44, narrowScreenFtbr: false });
    expect(curtain.pattern!.model).toBeUndefined();
  });
});

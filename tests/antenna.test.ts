import { describe, expect, it } from 'vitest';
import {
  BIDIRECTIONAL_GAIN_DBI,
  DIRECTIONAL_FLOOR_DB,
  POWER_PRIORS,
  DIRECTIONAL_GAIN_DBI,
  OMNI_GAIN_DBI,
  antennaGainToward,
  inferAntenna,
  powerFor,
  rangeSigmaDb,
  SIBLING_POWER_SIGMA_DB,
  siblingPowerIndex,
  voacapTxGain,
  type TransmissionContext,
} from '../src/propagation/antenna';
import { txPattern } from '../src/propagation/tx-gain';
import { ALL_TX_MODEL_PIECES, TX_MODEL_PIECES } from '../src/propagation/model-pieces';
import { sitePowersFromName } from '../src/data/site-power';

const nauen = { lat: 52.65, lon: 12.91 };
const ctx = (p: Partial<TransmissionContext>): TransmissionContext => ({
  tx: nauen,
  txCountry: 'D',
  homeCountry: 'D',
  target: '',
  category: 'broadcast',
  ...p,
});

describe('antenna inference', () => {
  it('uses the azimuth given by a source first', () => {
    const a = inferAntenna(ctx({ azimuthDeg: 230, target: 'Eu' }));
    expect(a).toMatchObject({ kind: 'directional', azimuthDeg: 230, basis: 'source' });
  });

  it('points at a distant target area', () => {
    const a = inferAntenna(ctx({ target: 'SAm' }));
    expect(a.kind).toBe('directional');
    expect(a.basis).toBe('target-area');
    expect(a.azimuthDeg!).toBeGreaterThan(200);
    expect(a.azimuthDeg!).toBeLessThan(250);
  });

  it('treats domestic, worldwide and nearby targets as non-directional', () => {
    expect(inferAntenna(ctx({ target: 'D' })).kind).toBe('omni');
    expect(inferAntenna(ctx({ target: 'Glo' })).kind).toBe('omni');
    expect(inferAntenna(ctx({ target: '' })).kind).toBe('omni');
    expect(inferAntenna(ctx({ target: 'WEu' })).kind).toBe('omni'); // < 1500 km
    expect(inferAntenna(ctx({ target: 'XYZ-unknown' })).kind).toBe('omni');
  });

  it('never excludes a station beaming elsewhere: off-beam gain has a floor', () => {
    const a = inferAntenna(ctx({ azimuthDeg: 0 }));
    expect(antennaGainToward(a, 0)).toBe(DIRECTIONAL_GAIN_DBI);
    expect(antennaGainToward(a, 25)).toBeCloseTo(DIRECTIONAL_GAIN_DBI - 3, 6); // half-power
    expect(antennaGainToward(a, 180)).toBe(DIRECTIONAL_GAIN_DBI + DIRECTIONAL_FLOOR_DB);
    expect(antennaGainToward(a, 350)).toBe(antennaGainToward(a, 10));
    expect(antennaGainToward(inferAntenna(ctx({})), 123)).toBe(OMNI_GAIN_DBI);
  });
});

describe('antennas documented by the schedule (ITU antenna codes)', () => {
  it('points a documented directional antenna along the given azimuth and keeps its designation', () => {
    const a = inferAntenna(ctx({ azimuthDeg: 114, antennaCode: 216, antennaDesignation: 'AHR(S)4/4/0.5', target: 'Eu' }));
    expect(a).toMatchObject({ kind: 'directional', azimuthDeg: 114, basis: 'source', gainDbi: DIRECTIONAL_GAIN_DBI, designation: 'AHR(S)4/4/0.5' });
  });

  it('treats a documented non-directional antenna as such, whatever the target', () => {
    const a = inferAntenna(ctx({ antennaCode: 930, antennaDesignation: 'HQ1/0.3', target: 'SAm' }));
    expect(a).toMatchObject({ kind: 'omni', gainDbi: OMNI_GAIN_DBI, designation: 'HQ1/0.3' });
  });

  it('radiates a curtain without reflector forwards and backwards, with half the power in each lobe', () => {
    const a = inferAntenna(ctx({ azimuthDeg: 90, antennaCode: 700 }));
    expect(a).toMatchObject({ kind: 'directional', bidirectional: true, gainDbi: BIDIRECTIONAL_GAIN_DBI });
    expect(BIDIRECTIONAL_GAIN_DBI).toBe(DIRECTIONAL_GAIN_DBI - 3);
    expect(antennaGainToward(a, 90)).toBe(BIDIRECTIONAL_GAIN_DBI);
    expect(antennaGainToward(a, 270)).toBe(BIDIRECTIONAL_GAIN_DBI);
    expect(antennaGainToward(a, 100)).toBeCloseTo(antennaGainToward(a, 280), 9);
    expect(antennaGainToward(a, 0)).toBe(BIDIRECTIONAL_GAIN_DBI + DIRECTIONAL_FLOOR_DB);
  });

  it("uses the documented antenna's own pattern at the operating frequency, inside VOACAP", () => {
    const a = inferAntenna(
      ctx({ azimuthDeg: 114, antennaCode: 216, antennaDesignation: 'AHR(S)4/4/0.5', antennaSlewDeg: 10, freqMHz: 9.65, target: 'Eu' }),
    );
    const p = txPattern({ designation: 'AHR(S)4/4/0.5', azimuthDeg: 114, slewDeg: 10 }, 9.65)!;
    expect(a).toMatchObject({ kind: 'directional', azimuthDeg: 114, basis: 'source', gainDbi: p.maxGainDbi, maxElevationDeg: p.maxElevationDeg });
    expect(a.pattern).toEqual({ designation: 'AHR(S)4/4/0.5', azimuthDeg: 114, slewDeg: 10, freqMHz: 9.65 });
    // The generic beam shape is not used alongside the pattern.
    expect(a.beamwidthDeg).toBeUndefined();
    expect(antennaGainToward(a, 114)).toBeCloseTo(p.maxGainDbi, 1);
    expect(voacapTxGain(a)?.key).toBe(p.key);
  });

  it('averages a documented non-directional pattern over azimuth', () => {
    const a = inferAntenna(ctx({ azimuthDeg: 0, antennaCode: 930, antennaDesignation: 'HQ1/0.3', freqMHz: 6.1, target: 'SAm' }));
    expect(a.kind).toBe('omni');
    expect(a.pattern).toEqual({ designation: 'HQ1/0.3', freqMHz: 6.1 });
    expect(antennaGainToward(a, 0)).toBe(antennaGainToward(a, 200));
  });

  it('keeps the generic, assumed model when the antenna type is not modelled or not documented', () => {
    const undocumented = inferAntenna(ctx({ azimuthDeg: 114, freqMHz: 9.65 }));
    expect(undocumented.pattern).toBeUndefined();
    expect(voacapTxGain(undocumented)).toBeNull();
    const unmodelled = inferAntenna(ctx({ azimuthDeg: 114, antennaCode: 216, antennaDesignation: 'ZZZ', freqMHz: 9.65 }));
    expect(unmodelled).toMatchObject({ gainDbi: DIRECTIONAL_GAIN_DBI, beamwidthDeg: expect.any(Number) });
    expect(unmodelled.pattern).toBeUndefined();
  });

  it('infers the direction as usual when a documented directional antenna has no azimuth', () => {
    expect(inferAntenna(ctx({ antennaCode: 216, target: 'SAm' }))).toMatchObject({ kind: 'directional', basis: 'target-area' });
    expect(inferAntenna(ctx({ antennaCode: 216, target: 'D' }))).toMatchObject({ kind: 'omni' });
  });
});

describe('power assumptions', () => {
  it('prefers source data, with no uncertainty', () => {
    const omni = inferAntenna(ctx({}));
    expect(powerFor(ctx({ powerKw: 250 }), omni)).toEqual({
      kw: 250,
      assumed: false,
      sigmaDb: 0,
      source: 'schedule',
      documentedKw: [250],
    });
    // The schedule's value for the transmission wins over the site's nominal powers.
    expect(powerFor(ctx({ powerKw: 250, sitePowers: [{ kw: [500] }] }), omni).kw).toBe(250);
  });

  it('names the source of a documented power', () => {
    const omni = inferAntenna(ctx({}));
    expect(powerFor(ctx({ powerKw: 100, technicalSource: 'hfcc' }), omni)).toMatchObject({
      kw: 100,
      source: 'schedule',
      documentedBy: 'hfcc',
    });
  });

  it("uses a single nominal power documented in the site's name as it is", () => {
    const omni = inferAntenna(ctx({}));
    expect(powerFor(ctx({ sitePowers: [{ kw: [300] }] }), omni)).toEqual({
      kw: 300,
      assumed: false,
      sigmaDb: 0,
      source: 'site-name',
      documentedKw: [300],
    });
  });

  it('takes several nominal site powers as a range: middle in dB, spread of a uniform distribution', () => {
    const p = powerFor(ctx({ sitePowers: [{ kw: [50, 200] }] }), inferAntenna(ctx({})));
    expect(p.source).toBe('site-name');
    expect(p.assumed).toBe(true);
    expect(p.kw).toBeCloseTo(100, 9);
    expect(p.sigmaDb).toBeCloseTo(rangeSigmaDb(50, 200), 12);
    expect(rangeSigmaDb(50, 200)).toBeCloseTo((10 * Math.log10(4)) / Math.sqrt(12), 12);
  });

  it("uses a site power tied to a broadcaster only for that broadcaster's transmissions", () => {
    const omni = inferAntenna(ctx({}));
    const sitePowers = sitePowersFromName('Beijing-Matoucun "572" (100 kW CNR1)');
    expect(powerFor(ctx({ sitePowers, stationName: 'China National Radio 1' }), omni)).toEqual({
      kw: 100,
      assumed: false,
      sigmaDb: 0,
      source: 'site-name',
      documentedKw: [100],
      documentedFor: ['CNR1'],
    });
    expect(powerFor(ctx({ sitePowers, stationName: 'China Radio Int.' }), omni)).toMatchObject({
      source: 'class-prior',
      powerClass: 'regional',
    });
    // Without a station name nothing can be tied to it.
    expect(powerFor(ctx({ sitePowers }), omni).source).toBe('class-prior');
  });

  it("borrows the broadcaster's documented powers at the same site, as an assumption with an uncertainty", () => {
    const omni = inferAntenna(ctx({}));
    const p = powerFor(ctx({ siblingPowersKw: [250, 100, 250] }), omni);
    expect(p).toEqual({
      kw: 250,
      assumed: true,
      sigmaDb: Math.max(SIBLING_POWER_SIGMA_DB, rangeSigmaDb(100, 250)),
      source: 'same-broadcaster-site',
      documentedKw: [100, 250, 250],
    });
    // Agreeing values: the measured error of the rule.
    expect(powerFor(ctx({ siblingPowersKw: [100, 100], siblingPowerSigmaDb: 1.7 }), omni).sigmaDb).toBe(1.7);
    // Directly documented values come first.
    expect(powerFor(ctx({ powerKw: 50, siblingPowersKw: [250] }), omni).source).toBe('schedule');
    expect(powerFor(ctx({ sitePowers: [{ kw: [300] }], siblingPowersKw: [250] }), omni).source).toBe('site-name');
  });

  it("collects only documented powers of the broadcaster's other transmissions from the site", () => {
    const e = (id: number, stationId: number, siteId: number, powerKw?: number, technicalSource?: string) => ({
      id,
      stationId,
      siteId,
      ...(powerKw !== undefined ? { powerKw } : {}),
      ...(technicalSource ? { technicalSource } : {}),
    });
    const ix = siblingPowerIndex([
      e(0, 1, 5, 250, 'hfcc'),
      e(1, 1, 5, 100, 'hfcc'),
      e(2, 1, 5),
      e(3, 1, 5, 500), // a power without a technical source is not documented
      e(4, 2, 5, 300, 'hfcc'), // another broadcaster
      e(5, 1, 6, 300, 'hfcc'), // another site
    ]);
    expect(ix.powersFor(1, 5, 2).sort()).toEqual([100, 250]);
    expect(ix.powersFor(1, 5, 0)).toEqual([100]);
    expect(ix.looRmsDb).toBeNull();
    // With enough groups the rule's leave-one-out error is measured: here 3 dB (a factor of 2).
    const many = Array.from({ length: 20 }, (_, g) => [e(2 * g, g, 0, 100, 'hfcc'), e(2 * g + 1, g, 0, 200, 'hfcc')]).flat();
    expect(siblingPowerIndex(many).looRmsDb).toBeCloseTo(10 * Math.log10(2), 9);
  });

  it('describes an unknown power as a range by kind of service', () => {
    const omni = inferAntenna(ctx({}));
    expect(powerFor(ctx({}), omni)).toEqual({ kw: 10, assumed: true, sigmaDb: 10, source: 'class-prior', powerClass: 'regional' });
    expect(powerFor(ctx({ category: 'pirate' }), omni)).toMatchObject({ kw: 0.1, sigmaDb: 10, powerClass: 'pirate' });
    const dir = inferAntenna(ctx({ target: 'SAm' }));
    expect(powerFor(ctx({ target: 'SAm' }), dir)).toMatchObject({ kw: 100, sigmaDb: 5, powerClass: 'international' });
    expect(powerFor(ctx({ homeCountry: 'CLA' }), omni).powerClass).toBe('international');
    expect(POWER_PRIORS.international.sigmaDb).toBeLessThan(POWER_PRIORS.regional.sigmaDb);
  });

  it('does not assume a large transmitter just because the broadcaster leases one abroad', () => {
    // A foreign broadcaster on a non-directional (regional) service: 1 kW private sites and
    // 300 kW international sites both do this, so the regional range applies.
    const omni = inferAntenna(ctx({ homeCountry: 'ROU' }));
    expect(powerFor(ctx({ homeCountry: 'ROU' }), omni).powerClass).toBe('regional');
  });
});

describe('separable pieces of the transmitter model', () => {
  const curtain = ctx({ azimuthDeg: 114, antennaCode: 216, antennaDesignation: 'AHR(S)4/4/0.5', freqMHz: 9.65, target: 'Eu' });
  const quadrant = ctx({ azimuthDeg: 0, antennaCode: 930, antennaDesignation: 'HQ1/0.3', freqMHz: 6.1 });
  const withPieces = <T>(off: Partial<typeof TX_MODEL_PIECES>, f: () => T): T => {
    Object.assign(TX_MODEL_PIECES, off);
    try {
      return f();
    } finally {
      Object.assign(TX_MODEL_PIECES, ALL_TX_MODEL_PIECES);
    }
  };

  it('are all on in the app', () => {
    expect(Object.values(TX_MODEL_PIECES).every(Boolean)).toBe(true);
  });

  it('can each be switched off on its own', () => {
    // Patterns off: the generic antenna, as before documented patterns.
    expect(withPieces({ documentedPatterns: false }, () => inferAntenna(curtain))).toMatchObject({ gainDbi: DIRECTIONAL_GAIN_DBI, beamwidthDeg: 50 });
    // Orientation average off: the quadrant is pointed at HFCC's azimuth 0, with no spread.
    const pointed = withPieces({ orientationAverage: false }, () => inferAntenna(quadrant));
    expect(pointed.pattern).toMatchObject({ azimuthDeg: 0 });
    expect(voacapTxGain(pointed)!.sigmaDb(90, 10)).toBe(0);
    expect(voacapTxGain(inferAntenna(quadrant))!.sigmaDb(90, 10)).toBeGreaterThan(0);
    // VOACAP gets the pattern's gain at each mode's take-off angle.
    const a = inferAntenna(curtain);
    const p = txPattern(a.pattern!, a.pattern!.freqMHz)!;
    expect(voacapTxGain(a)!.gainDbi(114, 25)).toBe(p.gainDbi(114, 25));
    // Screen uncertainty off.
    expect(withPieces({ screenBackSigma: false }, () => voacapTxGain(a)!.sigmaDb(294, 8))).toBe(0);
    expect(voacapTxGain(a)!.sigmaDb(294, 8)).toBe(2.9);
    // Narrow-screen correction off: the BS.705-2 pattern, with 2.9 dB behind the screen.
    const narrow = inferAntenna(ctx({ azimuthDeg: 114, antennaCode: 213, antennaDesignation: 'AHR(S)2/2/0.5', freqMHz: 9.65, target: 'Eu' }));
    const back = (x: typeof narrow) => voacapTxGain(x)!.gainDbi(294, 16);
    expect(back(narrow) - withPieces({ narrowScreenFtbr: false }, () => back(inferAntenna(ctx({ azimuthDeg: 114, antennaCode: 213, antennaDesignation: 'AHR(S)2/2/0.5', freqMHz: 9.65, target: 'Eu' }))))).toBeGreaterThan(5);
    expect(withPieces({ narrowScreenFtbr: false }, () => voacapTxGain(narrow)!.sigmaDb(294, 16))).toBe(2.9);
    // Borrowed power off: the class range.
    const omni = inferAntenna(ctx({}));
    expect(withPieces({ siblingPower: false }, () => powerFor(ctx({ siblingPowersKw: [250] }), omni).source)).toBe('class-prior');
  });
});

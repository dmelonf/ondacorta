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
  type TransmissionContext,
} from '../src/propagation/antenna';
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

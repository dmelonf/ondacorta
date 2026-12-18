import { describe, expect, it } from 'vitest';
import {
  ASSUMED_POWER_KW,
  DIRECTIONAL_FLOOR_DB,
  DIRECTIONAL_GAIN_DBI,
  OMNI_GAIN_DBI,
  antennaGainToward,
  inferAntenna,
  powerFor,
  type TransmissionContext,
} from '../src/propagation/antenna';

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

describe('power assumptions', () => {
  it('prefers source data and labels assumptions', () => {
    const omni = inferAntenna(ctx({}));
    expect(powerFor(ctx({ powerKw: 250 }), omni)).toEqual({ kw: 250, assumed: false });
    expect(powerFor(ctx({}), omni)).toEqual({ kw: ASSUMED_POWER_KW.domestic, assumed: true });
    expect(powerFor(ctx({ homeCountry: 'ROU' }), omni)).toEqual({ kw: ASSUMED_POWER_KW.international, assumed: true });
    expect(powerFor(ctx({ category: 'pirate' }), omni).kw).toBe(ASSUMED_POWER_KW.pirate);
    const dir = inferAntenna(ctx({ target: 'SAm' }));
    expect(powerFor(ctx({ target: 'SAm' }), dir).kw).toBe(ASSUMED_POWER_KW.international);
  });
});

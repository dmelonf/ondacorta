import { describe, expect, it } from 'vitest';
import { sitePowersForStation, sitePowersFromName, stationMatchesBroadcaster } from '../src/data/site-power';

describe('transmitter powers in EiBi site names', () => {
  it('reads the forms EiBi uses', () => {
    expect(sitePowersFromName('Tiganesti 300kW')).toEqual([{ kw: [300] }]);
    expect(sitePowersFromName('Aizawl(10kW)')).toEqual([{ kw: [10] }]);
    expect(sitePowersFromName('Fllake (Durres, 500kW)')).toEqual([{ kw: [500] }]);
    expect(sitePowersFromName('Aligarh (4x250kW)')).toEqual([{ kw: [250] }]);
    expect(sitePowersFromName('Guwahati (1x200kW, 1x50kW)')).toEqual([{ kw: [50, 200] }]);
    expect(sitePowersFromName('Novosibirsk / Oyash, (500 kW, 1000 kW)')).toEqual([{ kw: [500, 1000] }]);
  });

  it('takes the first of two descriptions of the same transmitter', () => {
    // One 100 kW transmitter built from two 50 kW units.
    expect(sitePowersFromName('Shijiak (Radio Tirana) (1x100kW = 2x50kW)')).toEqual([{ kw: [100] }]);
  });

  it('ties a power to the broadcaster named in the same part of the name', () => {
    expect(sitePowersFromName('Beijing-Matoucun "572" (100 kW CNR1)')).toEqual([{ kw: [100], broadcasters: ['CNR1'] }]);
    expect(sitePowersFromName('Beijing-Doudian (150/500 kW CRI) "564"')).toEqual([{ kw: [150, 500], broadcasters: ['CRI'] }]);
    expect(sitePowersFromName('Shijiazhuang "723" (Hebei; Nanpozhuang CRI 500 kW; Huikou CNR 100 kW)')).toEqual([
      { kw: [500], broadcasters: ['CRI'] },
      { kw: [100], broadcasters: ['CNR'] },
    ]);
  });

  it('does not tie a power to an abbreviation in a part of its own (the site operator)', () => {
    expect(sitePowersFromName('Tinang-2/portable 50kW (VoA)')).toEqual([{ kw: [50] }]);
  });

  it('ignores numbers that are not powers', () => {
    expect(sitePowersFromName('Baoji-Xinjie (Shaanxi; CRI 150 kW; CNR2 9820) "722"')).toEqual([
      { kw: [150], broadcasters: ['CRI'] },
    ]);
    expect(sitePowersFromName('Woofferton')).toEqual([]);
    expect(sitePowersFromName('Bergen (LLE station, Erdal, Askoy Island)')).toEqual([]);
  });
});

describe('matching a broadcaster abbreviation to a station name', () => {
  it('matches initials, with abbreviations and numbers in the name taken as written', () => {
    expect(stationMatchesBroadcaster('China Radio Int.', 'CRI')).toBe(true);
    expect(stationMatchesBroadcaster('China National Radio 1', 'CNR1')).toBe(true);
    expect(stationMatchesBroadcaster('China National Radio 1', 'CNR')).toBe(true);
    expect(stationMatchesBroadcaster('CNR1 DIGITAL', 'CNR1')).toBe(true);
    expect(stationMatchesBroadcaster('CNR1 Jammer/Firedrake', 'CNR1')).toBe(true);
    expect(stationMatchesBroadcaster('CNR 2 China Business R.', 'CNR')).toBe(true);
    expect(stationMatchesBroadcaster('Voice of America', 'VoA')).toBe(true);
    expect(stationMatchesBroadcaster('Radio Exterior de España', 'REE')).toBe(true);
  });

  it('does not match another broadcaster or another channel', () => {
    expect(stationMatchesBroadcaster('China Radio Int.', 'CNR1')).toBe(false);
    expect(stationMatchesBroadcaster('China National Radio 13', 'CNR1')).toBe(false);
    expect(stationMatchesBroadcaster('China National Radio 8', 'CNR1')).toBe(false);
    expect(stationMatchesBroadcaster('China National Radio', 'CNR1')).toBe(false);
    expect(stationMatchesBroadcaster('CNR 2 China Business R.', 'CNR1')).toBe(false);
    expect(stationMatchesBroadcaster('China National Radio 1', 'CRI')).toBe(false);
    expect(stationMatchesBroadcaster('Radio Romania Int.', 'CRI')).toBe(false);
  });
});

describe('site powers that apply to a station', () => {
  const matoucun = sitePowersFromName('Beijing-Matoucun "572" (100 kW CNR1)');
  const shijiazhuang = sitePowersFromName('Shijiazhuang "723" (Hebei; Nanpozhuang CRI 500 kW; Huikou CNR 100 kW)');
  const baoji = sitePowersFromName('Baoji-Xinjie (Shaanxi; CRI 150 kW; CNR2 9820) "722"');

  it("uses a power tied to the station's broadcaster", () => {
    expect(sitePowersForStation(matoucun, 'China National Radio 1')).toEqual({ kw: [100], broadcasters: ['CNR1'] });
    expect(sitePowersForStation(shijiazhuang, 'China Radio Int.')).toEqual({ kw: [500], broadcasters: ['CRI'] });
    expect(sitePowersForStation(shijiazhuang, 'China National Radio 1')).toEqual({ kw: [100], broadcasters: ['CNR'] });
    expect(sitePowersForStation(baoji, 'China Radio Int.')).toEqual({ kw: [150], broadcasters: ['CRI'] });
  });

  it("gives other broadcasters at the site no documented power", () => {
    expect(sitePowersForStation(matoucun, 'China Radio Int.')).toBeNull();
    expect(sitePowersForStation(matoucun, 'China National Radio 13')).toBeNull();
    expect(sitePowersForStation(baoji, 'CNR 2 China Business R.')).toBeNull();
  });

  it('applies a power without a broadcaster to every station at the site', () => {
    const tiganesti = sitePowersFromName('Tiganesti 300kW');
    expect(sitePowersForStation(tiganesti, 'Radio Romania Int.')).toEqual({ kw: [300] });
    expect(sitePowersForStation(tiganesti, 'IRRS Milano')).toEqual({ kw: [300] });
    expect(sitePowersForStation(undefined, 'Radio Romania Int.')).toBeNull();
  });
});

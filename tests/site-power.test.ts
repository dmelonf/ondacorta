import { describe, expect, it } from 'vitest';
import { powersFromSiteName } from '../src/data/site-power';

describe('transmitter powers in EiBi site names', () => {
  it('reads the forms EiBi uses', () => {
    expect(powersFromSiteName('Tiganesti 300kW')).toEqual([300]);
    expect(powersFromSiteName('Aizawl(10kW)')).toEqual([10]);
    expect(powersFromSiteName('Fllake (Durres, 500kW)')).toEqual([500]);
    expect(powersFromSiteName('Aligarh (4x250kW)')).toEqual([250]);
    expect(powersFromSiteName('Guwahati (1x200kW, 1x50kW)')).toEqual([50, 200]);
    expect(powersFromSiteName('Beijing-Doudian (150/500 kW CRI) "564"')).toEqual([150, 500]);
    expect(powersFromSiteName('Novosibirsk / Oyash, (500 kW, 1000 kW)')).toEqual([500, 1000]);
    expect(powersFromSiteName('Shijiak (Radio Tirana) (1x100kW = 2x50kW)')).toEqual([50, 100]);
    expect(powersFromSiteName('Shijiazhuang "723" (Hebei; Nanpozhuang CRI 500 kW; Huikou CNR 100 kW)')).toEqual([100, 500]);
  });

  it('ignores numbers that are not powers', () => {
    expect(powersFromSiteName('Baoji-Xinjie (Shaanxi; CRI 150 kW; CNR2 9820) "722"')).toEqual([150]);
    expect(powersFromSiteName('Tinang-2/portable 50kW (VoA)')).toEqual([50]);
    expect(powersFromSiteName('Woofferton')).toEqual([]);
    expect(powersFromSiteName('Bergen (LLE station, Erdal, Askoy Island)')).toEqual([]);
  });
});

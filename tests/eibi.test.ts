import { describe, expect, it } from 'vitest';
import { activeInSeason, buildFromEibi } from '../src/data/build';
import { classifyEntry } from '../src/data/classify';
import { decodeSchedule, encodeSchedule } from '../src/data/schedule-file';
import { seasonByCode } from '../src/data/season';
import { parseCoordinates, parseEibiCsv, parseEibiReadme, splitSiteField } from '../src/data/sources/eibi';

import { CSV, README } from './fixtures/eibi-fixture';

describe('EiBi parsing', () => {
  it('parses coordinates in all observed formats', () => {
    const a = parseCoordinates(`34S37'19"-58W21'18"`)!;
    expect(a.lat).toBeCloseTo(-34.6219, 3);
    expect(a.lon).toBeCloseTo(-58.355, 3);
    const b = parseCoordinates('26S35-28E08')!;
    expect(b.lat).toBeCloseTo(-26.5833, 3);
    expect(b.lon).toBeCloseTo(28.1333, 3);
    expect(parseCoordinates(`20S 43'31"-139E29'14"`)!.lat).toBeCloseTo(-20.7253, 3);
    expect(parseCoordinates(`20S09'06"146E15'34"`)!.lon).toBeCloseTo(146.2594, 3);
    expect(parseCoordinates('no coordinates')).toBeNull();
  });

  it('splits site fields', () => {
    expect(splitSiteField('USA', '/BOT')).toEqual({ country: 'BOT', code: '' });
    expect(splitSiteField('G', '/PHL-t')).toEqual({ country: 'PHL', code: 't' });
    expect(splitSiteField('KRE', 'k')).toEqual({ country: 'KRE', code: 'k' });
    expect(splitSiteField('ARG', '')).toEqual({ country: 'ARG', code: '' });
  });

  it('parses the README tables', () => {
    const r = parseEibiReadme(README);
    expect(r.languages.S).toEqual({ code: 'S', en: 'Spanish/Castellano: Spain (30m), Latin America (336m)', iso: 'spa' });
    expect(r.languages['-TS'].en).toBe('Time Signal Station');
    expect(r.countries.KRE).toMatch(/Korea, North/);
    expect(r.countries.CLA).toBe('Clandestine stations');
    expect(r.targets.SAm).toBe('South America');
    const rou = r.sites.filter((s) => s.country === 'ROU');
    expect(rou.map((s) => s.code)).toEqual(['', 's']);
    expect(r.sites.find((s) => s.country === 'ARG' && s.code === 'mp')?.name).toBe('Mar del Plata, Prov. Buenos Aires');
  });

  it('builds a normalised dataset, resolving sites and validity', () => {
    const { rows } = parseEibiCsv(CSV);
    expect(rows).toHaveLength(11);
    const readme = parseEibiReadme(README);
    const { data, stats } = buildFromEibi(rows, readme, {
      season: seasonByCode('B26'),
      generatedAt: '2026-12-18T00:00:00Z',
      sources: [],
    });
    expect(stats.duplicates).toBe(1);
    expect(stats.inactive).toBe(1);
    expect(stats.otherSeason).toBe(1);
    expect(stats.outOfRange).toBe(1);
    expect(data.entries).toHaveLength(7);

    // Only the winter variant of a daylight-saving schedule pair is kept in a B season.
    const ch292 = data.entries.filter((e) => e.khz === 3955);
    expect(ch292.map((e) => e.startMin)).toEqual([22 * 60]);

    const rri = data.entries[0];
    const site = data.sites[rri.siteId];
    expect(site.country).toBe('D');
    expect(site.name).toBe('Nauen');
    expect(site.precision).toBe('site');

    const vok = data.entries.find((e) => e.khz === 11735)!;
    expect(data.sites[vok.siteId].name).toBe('Kujang');
    expect(vok.lastHeard).toBe('2026-11');

    const rhc = data.entries.find((e) => e.khz === 6000)!;
    expect(data.sites[rhc.siteId].name).toBe('Bauta'); // single default site
    expect(rhc.validFrom).toBe('2026-11-01');
    expect(rhc.validTo).toBe('2027-02-28');

    const tarma = data.entries.find((e) => e.khz === 4775)!;
    expect(data.sites[tarma.siteId].name).toBe('Tarma');

    const lol = data.entries.find((e) => e.khz === 5000)!;
    expect(lol.category).toBe('time');
    // ARG has two coded sites and no default: country-level approximation, with the largest
    // distance to a listed site as its uncertainty (Buenos Aires–Mar del Plata ≈ 390 km apart).
    const approx = data.sites[lol.siteId];
    expect(approx.precision).toBe('country');
    expect(approx.radiusKm).toBeGreaterThan(150);
    expect(approx.radiusKm).toBeLessThan(250);

    // "xx": the source says the site is unknown. Never an approximation, whatever the country.
    const ghost = data.entries.find((e) => e.khz === 5835)!;
    expect(data.sites[ghost.siteId].precision).toBe('unknown');
    expect(data.sites[ghost.siteId].radiusKm).toBeUndefined();
    expect(stats.siteUnknown).toBe(1);

    // Round trip through the compact file format.
    const back = decodeSchedule(JSON.parse(JSON.stringify(encodeSchedule(data))));
    expect(back.entries).toEqual(data.entries);
    expect(back.sites).toEqual(data.sites);

    // With transmitter parameters from another source (only those entries carry the extra fields).
    const withParams = structuredClone(data);
    Object.assign(withParams.entries[0], { powerKw: 250, azimuthDeg: 114, antennaCode: 216, antennaDesignKhz: 9000, technicalSource: 'hfcc' });
    withParams.antennas = { 216: 'AHR(S)4/4/0.5' };
    const file = encodeSchedule(withParams);
    expect(file.entries[0]).toHaveLength(19);
    expect(file.entries[1]).toHaveLength(16);
    const back2 = decodeSchedule(JSON.parse(JSON.stringify(file)));
    expect(back2.entries).toEqual(withParams.entries);
    expect(back2.antennas).toEqual({ 216: 'AHR(S)4/4/0.5' });
  });
});

describe('classification', () => {
  const cat = (name: string, lang = 'E', days = '') => classifyEntry(name, [lang], days).category;
  it('keeps ordinary broadcasters', () => {
    expect(cat('Radio Romania Int.', 'S')).toBe('broadcast');
    expect(cat('KBS World Radio')).toBe('broadcast');
    expect(cat('CNR5 Cross-Strait Radio', 'M')).toBe('broadcast');
    expect(cat('China National Radio 1', 'M')).toBe('broadcast');
    expect(cat('WWCR 2 Nashville, TN')).toBe('broadcast');
    expect(cat('Radio Tarma', 'S')).toBe('broadcast');
    expect(cat('Hope Radio 5')).toBe('broadcast');
    // Real broadcasters whose names resemble coast stations.
    expect(cat('Alcaravan Radio')).toBe('broadcast');
    expect(cat('Radio Blacksmith Knoll', 'FI')).toBe('broadcast');
    // Broadcasters in single sideband: the mode marker is not part of the name.
    expect(classifyEntry('Warsan Radio USB', ['SO'], 'irr')).toEqual({ category: 'broadcast', mode: 'USB' });
    expect(classifyEntry('WJHR Milton, FL (USB)', ['E'], '')).toEqual({ category: 'broadcast', mode: 'USB' });
    expect(classifyEntry('Some Station', ['E'], 'LSB')).toEqual({ category: 'broadcast', mode: 'LSB' });
  });
  it('separates other signals', () => {
    expect(cat('CNR1 Jammer/Firedrake', 'M')).toBe('jammer');
    expect(cat('E11 Polish Spy Numbers')).toBe('numbers');
    expect(cat('V07 Russian Spy Numbers', 'S')).toBe('numbers');
    expect(cat('VMC Charleville Met Fax', '')).toBe('utility');
    expect(cat('Ezeiza Volmet x01', 'S')).toBe('utility');
    expect(cat('Gander Radio A')).toBe('utility');
    expect(cat('CBM Magellanes Radio', 'S')).toBe('utility');
    expect(cat('KPH Rio Vista, CA')).toBe('utility');
    expect(cat('Piarco Radio CAR-B')).toBe('utility');
    expect(cat('Hue Radio', 'VN')).toBe('utility');
    expect(cat('Seychelles Control')).toBe('utility');
    // Sideband utilities are recognised by name; the marker only sets the mode.
    expect(classifyEntry('Guangzhou Volmet x00,30', ['E'], 'USB')).toEqual({ category: 'utility', mode: 'USB' });
    expect(classifyEntry('Beijing Volmet x15,x45', ['E'], 'LSB')).toEqual({ category: 'utility', mode: 'LSB' });
    // Data transmissions tuned in USB (tones for a decoder, not voice) are labelled data.
    expect(classifyEntry('FUE French Navy USB/FSK', ['F'], '')).toEqual({ category: 'utility', mode: 'DATA' });
    expect(classifyEntry('Armor French Ny USB/FSK', ['F'], '')).toEqual({ category: 'utility', mode: 'DATA' });
    expect(classifyEntry('DWD Pinneberg Met Fax', [''], '')).toEqual({ category: 'utility', mode: 'DATA' });
    expect(classifyEntry('DWD 1 Pinneberg RTTY', ['E'], '')).toEqual({ category: 'utility', mode: 'DATA' });
    expect(classifyEntry('NMO NAVTEX Honolulu', ['E'], '')).toEqual({ category: 'utility', mode: 'DATA' });
    expect(classifyEntry('Shannon Volmet', ['E'], '')).toEqual({ category: 'utility', mode: 'USB' });
    expect(cat('WWV Colorado (m.ann.)')).toBe('time');
    expect(cat('LOL Buenos Aires', '-TS')).toBe('time');
    expect(cat('China Radio Int.DIGITAL', 'M')).toBe('digital');
    expect(classifyEntry('China Radio Int.DIGITAL', ['M'], '').mode).toBe('DRM');
    expect(cat('Various pirates')).toBe('pirate');
  });
});

describe('EiBi persistence codes', () => {
  it('keeps each daylight-saving variant only in its own season', () => {
    expect(activeInSeason(1, 'B26')).toBe(true);
    expect(activeInSeason(4, 'B26')).toBe(true); // winter only
    expect(activeInSeason(5, 'B26')).toBe(false); // summer only
    expect(activeInSeason(4, 'A27')).toBe(false);
    expect(activeInSeason(5, 'A27')).toBe(true);
    expect(activeInSeason(8, 'B26')).toBe(false);
    expect(activeInSeason(95, 'B26')).toBe(false); // utility variant of 5
    expect(activeInSeason(2, 'B26')).toBe(true); // DST note only
  });
});

describe('site coordinate corrections', () => {
  const rows = parseEibiCsv(CSV).rows;
  const base = parseEibiReadme(README);
  const opts = { season: seasonByCode('B26'), generatedAt: '2026-12-18T00:00:00Z', sources: [] };
  const withSites = (lines: [string, string, string][]) => ({
    ...base,
    sites: [...base.sites, ...lines.map(([code, name, coords]) => ({ country: 'CHN', code, name, ...parseCoordinates(coords)! }))],
  });
  const site = (d: { sites: { country: string; code: string; lat: number; lon: number }[] }, code: string) =>
    d.sites.find((s) => s.country === 'CHN' && s.code === code)!;

  it('moves Baoji-Sifangshan from 37°27′ N to 34°27′ N, recording why', () => {
    const readme = withSites([
      ['a', 'Baoji-Xinjie (Shaanxi; CRI 150 kW; CNR2 9820) "722"', '34N30-107E10'],
      ['as', 'Baoji-Sifangshan (Shaanxi; CNR1,8) "724"', '37N27-107E41'],
    ]);
    const { data, stats, siteCorrections, warnings } = buildFromEibi(rows, readme, opts);
    expect([site(data, 'as').lat, site(data, 'as').lon]).toEqual([34.45, 107.6833]);
    expect([site(data, 'a').lat, site(data, 'a').lon]).toEqual([34.5, 107.1667]); // another site: untouched
    expect(stats.sitesCorrected).toBe(1);
    expect(siteCorrections).toHaveLength(1);
    expect(siteCorrections[0]).toMatchObject({ country: 'CHN', code: 'as', from: [37.45, 107.6833], to: [34.45, 107.6833] });
    expect(siteCorrections[0].evidence.length).toBeGreaterThanOrEqual(3);
    expect(warnings).toEqual([]);
  });

  it('stops applying, with a warning, once EiBi gives other coordinates', () => {
    const readme = withSites([['as', 'Baoji-Sifangshan (Shaanxi; CNR1,8) "724"', '34N28-107E42']]);
    const { data, stats, siteCorrections, warnings } = buildFromEibi(rows, readme, opts);
    expect(site(data, 'as').lat).toBeCloseTo(34 + 28 / 60, 4);
    expect(stats.sitesCorrected).toBe(0);
    expect(siteCorrections).toEqual([]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/CHN as no longer applies/);
  });
});

import { describe, expect, it } from 'vitest';
import { antennaPatternForCode } from '../src/data/codes/antenna-codes';
import { hfccEligible } from '../scripts/lib/schedule-update';
import { enrichFromHfcc, overlapMinutes, type HfccData } from '../src/data/hfcc-match';
import { parseHfccAntennas, parseHfccSchedule, parseHfccSites, type HfccRecord, type HfccSite } from '../src/data/sources/hfcc';
import { decodeSchedule, encodeSchedule } from '../src/data/schedule-file';
import type { ScheduleData, ScheduleEntry, TransmitterSite } from '../src/data/types';
import { distanceKm } from '../src/geo/geodesy';

/** A requirement line in the ITU fixed-column format (columns as in the ITU file format description). */
function hfccLine(f: Record<string, string>): string {
  const cols: [string, number, number, 'L' | 'R'][] = [
    ['khz', 1, 5, 'R'], ['start', 7, 10, 'L'], ['stop', 12, 15, 'L'], ['zones', 17, 46, 'L'],
    ['site', 48, 50, 'L'], ['kw', 52, 55, 'R'], ['az', 57, 63, 'L'], ['slew', 65, 67, 'R'],
    ['ant', 69, 71, 'L'], ['days', 73, 79, 'L'], ['from', 81, 86, 'L'], ['to', 88, 93, 'L'],
    ['mod', 95, 95, 'L'], ['afrq', 97, 101, 'R'],
  ];
  let s = ' '.repeat(101);
  for (const [k, a, b, align] of cols) {
    const v = f[k] ?? '';
    const w = b - a + 1;
    s = s.slice(0, a - 1) + (align === 'R' ? v.padStart(w) : v.padEnd(w)) + s.slice(b);
  }
  return s;
}

const base = { start: '1900', stop: '2100', zones: '27,28', site: 'WOF', kw: '250', az: '114', slew: '0', ant: '216', days: '1234567', from: '251026', to: '280327', mod: 'D' };

describe('HFCC file parsing', () => {
  it('reads requirements in the ITU fixed-column format', () => {
    const text = [
      '; B26 ALL 18-dec-2026',
      '; Processed on 18-dec-2026 at 11:15UTC',
      hfccLine({ ...base, khz: '3955' }),
      hfccLine({ ...base, khz: '6145', start: '2330', stop: '0100', days: '17', afrq: '9000', slew: '-15' }),
      hfccLine({ ...base, khz: '9', start: '0000', stop: '0100' }), // a band, not a frequency
    ].join('\r\n');
    const r = parseHfccSchedule(text);
    expect(r.warnings).toEqual([]);
    expect(r.processed).toBe('18-dec-2026');
    expect(r.records).toHaveLength(2);
    expect(r.records[0]).toEqual({
      khz: 3955, startMin: 1140, endMin: 1260, site: 'WOF', powerKw: 250, azimuthDeg: 114, slewDeg: 0, antennaCode: 216,
      designKhz: null, days: [1, 2, 3, 4, 5, 6, 7], validFrom: '2026-10-25', validTo: '2027-03-28',
    });
    // Crossing midnight; ITU days 1 = Sunday and 7 = Saturday become ISO 7 and 6.
    expect(r.records[1]).toMatchObject({ startMin: 1410, endMin: 60, days: [6, 7], designKhz: 9000, slewDeg: -15 });
  });

  it('reports lines that do not follow the format', () => {
    expect(parseHfccSchedule(hfccLine({ ...base, khz: '3955', days: '0' })).warnings).toHaveLength(1);
    expect(parseHfccSchedule(hfccLine({ ...base, khz: '3955', start: '2500' })).warnings).toHaveLength(1);
    expect(parseHfccSchedule(hfccLine({ ...base, khz: '3955', slew: '45' })).warnings).toHaveLength(1);
  });

  it('reads the site and antenna tables', () => {
    const sites = parseHfccSites(
      [';Co Site Name                      ADM Lati  Longi', 'BEI Beijing                        CHN 39N57 116E27', 'BCQ Monticello, ME                 USA 46N20 067W50'].join('\n'),
    );
    expect(sites.get('BEI')).toEqual({ code: 'BEI', name: 'Beijing', adm: 'CHN', lat: 39.95, lon: 116.45 });
    expect(sites.get('BCQ')!.lon).toBeCloseTo(-67 - 50 / 60, 9);
    // A few lines of site.txt give the longitude with two degree digits (B26: Ankum, Waldheim, Winterswijk).
    const short = parseHfccSites(
      ['ANK Ankum                          HOL 52N32 06E15', 'WAL Waldheim                       D   51N04 12E59'].join('\n'),
    );
    expect(short.get('ANK')).toEqual({ code: 'ANK', name: 'Ankum', adm: 'HOL', lat: 52 + 32 / 60, lon: 6.25 });
    expect(short.get('WAL')!.lon).toBeCloseTo(12 + 59 / 60, 9);
    const ants = parseHfccAntennas(['; ANTENNA.TXT REFERENCE TABLE', '216 AHR(S)4/4/0.5', '700 CH1/1/0.3        '].join('\n'));
    expect(ants).toEqual(new Map([[216, 'AHR(S)4/4/0.5'], [700, 'CH1/1/0.3']]));
  });

  it('classifies ITU antenna codes by horizontal radiation', () => {
    expect(antennaPatternForCode(216)).toBe('directional'); // AHR(S) curtain
    expect(antennaPatternForCode(805)).toBe('directional'); // LPH
    expect(antennaPatternForCode(700)).toBe('bidirectional'); // CH, no reflector
    expect(antennaPatternForCode(750)).toBe('non-directional'); // CT tropical
    expect(antennaPatternForCode(930)).toBe('non-directional'); // HQ quadrant
    expect(antennaPatternForCode(980)).toBe('non-directional'); // VM monopole
    expect(antennaPatternForCode(991)).toBeNull(); // new antenna described separately
  });

  it('measures the overlap of daily windows, also across midnight', () => {
    expect(overlapMinutes(1200, 1260, 1140, 1260)).toBe(60);
    expect(overlapMinutes(1410, 60, 0, 120)).toBe(60);
    expect(overlapMinutes(1410, 60, 1380, 30)).toBe(60);
    expect(overlapMinutes(600, 660, 660, 720)).toBe(0);
  });
});

// --- Matching ---------------------------------------------------------------------------------

const rec = (p: Partial<HfccRecord>): HfccRecord => ({
  khz: 3955, startMin: 1140, endMin: 1260, site: 'WOF', powerKw: 250, azimuthDeg: 114, slewDeg: 0, antennaCode: 216,
  designKhz: null, days: [1, 2, 3, 4, 5, 6, 7], validFrom: '2026-10-25', validTo: '2027-03-28', ...p,
});
const hsite = (code: string, name: string, adm: string, lat: number, lon: number): HfccSite => ({ code, name, adm, lat, lon });

function dataset(sites: Omit<TransmitterSite, 'id'>[], entries: Partial<ScheduleEntry>[]): ScheduleData {
  return {
    formatVersion: 1,
    season: { code: 'B26', start: '2026-10-25T01:00:00.000Z', end: '2027-03-28T01:00:00.000Z' },
    generatedAt: '2026-12-20T00:00:00.000Z',
    sources: [],
    stations: [{ id: 0, name: 'Test', country: 'G' }],
    sites: sites.map((s, id) => ({ ...s, id })),
    languages: {},
    entries: entries.map((e, id) => ({
      id, khz: 3955, startMin: 1200, endMin: 1260, days: '', stationId: 0, languages: [], target: 'Eu', siteId: 0,
      category: 'broadcast', mode: 'AM', validFrom: null, validTo: null, lastHeard: null, sources: ['eibi'], ...e,
    })),
  };
}

const woofferton = { country: 'G', code: 'w', name: 'Woofferton', lat: 52.32, lon: -2.72, precision: 'site' as const };
const antennas = new Map([[216, 'AHR(S)4/4/0.5'], [700, 'CH1/1/0.3'], [930, 'HQ1/0.3'], [100, 'AHR1/1/0.3']]);

describe('matching HFCC records to EiBi entries', () => {
  it('copies power, azimuth and antenna of the same transmission, with provenance', () => {
    const d = dataset([woofferton], [{}]);
    const stats = enrichFromHfcc(d, { records: [rec({ designKhz: 4500 })], sites: new Map([['WOF', hsite('WOF', 'Woofferton', 'G', 52.32, -2.72)]]), antennas });
    expect(stats).toMatchObject({ matched: 1, ambiguous: 0 });
    expect(d.entries[0]).toMatchObject({ powerKw: 250, azimuthDeg: 114, antennaCode: 216, antennaDesignKhz: 4500, technicalSource: 'hfcc', sources: ['eibi', 'hfcc'] });
    expect(d.antennas).toEqual({ 216: 'AHR(S)4/4/0.5' });
    expect(d.entries[0].antennaSlewDeg).toBeUndefined();
  });

  it('gives parameters only to entries EiBi lists, not to those only another schedule gives', () => {
    const d = dataset([woofferton], [{ sources: ['wrmi'] }, { sources: ['eibi', 'wrmi'] }]);
    const stats = enrichFromHfcc(d, { records: [rec({})], sites: new Map([['WOF', hsite('WOF', 'Woofferton', 'G', 52.32, -2.72)]]), antennas }, hfccEligible);
    expect(stats.matched).toBe(1);
    expect(d.entries[0].powerKw).toBeUndefined();
    expect(d.entries[0].sources).toEqual(['wrmi']);
    expect(d.entries[1]).toMatchObject({ powerKw: 250, technicalSource: 'hfcc', sources: ['eibi', 'wrmi', 'hfcc'] });
  });

  it('needs the records to overlap at least half of the shorter of entry and records', () => {
    const sites = new Map([['WOF', hsite('WOF', 'Woofferton', 'G', 52.32, -2.72)]]);
    // Entry 2000–2100. A record 1958–2400 shares 2 minutes: the end of another broadcast.
    const edge = dataset([woofferton], [{}]);
    enrichFromHfcc(edge, { records: [rec({ startMin: 1258, endMin: 1440 })], sites, antennas });
    expect(edge.entries[0].powerKw).toBeUndefined();
    // A 2-hour record inside a 24-hour entry is part of the same transmission.
    const inside = dataset([woofferton], [{ startMin: 0, endMin: 1440 }]);
    enrichFromHfcc(inside, { records: [rec({ startMin: 780, endMin: 900 })], sites, antennas });
    expect(inside.entries[0].powerKw).toBe(250);
    // Hourly records with the same parameters add up.
    const hourly = dataset([woofferton], [{ startMin: 1140, endMin: 1320 }]);
    enrichFromHfcc(hourly, { records: [rec({ startMin: 1140, endMin: 1200 }), rec({ startMin: 1200, endMin: 1260 }), rec({ startMin: 1260, endMin: 1320 })], sites, antennas });
    expect(hourly.entries[0].powerKw).toBe(250);
  });

  it('copies the slew of a slewed antenna along with its azimuth', () => {
    const d = dataset([woofferton], [{}]);
    enrichFromHfcc(d, { records: [rec({ slewDeg: 15 })], sites: new Map([['WOF', hsite('WOF', 'Woofferton', 'G', 52.32, -2.72)]]), antennas });
    expect(d.entries[0]).toMatchObject({ azimuthDeg: 114, antennaSlewDeg: 15 });
    expect(decodeSchedule(encodeSchedule(d)).entries[0].antennaSlewDeg).toBe(15);
  });

  it('needs the same frequency, overlapping time, a common day and overlapping dates', () => {
    const hf: HfccData = { records: [rec({ days: [6] })], sites: new Map([['WOF', hsite('WOF', 'Woofferton', 'G', 52.32, -2.72)]]), antennas };
    const d = dataset([woofferton], [
      { khz: 3960 }, // other frequency
      { startMin: 1260, endMin: 1320 }, // after the record
      { days: 'Su' }, // the record runs on Saturdays only
      { days: 'Sa', validFrom: '2027-04-01' }, // the record has ended by then
      { days: 'Sa' },
    ]);
    enrichFromHfcc(d, hf);
    expect(d.entries.map((e) => e.powerKw)).toEqual([undefined, undefined, undefined, undefined, 250]);
  });

  it("matches a site that HFCC places at the city's coordinates, when the names agree", () => {
    const kunming = { country: 'CHN', code: 'k', name: 'Kunming-Anning CRI (Yunnan)', lat: 24.88, lon: 102.48, precision: 'site' as const };
    const kun = hsite('KUN', 'Kunming', 'CHN', 25.2, 102.8);
    expect(distanceKm(kunming, kun)).toBeGreaterThan(30);
    const d = dataset([kunming], [{}]);
    enrichFromHfcc(d, { records: [rec({ site: 'KUN' })], sites: new Map([['KUN', kun]]), antennas });
    expect(d.entries[0].powerKw).toBe(250);
  });

  it('does not take a transmitter on the same channel at another site for the same one', () => {
    const kloosterzande = { country: 'HOL', code: 'kl', name: 'Kloosterzande', lat: 51.37, lon: 4.02, precision: 'site' as const };
    const d = dataset([kloosterzande], [{}, { khz: 6005 }]);
    enrichFromHfcc(d, {
      records: [rec({ site: 'AAR' }), rec({ site: 'AAR', khz: 6005 })],
      sites: new Map([['AAR', hsite('AAR', 'Alphen aan den Rijn', 'HOL', 52.13, 4.63)]]),
      antennas,
    });
    expect(d.entries.every((e) => e.powerKw === undefined)).toBe(true);
  });

  it('accepts distant coordinates when nearly every transmission of the site coincides', () => {
    const eibi = { country: 'CHN', code: 'as', name: 'Sifangshan', lat: 34.4, lon: 107.6, precision: 'site' as const };
    const hf = hsite('BJI', 'Other', 'CHN', 34.4, 104.0); // > 300 km, no common name
    const khz = [6000, 6100, 6200, 6300, 6400];
    const d = dataset([eibi], khz.map((k) => ({ khz: k })));
    enrichFromHfcc(d, { records: khz.map((k) => rec({ site: 'BJI', khz: k })), sites: new Map([['BJI', hf]]), antennas });
    expect(d.entries.every((e) => e.powerKw === 250)).toBe(true);
    // With fewer coinciding transmissions it could be chance.
    const d4 = dataset([eibi], khz.slice(0, 4).map((k) => ({ khz: k })));
    enrichFromHfcc(d4, { records: khz.map((k) => rec({ site: 'BJI', khz: k })), sites: new Map([['BJI', hf]]), antennas });
    expect(d4.entries.every((e) => e.powerKw === undefined)).toBe(true);
  });

  it('keeps no azimuth for non-directional antennas, and one lobe for a bidirectional curtain', () => {
    const sites = new Map([['WOF', hsite('WOF', 'Woofferton', 'G', 52.32, -2.72)]]);
    const d = dataset([woofferton], [{}, { khz: 6000 }]);
    const stats = enrichFromHfcc(d, {
      records: [
        rec({ antennaCode: 930, azimuthDeg: 0, powerKw: 10 }),
        rec({ khz: 6000, antennaCode: 700, azimuthDeg: 64 }),
        rec({ khz: 6000, antennaCode: 700, azimuthDeg: 244 }),
      ],
      sites,
      antennas,
    });
    expect(stats.ambiguous).toBe(0);
    expect(d.entries[0]).toMatchObject({ powerKw: 10, antennaCode: 930 });
    expect(d.entries[0].azimuthDeg).toBeUndefined();
    expect(d.entries[1]).toMatchObject({ antennaCode: 700, azimuthDeg: 64 });
  });

  it('takes azimuth 0 of a directional antenna as not given', () => {
    const d = dataset([woofferton], [{}]);
    enrichFromHfcc(d, { records: [rec({ azimuthDeg: 0 })], sites: new Map([['WOF', hsite('WOF', 'Woofferton', 'G', 52.32, -2.72)]]), antennas });
    expect(d.entries[0]).toMatchObject({ powerKw: 250, antennaCode: 216 });
    expect(d.entries[0].azimuthDeg).toBeUndefined();
  });

  it('uses the record that overlaps longest, and none when two differ and overlap equally', () => {
    const sites = new Map([['WOF', hsite('WOF', 'Woofferton', 'G', 52.32, -2.72)]]);
    const d = dataset([woofferton], [{ startMin: 1200, endMin: 1290 }, { khz: 6000, startMin: 1200, endMin: 1260 }]);
    const stats = enrichFromHfcc(d, {
      records: [
        rec({ startMin: 1140, endMin: 1260, azimuthDeg: 114 }), // 60 min of the first entry
        rec({ startMin: 1260, endMin: 1320, azimuthDeg: 130 }), // 30 min
        rec({ khz: 6000, startMin: 1200, endMin: 1230, azimuthDeg: 100 }),
        rec({ khz: 6000, startMin: 1230, endMin: 1260, azimuthDeg: 120 }),
      ],
      sites,
      antennas,
    });
    expect(d.entries[0].azimuthDeg).toBe(114);
    expect(d.entries[1].powerKw).toBeUndefined();
    expect(stats).toMatchObject({ matched: 1, ambiguous: 1 });
  });

  it('matches an entry that names only the country to a site of that country within the approximation', () => {
    const mali = { country: 'MLI', code: '*', name: 'Mali', lat: 12.6, lon: -8.0, precision: 'country' as const, radiusKm: 40 };
    const d = dataset([mali], [{}]);
    enrichFromHfcc(d, { records: [rec({ site: 'BKO' })], sites: new Map([['BKO', hsite('BKO', 'Bamako', 'MLI', 12.65, -7.98)]]), antennas });
    expect(d.entries[0].powerKw).toBe(250);
  });
});

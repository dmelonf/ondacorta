/**
 * Cited facts about individual transmitters (src/data/transmitter-facts.ts, with their evidence in
 * transmitter-evidence.ts): how they are matched, how they enter the antenna and power model
 * without overriding a schedule's values, disputed azimuths, the "possibly inactive" status, and
 * the schedule corrections applied at build time.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { unmatchedFacts } from '../scripts/lib/schedule-update';
import { applyScheduleCorrections } from '../src/data/schedule-corrections';
import { TRANSMITTER_EVIDENCE } from '../src/data/transmitter-evidence';
import { TRANSMITTER_FACTS, factForEntry } from '../src/data/transmitter-facts';
import type { ScheduleData, ScheduleEntry } from '../src/data/types';
import {
  BIDIRECTIONAL_GAIN_DBI,
  DIRECTIONAL_GAIN_DBI,
  OMNI_GAIN_DBI,
  antennaGainSigmaDb,
  antennaGainToward,
  inferAntenna,
  powerFor,
} from '../src/propagation/antenna';
import { TX_MODEL_PIECES } from '../src/propagation/model-pieces';
import { transmissionContext } from '../src/propagation/transmission-context';
import { listingFlags, onAirStatus } from '../src/ranking/certainty';
import { unconfirmedReason } from '../src/ui/StationCard';

function entry(id: number, over: Partial<ScheduleEntry>): ScheduleEntry {
  return {
    id,
    khz: 6180,
    startMin: 0,
    endMin: 180,
    days: '',
    stationId: 0,
    languages: ['P'],
    target: 'B',
    siteId: 0,
    category: 'broadcast',
    mode: 'AM',
    validFrom: null,
    validTo: null,
    lastHeard: '2026-11',
    sources: ['eibi'],
    ...over,
  };
}

function dataset(): ScheduleData {
  return {
    formatVersion: 1,
    season: { code: 'B26', start: '2026-10-25T01:00:00.000Z', end: '2027-03-28T01:00:00.000Z' },
    generatedAt: '2026-12-22T05:00:00.000Z',
    sources: [],
    stations: [
      { id: 0, name: 'Rádio Nacional Amazônia', country: 'B' },
      { id: 1, name: 'HCJB Voice of Andes', country: 'EQA' },
      { id: 2, name: 'Rádio Voz Missionária', country: 'B' },
      { id: 3, name: 'Radio Taiwan Int.', country: 'TWN' },
      { id: 4, name: 'Roll FM', country: 'FIN' },
      { id: 5, name: 'Radio Ambience', country: 'FIN' },
      { id: 6, name: 'Other', country: 'B' },
    ],
    sites: [
      { id: 0, country: 'B', code: 'b', name: 'Brasilia, Parque do Rodeador, DF', lat: -15.6111, lon: -48.1314, precision: 'site' },
      { id: 1, country: 'EQA', code: 'c', name: 'Pico Pichincha', lat: -0.1833, lon: -78.5333, precision: 'site' },
      { id: 2, country: 'B', code: 'fp', name: 'Florianópolis - Comboriú, SC', lat: -27.04, lon: -48.6547, precision: 'site' },
      { id: 3, country: 'TWN', code: 's', name: 'Tamsui', lat: 25.1833, lon: 121.4167, precision: 'site' },
      { id: 4, country: 'FIN', code: 'hv', name: 'Haapavesi', lat: 64.1333, lon: 25.3667, precision: 'site' },
      { id: 5, country: 'FIN', code: 'lp', name: 'Lappeenranta', lat: 61.0667, lon: 28.1833, precision: 'site' },
    ],
    languages: {},
    entries: [
      entry(0, { khz: 6180 }),
      entry(1, { khz: 11780, startMin: 465, endMin: 1200, days: 'Mo-Fr' }),
      entry(2, { khz: 6050, stationId: 1, siteId: 1, target: 'SAm' }),
      entry(3, { khz: 11750.3, stationId: 2, siteId: 2 }),
      entry(4, { khz: 9595, stationId: 3, siteId: 3, target: 'FE' }),
      entry(5, { khz: 7400, stationId: 4, siteId: 4, target: 'NEu', lastHeard: '2026-09' }),
      entry(6, { khz: 6095, stationId: 5, siteId: 5, target: 'NEu', startMin: 0, endMin: 0 }),
      // A schedule (HFCC) that documents power and antenna: the fact must not replace them.
      entry(7, { khz: 6180, powerKw: 250, azimuthDeg: 10, technicalSource: 'hfcc', sources: ['eibi', 'hfcc'] }),
      // Another station at the same site: no fact applies.
      entry(8, { khz: 6180, stationId: 6 }),
      entry(9, { khz: 9545, stationId: 3, siteId: 3, target: 'WEu' }),
    ],
  };
}

const ctxOf = (d: ScheduleData, id: number) => transmissionContext(d, d.entries[id])!;

describe('transmitter facts', () => {
  it('match by station name, EiBi site and frequency', () => {
    const d = dataset();
    expect(factForEntry(d, d.entries[0])?.id).toBe('rna-brasilia-6180');
    expect(factForEntry(d, d.entries[1])?.id).toBe('rna-brasilia-11780');
    expect(factForEntry(d, d.entries[3])?.id).toBe('voz-missionaria-11750'); // 11750.3 within 1 kHz
    expect(factForEntry(d, d.entries[4])?.id).toBe('rti-tamsui'); // every frequency at the site
    expect(factForEntry(d, d.entries[8])).toBeUndefined();
    expect(factForEntry(d, { ...d.entries[0], siteId: 1 })).toBeUndefined();
  });

  it('are well formed and agree with their evidence: cited values, documented only from regulators or operators', () => {
    const evidence = new Map(TRANSMITTER_EVIDENCE.map((x) => [x.id, x]));
    expect(evidence.size).toBe(TRANSMITTER_EVIDENCE.length);
    expect(new Set(TRANSMITTER_FACTS.map((f) => f.id))).toEqual(new Set(evidence.keys()));
    expect(TRANSMITTER_FACTS.length).toBe(evidence.size);
    for (const f of TRANSMITTER_FACTS) {
      const x = evidence.get(f.id)!;
      expect(x.sources.length, f.id).toBeGreaterThan(0);
      for (const s of x.sources) {
        expect(s.url, f.id).toMatch(/^https:\/\//);
        expect(s.date, f.id).toMatch(/^\d{4}(-\d{2}){0,2}$/);
        expect(s.says.length, f.id).toBeGreaterThan(0);
      }
      // Every value, class and antenna is reasoned, and only those the fact has.
      expect(f.power && f.powerClass, f.id).toBeFalsy();
      expect(x.power !== undefined, f.id).toBe(f.power !== undefined || f.powerClass !== undefined);
      expect(x.antenna !== undefined, f.id).toBe(f.antenna !== undefined);
      // An antenna without a power would switch the class assumption (directional → 100 kW).
      if (f.antenna) expect(f.power, f.id).toBeDefined();
      // A beam needs a documented azimuth: without one the generic rule applies, and the fact says nothing.
      if (f.antenna?.kind === 'directional') expect(f.antenna.azimuthsDeg?.length, f.id).toBeGreaterThan(0);
      if (f.antenna?.designation) expect(f.antenna.azimuthsDeg?.length, f.id).toBe(1);
      const p = f.power;
      if (!p || !x.power) continue;
      expect(p.kw, f.id).toBeGreaterThan(0);
      expect(p.sigmaDb, f.id).toBeGreaterThanOrEqual(0);
      const values = x.power.values;
      for (const v of values) expect(x.sources[v.source], f.id).toBeDefined();
      // The value used is one a source gives, or the middle (in dB) of a documented range.
      if (p.rangeKw) {
        expect(p.rangeKw[0], f.id).toBeLessThan(p.rangeKw[1]);
        expect(p.kw, f.id).toBeCloseTo(Math.sqrt(p.rangeKw[0] * p.rangeKw[1]), 9);
        for (const end of p.rangeKw) expect(values.some((v) => v.kw === end), f.id).toBe(true);
      } else {
        expect(values.some((v) => v.kw === p.kw), f.id).toBe(true);
      }
      if (p.basis === 'documented')
        expect(values.some((v) => v.kw === (p.rangeKw?.[0] ?? p.kw) && ['regulator', 'operator'].includes(x.sources[v.source].kind)), f.id).toBe(true);
    }
  });

  it('keep their evidence out of the app', () => {
    const files = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? files(join(dir, d.name)) : [join(dir, d.name)]));
    const imports = /(from|import\()\s*['"][^'"]*transmitter-evidence['"]/;
    const importers = files(join(__dirname, '..', 'src')).filter((f) => /\.tsx?$/.test(f) && imports.test(readFileSync(f, 'utf8')));
    expect(importers).toEqual([]);
  });

  it('give the power when the schedule gives none, never over it', () => {
    const d = dataset();
    const rna = ctxOf(d, 1);
    expect(powerFor(rna, inferAntenna(rna))).toEqual({
      kw: 100,
      assumed: false,
      sigmaDb: 2,
      source: 'cited',
      documentedKw: [100],
      documentedBy: 'rna-brasilia-11780',
    });
    // A documented range (day and night power) is shown as a range.
    const voz = ctxOf(d, 3);
    expect(powerFor(voz, inferAntenna(voz))).toMatchObject({ kw: Math.sqrt(50), assumed: true, sigmaDb: 2, source: 'cited', documentedKw: [5, 10] });
    // An estimated power is an assumption, without documented values.
    const hcjb = ctxOf(d, 2);
    const p = powerFor(hcjb, inferAntenna(hcjb));
    expect(p).toMatchObject({ kw: 1, assumed: true, sigmaDb: 5, source: 'cited', documentedBy: 'hcjb-pichincha-6050' });
    expect(p.documentedKw).toBeUndefined();
    // HFCC's value and antenna stay.
    const filed = ctxOf(d, 7);
    expect(filed.citedPower).toBeUndefined();
    expect(filed.azimuthCandidatesDeg).toBeUndefined();
    expect(powerFor(filed, inferAntenna(filed))).toMatchObject({ kw: 250, source: 'schedule' });
    expect(inferAntenna(filed).azimuthDeg).toBe(10);
  });

  it('give the antenna: non-directional, a documented dipole; a class without a power or a beam', () => {
    const d = dataset();
    // HCJB: was a curtain beamed at South America (target "SAm"); now the generic low-gain antenna.
    expect(inferAntenna(ctxOf(d, 2))).toEqual({ kind: 'omni', gainDbi: OMNI_GAIN_DBI, basis: 'none' });
    // Voz Missionária: the register's dipole, its BS.705 pattern pointed at 20° (and 200°).
    const dipole = inferAntenna(ctxOf(d, 3));
    expect(dipole).toMatchObject({ kind: 'directional', bidirectional: true, azimuthDeg: 20, basis: 'source', designation: 'CH1/1/0.4' });
    expect(dipole.pattern).toMatchObject({ designation: 'CH1/1/0.4', designMHz: 11.75, azimuthDeg: 20 });
    // RTI at Tamsui: a high-power site whose transmissions have no documented power or azimuth. The
    // target (FE) is near: the generic rule's non-directional antenna, with the international
    // class assumption instead of the regional one.
    const rti = ctxOf(d, 4);
    const near = inferAntenna(rti);
    expect(near).toEqual({ kind: 'omni', gainDbi: OMNI_GAIN_DBI, basis: 'none' });
    expect(powerFor(rti, near)).toEqual({
      kw: 100,
      assumed: true,
      sigmaDb: 5,
      source: 'class-prior',
      powerClass: 'international',
      classFrom: 'rti-tamsui',
    });
    // A distant target: the generic beam, the same class.
    const far = ctxOf(d, 9);
    const beam = inferAntenna(far);
    expect(beam).toMatchObject({ kind: 'directional', gainDbi: DIRECTIONAL_GAIN_DBI, basis: 'target-area' });
    expect(powerFor(far, beam)).toMatchObject({ kw: 100, source: 'class-prior', powerClass: 'international', classFrom: 'rti-tamsui' });
    // Without the fact, the near target falls back to the regional assumption.
    TX_MODEL_PIECES.citedFacts = false;
    try {
      const c = ctxOf(d, 4);
      expect(powerFor(c, inferAntenna(c))).toMatchObject({ kw: 10, powerClass: 'regional' });
    } finally {
      TX_MODEL_PIECES.citedFacts = true;
    }
  });

  it('keep disputed azimuths together: power-mean gain, their spread as uncertainty', () => {
    const d = dataset();
    const a = inferAntenna(ctxOf(d, 0));
    expect(a).toMatchObject({ kind: 'directional', basis: 'source', azimuthCandidatesDeg: [239, 344] });
    expect(a.azimuthDeg).toBeUndefined();
    const one = (az: number, b: number) => antennaGainToward({ ...a, azimuthCandidatesDeg: undefined, azimuthDeg: az }, b);
    for (const bearing of [199, 239, 290, 344, 33]) {
      const g1 = one(239, bearing);
      const g2 = one(344, bearing);
      expect(antennaGainToward(a, bearing)).toBeCloseTo(10 * Math.log10((10 ** (g1 / 10) + 10 ** (g2 / 10)) / 2), 9);
      expect(antennaGainSigmaDb(a, bearing)).toBeCloseTo(Math.abs(g1 - g2) / 2, 9);
    }
    // A single azimuth has no such uncertainty.
    expect(antennaGainSigmaDb(inferAntenna(ctxOf(d, 1)), 199)).toBe(0);
    expect(inferAntenna(ctxOf(d, 1))).toMatchObject({ azimuthDeg: 312, basis: 'source' });
    // A bidirectional antenna keeps both lobes.
    const both = inferAntenna({ ...ctxOf(d, 0), antennaClass: 'bidirectional' });
    expect(both).toMatchObject({ bidirectional: true, gainDbi: BIDIRECTIONAL_GAIN_DBI });
  });

  it('are switched off together', () => {
    const d = dataset();
    TX_MODEL_PIECES.citedFacts = false;
    try {
      const c = ctxOf(d, 0);
      expect(c.citedPower).toBeUndefined();
      expect(c.antennaClass).toBeUndefined();
      // The next fallback: the power HFCC documents for the same broadcaster at the site (entry 7).
      expect(powerFor(c, inferAntenna(c)).source).toBe('same-broadcaster-site');
    } finally {
      TX_MODEL_PIECES.citedFacts = true;
    }
  });

  it('mark a station a source reports off the air as unconfirmed, with the reason', () => {
    const d = dataset();
    const now = new Date('2026-12-22T12:00:00Z');
    const flags = listingFlags(d);
    expect(onAirStatus(d.entries[5], now, flags)).toBe('unconfirmed');
    expect(unconfirmedReason(d, 5, 'unconfirmed')).toMatch(/^El registro de licencias de radio de Finlandia .* Puede no estar al aire\.$/);
    expect(onAirStatus(d.entries[0], now, flags)).toBe('scheduled');
  });

  it('report the facts that no entry matches', () => {
    const d = dataset();
    const unmatched = unmatchedFacts(d);
    expect(unmatched).toContain('transmitter fact voice-of-korea-kujang matches no entry (check src/data/transmitter-facts.ts)');
    expect(unmatched.some((w) => w.includes('rna-brasilia-6180'))).toBe(false);
  });
});

describe('schedule corrections', () => {
  it('apply while EiBi gives the replaced value, and warn when it no longer does', () => {
    const d = dataset();
    const r = applyScheduleCorrections(d);
    expect(d.entries[6].days).toBe('SaSu');
    expect(r.applied).toMatchObject([{ station: 'Radio Ambience', khz: 6095, entries: 1, from: { days: '' }, to: { days: 'SaSu' } }]);
    expect(r.warnings).toEqual([]);
    // Applied again, EiBi's value is no longer there: nothing changes, and the build says so.
    const again = applyScheduleCorrections(d);
    expect(again.applied).toEqual([]);
    expect(again.warnings[0]).toMatch(/^schedule correction Radio Ambience 6095 kHz no longer applies/);
  });
});

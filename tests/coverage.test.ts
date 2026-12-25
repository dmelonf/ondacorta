/**
 * Coverage maps: the grids, the CSV, and the values, which must be the point predictions at the
 * same place and time (real ionospheric coefficients, hand-made schedules).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  COVERAGE_FIELDS,
  CSV_COLUMNS,
  PROGRESSIVE_FACTORS,
  REGIONS,
  REGION_ORDER,
  bandOf,
  coverageCsv,
  emptyResult,
  gridSpec,
  mergeChunk,
  nodeCount,
  nodeLatLon,
  progressiveOrder,
  initialRegion,
  smallestRegionContaining,
} from '../src/propagation/coverage-grid';
import { computeCoverageChunk, coverageEstimate, type CoverageJob } from '../src/propagation/coverage';
import { BANDWIDTH_DB, QUALITY_THRESHOLDS_DB, ReceptionModel } from '../src/propagation/reception';
import { parseIonoMonth } from '../src/propagation/voacap';
import type { SpaceWeatherSnapshot } from '../src/spaceweather';
import { shownNode } from '../src/ui/coverage/render';
import { EngineHost } from '../src/worker/engine-host';
import { dataset, entry } from './fixtures/dataset';

const PUBLIC = join(__dirname, '..', 'public');
const bin = (p: string) => {
  const b = readFileSync(join(PUBLIC, p));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
function host(): EngineHost {
  return new EngineHost(
    async () => {
      throw new Error('not used');
    },
    async (p) => bin(p),
  );
}
const sw: SpaceWeatherSnapshot = {
  formatVersion: 1,
  retrievedAt: '2026-12-15T00:00:00Z',
  source: { name: 'test', url: '', license: '' },
  observed: [],
  predicted: [{ month: '2026-12', ssn: null, f107: 120 }],
  kp: [],
};

const data = dataset(
  [
    // Romania → South America in the evening, generic beam from the target area.
    entry({ id: 0, khz: 9650, startMin: 22 * 60, endMin: 23 * 60, stationId: 1, siteId: 1, target: 'SAm' }),
    // A documented curtain (HFCC-style antenna code): its BS.705-2 pattern inside VOACAP.
    entry({ id: 1, khz: 11800, startMin: 21 * 60, endMin: 22 * 60 + 30, stationId: 1, siteId: 1, target: 'SAm', azimuthDeg: 240, antennaCode: 216, powerKw: 300, technicalSource: 'hfcc' }),
    // Buenos Aires domestic.
    entry({ id: 2, khz: 6060, startMin: 0, endMin: 1440, stationId: 0, siteId: 0, target: 'ARG' }),
  ],
);
data.antennas = { 216: 'AHR(S)4/4/0.5' };

describe('coverage grids', () => {
  it('cover each region with nodes at the grid step, the world wrapping in longitude', () => {
    const w = gridSpec('world');
    expect(w).toMatchObject({ wrap: true, nLat: 89, nLon: 180 });
    expect(nodeCount(w)).toBe(16020);
    expect(nodeLatLon(w, 0)).toEqual({ lat: -88, lon: -180 });
    expect(nodeLatLon(w, nodeCount(w) - 1)).toEqual({ lat: 88, lon: 178 });
    const s = gridSpec('southAmerica');
    expect(s.wrap).toBe(false);
    expect(nodeLatLon(s, nodeCount(s) - 1)).toEqual({ lat: REGIONS.southAmerica.bounds.north, lon: REGIONS.southAmerica.bounds.east });
    for (const id of REGION_ORDER) expect(nodeCount(gridSpec(id))).toBeLessThan(17000);
  });

  it('compute coarse passes first, each node once', () => {
    const g = gridSpec('europe');
    const { order, passStart } = progressiveOrder(g);
    expect(order.length).toBe(nodeCount(g));
    expect(new Set(order).size).toBe(nodeCount(g));
    expect(passStart).toHaveLength(PROGRESSIVE_FACTORS.length);
    // The first pass is every 8th row and column.
    for (let k = 0; k < passStart[1]; k++) {
      const i = order[k];
      expect(Math.floor(i / g.nLon) % 8).toBe(0);
      expect((i % g.nLon) % 8).toBe(0);
    }
  });

  it("open on the smallest region showing the listener and the transmitter, else the listener's", () => {
    const buenosAires = { lat: -34.6, lon: -58.4 }, heidelberg = { lat: 49.4, lon: 8.7 };
    const okeechobee = { lat: 27.46, lon: -80.93 }, brasilia = { lat: -15.8, lon: -47.9 };
    const issoudun = { lat: 46.95, lon: 1.99 }, tiganesti = { lat: 44.75, lon: 26.08 };
    expect(initialRegion(buenosAires, brasilia)).toBe('southAmerica');
    expect(initialRegion(buenosAires, okeechobee)).toBe('americas');
    expect(initialRegion(heidelberg, issoudun)).toBe('europe');
    expect(initialRegion(heidelberg, tiganesti)).toBe('europe');
    // A transmitter on another continent: the listener's own region, whatever the target area.
    expect(initialRegion(heidelberg, okeechobee)).toBe('europe');
    expect(initialRegion(buenosAires, tiganesti)).toBe('southAmerica');
    // A listener outside every region: the world.
    expect(initialRegion({ lat: -45, lon: -10 }, brasilia)).toBe('world');
    expect(smallestRegionContaining({ lat: -45, lon: -10 })).toBe('world');
  });

  it('separate Asia from Oceania and the Pacific, which reaches past 180°', () => {
    expect(smallestRegionContaining({ lat: 35.7, lon: 139.7 })).toBe('asia'); // Tokyo
    expect(smallestRegionContaining({ lat: -6.2, lon: 106.8 })).toBe('asia'); // Jakarta
    expect(smallestRegionContaining({ lat: 28.6, lon: 77.2 })).toBe('asia'); // Delhi
    expect(smallestRegionContaining({ lat: -33.9, lon: 151.2 })).toBe('oceania'); // Sydney
    expect(smallestRegionContaining({ lat: -13.8, lon: -171.8 })).toBe('oceania'); // Apia
    expect(smallestRegionContaining({ lat: -17.5, lon: -149.6 })).toBe('oceania'); // Papeete
    const o = gridSpec('oceania');
    expect(o.wrap).toBe(false);
    expect(nodeLatLon(o, nodeCount(o) - 1)).toEqual({ lat: 25, lon: -130 });
    expect(nodeLatLon(o, 70)).toEqual({ lat: -50, lon: 180 - 360 });
  });

  it('show each node itself once computed, before that the nearest node of a finished coarser pass', () => {
    const g = gridSpec('southAmerica');
    const done = new Uint8Array(g.nLat * g.nLon);
    expect(shownNode(g, done, 3, 3)).toBe(-1);
    for (let row = 0; row < g.nLat; row += 8) for (let col = 0; col < g.nLon; col += 8) done[row * g.nLon + col] = 1;
    expect(shownNode(g, done, 3, 3)).toBe(0);
    expect(shownNode(g, done, 5, 3)).toBe(8 * g.nLon);
    // Past the last coarse column the cell of that column stands.
    expect(shownNode(g, done, 0, g.nLon - 1)).toBe(Math.floor((g.nLon - 1) / 8) * 8);
    done.fill(1);
    expect(shownNode(g, done, 5, 3)).toBe(5 * g.nLon + 3);
    // The world wraps: next to the last column comes the first.
    const w = gridSpec('world');
    const wd = new Uint8Array(w.nLat * w.nLon);
    for (let row = 0; row < w.nLat; row += 4) for (let col = 0; col < w.nLon; col += 4) wd[row * w.nLon + col] = 1;
    expect(shownNode(w, wd, 0, w.nLon - 1)).toBe(0);
  });

  it('colour the app\'s quality levels and leave "Improbable" uncoloured', () => {
    expect(bandOf('snr', QUALITY_THRESHOLDS_DB.excellent)).toBe(4);
    expect(bandOf('snr', QUALITY_THRESHOLDS_DB.fair)).toBe(1);
    expect(bandOf('snr', QUALITY_THRESHOLDS_DB.weak - 0.01)).toBe(-1);
    expect(bandOf('snr', -Infinity)).toBe(-1);
    expect(bandOf('reliability', 0.95)).toBe(4);
    expect(bandOf('reliability', 0.05)).toBe(-1);
    expect(bandOf('reliability', NaN)).toBe(-1);
  });
});

describe('coverage values', () => {
  it('are the point predictions at the same place and hour (forecast), for generic and documented antennas', async () => {
    const h = host();
    h.setInputs(data, sw);
    const timeMs = Date.parse('2026-12-18T22:10:00Z');
    for (const entryId of [0, 1]) {
      const s = (await h.coverageSetup({ type: 'coverageSetup', reqId: 1, entryId, timeMs })).setup!;
      expect(s.hours).toHaveLength(24);
      const hour = s.hours[22];
      expect(hour.onAir).toBe(true);
      expect(s.hours[3].onAir).toBe(false);
      const job: CoverageJob = {
        tx: s.tx,
        freqMHz: s.freqMHz,
        antenna: s.assumptions.antenna,
        power: s.assumptions.power,
        month: hour.month,
        ssn: hour.ssn,
        utcHour: hour.utcHour + 0.5,
        noise: 'residential',
      };
      for (const rx of [{ lat: -38, lon: -57.5 }, { lat: 40.4, lon: -3.7 }, { lat: 35.7, lon: 139.7 }]) {
        const f = await h.forecast({ type: 'forecast', reqId: 2, entryId, fromMs: hour.timeMs, rx, noise: 'residential' });
        const point = f.hours[0];
        const model = new ReceptionModel();
        model.addMonth(parseIonoMonth(bin(`iono/month${String(hour.month).padStart(2, '0')}.bin`)));
        const est = coverageEstimate(model, job, rx)!;
        expect(est).not.toBeNull();
        if (point.snrDb === null) expect(Number.isFinite(est.snrDb)).toBe(false);
        else expect(est.snrDb).toBe(point.snrDb);
        expect(est.quality).toBe(point.quality);
      }
    }
  });

  it('mark the hours on air of the same physical transmission (site, frequency, antenna), whatever the programme', async () => {
    const curtain = { antennaCode: 216, powerKw: 300, technicalSource: 'hfcc' as const };
    const d = dataset([
      entry({ id: 0, khz: 11800, startMin: 21 * 60, endMin: 22 * 60 + 30, stationId: 1, siteId: 1, azimuthDeg: 240, ...curtain }),
      // Another station's programme on the same transmitter, frequency and antenna: on air.
      entry({ id: 1, khz: 11800, startMin: 3 * 60, endMin: 4 * 60, stationId: 0, siteId: 1, azimuthDeg: 240, ...curtain }),
      // The same frequency and site on another azimuth, or with the generic antenna: another transmission.
      entry({ id: 2, khz: 11800, startMin: 6 * 60, endMin: 7 * 60, stationId: 1, siteId: 1, azimuthDeg: 300, ...curtain }),
      entry({ id: 3, khz: 11800, startMin: 8 * 60, endMin: 9 * 60, stationId: 1, siteId: 1, target: 'SAm' }),
      // The same antenna and frequency at another site: another transmission.
      entry({ id: 4, khz: 11800, startMin: 10 * 60, endMin: 11 * 60, stationId: 1, siteId: 0, azimuthDeg: 240, ...curtain }),
    ]);
    d.antennas = { 216: 'AHR(S)4/4/0.5' };
    const h = host();
    h.setInputs(d, sw);
    const s = (await h.coverageSetup({ type: 'coverageSetup', reqId: 1, entryId: 0, timeMs: Date.parse('2026-12-18T12:00:00Z') })).setup!;
    const on = s.hours.filter((x) => x.onAir).map((x) => x.utcHour);
    expect(on).toEqual([3, 21, 22]);
    expect(s.hours[22].onAirSpans).toEqual([[0, 0.5]]);
  });

  it('match the ranking\'s estimate, which runs all frequencies of a site together', async () => {
    const h = host();
    h.setInputs(data, sw);
    const timeMs = Date.parse('2026-12-18T22:30:00Z');
    const rx = { lat: -34.6, lon: -58.4 };
    const r = await h.rank({ type: 'rank', reqId: 1, timeMs, rx, noise: 'residential', includeOther: false });
    const s = (await h.coverageSetup({ type: 'coverageSetup', reqId: 3, entryId: 0, timeMs })).setup!;
    const hour = s.hours[22];
    const model = new ReceptionModel();
    model.addMonth(parseIonoMonth(bin('iono/month12.bin')));
    const est = coverageEstimate(model, { tx: s.tx, freqMHz: s.freqMHz, antenna: s.assumptions.antenna, power: s.assumptions.power, month: hour.month, ssn: hour.ssn, utcHour: 22.5, noise: 'residential' }, rx)!;
    const ranked = r.programmes.flatMap((p) => [p.best, ...p.alternatives]).find((t) => t.entryId === 0)!;
    expect(est.snrDb).toBeCloseTo(ranked.estimate!.snrDb, 6);
    expect(est.reliability).toBeCloseTo(ranked.estimate!.reliability, 6);
  });

  it('fill a grid chunk with every field, and the CSV with every computed node', async () => {
    const h = host();
    h.setInputs(data, sw);
    const s = (await h.coverageSetup({ type: 'coverageSetup', reqId: 1, entryId: 1, timeMs: Date.parse('2026-12-18T22:10:00Z') })).setup!;
    const g = gridSpec('southAmerica', 8);
    const job: CoverageJob = { tx: s.tx, freqMHz: s.freqMHz, antenna: s.assumptions.antenna, power: s.assumptions.power, month: 12, ssn: s.hours[22].ssn, utcHour: 22.5, noise: 'residential' };
    const r = await h.coverageGrid(job, g);
    expect(r.computed).toBe(nodeCount(g));
    const i = 3;
    for (const f of COVERAGE_FIELDS) expect(Number.isNaN(r.values[f][i])).toBe(false);
    // The extra reliabilities from VOACAP's deciles fall with the threshold.
    expect(r.values.rel46[i]).toBeGreaterThanOrEqual(r.values.rel67[i]);
    expect(r.values.rel67[i]).toBeGreaterThanOrEqual(r.values.rel73[i]);
    // A partial grid: only the computed nodes are written.
    const half = emptyResult(g);
    const model = new ReceptionModel();
    model.addMonth(parseIonoMonth(bin('iono/month12.bin')));
    const nodes = Int32Array.from([0, 5]);
    const ll = [...nodes].map((n) => nodeLatLon(g, n));
    mergeChunk(half, computeCoverageChunk(model, job, nodes, Float64Array.from(ll.map((p) => p.lat)), Float64Array.from(ll.map((p) => p.lon))));
    expect(half.values.snrDb[5]).toBe(r.values.snrDb[5]);
    const csv = coverageCsv(half, [['frequency_khz', '11800'], ['note', 'two\nlines']], BANDWIDTH_DB);
    const lines = csv.trimEnd().split('\n');
    expect(lines[0]).toBe('# frequency_khz: 11800');
    expect(lines[1]).toBe('# note: two lines');
    expect(lines[2]).toBe(CSV_COLUMNS.join(','));
    expect(lines).toHaveLength(5);
    const row = lines[3].split(',');
    expect(row).toHaveLength(CSV_COLUMNS.length);
    expect(Number(row[0])).toBe(nodeLatLon(g, 0).lat);
    expect(Number(row[3]) - Number(row[2])).toBeCloseTo(BANDWIDTH_DB, 0);
    expect(['short', 'long', '']).toContain(row[CSV_COLUMNS.indexOf('path')]);
  });
});

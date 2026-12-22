/**
 * End-to-end tests of the prediction host (schedule → propagation → ranking), using the real
 * ionospheric coefficient files and hand-made schedules.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { SpaceWeatherSnapshot } from '../src/spaceweather';
import { EngineHost } from '../src/worker/engine-host';
import { dataset, entry } from './fixtures/dataset';

const PUBLIC = join(__dirname, '..', 'public');
function host(): EngineHost {
  return new EngineHost(
    async () => {
      throw new Error('not used');
    },
    async (p) => {
      const b = readFileSync(join(PUBLIC, p));
      return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
    },
  );
}
const MDP = { lat: -38.0055, lon: -57.5426 };
const sw: SpaceWeatherSnapshot = {
  formatVersion: 1,
  retrievedAt: '2026-12-15T00:00:00Z',
  source: { name: 'test', url: '', license: '' },
  observed: [],
  predicted: [{ month: '2026-12', ssn: null, f107: 120 }],
  kp: [],
};

const data = dataset([
  // Romania → South America, evening in Argentina: a classic, normally good path at 9–12 MHz.
  entry({ id: 0, khz: 9650, startMin: 22 * 60, endMin: 23 * 60, stationId: 1, siteId: 1, target: 'SAm' }),
  // Buenos Aires domestic, 400 km away on 6 MHz.
  entry({ id: 1, khz: 6060, startMin: 0, endMin: 1440, stationId: 0, siteId: 0, target: 'ARG' }),
  // Same programme, frequency far above any MUF: must rank below its alternative.
  entry({ id: 2, khz: 29500, startMin: 0, endMin: 1440, stationId: 0, siteId: 0, target: 'ARG' }),
  // Unknown transmitter site.
  entry({ id: 3, khz: 7300, startMin: 0, endMin: 1440, stationId: 1, siteId: -1, languages: ['E'] }),
]);

describe('prediction host', () => {
  it('ranks the current transmissions with finite estimates', async () => {
    const h = host();
    h.setInputs(data, sw);
    const r = await h.rank({ type: 'rank', reqId: 1, timeMs: Date.parse('2026-12-18T22:30:00Z'), rx: MDP, noise: 'residential', includeOther: false });
    expect(r.solar).toMatchObject({ basis: 'predicted-f107', f107: 120 });
    // The page builds the storm notice from these, using its own clock.
    expect(r.kpSeries).toEqual({ retrievedAt: sw.retrievedAt, kp: sw.kp });
    const ids = r.programmes.map((p) => p.best.entryId);
    expect(ids).toContain(0);
    expect(ids).toContain(1);
    for (const p of r.programmes) {
      if (p.best.entryId === 3) continue;
      expect(Number.isFinite(p.best.estimate!.snrDb)).toBe(true);
      expect(p.best.estimate!.reliability).toBeGreaterThanOrEqual(0);
      expect(p.best.estimate!.reliability).toBeLessThanOrEqual(1);
    }
    // Sorted by predicted SNR.
    const snrs = r.programmes.map((p) => p.best.estimate?.snrDb ?? -Infinity);
    expect([...snrs].sort((a, b) => b - a)).toEqual(snrs);
  });

  it('groups frequencies and prefers the one that propagates', async () => {
    const h = host();
    h.setInputs(data, sw);
    const r = await h.rank({ type: 'rank', reqId: 1, timeMs: Date.parse('2026-12-18T22:30:00Z'), rx: MDP, noise: 'residential', includeOther: false });
    const p = r.programmes.find((x) => x.stationId === 0)!;
    expect(p.best.khz).toBe(6060);
    expect(p.alternatives.map((a) => a.khz)).toEqual([29500]);
  });

  it('estimates alternative frequencies without changing the estimates of the broadcasts', async () => {
    const h = host();
    const withAlt = dataset([
      ...data.entries,
      entry({ id: 4, khz: 11940, startMin: 22 * 60, endMin: 23 * 60, stationId: 1, siteId: 1, target: 'SAm', days: 'alt' }),
    ]);
    const req = { type: 'rank' as const, reqId: 1, timeMs: Date.parse('2026-12-18T22:30:00Z'), rx: MDP, noise: 'residential' as const, includeOther: false };
    h.setInputs(data, sw);
    const before = await h.rank(req);
    h.setInputs(withAlt, sw);
    const after = await h.rank(req);
    const p = after.programmes.find((x) => x.stationId === 1)!;
    expect(p.best.entryId).toBe(0);
    expect(p.standby.map((s) => s.entryId)).toEqual([4]);
    expect(Number.isFinite(p.standby[0].estimate!.snrDb)).toBe(true);
    expect(after.assumptions[4]).toBeDefined();
    const best = (r: typeof before) => r.programmes.map((x) => [x.best.entryId, x.best.estimate?.snrDb]);
    expect(best(after)).toEqual(best(before));
  });

  it('hides transmissions with unknown sites by default and never invents an estimate for them', async () => {
    const h = host();
    h.setInputs(data, sw);
    const req = { type: 'rank' as const, reqId: 1, timeMs: Date.parse('2026-12-18T12:00:00Z'), rx: MDP, noise: 'residential' as const, includeOther: false };
    const hidden = await h.rank(req);
    expect(hidden.programmes.some((p) => p.best.entryId === 3)).toBe(false);

    const r = await h.rank({ ...req, includeUncertain: true });
    const unknown = r.programmes.find((p) => p.best.entryId === 3)!;
    expect(unknown.best.locationKnown).toBe(false);
    expect(unknown.best.estimate).toBeNull();
    expect(r.assumptions[3]).toBeUndefined();
    expect(r.programmes.at(-1)!.best.entryId).toBe(3);
  });

  it('does not propagate from a site whose location is only known as a vast country', async () => {
    const h = host();
    const vast = dataset([entry({ id: 0, khz: 9650, startMin: 0, endMin: 1440, siteId: 0 })], {
      sites: [{ id: 0, country: 'B', code: '*', name: 'Brazil', lat: -15, lon: -48, precision: 'country', radiusKm: 2100 }],
    });
    h.setInputs(vast, sw);
    const r = await h.rank({ type: 'rank', reqId: 1, timeMs: Date.parse('2026-12-18T22:30:00Z'), rx: MDP, noise: 'residential', includeOther: false, includeUncertain: true });
    expect(r.programmes[0].best.estimate).toBeNull();
    expect(r.assumptions[0]).toBeUndefined();
  });

  it('works for arbitrary coordinates: poles, antimeridian, open sea, antipodes', async () => {
    const h = host();
    h.setInputs(data, sw);
    const places = [
      { lat: 89.9, lon: 0 },
      { lat: -89.9, lon: 120 },
      { lat: -17.7, lon: 179.99 },
      { lat: -17.7, lon: -179.99 },
      { lat: -50, lon: -30 },
      { lat: 34.62, lon: 121.64 }, // antipode of Buenos Aires
    ];
    for (const rx of places) {
      const r = await h.rank({ type: 'rank', reqId: 1, timeMs: Date.parse('2026-12-18T22:30:00Z'), rx, noise: 'quiet', includeOther: false });
      for (const p of r.programmes) {
        const e = p.best.estimate;
        if (!e) continue;
        expect(Number.isNaN(e.snrDb)).toBe(false);
        expect(e.distanceKm).toBeGreaterThanOrEqual(0);
        expect(e.distanceKm).toBeLessThanOrEqual(40100);
      }
    }
  });

  it('is more pessimistic in noisier environments', async () => {
    const h = host();
    h.setInputs(data, sw);
    const snr = async (noise: 'quiet' | 'city') =>
      (await h.rank({ type: 'rank', reqId: 1, timeMs: Date.parse('2026-12-18T22:30:00Z'), rx: MDP, noise, includeOther: false })).programmes.find(
        (p) => p.best.entryId === 1,
      )!.best.estimate!.snrDb;
    expect(await snr('quiet')).toBeGreaterThan(await snr('city'));
  });

  it('forecasts 24 hours with on-air flags', async () => {
    const h = host();
    h.setInputs(data, sw);
    const f = await h.forecast({ type: 'forecast', reqId: 2, entryId: 0, fromMs: Date.parse('2026-12-18T12:00:00Z'), rx: MDP, noise: 'residential' });
    expect(f.hours).toHaveLength(24);
    expect(f.hours.filter((x) => x.onAir).map((x) => new Date(x.timeMs).getUTCHours())).toEqual([22]);
    const none = await h.forecast({ type: 'forecast', reqId: 3, entryId: 3, fromMs: Date.parse('2026-12-18T12:00:00Z'), rx: MDP, noise: 'residential' });
    expect(none.hours.every((x) => x.snrDb === null)).toBe(true);
  });

  it('counts the following slots on the frequency as on air, in any language', async () => {
    // One programme split into two EiBi slots from different sites, then another language from
    // each site; another station on the same frequency does not count.
    const split = dataset([
      entry({ id: 0, khz: 9650, startMin: 21 * 60, endMin: 22 * 60, stationId: 1, siteId: 1 }),
      entry({ id: 1, khz: 9650, startMin: 22 * 60, endMin: 23 * 60, stationId: 1, siteId: 0 }),
      entry({ id: 2, khz: 9650, startMin: 23 * 60, endMin: 24 * 60, stationId: 1, siteId: 1, languages: ['E'] }),
      entry({ id: 3, khz: 9650, startMin: 0, endMin: 60, stationId: 1, siteId: 0, languages: ['E'] }),
      entry({ id: 4, khz: 9650, startMin: 60, endMin: 120, stationId: 0, siteId: 0 }),
    ]);
    const h = host();
    h.setInputs(split, sw);
    const req = { type: 'forecast' as const, fromMs: Date.parse('2026-12-18T12:00:00Z'), rx: MDP, noise: 'residential' as const };
    const f = await h.forecast({ ...req, reqId: 1, entryId: 0 });
    expect(f.hours.filter((x) => x.onAir).map((x) => new Date(x.timeMs).getUTCHours())).toEqual([21, 22, 23, 0]);
    // The 22 UTC hour is predicted from the second slot's transmitter (Buenos Aires, not Romania),
    // and the 00 UTC hour, in English, from the transmitter of that slot (Buenos Aires again).
    const second = await h.forecast({ ...req, reqId: 2, entryId: 1 });
    expect(f.hours[10].snrDb).toBe(second.hours[10].snrDb);
    expect(f.hours[10].snrDb).not.toBe(f.hours[9].snrDb);
    const english = await h.forecast({ ...req, reqId: 3, entryId: 3 });
    expect(f.hours[12].snrDb).toBe(english.hours[12].snrDb);
    expect(f.hours[12].snrDb).not.toBe(f.hours[11].snrDb);
  });

  it('gives the part of each hour on air, whatever the language', async () => {
    // Like VOA Radio Ashna on 12140 kHz: Dari and Pashto take turns, 30 minutes each, then a
    // lone half-hour slot.
    const alternating = dataset([
      entry({ id: 0, khz: 12140, startMin: 15 * 60, endMin: 15 * 60 + 30, stationId: 1, siteId: 1, languages: ['DR'] }),
      entry({ id: 1, khz: 12140, startMin: 15 * 60 + 30, endMin: 16 * 60, stationId: 1, siteId: 1, languages: ['PS'] }),
      entry({ id: 2, khz: 12140, startMin: 16 * 60, endMin: 16 * 60 + 30, stationId: 1, siteId: 1, languages: ['DR'] }),
      entry({ id: 3, khz: 12140, startMin: 16 * 60 + 30, endMin: 17 * 60 + 30, stationId: 1, siteId: 1, languages: ['PS'] }),
      entry({ id: 4, khz: 12140, startMin: 19 * 60, endMin: 19 * 60 + 30, stationId: 1, siteId: 1, languages: ['DR'] }),
    ]);
    const h = host();
    h.setInputs(alternating, sw);
    const req = { type: 'forecast' as const, fromMs: Date.parse('2026-12-18T15:10:00Z'), rx: MDP, noise: 'residential' as const };
    const spans = (f: { hours: { timeMs: number; onAirSpans: [number, number][] }[] }) =>
      f.hours.filter((x) => x.onAirSpans.length).map((x) => [new Date(x.timeMs).getUTCHours(), x.onAirSpans]);
    const expected = [
      [15, [[0, 1]]],
      [16, [[0, 1]]],
      [17, [[0, 0.5]]],
      [19, [[0, 0.5]]],
    ];
    expect(spans(await h.forecast({ ...req, reqId: 1, entryId: 0 }))).toEqual(expected);
    expect(spans(await h.forecast({ ...req, reqId: 2, entryId: 1 }))).toEqual(expected);
  });

  it('joins back-to-back slots of one programme into a whole hour on air', async () => {
    const split = dataset([
      entry({ id: 0, khz: 9650, startMin: 21 * 60, endMin: 21 * 60 + 30, stationId: 1, siteId: 1 }),
      entry({ id: 1, khz: 9650, startMin: 21 * 60 + 30, endMin: 22 * 60, stationId: 1, siteId: 0 }),
    ]);
    const h = host();
    h.setInputs(split, sw);
    const f = await h.forecast({ type: 'forecast', reqId: 1, entryId: 0, fromMs: Date.parse('2026-12-18T12:00:00Z'), rx: MDP, noise: 'residential' });
    expect(f.hours[9].onAirSpans).toEqual([[0, 1]]);
    expect(f.hours.filter((x) => x.onAir)).toHaveLength(1);
  });

  it("runs a documented antenna's pattern inside VOACAP without affecting other transmissions from the site", async () => {
    // Romania → South America on 9650 kHz: one transmission with HFCC parameters, one without, from
    // the same site on the same frequency; and a second frequency of the documented broadcaster
    // without a power of its own.
    const hfcc = { powerKw: 300, azimuthDeg: 240, antennaCode: 216, technicalSource: 'hfcc' };
    const base = { khz: 9650, startMin: 22 * 60, endMin: 23 * 60, siteId: 1 };
    const both = {
      ...dataset([
        entry({ id: 0, ...base, stationId: 1, ...hfcc }),
        entry({ id: 1, ...base, stationId: 0 }),
        entry({ id: 2, ...base, khz: 11750, stationId: 1 }),
      ]),
      antennas: { '216': 'AHR(S)4/4/0.5' },
    };
    const alone = dataset([entry({ id: 0, ...base, stationId: 0 })]);
    const req = { type: 'rank' as const, reqId: 1, timeMs: Date.parse('2026-12-18T22:30:00Z'), rx: MDP, noise: 'residential' as const, includeOther: false };
    const h = host();
    h.setInputs(both, sw);
    const r = await h.rank(req);
    const est = (id: number, res = r) =>
      res.programmes.flatMap((p) => [p.best, ...p.alternatives]).find((t) => t.entryId === id)!.estimate!;
    expect(r.assumptions[0].antenna.pattern).toMatchObject({ designation: 'AHR(S)4/4/0.5', azimuthDeg: 240, freqMHz: 9.65 });
    expect(r.assumptions[1].antenna.pattern).toBeUndefined();
    // The undocumented transmission gets exactly what it gets alone.
    const h2 = host();
    h2.setInputs(alone, sw);
    expect(est(1).snrDb).toBe(est(0, await h2.rank(req)).snrDb);
    expect(est(0).txGainDbi).not.toBe(est(1).txGainDbi);
    // Rank and forecast use the same antenna.
    const f = await h.forecast({ type: 'forecast', reqId: 2, entryId: 0, fromMs: Date.parse('2026-12-18T12:00:00Z'), rx: MDP, noise: 'residential' });
    expect(f.hours[10].snrDb).toBeCloseTo(est(0).snrDb, 6);
    // The broadcaster's documented power at the site is borrowed, and marked as an assumption.
    expect(r.assumptions[2].power).toMatchObject({ kw: 300, assumed: true, source: 'same-broadcaster-site', documentedKw: [300] });
  });

  it('runs without space-weather data, using the labelled assumption', async () => {
    const h = host();
    h.setInputs(data, null);
    const r = await h.rank({ type: 'rank', reqId: 1, timeMs: Date.parse('2026-12-18T22:30:00Z'), rx: MDP, noise: 'residential', includeOther: false });
    expect(r.solar.basis).toBe('assumed');
    expect(r.programmes.length).toBeGreaterThan(0);
  });
});

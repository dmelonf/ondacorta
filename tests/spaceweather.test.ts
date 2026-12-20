import { describe, expect, it } from 'vitest';
import { buildSnapshot, metaAfterSpaceWeather, parseKp } from '../scripts/lib/space-weather-update';
import {
  ASSUMED_R12,
  f107FromR12,
  geomagneticScale,
  kpAt,
  r12FromF107,
  solarIndexFor,
  stormNotice,
  type SpaceWeatherSnapshot,
} from '../src/spaceweather';

const snap = (over: Partial<SpaceWeatherSnapshot> = {}): SpaceWeatherSnapshot => ({
  formatVersion: 1,
  retrievedAt: '2026-12-15T00:00:00Z',
  source: { name: 'test', url: '', license: '' },
  observed: [
    { month: '2026-10', ssn: 100, f107: 120 },
    { month: '2026-11', ssn: 90, f107: 110 },
  ],
  predicted: [
    { month: '2026-12', ssn: 80, f107: 121 },
    { month: '2027-01', ssn: 78, f107: 119 },
  ],
  daily: { time: '2026-12-14T20:00:00', flux: 105, mean90: 109 },
  kp: [
    { time: '2026-12-14T18:00:00', kp: 2.33 },
    { time: '2026-12-14T21:00:00', kp: 4 },
  ],
  ...over,
});

describe('solar index', () => {
  it('inverts the ITU-R P.371 flux relation', () => {
    for (const r of [0, 25, 72, 150, 200]) expect(r12FromF107(f107FromR12(r))).toBeCloseTo(r, 6);
    expect(r12FromF107(50)).toBe(0); // below the quiet-Sun flux
    expect(r12FromF107(1000)).toBe(250); // clamped to the model range
  });

  it('prefers the measured 90-day mean near the measurement', () => {
    const s = solarIndexFor(new Date('2026-12-18T00:00:00Z'), snap());
    expect(s.basis).toBe('observed-f107-90d');
    expect(s.f107).toBe(109);
    expect(s.r12).toBeCloseTo(r12FromF107(109), 1);
  });

  it('uses the predicted month far from the measurement, then the nearest prediction', () => {
    const later = solarIndexFor(new Date('2027-01-31T00:00:00Z'), snap());
    expect(later.basis).toBe('predicted-f107');
    expect(later.f107).toBe(119);
    const beyond = solarIndexFor(new Date('2027-05-15T00:00:00Z'), snap({ daily: undefined }));
    expect(beyond.basis).toBe('predicted-f107');
    expect(beyond.month).toBe('2027-01');
    expect(beyond.stale).toBe(true);
  });

  it('falls back to observations, then to a labelled assumption', () => {
    const obs = solarIndexFor(new Date('2026-12-18T00:00:00Z'), snap({ daily: undefined, predicted: [] }));
    expect(obs.basis).toBe('observed-f107');
    expect(obs.f107).toBe(115);
    const none = solarIndexFor(new Date('2026-12-18T00:00:00Z'), null);
    expect(none).toMatchObject({ basis: 'assumed', r12: ASSUMED_R12, f107: null });
    const empty = solarIndexFor(new Date(), snap({ daily: undefined, predicted: [], observed: [] }));
    expect(empty.basis).toBe('assumed');
  });

  it('reports the latest Kp only when recent', () => {
    expect(kpAt(new Date('2026-12-14T22:00:00Z'), snap())).toEqual({ kp: 4, kind: 'observed' });
    expect(kpAt(new Date('2026-12-14T19:00:00Z'), snap())).toEqual({ kp: 2.33, kind: 'observed' });
    // Old snapshots (no forecast): the last value still counts for up to 6 hours.
    expect(kpAt(new Date('2026-12-15T02:00:00Z'), snap())).toEqual({ kp: 4, kind: 'observed' });
    expect(kpAt(new Date('2026-12-15T06:00:00Z'), snap())).toBeNull();
  });

  it('uses the Kp of the interval containing the time, including NOAA forecasts', () => {
    const s = snap({
      kp: [
        { time: '2026-12-14T21:00:00', kp: 2, kind: 'observed' },
        { time: '2026-12-15T00:00:00', kp: 3.67, kind: 'estimated' },
        { time: '2026-12-15T03:00:00', kp: 5.33, kind: 'predicted' },
        { time: '2026-12-15T06:00:00', kp: 4, kind: 'predicted' },
      ],
    });
    expect(kpAt(new Date('2026-12-15T01:30:00Z'), s)).toEqual({ kp: 3.67, kind: 'estimated' });
    expect(kpAt(new Date('2026-12-15T03:00:00Z'), s)).toEqual({ kp: 5.33, kind: 'predicted' });
    expect(kpAt(new Date('2026-12-15T08:59:00Z'), s)).toEqual({ kp: 4, kind: 'predicted' });
    // After the last forecast interval, a forecast stays valid for up to 6 hours, then nothing.
    expect(kpAt(new Date('2026-12-15T11:00:00Z'), s)).toEqual({ kp: 4, kind: 'predicted' });
    expect(kpAt(new Date('2026-12-15T12:00:00Z'), s)).toBeNull();
    expect(kpAt(new Date('2026-12-14T20:00:00Z'), s)).toBeNull();
  });

  it('announces storms at the chosen time and up to 24 hours ahead', () => {
    // NOAA SWPC forecast of 20 December 2026, downloaded at 10:57 UTC.
    const s = snap({
      retrievedAt: '2026-12-20T10:57:00Z',
      kp: [
        { time: '2026-12-20T09:00:00', kp: 0.33, kind: 'observed' },
        { time: '2026-12-20T12:00:00', kp: 3.67, kind: 'estimated' },
        { time: '2026-12-20T15:00:00', kp: 4.33, kind: 'estimated' },
        { time: '2026-12-20T18:00:00', kp: 4.67, kind: 'estimated' },
        { time: '2026-12-20T21:00:00', kp: 5, kind: 'estimated' },
        { time: '2026-12-21T00:00:00', kp: 4.67, kind: 'predicted' },
        { time: '2026-12-21T03:00:00', kp: 4.67, kind: 'predicted' },
        { time: '2026-12-21T06:00:00', kp: 3.67, kind: 'predicted' },
        { time: '2026-12-23T00:00:00', kp: 6, kind: 'predicted' },
      ],
    });
    const at = (iso: string) => stormNotice(new Date(iso), s, 4.5, 24 * 3600_000);
    // Kp 5− (4.67) counts, as for NOAA's G1; the run ends where Kp drops below it.
    expect(at('2026-12-20T12:48:00Z')).toEqual({
      kind: 'ahead',
      startMs: Date.parse('2026-12-20T18:00:00Z'),
      endMs: Date.parse('2026-12-21T06:00:00Z'),
      maxKp: 5,
    });
    expect(at('2026-12-20T19:00:00Z')).toEqual({
      kind: 'now',
      kp: { kp: 4.67, kind: 'predicted' },
      endMs: Date.parse('2026-12-21T06:00:00Z'),
      maxKp: 5,
    });
    // From the chosen time on: the 5.0 interval is over by 01:00 UTC.
    expect(at('2026-12-21T01:00:00Z')).toMatchObject({ kind: 'now', endMs: Date.parse('2026-12-21T06:00:00Z'), maxKp: 4.67 });
    // An older value still counts for up to 6 hours, but then no end is known.
    expect(stormNotice(new Date('2026-12-15T02:00:00Z'), snap({ kp: [{ time: '2026-12-14T21:00:00', kp: 5 }] }), 4.5, 24 * 3600_000)).toEqual({
      kind: 'now',
      kp: { kp: 5, kind: 'observed' },
      endMs: null,
      maxKp: 5,
    });
    // Kp 4+ (4.33) is not a storm; the next one more than 24 hours ahead is not announced.
    expect(at('2026-12-21T07:00:00Z')).toBeNull();
    expect(at('2026-12-19T17:00:00Z')).toBeNull();
    // A run that reaches the end of the forecast has no end time.
    expect(at('2026-12-22T06:00:00Z')).toMatchObject({ kind: 'ahead', endMs: null, maxKp: 6 });
    expect(stormNotice(new Date(), null, 4.5, 24 * 3600_000)).toBeNull();
  });

  it("follows NOAA's G scale in Kp thirds", () => {
    // 4+ is not a storm; G1 is 5− to 5+, G2 6− to 6+, G3 7− to 7+, G4 8− to 9−, G5 9.
    const kps = [4.33, 4.67, 5, 5.33, 5.67, 6.33, 6.67, 7.33, 7.67, 8.67, 9];
    expect(kps.map(geomagneticScale)).toEqual([0, 1, 1, 1, 2, 2, 3, 3, 4, 4, 5]);
  });

  it('reports NOAA estimates for intervals after the download as forecasts', () => {
    // NOAA marks the rest of the current day "estimated" although those hours are still ahead.
    const s = snap({
      retrievedAt: '2026-12-20T10:57:00Z',
      kp: [
        { time: '2026-12-20T09:00:00', kp: 2, kind: 'estimated' },
        { time: '2026-12-20T21:00:00', kp: 5, kind: 'estimated' },
      ],
    });
    expect(kpAt(new Date('2026-12-20T10:00:00Z'), s)).toEqual({ kp: 2, kind: 'estimated' });
    expect(kpAt(new Date('2026-12-20T22:00:00Z'), s)).toEqual({ kp: 5, kind: 'predicted' });
  });
});

describe('space-weather update', () => {
  const observed = Array.from({ length: 30 }, (_, i) => ({ 'time-tag': `2024-${i}`, ssn: 100 + i, 'f10.7': 150 }));
  const predicted = [{ 'time-tag': '2026-12', predicted_ssn: 80, 'predicted_f10.7': 121 }];

  it('builds a snapshot and never invents missing values', () => {
    const s = buildSnapshot(
      {
        observed: [...observed.slice(0, 29), { 'time-tag': '2026-11', ssn: -1, 'f10.7': null }],
        predicted,
        flux: [{ time_tag: '2026-12-14T20:00:00', flux: 105, ninety_day_mean: 109 }],
        kp: [{ time_tag: '2026-12-14T21:00:00', Kp: 4 }],
      },
      '2026-12-15T00:00:00Z',
    );
    expect(s.observed).toHaveLength(24);
    expect(s.observed.at(-1)).toEqual({ month: '2026-11', ssn: null, f107: null });
    expect(s.daily).toEqual({ time: '2026-12-14T20:00:00', flux: 105, mean90: 109 });
    expect(s.kp).toEqual([{ time: '2026-12-14T21:00:00', kp: 4 }]);
  });

  it('rejects implausible solar-cycle documents', () => {
    expect(() => buildSnapshot({ observed: [], predicted, flux: [], kp: [] }, '')).toThrow();
    expect(() => buildSnapshot({ observed: { error: 'x' }, predicted, flux: [], kp: [] }, '')).toThrow();
  });

  it('reads both Kp formats and skips empty values', () => {
    expect(
      parseKp([
        ['time_tag', 'Kp', 'a_running', 'station_count'],
        ['2026-12-14 21:00:00.000', '4.00', '27', '8'],
        ['2026-12-15 00:00:00.000', null, '27', '8'],
      ]),
    ).toEqual([{ time: '2026-12-14T21:00:00.000', kp: 4 }]);
    expect(parseKp('nonsense')).toEqual([]);
  });

  it("keeps NOAA's measured, estimated and forecast labels", () => {
    const rows = parseKp([
      { time_tag: '2026-12-14T21:00:00', kp: 2.33, observed: 'observed', noaa_scale: null },
      { time_tag: '2026-12-15T00:00:00', kp: 3, observed: 'estimated', noaa_scale: null },
      { time_tag: '2026-12-15T03:00:00', kp: 5.33, observed: 'predicted', noaa_scale: 'G1' },
      { time_tag: '2026-12-15T06:00:00', kp: 4, observed: 'something else', noaa_scale: null },
    ]);
    expect(rows).toEqual([
      { time: '2026-12-14T21:00:00', kp: 2.33, kind: 'observed' },
      { time: '2026-12-15T00:00:00', kp: 3, kind: 'estimated' },
      { time: '2026-12-15T03:00:00', kp: 5.33, kind: 'predicted' },
      { time: '2026-12-15T06:00:00', kp: 4 },
    ]);
    expect(
      parseKp([
        ['time_tag', 'kp', 'observed', 'noaa_scale'],
        ['2026-12-15 03:00:00', '5.33', 'predicted', 'G1'],
      ]),
    ).toEqual([{ time: '2026-12-15T03:00:00', kp: 5.33, kind: 'predicted' }]);
  });

  it('keeps two days of measured Kp and the whole forecast', () => {
    const kp = Array.from({ length: 30 }, (_, i) => ({
      time_tag: new Date(Date.parse('2026-12-12T00:00:00Z') + i * 3 * 3600_000).toISOString().slice(0, 19),
      kp: 1,
      observed: i < 20 ? 'observed' : 'predicted',
    }));
    const s = buildSnapshot({ observed: Array.from({ length: 12 }, (_, i) => ({ 'time-tag': `2026-${i + 1}`, 'f10.7': 110 })), predicted: [{ 'time-tag': '2026-12', 'predicted_f10.7': 110 }], flux: [], kp }, '2026-12-14T12:00:00Z');
    expect(s.kp[0].time).toBe('2026-12-12T12:00:00');
    expect(s.kp.at(-1)).toEqual({ time: '2026-12-15T15:00:00', kp: 1, kind: 'predicted' });
  });

  it('records failures without losing the last successful update', () => {
    const ok = metaAfterSpaceWeather({ formatVersion: 1 }, '2026-12-01T00:00:00Z');
    const failed = metaAfterSpaceWeather(ok, '2026-12-02T00:00:00Z', 'HTTP 503');
    expect(failed.spaceWeather).toEqual({
      status: 'failed',
      updatedAt: '2026-12-01T00:00:00Z',
      lastAttempt: '2026-12-02T00:00:00Z',
      lastError: 'HTTP 503',
    });
  });
});

import { describe, expect, it } from 'vitest';
import type { ReceptionEstimate } from '../src/propagation/reception';
import { listingFlags } from '../src/ranking/certainty';
import { activeTransmissions, groupProgrammes, rankScore, toRanked } from '../src/ranking/rank';
import { dataset, entry } from './fixtures/dataset';

const at = (iso: string) => new Date(iso);
const est = (snrDb: number): ReceptionEstimate => ({ snrDb }) as ReceptionEstimate;

describe('active transmissions', () => {
  it('selects entries on air, including ones that crossed midnight', () => {
    const d = dataset([
      entry({ id: 0, khz: 6000, startMin: 23 * 60, endMin: 60 }), // 2300-0100
      entry({ id: 1, khz: 9650, startMin: 600, endMin: 660 }), // 1000-1100
    ]);
    const ids = (iso: string) => activeTransmissions(d, { time: at(iso), includeOther: false }).map((a) => a.entry.id);
    expect(ids('2026-12-18T23:30:00Z')).toEqual([0]);
    expect(ids('2026-12-19T00:30:00Z')).toEqual([0]); // started yesterday
    expect(ids('2026-12-19T01:00:00Z')).toEqual([]); // end is exclusive
    expect(ids('2026-12-19T10:15:00Z')).toEqual([1]);
  });

  it('hides non-broadcast signals and the medium/long-wave range unless asked', () => {
    const d = dataset([
      entry({ id: 0, khz: 8000, startMin: 0, endMin: 1440, category: 'utility', mode: 'USB' }),
      entry({ id: 1, khz: 9000, startMin: 0, endMin: 1440, category: 'digital', mode: 'DRM' }),
      entry({ id: 2, khz: 1710, startMin: 0, endMin: 1440 }),
      entry({ id: 3, khz: 9500, startMin: 0, endMin: 1440 }),
    ]);
    const t = at('2026-12-18T12:00:00Z');
    expect(activeTransmissions(d, { time: t, includeOther: false }).map((a) => a.entry.id)).toEqual([3]);
    expect(activeTransmissions(d, { time: t, includeOther: true }).map((a) => a.entry.id)).toEqual([0, 1, 3]);
  });

  it('skips entries whose days cannot be resolved instead of guessing', () => {
    const d = dataset([
      entry({ id: 0, khz: 7000, startMin: 0, endMin: 1440, days: 'alt' }),
      entry({ id: 1, khz: 7100, startMin: 0, endMin: 1440, days: '???' }),
      entry({ id: 2, khz: 7200, startMin: 0, endMin: 1440, days: 'irr' }),
    ]);
    const a = activeTransmissions(d, { time: at('2026-12-18T12:00:00Z'), includeOther: false, includeUncertain: true });
    expect(a.map((x) => x.entry.id)).toEqual([2]);
    expect(toRanked(a[0], null).onAir).toBe('irregular');
  });

  it('respects weekdays on the UTC start day', () => {
    // 2026-12-18 is a Friday.
    const d = dataset([entry({ id: 0, khz: 6000, startMin: 23 * 60, endMin: 60, days: 'Fr' })]);
    const on = (iso: string) => activeTransmissions(d, { time: at(iso), includeOther: false }).length;
    expect(on('2026-12-18T23:30:00Z')).toBe(1);
    expect(on('2026-12-19T00:30:00Z')).toBe(1); // Friday's broadcast continues into Saturday
    expect(on('2026-12-19T23:30:00Z')).toBe(0); // Saturday
  });

  it('reports the end of a continuous run across back-to-back entries', () => {
    const d = dataset([
      entry({ id: 0, khz: 9650, startMin: 600, endMin: 660 }),
      entry({ id: 1, khz: 9650, startMin: 660, endMin: 720 }),
      entry({ id: 2, khz: 9650, startMin: 720, endMin: 780, languages: ['E'] }), // other programme
      entry({ id: 3, khz: 11000, startMin: 0, endMin: 1440 }),
    ]);
    const a = activeTransmissions(d, { time: at('2026-12-18T10:30:00Z'), includeOther: false });
    const first = a.find((x) => x.entry.id === 0)!;
    expect(new Date(first.endUtc!).toISOString()).toBe('2026-12-18T12:00:00.000Z');
    expect(a.find((x) => x.entry.id === 3)!.endUtc).toBeNull(); // 24 h
  });

  it('respects validity dates', () => {
    const d = dataset([entry({ id: 0, khz: 6000, startMin: 0, endMin: 1440, validFrom: '2026-12-20', validTo: '2026-12-24' })]);
    const on = (iso: string) => activeTransmissions(d, { time: at(iso), includeOther: false }).length;
    expect(on('2026-12-19T12:00:00Z')).toBe(0);
    expect(on('2026-12-22T12:00:00Z')).toBe(1);
    expect(on('2026-12-25T12:00:00Z')).toBe(0);
  });
});

describe('uncertain listings (on-air status and transmitter location)', () => {
  const t = at('2026-12-18T21:00:00Z');
  const sites = [
    { id: 0, country: 'ARG', code: 'b', name: 'Buenos Aires', lat: -34.62, lon: -58.36, precision: 'site' as const },
    { id: 1, country: 'UKR', code: '?', name: 'Ukraine', lat: 48.4, lon: 31, precision: 'unknown' as const },
    { id: 2, country: 'TWN', code: '*', name: 'Taiwan', lat: 24, lon: 121, precision: 'country' as const, radiusKm: 180 },
    { id: 3, country: 'B', code: '*', name: 'Brazil', lat: -15, lon: -48, precision: 'country' as const, radiusKm: 2100 },
  ];
  const d = dataset(
    [
      entry({ id: 0, khz: 6000, startMin: 0, endMin: 1440 }), // regular, exact site
      entry({ id: 1, khz: 6931, startMin: 0, endMin: 1440, days: 'irr' }), // irregular
      entry({ id: 2, khz: 5835, startMin: 0, endMin: 1440, siteId: 1 }), // site unknown ("xx")
      entry({ id: 3, khz: 7000, startMin: 0, endMin: 1440, lastHeard: '2022-05' }), // not confirmed for years
      entry({ id: 4, khz: 7100, startMin: 0, endMin: 1440, lastHeard: '2025-11' }), // confirmed 13 months ago
      entry({ id: 5, khz: 7200, startMin: 0, endMin: 1440, siteId: 2 }), // compact country: usable
      entry({ id: 6, khz: 7300, startMin: 0, endMin: 1440, siteId: 3 }), // vast country: not usable
    ],
    { sites },
  );

  it('lists only regular, recently confirmed transmissions with a usable location by default', () => {
    const ids = activeTransmissions(d, { time: t, includeOther: false }).map((a) => a.entry.id);
    expect(ids).toEqual([0, 4, 5]);
  });

  it('lists the others on request, labelled', () => {
    const a = activeTransmissions(d, { time: t, includeOther: false, includeUncertain: true });
    const by = new Map(a.map((x) => [x.entry.id, x]));
    expect(a.map((x) => x.entry.id)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(by.get(1)!.onAir).toBe('irregular');
    expect(by.get(2)!.locationKnown).toBe(false);
    expect(by.get(3)!.onAir).toBe('unconfirmed');
    expect(by.get(4)!.onAir).toBe('scheduled');
    expect(by.get(5)!.locationKnown).toBe(true);
    expect(by.get(6)!.locationKnown).toBe(false);
  });
});

describe('contradictions inside the schedule', () => {
  const t = at('2026-12-18T21:30:00Z'); // Friday
  const stations = [
    { id: 0, name: 'Radio Uno', country: 'ARG' },
    { id: 1, name: 'Radio Dos', country: 'ROU' },
    { id: 2, name: 'Radio Tres', country: 'D' },
  ];
  const d = dataset(
    [
      // Two stations on one transmitter and frequency, overlapping for hours: one listing is wrong.
      entry({ id: 0, khz: 5900, startMin: 19 * 60, endMin: 4 * 60, stationId: 0 }),
      entry({ id: 1, khz: 5900, startMin: 20 * 60 + 5, endMin: 5 * 60, stationId: 1 }),
      // A half-hour programme inside the first one's slot: time-brokered, not a contradiction.
      entry({ id: 2, khz: 5900, startMin: 19 * 60, endMin: 19 * 60 + 30, stationId: 2 }),
      // Same carrier and hours but different weekdays: no contradiction.
      entry({ id: 3, khz: 6140, startMin: 20 * 60, endMin: 23 * 60, stationId: 0, days: '5' }),
      entry({ id: 4, khz: 6140, startMin: 21 * 60, endMin: 24 * 60, stationId: 1, days: '6' }),
      // Station 2 listed around the clock on four frequencies at once: registrations, not broadcasts,
      // except where a listener confirmed one.
      entry({ id: 5, khz: 7215, startMin: 0, endMin: 1440, stationId: 2, siteId: 1 }),
      entry({ id: 6, khz: 9380, startMin: 0, endMin: 1440, stationId: 2, siteId: 1 }),
      entry({ id: 7, khz: 11625, startMin: 0, endMin: 1440, stationId: 2, siteId: 1 }),
      entry({ id: 8, khz: 13755, startMin: 0, endMin: 1440, stationId: 2, siteId: 1, lastHeard: '2026-09' }),
      // Station 1 on three frequencies around the clock: plausible for a large site.
      entry({ id: 9, khz: 7730, startMin: 0, endMin: 1440, stationId: 1, siteId: 1 }),
      entry({ id: 10, khz: 9395, startMin: 0, endMin: 1440, stationId: 1, siteId: 1 }),
      entry({ id: 11, khz: 15770, startMin: 0, endMin: 1440, stationId: 1, siteId: 1 }),
    ],
    { stations },
  );
  const all = activeTransmissions(d, { time: t, includeOther: false, includeUncertain: true });
  const by = new Map(all.map((x) => [x.entry.id, x.onAir]));

  it('flags overlapping listings of one carrier, but keeps them visible', () => {
    expect(by.get(0)).toBe('conflict');
    expect(by.get(1)).toBe('conflict');
    expect(listingFlags(d).conflicts.get(0)).toEqual([1]);
    const shown = activeTransmissions(d, { time: t, includeOther: false }).map((a) => a.entry.id);
    expect(shown).toContain(0);
    expect(shown).toContain(1);
  });

  it('does not flag programmes inside another slot or on other weekdays', () => {
    expect(listingFlags(d).conflicts.has(2)).toBe(false);
    expect(by.get(3)).toBe('scheduled');
  });

  it('treats implausible round-the-clock listings as unconfirmed, unless confirmed', () => {
    expect([5, 6, 7].map((id) => by.get(id))).toEqual(['unconfirmed', 'unconfirmed', 'unconfirmed']);
    expect(by.get(8)).toBe('scheduled');
    expect([9, 10, 11].map((id) => by.get(id))).toEqual(['scheduled', 'scheduled', 'scheduled']);
    const shown = activeTransmissions(d, { time: t, includeOther: false }).map((a) => a.entry.id);
    expect(shown).not.toContain(5);
  });
});

describe('grouping and ranking', () => {
  const d = dataset([
    entry({ id: 0, khz: 9650, startMin: 0, endMin: 1440, stationId: 0 }),
    entry({ id: 1, khz: 11735, startMin: 0, endMin: 1440, stationId: 0 }),
    entry({ id: 2, khz: 11735, startMin: 0, endMin: 1440, stationId: 0, siteId: 1 }), // same kHz, other site
    entry({ id: 3, khz: 6000, startMin: 0, endMin: 1440, stationId: 1 }),
    entry({ id: 4, khz: 7000, startMin: 0, endMin: 1440, stationId: 1, languages: ['E'] }),
    entry({ id: 5, khz: 7300, startMin: 0, endMin: 1440, stationId: 1, siteId: -1, languages: ['E', 'S'] }),
  ]);
  // includeUncertain: entry 5 has no known site and is hidden by default (see the block above).
  const active = activeTransmissions(d, { time: at('2026-12-18T12:00:00Z'), includeOther: false, includeUncertain: true });
  const snr: Record<number, number | null> = { 0: 12, 1: 25, 2: 31, 3: 20, 4: 40, 5: null };
  const ranked = active.map((a) => toRanked(a, snr[a.entry.id] === null ? null : est(snr[a.entry.id]!)));
  const programmes = groupProgrammes(ranked, d);

  it('ranks by predicted SNR, not by distance or source order', () => {
    expect(programmes.map((p) => p.best.entryId)).toEqual([4, 2, 3, 5]);
  });

  it('groups the same programme on several frequencies with the best first', () => {
    const p = programmes.find((x) => x.stationId === 0)!;
    expect(p.best.khz).toBe(11735);
    expect(p.alternatives.map((a) => a.khz)).toEqual([9650]);
    // The duplicate 11735 kHz from another site is merged, keeping the better estimate.
    expect(p.best.entryId).toBe(2);
  });

  it('keeps different languages of one station apart', () => {
    expect(programmes.filter((x) => x.stationId === 1)).toHaveLength(3);
  });

  it('puts transmissions without an estimate (unknown site) last', () => {
    expect(programmes.at(-1)!.best.entryId).toBe(5);
    expect(rankScore(programmes.at(-1)!.best)).toBeLessThan(-1e6);
  });
});

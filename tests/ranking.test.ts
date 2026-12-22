import { describe, expect, it } from 'vitest';
import type { ReceptionEstimate } from '../src/propagation/reception';
import { listingFlags } from '../src/ranking/certainty';
import { frequencyTimeline, hasLanguageChange } from '../src/ranking/languages';
import { activeTransmissions, groupProgrammes, rankScore, standbyTransmissions, switchingProgramme, toRanked } from '../src/ranking/rank';
import { unconfirmedReason } from '../src/ui/StationCard';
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

describe("registrations: the station's other listings at the same site", () => {
  const t = at('2026-12-18T12:30:00Z'); // Friday
  const stations = [
    { id: 0, name: 'Radio Uno', country: 'ARG' },
    { id: 1, name: 'Radio Dos', country: 'ROU' },
    { id: 2, name: 'Radio Tres', country: 'HOL' },
  ];
  const allDay = (id: number, khz: number, stationId: number) => entry({ id, khz, startMin: 0, endMin: 1440, stationId, siteId: 1 });
  const d = dataset(
    [
      // Station 2 lists four frequencies around the clock at site 1: the rule applies to it there.
      allDay(0, 7215, 2),
      allDay(1, 9380, 2),
      allDay(2, 11625, 2),
      allDay(3, 13755, 2),
      // Its listing for part of the day at the same site, never logged.
      entry({ id: 4, khz: 7220, startMin: 6 * 60, endMin: 17 * 60, stationId: 2, siteId: 1 }),
      // Its listing on Fridays only.
      entry({ id: 5, khz: 6000, startMin: 12 * 60, endMin: 13 * 60, stationId: 2, siteId: 1, days: '5' }),
      // Logged by a listener: exempt.
      entry({ id: 6, khz: 3265, startMin: 6 * 60, endMin: 17 * 60, stationId: 2, siteId: 1, lastHeard: '2026-09' }),
      // In an operator's own schedule: exempt.
      entry({ id: 7, khz: 5850, startMin: 12 * 60, endMin: 13 * 60, stationId: 2, siteId: 1, sources: ['eibi', 'wrmi'] }),
      // The same station at another site: another group.
      entry({ id: 8, khz: 7230, startMin: 6 * 60, endMin: 17 * 60, stationId: 2, siteId: 0 }),
      // Station 1: three frequencies around the clock (the limit) and a part-day listing.
      allDay(9, 7730, 1),
      allDay(10, 9395, 1),
      allDay(11, 15770, 1),
      entry({ id: 12, khz: 9500, startMin: 10 * 60, endMin: 14 * 60, stationId: 1, siteId: 1 }),
    ],
    { stations },
  );

  it('flags its unconfirmed listings for part of the day or some days only, keeping the exemptions', () => {
    const regs = listingFlags(d).registrations;
    expect([0, 1, 2, 3, 4, 5].every((id) => regs.has(id))).toBe(true);
    expect([6, 7, 8, 9, 10, 11, 12].some((id) => regs.has(id))).toBe(false);
  });

  it('hides them by default, with the note on why', () => {
    const shown = activeTransmissions(d, { time: t, includeOther: false }).map((a) => a.entry.id);
    expect(shown).toEqual([6, 7, 8, 9, 10, 11, 12]);
    const all = activeTransmissions(d, { time: t, includeOther: false, includeUncertain: true });
    expect(all.find((a) => a.entry.id === 4)!.onAir).toBe('unconfirmed');
    expect(unconfirmedReason(d, 4, 'unconfirmed')).toBe(
      'La emisora figura en muchas frecuencias. No está confirmado que use esta frecuencia en el horario indicado.',
    );
    expect(unconfirmedReason(d, 0, 'unconfirmed')).toBe(unconfirmedReason(d, 4, 'unconfirmed'));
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

describe('alternative frequencies (EiBi day code "alt")', () => {
  const d = dataset([
    // Station 0 in Spanish, 1200-1300, on 15460 kHz; its alternatives at that hour:
    entry({ id: 0, khz: 15460, startMin: 720, endMin: 780 }),
    entry({ id: 1, khz: 17700, startMin: 720, endMin: 780, days: 'alt', siteId: 1 }),
    entry({ id: 2, khz: 17800, startMin: 720, endMin: 780, days: 'alt' }),
    // The frequency the programme already uses, listed again as alternative.
    entry({ id: 3, khz: 15460, startMin: 720, endMin: 780, days: 'alt', siteId: 1 }),
    // Another language of the same station, which has no programme now.
    entry({ id: 4, khz: 9700, startMin: 720, endMin: 780, days: 'alt', languages: ['E'] }),
    // Another hour.
    entry({ id: 5, khz: 9800, startMin: 840, endMin: 900, days: 'alt' }),
    // Unknown site: hidden by default, like a broadcast.
    entry({ id: 6, khz: 21500, startMin: 720, endMin: 780, days: 'alt', siteId: -1 }),
    // Outside its validity dates.
    entry({ id: 7, khz: 11800, startMin: 720, endMin: 780, days: 'alt', validTo: '2026-12-10' }),
  ]);
  const t = at('2026-12-18T12:30:00Z');
  const snr: Record<number, number> = { 0: 10, 1: 30, 2: 20, 3: 40 };
  const rank = (includeUncertain: boolean) => {
    const opts = { time: t, includeOther: false, includeUncertain };
    const ranked = activeTransmissions(d, opts).map((a) => toRanked(a, snr[a.entry.id] === undefined ? null : est(snr[a.entry.id])));
    const spares = standbyTransmissions(d, opts).map((a) => toRanked(a, snr[a.entry.id] === undefined ? null : est(snr[a.entry.id])));
    return groupProgrammes(ranked, d, spares);
  };

  it('are never on air, listed or ranked', () => {
    expect(activeTransmissions(d, { time: t, includeOther: false, includeUncertain: true }).map((a) => a.entry.id)).toEqual([0]);
    expect(rank(true).map((p) => p.best.entryId)).toEqual([0]);
  });

  it('are found during their slot, on any day within their validity dates', () => {
    const ids = (iso: string) => standbyTransmissions(d, { time: at(iso), includeOther: false }).map((a) => a.entry.id);
    expect(ids('2026-12-18T12:30:00Z')).toEqual([1, 2, 3, 4]);
    expect(ids('2026-12-19T12:30:00Z')).toEqual([1, 2, 3, 4]);
    expect(ids('2026-12-08T12:30:00Z')).toEqual([1, 2, 3, 4, 7]);
    expect(ids('2026-12-18T14:30:00Z')).toEqual([5]);
    expect(ids('2026-12-18T13:00:00Z')).toEqual([]);
  });

  it('join the programme of the same station and languages, best first, apart from its frequencies', () => {
    const [p] = rank(false);
    expect(p.alternatives).toEqual([]);
    expect(p.standby.map((s) => s.khz)).toEqual([17700, 17800]);
    expect(p.standby[0].next).toBeNull();
    expect(new Date(p.standby[0].endUtc!).toISOString()).toBe('2026-12-18T13:00:00.000Z');
  });

  it('follow the uncertain-listings switch', () => {
    const [p] = rank(true);
    expect(p.standby.map((s) => s.khz)).toEqual([17700, 17800, 21500]);
    expect(p.standby[2].locationKnown).toBe(false);
  });

  it('are dropped when no programme of their station and languages is on air', () => {
    const spare = standbyTransmissions(d, { time: at('2026-12-18T14:30:00Z'), includeOther: false }).map((a) => toRanked(a, null));
    expect(groupProgrammes([], d, spare)).toEqual([]);
  });
});

describe('alternative frequencies of DRM broadcasts', () => {
  // EiBi lists the DRM service as a station of its own; the analogue alternative stays under the
  // main station (RRI: English 1800-1900 on 9570 kHz DRM, alternative 9770 kHz).
  const stations = [
    { id: 0, name: 'Radio Romania Int.', country: 'ROU' },
    { id: 1, name: 'Radio Romania DIGITAL', country: 'ROU' },
    { id: 2, name: 'Digital Elsewhere', country: 'D' },
    { id: 3, name: 'Radio Romania Two', country: 'ROU' },
  ];
  const slot = { startMin: 18 * 60, endMin: 19 * 60, languages: ['E'], target: 'WEu', siteId: 1 };
  const drm = (id: number, khz: number, stationId: number, more: object = {}) =>
    entry({ id, khz, ...slot, stationId, category: 'digital', mode: 'DRM', ...more });
  const alt = (id: number, khz: number, more: object = {}) => entry({ id, khz, ...slot, stationId: 0, days: 'alt', ...more });
  const base = [
    drm(0, 9570, 1),
    alt(1, 9770),
    alt(2, 9780, { target: 'SAs' }), // another target
    alt(3, 9790, { siteId: 0 }), // another site
    alt(4, 9800, { mode: 'DRM' }), // not analogue
    // The main station in another language at the same hour.
    entry({ id: 5, khz: 7205, ...slot, stationId: 0, languages: ['S'] }),
  ];
  const t = at('2026-12-18T18:30:00Z');
  const run = (entries: ReturnType<typeof entry>[], includeOther: boolean) => {
    const d = dataset(entries, { stations });
    const opts = { time: t, includeOther };
    const ranked = activeTransmissions(d, opts).map((a) => toRanked(a, est(20)));
    const spares = standbyTransmissions(d, opts).map((a) => toRanked(a, est(10)));
    return groupProgrammes(ranked, d, spares);
  };

  it('stay out of the AM list: without the other signals there is no programme to join', () => {
    const ps = run(base, false);
    expect(ps.map((p) => p.key)).toEqual(['0|S']);
    expect(ps[0].standby).toEqual([]);
  });

  it('join the DRM programme from the same site, languages, target and country', () => {
    const ps = run(base, true);
    const p = ps.find((x) => x.key === '1|E')!;
    expect(p.best.khz).toBe(9570);
    expect(p.standby.map((s) => s.khz)).toEqual([9770]);
    expect(ps.find((x) => x.key === '0|S')!.standby).toEqual([]);
  });

  it("prefer the main station's own programme in those languages", () => {
    const ps = run([...base, entry({ id: 6, khz: 6000, ...slot, stationId: 0 })], true);
    expect(ps.find((x) => x.key === '0|E')!.standby.map((s) => s.khz)).toEqual([9770, 9780, 9790, 9800]);
    expect(ps.find((x) => x.key === '1|E')!.standby).toEqual([]);
  });

  it('are not shown when the match is ambiguous or from another country', () => {
    expect(run([...base, drm(6, 9600, 3)], true).every((p) => p.standby.length === 0)).toBe(true);
    const foreign = [drm(0, 9570, 2), alt(1, 9770)];
    expect(run(foreign, true).every((p) => p.standby.length === 0)).toBe(true);
  });
});

describe('language changes on one frequency', () => {
  // 2026-12-18 is a Friday. Times below are UTC.
  const next = (d: ReturnType<typeof dataset>, iso: string, id = 0) =>
    activeTransmissions(d, { time: at(iso), includeOther: false }).find((a) => a.entry.id === id)?.next ?? null;
  const iso = (ms: number) => new Date(ms).toISOString();

  it('announces the next language when the station continues on the same frequency', () => {
    const d = dataset([
      entry({ id: 0, khz: 7305, startMin: 23 * 60, endMin: 0, languages: ['P'] }), // 2300-2400
      entry({ id: 1, khz: 7305, startMin: 0, endMin: 30 }), // 0000-0030, Spanish
      entry({ id: 2, khz: 9500, startMin: 0, endMin: 30, languages: ['E'] }), // other frequency
    ]);
    const n = next(d, '2026-12-18T23:10:00Z')!;
    expect(n.languages).toEqual(['S']);
    expect(iso(n.startUtc)).toBe('2026-12-19T00:00:00.000Z'); // across midnight
    expect(next(d, '2026-12-19T00:10:00Z', 1)).toBeNull(); // nothing follows
  });

  it('follows a run in the same language to its end first', () => {
    const d = dataset([
      entry({ id: 0, khz: 9710, startMin: 600, endMin: 660, languages: ['P'] }),
      entry({ id: 1, khz: 9710, startMin: 660, endMin: 720, languages: ['P'] }),
      entry({ id: 2, khz: 9710, startMin: 720, endMin: 780 }),
    ]);
    const n = next(d, '2026-12-18T10:30:00Z')!;
    expect(iso(n.startUtc)).toBe('2026-12-18T12:00:00.000Z');
    expect(n.entryId).toBe(2);
  });

  it('counts a pause of a few minutes as a change, a longer break not', () => {
    const withGap = (gap: number) =>
      dataset([
        entry({ id: 0, khz: 6050, startMin: 600, endMin: 660, languages: ['Q'] }),
        entry({ id: 1, khz: 6050, startMin: 660 + gap, endMin: 720 }),
      ]);
    expect(iso(next(withGap(3), '2026-12-18T10:30:00Z')!.startUtc)).toBe('2026-12-18T11:03:00.000Z');
    expect(next(withGap(15), '2026-12-18T10:30:00Z')).toBeNull();
  });

  it('uses the actual weekday of the following slot', () => {
    const d = dataset([
      entry({ id: 0, khz: 9690, startMin: 22 * 60, endMin: 23 * 60 }),
      entry({ id: 1, khz: 9690, startMin: 23 * 60, endMin: 0, languages: ['E'], days: 'Fr' }),
      entry({ id: 2, khz: 9690, startMin: 23 * 60, endMin: 0, languages: ['F'], days: 'Sa' }),
    ]);
    expect(next(d, '2026-12-18T22:30:00Z')!.languages).toEqual(['E']); // Friday
    expect(next(d, '2026-12-19T22:30:00Z')!.languages).toEqual(['F']); // Saturday
    expect(next(d, '2026-12-20T22:30:00Z')).toBeNull(); // Sunday: nothing follows
  });

  it('prefers the slot from the same transmitter site', () => {
    const rows = [
      entry({ id: 0, khz: 5990, startMin: 23 * 60, endMin: 0, languages: ['E'] }),
      entry({ id: 1, khz: 5990, startMin: 0, endMin: 60, languages: ['R'], siteId: 1 }),
      entry({ id: 2, khz: 5990, startMin: 0, endMin: 60, siteId: 0 }),
    ];
    expect(next(dataset(rows), '2026-12-18T23:30:00Z')!.languages).toEqual(['S']);
    // Without a slot from the same site, the other site's slot is the one that follows.
    expect(next(dataset(rows.slice(0, 2)), '2026-12-18T23:30:00Z')!.languages).toEqual(['R']);
  });

  it('says nothing when the following language is ambiguous or the same', () => {
    const ambiguous = dataset([
      entry({ id: 0, khz: 7570, startMin: 600, endMin: 660, languages: ['E'] }),
      entry({ id: 1, khz: 7570, startMin: 660, endMin: 720 }),
      entry({ id: 2, khz: 7570, startMin: 660, endMin: 720, languages: ['F'] }),
    ]);
    expect(next(ambiguous, '2026-12-18T10:30:00Z')).toBeNull();
    const same = dataset([
      entry({ id: 0, khz: 7570, startMin: 600, endMin: 660 }),
      entry({ id: 1, khz: 7570, startMin: 662, endMin: 720 }), // same language after a short pause
    ]);
    expect(next(same, '2026-12-18T10:30:00Z')).toBeNull();
  });

  it('does not announce a slot that would be hidden by default', () => {
    const d = (follow: Partial<Parameters<typeof entry>[0]>) =>
      dataset([
        entry({ id: 0, khz: 7570, startMin: 600, endMin: 660, languages: ['E'] }),
        entry({ id: 1, khz: 7570, startMin: 660, endMin: 720, ...follow }),
      ]);
    expect(next(d({}), '2026-12-18T10:30:00Z')).not.toBeNull();
    expect(next(d({ days: 'irr' }), '2026-12-18T10:30:00Z')).toBeNull();
    expect(next(d({ lastHeard: '2022-12' }), '2026-12-18T10:30:00Z')).toBeNull();
  });

  it('has nothing to announce for a 24-hour service', () => {
    const d = dataset([entry({ id: 0, khz: 6000, startMin: 0, endMin: 1440 })]);
    expect(next(d, '2026-12-18T12:00:00Z')).toBeNull();
  });
});

describe('language timeline of one frequency', () => {
  const d = dataset([
    entry({ id: 0, khz: 9835, startMin: 20 * 60, endMin: 21 * 60, languages: ['E'] }),
    entry({ id: 1, khz: 9835, startMin: 21 * 60, endMin: 21 * 60 + 30 }),
    entry({ id: 2, khz: 9835, startMin: 21 * 60 + 30, endMin: 22 * 60 }), // merged with 1
    entry({ id: 3, khz: 9835, startMin: 22 * 60, endMin: 23 * 60, languages: ['F'], days: 'Fr' }),
    entry({ id: 4, khz: 9835, startMin: 23 * 60, endMin: 0, languages: ['D'], days: 'irr' }),
    entry({ id: 5, khz: 9835, startMin: 12 * 60, endMin: 13 * 60, stationId: 1 }), // other station
    entry({ id: 6, khz: 9840, startMin: 12 * 60, endMin: 13 * 60 }), // other frequency
  ]);
  const hhmm = (ms: number) => new Date(ms).toISOString().slice(11, 16);

  it('lists the languages of the next 24 hours, merging back-to-back slots', () => {
    const rows = frequencyTimeline(d, d.entries[0], at('2026-12-18T20:30:00Z').getTime(), 24);
    expect(rows.map((r) => `${hhmm(r.start)}-${hhmm(r.end)} ${r.languages.join(',')} ${r.onAir}`)).toEqual([
      '20:00-21:00 E scheduled', // in progress
      '21:00-22:00 S scheduled',
      '22:00-23:00 F scheduled', // Friday only
      '23:00-00:00 D irregular',
      '20:00-21:00 E scheduled', // Saturday, still inside the 24 hours
    ]);
    expect(hasLanguageChange(rows)).toBe(true);
  });

  it('reports no change for a frequency with a single language', () => {
    const one = dataset([entry({ id: 0, khz: 6000, startMin: 600, endMin: 720 }), entry({ id: 1, khz: 6000, startMin: 1200, endMin: 1260 })]);
    expect(hasLanguageChange(frequencyTimeline(one, one.entries[0], at('2026-12-18T10:30:00Z').getTime()))).toBe(false);
  });
});

describe('language filter and switching programmes', () => {
  const d = dataset([
    entry({ id: 0, khz: 7305, startMin: 22 * 60, endMin: 22 * 60 + 30, languages: ['P'] }),
    entry({ id: 1, khz: 7305, startMin: 22 * 60 + 30, endMin: 23 * 60 }),
    entry({ id: 2, khz: 9645, startMin: 22 * 60, endMin: 23 * 60, languages: ['P'] }), // stays Portuguese
  ]);
  const ranked = activeTransmissions(d, { time: at('2026-12-18T22:10:00Z'), includeOther: false }).map((a) =>
    toRanked(a, est(a.entry.id === 2 ? 30 : 20)),
  );
  const [portuguese] = groupProgrammes(ranked, d);
  const now = at('2026-12-18T22:10:00Z').getTime();
  const spanish = (codes: string[]) => codes.includes('S');

  it('shows the programme on the frequency that switches, if the switch is soon', () => {
    expect(portuguese.best.khz).toBe(9645); // better reception, but it stays Portuguese
    const view = switchingProgramme(portuguese, spanish, now, 60 * 60_000)!;
    expect(view.best.khz).toBe(7305);
    expect(view.alternatives).toEqual([]);
    expect(new Date(view.best.next!.startUtc).toISOString()).toBe('2026-12-18T22:30:00.000Z');
  });

  it('leaves it out if the switch is too far ahead', () => {
    expect(switchingProgramme(portuguese, spanish, now, 10 * 60_000)).toBeNull();
  });
});

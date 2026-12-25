/** The search of all stations ("Todas las emisoras"): src/ranking/directory.ts and its labels. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeSchedule, encodeSchedule } from '../src/data/schedule-file';
import { SUSPENDED_STATIONS } from '../src/data/suspensions';
import type { ScheduleData } from '../src/data/types';
import { broadcastWhen, formatPeriod, weekdaysLabel } from '../src/i18n/format';
import { searchStations, stationRows, upcomingSlots } from '../src/ranking/directory';
import type { SpaceWeatherSnapshot } from '../src/spaceweather';
import { EngineHost } from '../src/worker/engine-host';
import { dataset, entry } from './fixtures/dataset';
import { stationDisplayName } from '../src/i18n/names';

const BA = 'America/Argentina/Buenos_Aires'; // UTC−3, no daylight saving time
const BERLIN = 'Europe/Berlin';
// Tuesday 22 December 2026, 01:40 UTC (Monday 22:40 in Buenos Aires).
const NOW = Date.parse('2026-12-22T01:40:00Z');
const ALL = { includeOther: false, ownLanguageOnly: false };

function withInactive(d: ScheduleData, inactive: ScheduleData['entries']): ScheduleData {
  return { ...d, inactive: inactive.map((e, i) => ({ ...e, id: d.entries.length + i })) };
}

describe('station search', () => {
  const data = withInactive(
    dataset(
      [
        // Saturdays 01:00–02:00 UTC: Friday evening in Buenos Aires.
        entry({ id: 0, khz: 9650, startMin: 60, endMin: 120, days: 'Sa', stationId: 1, siteId: 1, languages: ['S'] }),
        // The same broadcast listed from two sites (EiBi does this when the site alternates).
        entry({ id: 1, khz: 6060, startMin: 22 * 60, endMin: 23 * 60, stationId: 0, siteId: 0, languages: ['S'] }),
        entry({ id: 2, khz: 6060, startMin: 22 * 60, endMin: 23 * 60, stationId: 0, siteId: 1, languages: ['S'] }),
        // English on another frequency.
        entry({ id: 3, khz: 11800, startMin: 12 * 60, endMin: 13 * 60, stationId: 0, siteId: 0, languages: ['E'] }),
        // Long unconfirmed.
        entry({ id: 4, khz: 7300, startMin: 0, endMin: 60, stationId: 0, siteId: 0, languages: ['S'], lastHeard: '2020-01' }),
        // Starts later in the season.
        entry({ id: 5, khz: 15300, startMin: 14 * 60, endMin: 15 * 60, stationId: 1, siteId: 1, validFrom: '2027-01-07' }),
      ],
      {
        stations: [
          { id: 0, name: 'Radio Uno', country: 'ARG' },
          { id: 1, name: 'Radio Dos', country: 'ROU' },
          { id: 2, name: 'R. Uno', country: 'ARG' }, // shown as "Radio Uno": the same station
        ],
      },
    ),
    [
      // An inactive entry (EiBi code 8) of station 2, and one repeating an active broadcast.
      entry({ id: -1, khz: 3325, startMin: 10 * 60, endMin: 11 * 60, stationId: 2, siteId: 0, languages: ['S'], lastHeard: '2025-01' }),
      entry({ id: -1, khz: 6060, startMin: 22 * 60, endMin: 23 * 60, stationId: 0, siteId: 0, languages: ['S'] }),
    ],
  );

  it('groups EiBi stations shown with the same name in the same country', () => {
    const m = searchStations(data, 'radio uno', ALL);
    expect(m).toHaveLength(1);
    expect(m[0].group.stationIds.sort()).toEqual([0, 2]);
    expect(m[0].byName).toBe(true);
  });

  it('finds stations by language, keeping only the broadcasts in it', () => {
    const m = searchStations(data, 'ingles', ALL);
    expect(m.map((x) => x.group.name)).toEqual(['Radio Uno']);
    expect(m[0].byName).toBe(false);
    expect(m[0].entries.map((e) => e.id)).toEqual([3]);
    expect(searchStations(data, 'ingles', { ...ALL, ownLanguageOnly: true })).toEqual([]);
  });

  it('gives local times and local weekdays', () => {
    const [m] = searchStations(data, 'radio dos', ALL);
    const rows = stationRows(data, m, NOW, BA);
    const sat = rows.find((r) => r.khz === 9650)!;
    expect([sat.start, sat.end]).toEqual(['22:00', '23:00']);
    expect(sat.weekdays).toEqual([5]); // Friday in Buenos Aires
    expect(weekdaysLabel(sat.weekdays)).toBe('Viernes');
    expect(new Date(sat.next!.start).toISOString()).toBe('2026-12-26T01:00:00.000Z');
    // Berlin is UTC+1 in December: still Saturday there.
    const berlin = stationRows(data, m, NOW, BERLIN).find((r) => r.khz === 9650)!;
    expect([berlin.start, berlin.weekdays]).toEqual(['02:00', [6]]);
  });

  it('keeps an entry that starts later in the season, with its first broadcast', () => {
    const [m] = searchStations(data, 'radio dos', ALL);
    const later = stationRows(data, m, NOW, BA).find((r) => r.khz === 15300)!;
    expect(later.validFrom).toBe('2027-01-07');
    expect(later.weekdays).toHaveLength(7);
    expect(new Date(later.next!.start).toISOString()).toBe('2027-01-07T14:00:00.000Z');
  });

  it('merges duplicates and labels unconfirmed and inactive broadcasts', () => {
    const [m] = searchStations(data, 'radio uno', ALL);
    const rows = stationRows(data, m, NOW, BA);
    const byKhz = (k: number) => rows.filter((r) => r.khz === k);
    // Two sites and an inactive repeat of the same broadcast: one row.
    expect(byKhz(6060)).toHaveLength(1);
    expect(byKhz(6060)[0].status).toBe('scheduled');
    expect(byKhz(7300)[0].status).toBe('unconfirmed');
    const inactive = byKhz(3325)[0];
    expect(inactive.status).toBe('inactive');
    expect(inactive.next).toBeNull(); // never an upcoming broadcast
    // Sorted by local start time.
    expect(rows.map((r) => r.start)).toEqual(['07:00', '09:00', '19:00', '21:00']);
  });

  it('lists the next broadcasts, those in progress first', () => {
    const [m] = searchStations(data, 'radio uno', ALL);
    const rows = stationRows(data, m, Date.parse('2026-12-22T22:30:00Z'), BA);
    const slots = upcomingSlots(rows, 3);
    expect(slots.map((s) => new Date(s.start).toISOString())).toEqual([
      '2026-12-22T22:00:00.000Z', // 6060, in progress
      '2026-12-23T00:00:00.000Z', // 7300
      '2026-12-23T12:00:00.000Z', // 11800
    ]);
  });

  it('shows a suspended station from its last known schedule only', () => {
    const lra = SUSPENDED_STATIONS.find((s) => s.id === 'lra36-15476')!;
    const m = searchStations(data, 'lra36', ALL);
    expect(m).toHaveLength(1);
    expect(m[0].group.suspended).toBe(lra);
    expect(m[0].active).toBe(false);
    const rows = stationRows(data, m[0], NOW, BA);
    expect(rows.length).toBe(lra.lastSchedule.slots.length);
    expect(rows.every((r) => r.status === 'suspended' && r.next === null)).toBe(true);
    expect(upcomingSlots(rows, 3)).toEqual([]);
    // Its name says where it is: Argentina's Antarctic sector (EiBi files it under Antarctica).
    expect(searchStations(data, 'argentina', ALL).some((x) => x.group.suspended === lra)).toBe(true);
  });

  it('lists every station in alphabetical order when nothing is searched', () => {
    const lra = SUSPENDED_STATIONS.find((s) => s.id === 'lra36-15476')!;
    const m = searchStations(data, '', ALL);
    // Out of service or not, each in its place in the alphabet.
    expect(m.map((x) => x.group.name)).toEqual([stationDisplayName(lra.name), 'Radio Dos', 'Radio Uno']);
    expect(m.find((x) => x.group.name === 'Radio Uno')!.entries).toHaveLength(6); // all its entries
    expect(searchStations(data, '  ', { ...ALL, ownLanguageOnly: true }).map((x) => x.group.name)).toHaveLength(3);
  });

  it('lists stations found by name or country first, those on the air first, then by name', () => {
    expect(searchStations(data, 'radio', ALL).map((x) => x.group.name)).toEqual([
      'Radio Dos',
      'Radio Uno',
      'LRA36 Radio Nacional Arcángel San Gabriel (Antártida Argentina)', // out of service: last
    ]);
    // "an": Rumania (Radio Dos's country) and "San Gabriel" (LRA36, out of service) by name or
    // country; Radio Uno only by a language (Castellano).
    const m = searchStations(data, 'an', ALL);
    expect(m.map((x) => [x.group.name, x.byName, x.active])).toEqual([
      ['Radio Dos', true, true],
      ['LRA36 Radio Nacional Arcángel San Gabriel (Antártida Argentina)', true, false],
      ['Radio Uno', false, true],
    ]);
  });
});

describe('labels of the station search', () => {
  it('describes weekdays', () => {
    expect(weekdaysLabel([1, 2, 3, 4, 5, 6, 7])).toBe('Todos los días');
    expect(weekdaysLabel([1, 2, 3, 4, 5])).toBe('Lunes a viernes');
    expect(weekdaysLabel([5, 6, 7, 1])).toBe('Viernes a lunes');
    expect(weekdaysLabel([6, 7])).toBe('Sábados y domingos');
    expect(weekdaysLabel([1, 3, 5])).toBe('Lunes, miércoles y viernes');
    expect(weekdaysLabel([7])).toBe('Domingos');
  });

  it('says when a broadcast is', () => {
    const now = Date.parse('2026-12-22T01:40:00Z'); // Monday 22:40 in Buenos Aires
    const h = (iso: string) => Date.parse(iso);
    expect(broadcastWhen(h('2026-12-22T01:00:00Z'), h('2026-12-22T02:00:00Z'), false, now, BA)).toBe('Ahora, hasta las 23:00');
    expect(broadcastWhen(h('2026-12-22T02:00:00Z'), h('2026-12-22T03:00:00Z'), false, now, BA)).toBe('Hoy,\u00a023:00\u2060–\u206000:00');
    expect(broadcastWhen(h('2026-12-22T12:00:00Z'), h('2026-12-22T13:00:00Z'), false, now, BA)).toBe('Mañana,\u00a009:00\u2060–\u206010:00');
    expect(broadcastWhen(h('2026-12-25T12:00:00Z'), h('2026-12-25T13:00:00Z'), false, now, BA)).toBe('Viernes,\u00a009:00\u2060–\u206010:00');
    expect(broadcastWhen(h('2027-01-07T14:00:00Z'), h('2027-01-07T15:00:00Z'), false, now, BA)).toBe('7 de enero,\u00a011:00\u2060–\u206012:00');
  });

  it('gives a period of dates', () => {
    expect(formatPeriod('2024-05-01', '2024-07-17')).toBe('del 1 de mayo al 17 de julio de 2024');
    expect(formatPeriod('2024-11-03', '2025-03-30')).toBe('del 3 de noviembre de 2024 al 30 de marzo de 2025');
  });
});

describe('inactive entries in the schedule file', () => {
  it('round-trip apart from the active entries, numbered after them', () => {
    const d = withInactive(dataset([entry({ id: 0, khz: 6060, startMin: 0, endMin: 60 })]), [
      entry({ id: -1, khz: 3325, startMin: 60, endMin: 120, lastHeard: '2025-01' }),
    ]);
    const back = decodeSchedule(encodeSchedule(d));
    expect(back.entries).toHaveLength(1);
    expect(back.inactive).toHaveLength(1);
    expect(back.inactive![0]).toMatchObject({ id: 1, khz: 3325, lastHeard: '2025-01' });
    // A file without them (written before they were kept) decodes as before.
    const plain = decodeSchedule(encodeSchedule(dataset([entry({ id: 0, khz: 6060, startMin: 0, endMin: 60 })])));
    expect(plain.inactive).toBeUndefined();
  });
});

describe('reception estimates of broadcasts', () => {
  const PUBLIC = join(__dirname, '..', 'public');
  const host = () =>
    new EngineHost(
      async () => {
        throw new Error('not used');
      },
      async (p) => {
        const b = readFileSync(join(PUBLIC, p));
        return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
      },
    );
  const sw: SpaceWeatherSnapshot = {
    formatVersion: 1,
    retrievedAt: '2026-12-15T00:00:00Z',
    source: { name: 'test', url: '', license: '' },
    observed: [],
    predicted: [{ month: '2026-12', ssn: null, f107: 120 }],
    kp: [],
  };
  const MDP = { lat: -38.0055, lon: -57.5426 };
  const data = dataset([
    entry({ id: 0, khz: 9650, startMin: 22 * 60, endMin: 23 * 60, stationId: 1, siteId: 1 }),
    entry({ id: 1, khz: 6060, startMin: 0, endMin: 1440, stationId: 0, siteId: 0 }),
    entry({ id: 2, khz: 7300, startMin: 0, endMin: 1440, stationId: 1, siteId: -1 }),
  ]);

  it('agree with the list of stations on the air for a broadcast within one quarter hour', async () => {
    const h = host();
    h.setInputs(data, sw);
    const t = Date.parse('2026-12-18T22:30:00Z');
    const rank = await h.rank({ type: 'rank', reqId: 1, timeMs: t, rx: MDP, noise: 'residential', includeOther: false });
    const listed = rank.programmes.find((p) => p.best.entryId === 0)!.best.estimate!;
    // 22:25–22:35: sampled at 22:30, as the ranking at 22:30.
    const r = await h.slots({ type: 'slots', reqId: 2, items: [{ entryId: 0, startMs: t - 5 * 60_000, endMs: t + 5 * 60_000 }], rx: MDP, noise: 'residential' });
    expect(r.estimates[0]).toEqual({
      best: listed.quality,
      worst: listed.quality,
      snrDb: listed.snrDb,
      relMin: listed.reliabilityVoacap,
      relMax: listed.reliabilityVoacap,
    });
  });

  it('open a broadcast on the programme the list of stations on the air gives at that time', async () => {
    const h = host();
    h.setInputs(data, sw);
    const t = Date.parse('2026-12-18T22:30:00Z');
    // The search lists irregular, unconfirmed and unknown-site broadcasts too, so its details are
    // those of the list with them shown (here the unknown-site 7300 kHz joins as an alternative).
    const rank = await h.rank({ type: 'rank', reqId: 1, timeMs: t, rx: MDP, noise: 'residential', includeOther: false, includeUncertain: true });
    const listed = rank.programmes.find((p) => p.best.entryId === 0)!;
    expect(listed.alternatives.map((a) => a.entryId)).toEqual([2]);
    const r = await h.programme({ type: 'programme', reqId: 2, entryId: 0, timeMs: t, rx: MDP, noise: 'residential', includeOther: false });
    expect(r.timeMs).toBe(t);
    expect(r.programme).toEqual(listed);
    expect(r.assumptions[0]).toEqual(rank.assumptions[0]);
    // Off the air at that time: no programme.
    const off = await h.programme({ type: 'programme', reqId: 3, entryId: 0, timeMs: t + 3600_000, rx: MDP, noise: 'residential', includeOther: false });
    expect(off.programme).toBeNull();
  });

  it('give the range over the hours of a long broadcast, and nothing without a site', async () => {
    const h = host();
    h.setInputs(data, sw);
    const start = Date.parse('2026-12-18T00:00:00Z');
    const r = await h.slots({
      type: 'slots',
      reqId: 3,
      items: [
        { entryId: 1, startMs: start, endMs: start + 24 * 3600_000 },
        { entryId: 2, startMs: start, endMs: start + 3600_000 },
      ],
      rx: MDP,
      noise: 'residential',
    });
    const day = r.estimates[0]!;
    // Each hour on its own, for comparison.
    const hours = await h.slots({
      type: 'slots',
      reqId: 4,
      items: Array.from({ length: 24 }, (_, i) => ({ entryId: 1, startMs: start + i * 3600_000, endMs: start + (i + 1) * 3600_000 })),
      rx: MDP,
      noise: 'residential',
    });
    const snrs = hours.estimates.map((e) => e!.snrDb);
    expect(day.snrDb).toBe(Math.max(...snrs));
    expect(hours.estimates.map((e) => e!.best)).toContain(day.worst);
    const rels = hours.estimates.map((e) => e!.relMin);
    expect(day.relMin).toBe(Math.min(...rels));
    expect(day.relMax).toBe(Math.max(...rels));
    expect(r.estimates[1]).toBeNull();
  });
});

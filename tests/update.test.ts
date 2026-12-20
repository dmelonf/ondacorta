import { describe, expect, it } from 'vitest';
import { candidateSeasons, updateSchedule, type HfccLimits, type ValidationLimits } from '../scripts/lib/schedule-update';
import type { DataMeta } from '../src/data/meta';
import { CSV, README } from './fixtures/eibi-fixture';

const SMALL: ValidationLimits = { minRows: 3, minSites: 3, minLanguages: 2 };
const SMALL_HFCC: HfccLimits = { minRecords: 1, minSites: 1, minAntennas: 1 };
const previous: DataMeta = {
  formatVersion: 1,
  schedule: { status: 'ok', season: 'B26', updatedAt: '2026-12-01T00:00:00.000Z', lastAttempt: '2026-12-01T00:00:00.000Z' },
};

describe('schedule database update', () => {
  it('tries the next season shortly before it starts', () => {
    expect(candidateSeasons(new Date('2026-12-18T00:00:00Z')).map((s) => s.code)).toEqual(['B26']);
    expect(candidateSeasons(new Date('2027-03-25T00:00:00Z')).map((s) => s.code)).toEqual(['A27', 'B26']);
    expect(candidateSeasons(new Date('2027-03-25T00:00:00Z'), 'B26').map((s) => s.code)).toEqual(['B26']);
  });

  it('builds a validated dataset and records provenance', async () => {
    const r = await updateSchedule({
      now: new Date('2026-12-18T05:00:00Z'),
      load: async () => ({ csv: CSV, readme: README }),
      meta: previous,
      limits: SMALL,
    });
    expect(r.errors).toEqual([]);
    expect(r.data!.entries.length).toBeGreaterThan(0);
    expect(r.data!.sources[0]).toMatchObject({ id: 'eibi', version: 'B26', retrievedAt: '2026-12-18T05:00:00.000Z' });
    expect(r.meta.schedule).toMatchObject({ status: 'ok', season: 'B26', updatedAt: '2026-12-18T05:00:00.000Z' });
  });

  it('falls back to the current season when the next one is not published yet', async () => {
    const r = await updateSchedule({
      now: new Date('2027-03-25T00:00:00Z'),
      load: async (s) => {
        if (s.code === 'A27') throw new Error('HTTP 404');
        return { csv: CSV, readme: README };
      },
      meta: previous,
      limits: SMALL,
    });
    expect(r.data!.season.code).toBe('B26');
    expect(r.errors).toEqual(['A27: HTTP 404']);
  });

  it('keeps the previous data when the download fails', async () => {
    const r = await updateSchedule({
      now: new Date('2026-12-18T05:00:00Z'),
      load: async () => {
        throw new Error('network down');
      },
      meta: previous,
      limits: SMALL,
    });
    expect(r.data).toBeUndefined();
    expect(r.meta.schedule).toMatchObject({
      status: 'failed',
      season: 'B26',
      updatedAt: '2026-12-01T00:00:00.000Z', // last good update preserved
      lastAttempt: '2026-12-18T05:00:00.000Z',
      lastError: 'B26: network down',
    });
  });

  it('rejects truncated or malformed files', async () => {
    const truncated = await updateSchedule({
      now: new Date('2026-12-18T05:00:00Z'),
      load: async () => ({ csv: CSV.split('\r\n').slice(0, 3).join('\r\n'), readme: README }),
      meta: previous,
      limits: SMALL,
    });
    expect(truncated.data).toBeUndefined();
    expect(truncated.meta.schedule!.lastError).toMatch(/rows parsed/);

    const html = await updateSchedule({
      now: new Date('2026-12-18T05:00:00Z'),
      load: async () => ({ csv: '<html>Service unavailable</html>', readme: '<html></html>' }),
      meta: previous,
    });
    expect(html.data).toBeUndefined();

    const noReadme = await updateSchedule({
      now: new Date('2026-12-18T05:00:00Z'),
      load: async () => ({ csv: CSV, readme: 'nothing here' }),
      meta: previous,
      limits: SMALL,
    });
    expect(noReadme.meta.schedule!.lastError).toMatch(/README/);
  });

  it('publishes the EiBi data without transmitter parameters when the HFCC file cannot be used', async () => {
    const failing = await updateSchedule({
      now: new Date('2026-12-18T05:00:00Z'),
      load: async () => ({ csv: CSV, readme: README }),
      loadHfcc: async () => {
        throw new Error('http://www.hfcc.org/data/b26/b26allx2.zip: HTTP 503');
      },
      meta: previous,
      limits: SMALL,
      hfccLimits: SMALL_HFCC,
    });
    expect(failing.data!.entries.length).toBeGreaterThan(0);
    expect(failing.data!.sources.map((s) => s.id)).toEqual(['eibi']);
    expect(failing.hfcc).toEqual({ error: 'http://www.hfcc.org/data/b26/b26allx2.zip: HTTP 503' });
    expect(failing.meta.schedule).toMatchObject({ status: 'ok', sources: ['eibi'], hfcc: { status: 'failed' } });

    const incomplete = await updateSchedule({
      now: new Date('2026-12-18T05:00:00Z'),
      load: async () => ({ csv: CSV, readme: README }),
      loadHfcc: async () => ({ schedule: '; empty', sites: '', antennas: '' }),
      meta: previous,
      limits: SMALL,
      hfccLimits: SMALL_HFCC,
    });
    expect(incomplete.hfcc).toMatchObject({ error: expect.stringMatching(/incomplete/) });
    expect(incomplete.data!.sources.map((s) => s.id)).toEqual(['eibi']);
  });
});

/** Helpers to build small, hand-made schedule datasets for tests (not real schedule data). */
import type { ScheduleData, ScheduleEntry, Station, TransmitterSite } from '../../src/data/types';

export function entry(p: Partial<ScheduleEntry> & Pick<ScheduleEntry, 'id' | 'khz' | 'startMin' | 'endMin'>): ScheduleEntry {
  return {
    days: '',
    stationId: 0,
    languages: ['S'],
    target: 'SAm',
    siteId: 0,
    category: 'broadcast',
    mode: 'AM',
    validFrom: null,
    validTo: null,
    lastHeard: null,
    sources: ['test'],
    ...p,
  };
}

export function dataset(entries: ScheduleEntry[], extra?: { stations?: Station[]; sites?: TransmitterSite[] }): ScheduleData {
  return {
    formatVersion: 1,
    season: { code: 'B26', start: '2026-10-25', end: '2027-03-27' },
    generatedAt: '2026-12-01T00:00:00Z',
    sources: [],
    stations: extra?.stations ?? [
      { id: 0, name: 'Radio Uno', country: 'ARG' },
      { id: 1, name: 'Radio Dos', country: 'ROU' },
    ],
    sites: extra?.sites ?? [
      { id: 0, country: 'ARG', code: 'b', name: 'Buenos Aires', lat: -34.62, lon: -58.36, precision: 'site' },
      { id: 1, country: 'ROU', code: '', name: 'Tiganesti', lat: 44.75, lon: 26.08, precision: 'site' },
    ],
    languages: { S: { code: 'S', en: 'Spanish', iso: 'spa' }, E: { code: 'E', en: 'English', iso: 'eng' } },
    entries,
  };
}

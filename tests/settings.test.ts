import { describe, expect, it } from 'vitest';
import { DEFAULT_LOCATION } from '../src/config/app';
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type Settings } from '../src/state/settings';

function memoryStorage(initial?: string) {
  const m = new Map<string, string>();
  if (initial !== undefined) m.set('onda-corta:settings:v1', initial);
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

describe('settings', () => {
  it('defaults to Mar del Plata without any setup', () => {
    expect(loadSettings(memoryStorage())).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_LOCATION).toMatchObject({ lat: -38.0055, lon: -57.5426, timeZone: 'America/Argentina/Buenos_Aires' });
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it('round-trips a custom location, including one at sea', () => {
    const s = memoryStorage();
    const custom: Settings = {
      ...DEFAULT_SETTINGS,
      location: { label: '45,00° S · 30,00° O', lat: -45, lon: -30, timeZone: 'Etc/GMT+2' },
      language: 'es',
      noise: 'rural',
    };
    saveSettings(custom, s);
    expect(loadSettings(s)).toEqual(custom);
  });

  it('ignores corrupt or out-of-range values', () => {
    expect(loadSettings(memoryStorage('{not json'))).toEqual(DEFAULT_SETTINGS);
    const bad = loadSettings(
      memoryStorage(
        JSON.stringify({
          location: { label: 'X', lat: 95, lon: 0, timeZone: 'UTC' },
          language: 'fr',
          noise: 'space',
          includeOther: 'yes',
        }),
      ),
    );
    expect(bad).toEqual(DEFAULT_SETTINGS);
    const badZone = loadSettings(memoryStorage(JSON.stringify({ location: { label: 'X', lat: 0, lon: 0, timeZone: 'Nowhere/City' } })));
    expect(badZone.location).toEqual(DEFAULT_LOCATION);
  });

  it('survives storage that throws (private browsing)', () => {
    const throwing = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadSettings(throwing)).toEqual(DEFAULT_SETTINGS);
    expect(() => saveSettings(DEFAULT_SETTINGS, throwing)).not.toThrow();
  });
});

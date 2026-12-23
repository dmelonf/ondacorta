import { describe, expect, it } from 'vitest';
import { DEFAULT_LOCATION } from '../src/config/app';
import { DEFAULT_SETTINGS, isDefaultLocation, loadSettings, saveSettings, type Settings } from '../src/state/settings';

function memoryStorage(initial?: string) {
  const m = new Map<string, string>();
  if (initial !== undefined) m.set('onda-corta:settings:v1', initial);
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

describe('settings', () => {
  it('follows the device by default, with Mar del Plata until a position is known', () => {
    expect(loadSettings(memoryStorage())).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS).toMatchObject({ location: DEFAULT_LOCATION, followDevice: true });
    expect(DEFAULT_LOCATION).toMatchObject({ lat: -38.0055, lon: -57.5426, timeZone: 'America/Argentina/Buenos_Aires' });
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it('migrates settings saved before the location followed the device', () => {
    // "Volver a Mar del Plata" saved exactly DEFAULT_LOCATION: it now follows the device.
    const mdp = loadSettings(memoryStorage(JSON.stringify({ location: DEFAULT_LOCATION, language: 'es' })));
    expect(mdp).toMatchObject({ location: DEFAULT_LOCATION, followDevice: true, language: 'es' });
    // Any other place was chosen (Mar del Plata found by the search too: GeoNames coordinates).
    const chosen = [
      { label: 'Heidelberg, Alemania', lat: 49.41, lon: 8.69, timeZone: 'Europe/Berlin' },
      { label: 'Mar del Plata, Argentina', lat: -38, lon: -57.56, timeZone: 'America/Argentina/Buenos_Aires' },
      { label: 'Mi ubicación (49,41° N · 8,69° E)', lat: 49.4094, lon: 8.6942, timeZone: 'Europe/Berlin' },
    ];
    for (const location of chosen) {
      expect(loadSettings(memoryStorage(JSON.stringify({ location }))), location.label).toMatchObject({ location, followDevice: false });
    }
    // Saved with the new field: kept as saved, also Mar del Plata after a refusal.
    const refused = loadSettings(memoryStorage(JSON.stringify({ location: DEFAULT_LOCATION, followDevice: false })));
    expect(refused.followDevice).toBe(false);
    expect(isDefaultLocation(refused.location)).toBe(true);
  });

  it('round-trips a custom location, including one at sea', () => {
    const s = memoryStorage();
    const custom: Settings = {
      ...DEFAULT_SETTINGS,
      location: { label: '45,00° S · 30,00° O', lat: -45, lon: -30, timeZone: 'Etc/GMT+2' },
      followDevice: false,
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

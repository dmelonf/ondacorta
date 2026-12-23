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
    expect(mdp).toMatchObject({ location: DEFAULT_LOCATION, followDevice: true, language: 'own' });
    // Saved before it had a name: the app's own fallback, with its name.
    const { name: _, ...unnamed } = DEFAULT_LOCATION;
    expect(loadSettings(memoryStorage(JSON.stringify({ location: unnamed }))).location).toEqual(DEFAULT_LOCATION);
    // Any other place was chosen (Mar del Plata found by the search too: GeoNames coordinates).
    const chosen = [
      { label: 'Heidelberg, Alemania', lat: 49.41, lon: 8.69, timeZone: 'Europe/Berlin' },
      { label: 'Mar del Plata, Argentina', lat: -38, lon: -57.56, timeZone: 'America/Argentina/Buenos_Aires' },
      { label: 'Mi ubicación (49,41° N · 8,69° E)', lat: 49.4094, lon: 8.6942, timeZone: 'Europe/Berlin' },
    ];
    for (const location of chosen) {
      expect(loadSettings(memoryStorage(JSON.stringify({ location }))), location.label).toMatchObject({ location, followDevice: false });
    }
    // Saved with the new field: kept as saved.
    const chosenHere = { label: 'Heidelberg, Alemania', lat: 49.41, lon: 8.69, timeZone: 'Europe/Berlin' };
    expect(loadSettings(memoryStorage(JSON.stringify({ location: chosenHere, followDevice: false }))).followDevice).toBe(false);
    expect(loadSettings(memoryStorage(JSON.stringify({ location: chosenHere, followDevice: true }))).followDevice).toBe(true);
    // Except Mar del Plata after a refusal, when the browser asked on opening: it follows again,
    // now with the time zone's place until the position may be used.
    const refused = loadSettings(memoryStorage(JSON.stringify({ location: DEFAULT_LOCATION, followDevice: false })));
    expect(refused.followDevice).toBe(true);
    expect(isDefaultLocation(refused.location)).toBe(true);
  });

  it('keeps the mark of a place guessed from the time zone, and nothing else stored with a location', () => {
    const guess = { label: 'Berlín, Alemania', lat: 52.52, lon: 13.41, timeZone: 'Europe/Berlin', approximate: true };
    expect(loadSettings(memoryStorage(JSON.stringify({ location: guess, followDevice: true }))).location).toEqual(guess);
    const odd = { label: 'Berlín, Alemania', lat: 52.52, lon: 13.41, timeZone: 'Europe/Berlin', approximate: 'yes', x: 1 };
    expect(loadSettings(memoryStorage(JSON.stringify({ location: odd }))).location).toEqual({
      label: 'Berlín, Alemania',
      lat: 52.52,
      lon: 13.41,
      timeZone: 'Europe/Berlin',
    });
  });

  it('round-trips a custom location, including one at sea', () => {
    const s = memoryStorage();
    const custom: Settings = {
      ...DEFAULT_SETTINGS,
      location: { label: '45,00° S · 30,00° O', lat: -45, lon: -30, timeZone: 'Etc/GMT+2' },
      followDevice: false,
      language: 'own',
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

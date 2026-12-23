/**
 * The language in the page address: a link with `?lang=en` opens the English version, the address
 * of an English page carries it, and the switch moves between the two addresses. The language is
 * chosen when the module loads, so each case loads it afresh with its own address and storage.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const BASE = 'https://example.org/ondacorta/';

interface Page {
  i18n: typeof import('../src/i18n');
  stored: Map<string, string>;
  replaceState: ReturnType<typeof vi.fn>;
  replace: ReturnType<typeof vi.fn>;
  reload: ReturnType<typeof vi.fn>;
}

async function open(href: string, stored: Record<string, string> = {}, storage = true): Promise<Page> {
  vi.resetModules();
  const map = new Map(Object.entries(stored));
  vi.stubGlobal(
    'localStorage',
    storage
      ? { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) }
      : {
          getItem: () => {
            throw new Error('no storage');
          },
          setItem: () => {
            throw new Error('no storage');
          },
        },
  );
  const replace = vi.fn();
  const reload = vi.fn();
  const loc = { href, search: new URL(href).search, replace, reload };
  const replaceState = vi.fn((_s: unknown, _t: string, url: string) => {
    loc.href = url;
    loc.search = new URL(url).search;
  });
  vi.stubGlobal('location', loc);
  vi.stubGlobal('history', { state: null, replaceState });
  return { i18n: await import('../src/i18n'), stored: map, replaceState, replace, reload };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Language in the address', () => {
  it('opens Spanish at the plain address, and leaves it as it is', async () => {
    const p = await open(BASE);
    expect(p.i18n.lang).toBe('es');
    expect(p.replaceState).not.toHaveBeenCalled();
    expect(p.stored.size).toBe(0);
  });

  it('opens English from a ?lang=en link and remembers it', async () => {
    const p = await open(`${BASE}?lang=en`);
    expect(p.i18n.lang).toBe('en');
    expect(p.i18n.ui.inOwnLanguage).toBe('In English');
    expect(p.stored.get('onda-corta:lang')).toBe('en');
    expect(p.replaceState).not.toHaveBeenCalled(); // the address already says so
  });

  it('puts ?lang=en in the address of an English page opened without it', async () => {
    const p = await open(BASE, { 'onda-corta:lang': 'en' });
    expect(p.i18n.lang).toBe('en');
    expect(p.replaceState).toHaveBeenCalledWith(null, '', `${BASE}?lang=en`);
  });

  it('lets a ?lang=es link override English remembered on the device', async () => {
    const p = await open(`${BASE}?lang=es`, { 'onda-corta:lang': 'en' });
    expect(p.i18n.lang).toBe('es');
    expect(p.stored.get('onda-corta:lang')).toBe('es');
    expect(p.replaceState).toHaveBeenCalledWith(null, '', BASE);
  });

  it('ignores an unknown language and removes it from the address', async () => {
    const p = await open(`${BASE}?lang=fr`);
    expect(p.i18n.lang).toBe('es');
    expect(p.stored.size).toBe(0);
    expect(p.replaceState).toHaveBeenCalledWith(null, '', BASE);
  });

  it('switches by loading the other address', async () => {
    const es = await open(BASE);
    es.i18n.setLang('en');
    expect(es.stored.get('onda-corta:lang')).toBe('en');
    expect(es.replace).toHaveBeenCalledWith(`${BASE}?lang=en`);

    const en = await open(`${BASE}?lang=en`);
    en.i18n.setLang('es');
    expect(en.stored.get('onda-corta:lang')).toBe('es');
    expect(en.replace).toHaveBeenCalledWith(BASE);
    expect(en.reload).not.toHaveBeenCalled();
  });

  it('still switches without storage, since the address carries the language', async () => {
    const p = await open(`${BASE}?lang=en`, {}, false);
    expect(p.i18n.lang).toBe('en');
    p.i18n.setLang('es');
    expect(p.replace).toHaveBeenCalledWith(BASE);
  });
});

/**
 * The interface language and its strings. Spanish is the default for everyone, whatever the
 * browser's language. Another language, once offered, is chosen with a switch, remembered on this
 * device and applied by reloading the page: every module reads `ui` and builds its formatters once,
 * when the page loads.
 */
import { es, type Strings } from './es';

export type Lang = 'es';

const DICTIONARIES: Record<Lang, Strings> = { es };
const KEY = 'onda-corta:lang';

function storedLang(): Lang {
  try {
    const v = localStorage.getItem(KEY);
    return v !== null && Object.hasOwn(DICTIONARIES, v) ? (v as Lang) : 'es';
  } catch {
    return 'es'; // no storage (tests, private mode)
  }
}

/** The language of this page load. */
export const lang: Lang = storedLang();

/** The interface strings of this page load. */
export const ui: Strings = DICTIONARIES[lang];

/** Remembers the language on this device and reloads the page in it. */
export function setLang(next: Lang): void {
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* not remembered: the reload still shows the default */
  }
  location.reload();
}

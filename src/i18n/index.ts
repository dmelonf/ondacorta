/**
 * The interface language and its strings. Spanish is the default for everyone, whatever the
 * browser's language; English is chosen with the switch in the top bar or the footer, or with a
 * link that names it (`…/ondacorta/?lang=en`). The choice is remembered on this device and applied
 * by loading the page again: every module reads `ui` and builds its formatters once, when the page
 * loads. The address of an English page carries `?lang=en`, so that it can be shared as it is.
 */
import { en } from './en';
import { es, type Strings } from './es';

export type Lang = 'es' | 'en';

/** A text in every interface language (data written for the app, such as why a station is off the air). */
export type Localized = Readonly<Record<Lang, string>>;

const DICTIONARIES: Record<Lang, Strings> = { es, en };
const DEFAULT: Lang = 'es';
const KEY = 'onda-corta:lang';
/** The address parameter naming the language: `?lang=en`. */
const PARAM = 'lang';

const isLang = (v: string | null): v is Lang => v !== null && Object.hasOwn(DICTIONARIES, v);

function storedLang(): Lang | null {
  try {
    const v = localStorage.getItem(KEY);
    return isLang(v) ? v : null;
  } catch {
    return null; // no storage (private mode)
  }
}

function remember(l: Lang): void {
  try {
    localStorage.setItem(KEY, l);
  } catch {
    /* not remembered: the address still carries the language */
  }
}

/** Whether there is a page address to read (not in tests or scripts). */
const inPage = (): boolean => typeof location !== 'undefined';

/** The language the address names (`?lang=en`); null without one, or with an unknown one. */
function addressLang(): Lang | null {
  if (!inPage()) return null;
  const v = new URLSearchParams(location.search).get(PARAM);
  return isLang(v) ? v : null;
}

/** This page's address in a language: `?lang=en` for English, no parameter for Spanish. */
function addressFor(l: Lang): string {
  const url = new URL(location.href);
  if (l === DEFAULT) url.searchParams.delete(PARAM);
  else url.searchParams.set(PARAM, l);
  return url.href;
}

/**
 * The language of this page load: the one the address names, remembered as if chosen with the
 * switch; else the one remembered; else Spanish. The address is then made to match it, without a
 * new history entry.
 */
function chooseLang(): Lang {
  const named = addressLang();
  if (named !== null) remember(named);
  const chosen = named ?? storedLang() ?? DEFAULT;
  if (inPage()) {
    const href = addressFor(chosen);
    if (href !== location.href) history.replaceState(history.state, '', href);
  }
  return chosen;
}

/** The language of this page load. */
export const lang: Lang = chooseLang();

/** The interface strings of this page load. */
export const ui: Strings = DICTIONARIES[lang];

/**
 * The language the switch offers, labelled in that language so that its readers find it: "English"
 * on the Spanish page, "Español" on the English one ("EN", "ES" on narrow phones).
 */
export const otherLang: { lang: Lang; name: string; code: string; long: string } =
  lang === 'es'
    ? { lang: 'en', name: 'English', code: 'EN', long: 'Switch to English version' }
    : { lang: 'es', name: 'Español', code: 'ES', long: 'Cambiar a español' };

/** Remembers the language on this device and loads the page again in it, at its address. */
export function setLang(next: Lang): void {
  remember(next);
  const href = addressFor(next);
  if (href === location.href) location.reload();
  else location.replace(href);
}

/**
 * The interface language and its strings. Spanish is the default for everyone, whatever the
 * browser's language; English is chosen with the switch in the top bar or the footer, remembered on
 * this device and applied by reloading the page: every module reads `ui` and builds its formatters
 * once, when the page loads.
 */
import { en } from './en';
import { es, type Strings } from './es';

export type Lang = 'es' | 'en';

/** A text in every interface language (data written for the app, such as why a station is off the air). */
export type Localized = Readonly<Record<Lang, string>>;

const DICTIONARIES: Record<Lang, Strings> = { es, en };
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

/**
 * The language the switch offers, labelled in that language so that its readers find it: "English"
 * on the Spanish page, "Español" on the English one ("EN", "ES" on narrow phones).
 */
export const otherLang: { lang: Lang; name: string; code: string; long: string } =
  lang === 'es'
    ? { lang: 'en', name: 'English', code: 'EN', long: 'Switch to English version' }
    : { lang: 'es', name: 'Español', code: 'ES', long: 'Cambiar a español' };

/** Remembers the language on this device and reloads the page in it. */
export function setLang(next: Lang): void {
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* not remembered: the reload still shows the default */
  }
  location.reload();
}

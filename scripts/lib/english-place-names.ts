/**
 * English names for the place index. GeoNames names most places and divisions in English or in the
 * local language ("Munich", "Cologne", "Bavaria", "Mar del Plata"), and the English version shows
 * those names, except:
 *
 * - places shown with their Spanish name in every language (SPANISH_NAME_IN_EVERY_LANGUAGE: the
 *   Argentine names of the places of the Islas Malvinas, the user's decision);
 * - in Spanish-speaking countries, the Spanish spelling when it is the same name: GeoNames often
 *   leaves out the accents ("Cordoba", "Tucuman", "Cadiz") or adds an English word for the kind of
 *   unit ("Los Lagos Region", "Montevideo Department"). A different name stays in English ("Mexico
 *   City", "Andalusia", "Catalonia");
 * - the corrections below.
 */
import { foldName, SPANISH_SPEAKING, withoutEnglishType } from './spanish-place-names';

/** GeoNames ids of places shown with their Spanish name (PLACE_NAME_ES) also in English. */
export const SPANISH_NAME_IN_EVERY_LANGUAGE = new Set([
  '3426691', // Puerto Argentino (Stanley)
]);

/** GeoNames id -> English name, where the GeoNames name is wrong. */
export const PLACE_NAME_EN: Record<string, string> = {
  '3433753': 'Gobernador Virasoro', // GeoNames has "Gobernador Virasora"
};

/** GeoNames admin1 code -> English name, where the GeoNames name is not the one in use. */
export const ADMIN1_NAME_EN: Record<string, string> = {
  'AR.07': 'Autonomous City of Buenos Aires', // GeoNames has "Buenos Aires F.D."
};

/** English name of a populated place; `spanish` is the name the Spanish version shows. */
export function englishPlaceName(geonameId: string, original: string, country: string, spanish: string): string {
  if (geonameId in PLACE_NAME_EN) return PLACE_NAME_EN[geonameId];
  if (SPANISH_NAME_IN_EVERY_LANGUAGE.has(geonameId)) return spanish;
  if (SPANISH_SPEAKING.has(country) && foldName(spanish) === foldName(original)) return spanish;
  return original;
}

/** English name of a first-level division; `spanish` is the name the Spanish version shows. */
export function englishAdmin1Name(code: string, original: string, spanish: string): string {
  if (code in ADMIN1_NAME_EN) return ADMIN1_NAME_EN[code];
  const country = code.slice(0, code.indexOf('.'));
  if (SPANISH_SPEAKING.has(country) && foldName(spanish) === foldName(withoutEnglishType(original))) return spanish;
  return original;
}

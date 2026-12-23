/**
 * Spanish names for the place index, chosen from GeoNames' alternate names in Spanish ("es" rows
 * of alternateNamesV2). GeoNames itself names most places in English or in the local language
 * ("Munich", "Cologne", "Bavaria", "Cordoba"); the location search shows them in Spanish
 * ("Múnich", "Colonia", "Baviera", "Córdoba").
 *
 * GeoNames' Spanish rows are good for large places and noisy for small ones, where many are
 * copies without diacritics, names in another local language (Basque, Occitan, Irish) labelled
 * Spanish, word-for-word translations ("Sable sobre Sarthe") or nicknames. The rules below keep the
 * GeoNames name unless a Spanish row is clearly a Spanish name of the same place:
 *
 * - places under MIN_POPULATION keep their GeoNames name;
 * - in Spanish-speaking countries the GeoNames name is already Spanish: only a row GeoNames marks
 *   as preferred replaces it ("Mexico City" -> "Ciudad de México");
 * - a row is used only if it is written in Spanish spelling, has no English generic word, is not
 *   historic, and is not colloquial unless preferred;
 * - a row that only adds or drops words ("Ciudad de Salta", "Bariloche", "Estado Aragua") is a
 *   longer or shorter form of the same name, not a translation, and is not used;
 * - the same name with Spanish accents is used ("Cordoba" -> "Córdoba", "Hanoi" -> "Hanói");
 * - an English word for the kind of unit is dropped ("Los Lagos Region" -> "Los Lagos",
 *   "Valle del Cauca Department" -> "Valle del Cauca"), unless only a position word would remain
 *   ("Western Province");
 * - the curated tables below correct the errors found when every resulting translation was read
 *   once (GeoNames download of 2026-12-20).
 */

/** GeoNames alternate-name row in Spanish. */
export interface SpanishAlternate {
  name: string;
  preferred: boolean;
  colloquial: boolean;
  historic: boolean;
}

/**
 * Places with fewer inhabitants keep their GeoNames name. GeoNames' own "cities15000" tier:
 * below it, Spanish rows that are not plain transliterations are mostly errors, and real Spanish
 * names of such small places are rare.
 */
export const MIN_POPULATION = 15_000;

/** Countries where Spanish is an official language (ISO 3166-1 alpha-2). */
export const SPANISH_SPEAKING = new Set([
  'AR', 'BO', 'CL', 'CO', 'CR', 'CU', 'DO', 'EC', 'ES', 'GQ', 'GT', 'HN', 'MX', 'NI', 'PA', 'PE', 'PR',
  'PY', 'SV', 'UY', 'VE',
]);

/**
 * GeoNames id -> Spanish name; null keeps the GeoNames name. Each entry corrects a Spanish row
 * that names another place, an old or colonial name, a name in another language, or a garbled
 * one; or gives the Spanish name GeoNames lacks for a place in a Spanish-speaking country.
 */
export const PLACE_NAME_ES: Record<string, string | null> = {
  '3553478': 'La Habana', // Havana: GeoNames' Spanish row is not marked preferred
  // Stanley: shown as Puerto Argentino, the Argentine name, also in the English version (the user's
  // decision; SPANISH_NAME_IN_EVERY_LANGUAGE in english-place-names.ts); "Stanley" still finds it.
  '3426691': 'Puerto Argentino',
  '3703443': 'Ciudad de Panamá', // Panama City
  '3463030': 'Foz de Iguazú', // Foz do Iguaçu: GeoNames has "Foz de Iguazu"
  '1816971': null, // Baoding, not "Báoding"
  '1843564': null, // Incheon, not the old romanisation "Inchon"
  '2165087': null, // Gold Coast, not "Costa Dorada"
  '1278994': null, // Prayagraj, not the old name Allahabad
  '964420': null, // Gqeberha, not the old name Port Elizabeth
  '946877': null, // Kariega, not the old name Uitenhage
  '201521': null, // Musanze, not the old name Ruhengeri
  '601594': null, // Türkmenbaşy, not the old name Krasnovodsk
  '692975': null, // Kadiyivka, not the old name Stakhanov
  '1512480': null, // Dashtobod, not the old name Ulyanovo
  '1273626': null, // Medininagar, not the old name Daltonganj
  '1801722': null, // Lüshun, not the old name Port Arthur
  '282615': null, // Nablus, not the biblical Shechem
  '3723779': null, // Jacmel, not the colonial "Yáquimo"
  '3723841': null, // Hinche, not the colonial "Hincha"
  '2553455': null, // Chefchaouen, not the colonial "Xauen"
  '2558545': null, // Al Hoceïma, not the colonial "Villa Alhucemas"
  '3170694': null, // Pinerolo, not the archaic "Peñarol"
  '3165624': null, // Tivoli, not the Latin "Tibur"
  '349653': null, // Şān al Ḩajar al Qiblīyah, not the ancient Tanis
  '1571968': null, // Hoa Lư, not Ninh Binh
  '1183883': null, // Bahawalnagar, not Bahawalpur
  '1528249': null, // Manas, not Jalal-Abad
  '1274195': null, // Chillupār, not Barhalganj
  '2921528': null, // Geldern, not the province "Güeldres"
  '1576303': null, // Lào Cai, not "Laos"
  '3629672': null, // Puerto La Cruz, not "Puerto de La Cruz"
  '3089658': null, // Oświęcim, not the German "Auschwitz"
  '3081046': null, // Ząbkowice Śląskie, not the German "Frankenstein"
  '96205': null, // Halabja, not the German transliteration "Halabdscha"
  '2810878': null, // Werl, not "Werle"
  '2995121': null, // Mauguio, not the Occitan "Melguelh"
  '2296458': null, // Kasoa, not "Oduponkpehe"
  '1701537': null, // Manolo Fortich, not "Maluko"
  '5373492': null, // Jurupa Valley, not "Mira Loma"
  '7874631': null, // Tamuning, not "Maria Christina"
  '295365': null, // Daliyat al-Karmel, not "Ciudad Carmel"
  '8184332': null, // Segev Shalom, not "Shaqib al-Salam"
  '285111': null, // Al-Eizariya, not "Betania (Lázaro)"
  '3184497': null, // Peqin, not "Pekin"
  '5120442': null, // Hell's Kitchen, not "La Cocina del Infierno"
  '353229': null, // 10th of Ramadan City, garbled as "Ciudad del Ramadon 10"
  '1582436': null, // Đồng Xoài, garbled as "Gjong Xoai"
};

/**
 * GeoNames admin1 code -> Spanish name, where GeoNames' Spanish row is in another language
 * (Sachsen, Hessen, Girne), is an old name, names another unit, or is garbled.
 */
export const ADMIN1_NAME_ES: Record<string, string> = {
  'DE.04': 'Hamburgo', // not "Ciudad-estado de Hamburgo"
  'DE.05': 'Hesse',
  'DE.08': 'Renania-Palatinado',
  'DE.09': 'Sarre',
  'DE.13': 'Sajonia',
  'DE.15': 'Turingia',
  'RU.38': 'Krai de Krasnodar',
  'RU.59': 'Krai de Primorie',
  'RU.91': 'Krai de Krasnoyarsk',
  'US.HI': 'Hawái', // as in ITU_NAME_ES
  'CA.05': 'Terranova y Labrador',
  'IN.16': 'Maharashtra',
  'IN.18': 'Meghalaya',
  'IN.35': 'Madhya Pradesh', // not "Pradesh Central"
  'IN.36': 'Uttar Pradesh', // not "Pradesh Septentrional"
  'PH.12': 'Soccsksargen',
  'PH.41': 'Mimaropa',
  'KH.28': 'Preah Sihanouk', // the province, not the city
  'CY.02': 'Kyrenia', // not the Turkish "Girne"
  'EG.05': 'Gharbia',
  'LY.77': 'Trípoli', // not "Tarabulus"
  'KZ.01': 'Almatý',
  'MD.51': 'Gagauzia',
  'NA.28': 'Zambeze', // not the old name Caprivi
  'LB.05': 'Monte Líbano',
  'MA.01': 'Tánger-Tetuán-Alhucemas',
  'OM.02': 'Al Batina Sur',
  'OM.11': 'Al Batina Norte',
  'TR.84': 'Kars', // not "Província de Kars"
  'SI.04': 'Bohinj', // not "Municipalidad del Cayo"
  'SI.C4': 'Slovenske Konjice',
  'SI.L8': 'Slovenska Bistrica',
  'SS.03': 'Jonglei',
  'UZ.01': 'Andiyán',
  'BS.50': 'Ábaco Sur',
  'AG.04': 'Saint John',
  'DO.34': 'Distrito Nacional',
  'VN.11': 'Điện Biên',
  'VN.79': 'Ciudad Ho Chi Minh',
};

/** Spanish spelling: the Spanish alphabet, acute accents and ü, digits and name punctuation. */
const SPANISH_SPELLING = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9 '’.\-()]+$/;
/** English generic words left in a row labelled Spanish ("New Foundland", "Province 4"). */
const ENGLISH_WORD =
  /\b(?:Province|Municipality|County|District|Region|Governorate|Island|Islands|Parish|City|North|South|East|West|Upper|Lower|Township)\b/;
/** Word-for-word translations of French "-sur-" ("Sable sobre Sarthe") and bot-made "X Municipio". */
const NOT_A_NAME = /\bsobre\b|\bMunicipio$/;
/** The kind of unit before a division's name: "Provincia de Córdoba" is shown as "Córdoba". */
const ADMIN_TYPE =
  /^(?:[Pp]rovincia|[Ee]stado|[Rr]egión|[Dd]epartamento|[Cc]antón|[Pp]refectura|[Cc]omunidad [Aa]utónoma|[Cc]omunidad [Ff]oral|[Gg]obernación|[Cc]ondado|[Vv]oivodato|[Pp]arroquia|[Mm]unicipio|[Mm]unicipalidad) (?:del|de las|de los|de la|de) (?=[A-ZÁÉÍÓÚÜÑ])/;

/** English words for the kind of unit, in GeoNames names ("Santa Cruz Department", "Municipality of Bohinj"). */
const ENGLISH_TYPE_SUFFIX =
  / (?:Autonomous )?(?:Region|Department|Province|District|County|Governorate|Oblast|Municipality|Prefecture|Parish|Division|City)$/;
const ENGLISH_TYPE_PREFIX =
  /^(?:Urban )?(?:Region|Department|Province|District|County|Governorate|Municipality|Prefecture|Parish|Republic|State) of (?:the )?/;
const POSITION_ONLY = /^(?:(?:North|South|East|West|Northern|Southern|Eastern|Western|Central|Upper|Lower|Middle|Far|Capital)[\s-]*)+$/;

/** The name without an English word for the kind of unit; the whole name if only a position word would remain. */
export function withoutEnglishType(name: string): string {
  const core = name.replace(ENGLISH_TYPE_PREFIX, '').replace(ENGLISH_TYPE_SUFFIX, '');
  return core && !POSITION_ONLY.test(core) ? core : name;
}

/** Letters that Unicode does not decompose into a base letter and a mark. */
const PLAIN: Record<string, string> = {
  ø: 'o', Ø: 'O', ł: 'l', Ł: 'L', ı: 'i', đ: 'd', Đ: 'D', ß: 'ss', æ: 'ae', Æ: 'Ae', œ: 'oe', Œ: 'Oe',
  þ: 'th', ð: 'd', ħ: 'h',
};

/** Lower case without diacritics, for comparing two spellings of one name. */
export function foldName(s: string): string {
  return s
    .replace(/[øØłŁıđĐßæÆœŒþðħ]/g, (c) => PLAIN[c])
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[’‘ʼ`´]/g, "'")
    .toLowerCase();
}

/** " word word " for whole-word containment tests. */
function wordsOf(s: string): string {
  return ` ${foldName(s).replace(/[^a-z0-9]+/g, ' ').trim()} `;
}

function nonAscii(s: string): number {
  let n = 0;
  for (const c of s) if (c.charCodeAt(0) > 0x7f) n++;
  return n;
}

interface Candidate {
  name: string;
  preferred: boolean;
}

function candidates(alts: readonly SpanishAlternate[], admin: boolean): Candidate[] {
  const out: Candidate[] = [];
  for (const a of alts) {
    if (a.historic || (a.colloquial && !a.preferred)) continue;
    let name = a.name.trim();
    if (!name || !SPANISH_SPELLING.test(name) || ENGLISH_WORD.test(name) || NOT_A_NAME.test(name)) continue;
    if (admin) {
      name = name.replace(ADMIN_TYPE, '').replace(/^[Oo]blast /, 'Óblast ');
      // "óblast de Kursk", "prefectura de Saitama": lower case is right mid-sentence, not as a name.
      name = name.charAt(0).toUpperCase() + name.slice(1);
    } else if (!/^[A-ZÁÉÍÓÚÜÑ0-9]/.test(name)) {
      continue; // a nickname such as "la perla del Adriático"
    }
    out.push({ name, preferred: a.preferred });
  }
  return out;
}

/** `fallback` is the name used when no Spanish row is chosen. */
function choose(original: string, cands: readonly Candidate[], fallback = original): string {
  if (cands.length === 0) return fallback;
  // The GeoNames name itself, with the accents Spanish writes ("Cordoba" -> "Córdoba") or without
  // an English word for the kind of unit ("Los Lagos Region" -> "Los Lagos"). A row that only
  // drops diacritics ("Kuldiga" for Kuldīga) leaves the GeoNames name.
  const folded = foldName(original);
  const core = foldName(withoutEnglishType(original));
  const same = cands.filter((c) => [folded, core].includes(foldName(c.name)));
  if (same.length > 0) {
    const best = same.find((c) => c.preferred) ?? same.reduce((a, b) => (nonAscii(b.name) > nonAscii(a.name) ? b : a));
    if (foldName(best.name) !== folded) return best.name;
    return nonAscii(best.name) > nonAscii(original) ? best.name : original;
  }
  // A translation: not just a longer or shorter form of the GeoNames name.
  const w = wordsOf(original);
  const translations = cands.filter((c) => {
    const cw = wordsOf(c.name);
    return !cw.includes(w) && !w.includes(cw);
  });
  return (translations.find((c) => c.preferred) ?? translations[0])?.name ?? fallback;
}

/** Spanish name of a populated place; the GeoNames name when there is no reliable one. */
export function spanishPlaceName(
  geonameId: string,
  original: string,
  country: string,
  population: number,
  alts: readonly SpanishAlternate[] = [],
): string {
  if (geonameId in PLACE_NAME_ES) return PLACE_NAME_ES[geonameId] ?? original;
  if (population < MIN_POPULATION) return original;
  let cands = candidates(alts, false);
  if (SPANISH_SPEAKING.has(country)) cands = cands.filter((c) => c.preferred);
  return choose(original, cands);
}

/** Spanish name of a first-level division (state, province, region). */
export function spanishAdmin1Name(code: string, original: string, alts: readonly SpanishAlternate[] = []): string {
  return ADMIN1_NAME_ES[code] ?? choose(original, candidates(alts, true), withoutEnglishType(original));
}

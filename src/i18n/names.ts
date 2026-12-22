/**
 * Spanish display names for languages, countries, stations and target areas.
 *
 * Station names: official names are kept; well-known international broadcasters are shown with
 * the Spanish name they use in their own Spanish-language services or that is customary in
 * Spanish-speaking countries.
 */
import { ISO_NAME_ES, ITU_NAME_ES, ITU_TO_ISO } from '../data/codes/countries';
import { RE_MODE_MARKER } from '../data/classify';
import type { LanguageInfo } from '../data/types';

const LOCALE = 'es-419';

/** Curated Spanish names for EiBi language codes (most frequent first). */
const LANG_ES: Record<string, string> = {
  M: 'Chino mandarín', E: 'Inglés', S: 'Castellano', F: 'Francés', R: 'Ruso', VN: 'Vietnamita',
  K: 'Coreano', TB: 'Tibetano', J: 'Japonés', D: 'Alemán', A: 'Árabe', PS: 'Pastún', UI: 'Uigur',
  DR: 'Darí', P: 'Portugués', FS: 'Persa', CA: 'Cantonés', MO: 'Mongol', NL: 'Neerlandés',
  AM: 'Chino amoy', KZ: 'Kazajo', T: 'Tailandés', HA: 'Hausa', RO: 'Rumano', BR: 'Birmano',
  I: 'Italiano', IN: 'Indonesio', HK: 'Chino hakka', HI: 'Hindi', TU: 'Turco', AH: 'Amárico',
  SO: 'Somalí', OO: 'Oromo', SWA: 'Suajili', UR: 'Urdu', TIG: 'Tigriña', KH: 'Jemer', Q: 'Quechua',
  TAM: 'Tamil', NE: 'Nepalí', BE: 'Bengalí', UK: 'Ucraniano', FI: 'Finés', EO: 'Esperanto',
  LAO: 'Lao', TAG: 'Tagalo', CR: 'Criollo haitiano', SR: 'Serbio', SUD: 'Árabe sudanés',
  GR: 'Griego', SEF: 'Judeoespañol', NO: 'Noruego', KHA: 'Tibetano kham', HU: 'Húngaro',
  ML: 'Malayo', KNK: 'Kinyarwanda y kirundi', BU: 'Búlgaro', KG: 'Kirguís', SHA: 'Shan',
  BSL: 'Bislama', CZ: 'Checo', Ros: 'Rezo del rosario (idioma no indicado)', AMD: 'Tibetano amdo', SI: 'Cingalés', HR: 'Croata',
  KNU: 'Kanuri', TL: 'Tai lue', LIS: 'Lisu', LAH: 'Lahu', MAN: 'Mandinga', JV: 'Javanés',
  FU: 'Fula', KA: 'Karen', AFG: 'Pastún y darí', ARO: 'Arrumano', BM: 'Bambara', MSY: 'Malgache',
  TN: 'Tai nüa', KC: 'Kachin', AR: 'Armenio', HUI: 'Chino huizhou', MON: 'Mon', RAK: 'Rakhine',
  AFA: 'Afar', TEL: 'Telugu', SUN: 'Sundanés', HMW: 'Hmong blanco', DZ: 'Dzongkha', SK: 'Eslovaco',
  AL: 'Albanés', PO: 'Polaco', YI: 'Yi', C: 'Chino', KYH: 'Kayah', UM: 'Umbundu', CHE: 'Checheno',
  KAM: 'Kambaata', SLT: 'Silte', SD: 'Sindhi', BC: 'Baluchi', MIE: 'Mien', YUN: 'Lenguas de Yunnan',
  RUM: 'Palaung', SHT: 'Shan khamti', KUR: 'Kurukh', BAJ: 'Bajau', LB: 'Lun bawang', ROH: 'Rohinyá',
  HMB: 'Hmong azul', LIN: 'Lingala', L: 'Latín', KUN: 'Kunama', KAN: 'Canarés', PJ: 'Panyabí',
  MAL: 'Malayalam', TGR: 'Tigré', FUR: 'Fur', LTO: 'Liturgia oriental', GZ: 'Geez', DA: 'Danés',
  COF: 'Cofán', WAO: 'Huaorani', CHA: 'Chachi', SUA: 'Shuar', YAO: 'Yao', SGA: 'Tsonga',
  KOK: 'Shan kokang', KWA: 'Kuanyama', UD: 'Udmurto', SWE: 'Sueco', SV: 'Esloveno',
  LT: 'Lituano', LV: 'Letón', BY: 'Bielorruso', GE: 'Georgiano', AZ: 'Azerí', UZ: 'Uzbeko',
  TJ: 'Tayiko', TK: 'Turcomano', KU: 'Kurdo', MA: 'Maltés', GU: 'Guyaratí', OR: 'Odia',
  XH: 'Xhosa', AF: 'Afrikáans', IS: 'Islandés', GL: 'Gallego', CT: 'Catalán', AY: 'Aimara',
  GUA: 'Guaraní', CEB: 'Cebuano', ZH: 'Zhuang', LU: 'Lunda', SHO: 'Shona', NDE: 'Ndebele',
  TO: 'Tongano', '-MX': 'Música',
};

const displayLang = safeDisplayNames('language');
const displayRegion = safeDisplayNames('region');

function safeDisplayNames(type: 'language' | 'region'): Intl.DisplayNames | null {
  try {
    return new Intl.DisplayNames([LOCALE, 'es'], { type, fallback: 'none' });
  } catch {
    return null;
  }
}

function capitalize(s: string): string {
  return s ? s.charAt(0).toLocaleUpperCase(LOCALE) + s.slice(1) : s;
}

/** Spanish name of one EiBi language code; never returns an empty string for a non-empty code. */
export function languageName(code: string, info?: LanguageInfo): string {
  const curated = LANG_ES[code];
  if (curated) return curated;
  if (info?.iso && displayLang) {
    try {
      const n = displayLang.of(info.iso);
      if (n && n.toLowerCase() !== info.iso) return capitalize(n);
    } catch {
      /* unsupported code */
    }
  }
  if (info?.en) return info.en.split(/[:(/]/)[0].trim();
  return code;
}

function lowerFirst(s: string): string {
  return s ? s.charAt(0).toLocaleLowerCase(LOCALE) + s.slice(1) : s;
}

/**
 * "Inglés y francés", "Castellano, quechua y aimara", "Francés e inglés"; with `midSentence`,
 * "inglés y francés".
 * Only the first letter of each name is lowered, so names such as "Lenguas de Yunnan" keep their
 * proper nouns.
 */
export function languageList(codes: string[], table: Record<string, LanguageInfo>, midSentence = false): string {
  const names = codes.map((c, i) => {
    const n = languageName(c, table[c]);
    return i === 0 && !midSentence ? n : lowerFirst(n);
  });
  if (names.length <= 1) return names[0] ?? '';
  const last = names[names.length - 1];
  // "y" becomes "e" before an /i/ sound: "francés e inglés", "árabe e hindi" (but "y hielo").
  const and = /^(i|hi(?!e))/i.test(last) ? 'e' : 'y';
  return `${names.slice(0, -1).join(', ')} ${and} ${last}`;
}

export function isSpanish(codes: string[]): boolean {
  return codes.includes('S');
}

/** Spanish name of an ISO 3166-1 alpha-2 country, as used in Argentina; undefined if unknown. */
export function isoCountryName(iso: string): string | undefined {
  const special = ISO_NAME_ES[iso];
  if (special) return special;
  try {
    return displayRegion?.of(iso) || undefined;
  } catch {
    return undefined;
  }
}

/** Spanish country name for an ITU-style code. */
export function countryName(itu: string, fallbackEn?: string): string {
  const special = ITU_NAME_ES[itu];
  if (special) return special;
  const iso = ITU_TO_ISO[itu];
  return (iso ? isoCountryName(iso) : undefined) ?? fallbackEn ?? itu;
}

/** Exact EiBi name -> Spanish display name. */
const STATION_ES: Record<string, string> = {
  'China Radio Int.': 'Radio Internacional de China',
  'Voice of Korea': 'La Voz de Corea',
  'LRA36 RN Arcangel': 'LRA36 Radio Nacional Arcángel San Gabriel (Antártida Argentina)',
  'Voice of Korea KCBS': 'La Voz de Corea (KCBS)',
  'Voice of America': 'La Voz de América',
  'VoA Radio Ashna': 'La Voz de América – Radio Ashna',
  'Radio Exterior España': 'Radio Exterior de España',
  'Radio Romania Int.': 'Radio Rumania Internacional',
  'Radio Vaticana': 'Radio Vaticano',
  'Radio Taiwan Int.': 'Radio Taiwán Internacional',
  'Adventist World Radio': 'Radio Mundial Adventista',
  'Radio France Int.': 'Radio Francia Internacional',
  'Voice of Vietnam': 'La Voz de Vietnam',
  'Voice of Vietnam 1': 'La Voz de Vietnam 1',
  'NHK Radio Japan': 'NHK World Radio Japón',
  'NHK World Radio Japan': 'NHK World Radio Japón',
  'Voice of Turkey': 'La Voz de Turquía',
  'AIR Akashvani Ext.Sce': 'All India Radio (servicio exterior)',
  'Voice of Indonesia': 'La Voz de Indonesia',
  'WRMI Radio Miami Int.': 'WRMI Radio Miami Internacional',
  'Radio Marti': 'Radio Martí',
  'HCJB Voice of Andes': 'HCJB La Voz de los Andes',
  'Radio Prague': 'Radio Praga',
  'Radio Slovakia Int.': 'Radio Eslovaquia Internacional',
  'RNZ Pacific': 'RNZ Pacific (Radio Nueva Zelanda)',
  'IRIB Voice of I.R.Iran': 'La Voz de la República Islámica de Irán',
  'Xinjiang RTV': 'Radio y Televisión de Xinjiang',
  'Xizang RTV': 'Radio del Tíbet (Xizang)',
  'Radio Free Asia': 'Radio Asia Libre',
  'Voice of Tibet': 'La Voz del Tíbet',
  'R.Argentina al Exterior': 'RAE Argentina al Mundo',
  'RAE Argentina al Mundo': 'RAE Argentina al Mundo',
  'CNR 2 China Business R.': 'Radio Nacional de China 2 (Economía)',
  'CNR5 Cross-Strait Radio': 'Radio Nacional de China 5 (Estrecho de Taiwán)',
  'CNR 7 Greater Bay Area': 'Radio Nacional de China 7 (Gran Bahía)',
  'China National Radio': 'Radio Nacional de China',
  'Yunnan Radio Int.': 'Radio Internacional de Yunnan',
  'Beibu Bay Radio': 'Radio Bahía de Beibu',
  'Radio Thailand': 'Radio Tailandia',
  'Voice of Nigeria': 'La Voz de Nigeria',
  'Radio Ukraine Int.': 'Radio Ucrania Internacional',
  'Radio Kuwait': 'Radio Kuwait',
  'Radio Mali': 'Radio Malí',
  'Radio Vanuatu': 'Radio Vanuatu',
  'Radio Delta Int.': 'Radio Delta Internacional',
  'Radio Educación': 'Radio Educación (México)',
  'Rádio Nacional Amazônia': 'Rádio Nacional da Amazônia',
  'PBS Yunnan Minority Sce': 'Radio de Yunnan (servicio en lenguas minoritarias)',
  'Sichuan Ethnic Radio': 'Radio Étnica de Sichuan',
  'Solomon Islands B.C.': 'Radio de las Islas Salomón',
  'Radio Nikkei 1': 'Radio Nikkei 1',
  'Radio Nikkei 2': 'Radio Nikkei 2',
  'Myanma Radio': 'Radio Myanmar',
  'Radyo Pilipinas': 'Radyo Pilipinas (Filipinas)',
  'Radio Sakha': 'Radio Sajá',
};

/** Spanish display name for a station, keeping official names where no customary name exists. */
export function stationDisplayName(name: string): string {
  const curated = STATION_ES[name];
  if (curated) return curated;
  let m = /^China National Radio (\d+)$/.exec(name);
  if (m) return `Radio Nacional de China ${m[1]}`;
  m = /^CNR ?(\d+)\s+(.*)$/.exec(name);
  if (m) return `Radio Nacional de China ${m[1]}`;
  return name
    .replace(RE_MODE_MARKER, '') // shown as the reception mode instead
    .replace(/^#/, '')
    .replace(/^R\.\s?/, 'Radio ')
    .replace(/\bBc\.(\s?Sta(tion|\.))?/g, (_, s?: string) => (s ? 'Broadcasting Station' : 'Broadcasting'))
    .replace(/\bInt\.$/, 'International')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Spanish descriptions of EiBi target-area codes (used only in the details view). */
const TARGET_ES: Record<string, string> = {
  Af: 'África', Am: 'América', As: 'Asia', Car: 'el Caribe', Cau: 'el Cáucaso',
  CIS: 'la ex Unión Soviética', CNA: 'el centro de América del Norte',
  ENA: 'el este de América del Norte', Eu: 'Europa', FE: 'el Lejano Oriente', Glo: 'todo el mundo',
  In: 'el subcontinente indio', LAm: 'América Latina', ME: 'Oriente Medio',
  NAO: 'el Atlántico Norte', Oc: 'Oceanía', SAO: 'el Atlántico Sur', SEA: 'el Sudeste Asiático',
  SEE: 'el sudeste de Europa', Sib: 'Siberia', Tib: 'el Tíbet', WIO: 'el oeste del océano Índico',
  WNA: 'el oeste de América del Norte', NAm: 'América del Norte', SAm: 'América del Sur',
  CAm: 'América Central', EAf: 'África oriental', WAf: 'África occidental', NAf: 'África del Norte',
  SAf: 'África austral', CAf: 'África central', EEu: 'Europa del Este', WEu: 'Europa occidental',
  NEu: 'el norte de Europa', SEu: 'el sur de Europa', CEu: 'Europa central', SAs: 'el sur de Asia',
  CAs: 'Asia central', NAs: 'el norte de Asia', EAs: 'Asia oriental', WAs: 'Asia occidental',
  NIn: 'el norte de la India', SIn: 'el sur de la India', NOc: 'el norte de Oceanía',
  SOc: 'el sur de Oceanía', EOc: 'el este de Oceanía', WOc: 'el oeste de Oceanía',
  Tas: 'Tasmania', NE: 'el noreste', NW: 'el noroeste', SE: 'el sudeste', SW: 'el sudoeste',
};

export function targetName(code: string): string {
  if (!code) return '';
  if (TARGET_ES[code]) return TARGET_ES[code];
  if (ITU_TO_ISO[code] !== undefined || ITU_NAME_ES[code]) return countryName(code);
  return code;
}

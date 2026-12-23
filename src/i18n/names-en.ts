/**
 * English display names for languages, countries, stations and target areas: the English
 * counterparts of the tables in names.ts, used when the interface is in English.
 *
 * The islands Argentina claims in the South Atlantic keep their Argentine names in English too
 * (the user's decision): see ISO_NAME_ALL and ITU_NAME_ALL in src/data/codes/countries.ts.
 */

/** Curated English names for EiBi language codes (the same codes as LANG_ES). */
export const LANG_EN: Record<string, string> = {
  M: 'Mandarin Chinese', E: 'English', S: 'Spanish', F: 'French', R: 'Russian', VN: 'Vietnamese',
  K: 'Korean', TB: 'Tibetan', J: 'Japanese', D: 'German', A: 'Arabic', PS: 'Pashto', UI: 'Uyghur',
  DR: 'Dari', P: 'Portuguese', FS: 'Persian', CA: 'Cantonese', MO: 'Mongolian', NL: 'Dutch',
  AM: 'Amoy Chinese', KZ: 'Kazakh', T: 'Thai', HA: 'Hausa', RO: 'Romanian', BR: 'Burmese',
  I: 'Italian', IN: 'Indonesian', HK: 'Hakka Chinese', HI: 'Hindi', TU: 'Turkish', AH: 'Amharic',
  SO: 'Somali', OO: 'Oromo', SWA: 'Swahili', UR: 'Urdu', TIG: 'Tigrinya', KH: 'Khmer', Q: 'Quechua',
  TAM: 'Tamil', NE: 'Nepali', BE: 'Bengali', UK: 'Ukrainian', FI: 'Finnish', EO: 'Esperanto',
  LAO: 'Lao', TAG: 'Tagalog', CR: 'Haitian Creole', SR: 'Serbian', SUD: 'Sudanese Arabic',
  GR: 'Greek', SEF: 'Judaeo-Spanish', NO: 'Norwegian', KHA: 'Kham Tibetan', HU: 'Hungarian',
  ML: 'Malay', KNK: 'Kinyarwanda and Kirundi', BU: 'Bulgarian', KG: 'Kyrgyz', SHA: 'Shan',
  BSL: 'Bislama', CZ: 'Czech', Ros: 'Rosary prayer (language not given)', AMD: 'Amdo Tibetan', SI: 'Sinhala', HR: 'Croatian',
  KNU: 'Kanuri', TL: 'Tai Lue', LIS: 'Lisu', LAH: 'Lahu', MAN: 'Mandinka', JV: 'Javanese',
  FU: 'Fula', KA: 'Karen', AFG: 'Pashto and Dari', ARO: 'Aromanian', BM: 'Bambara', MSY: 'Malagasy',
  TN: 'Tai Nüa', KC: 'Kachin', AR: 'Armenian', HUI: 'Huizhou Chinese', MON: 'Mon', RAK: 'Rakhine',
  AFA: 'Afar', TEL: 'Telugu', SUN: 'Sundanese', HMW: 'White Hmong', DZ: 'Dzongkha', SK: 'Slovak',
  AL: 'Albanian', PO: 'Polish', YI: 'Yi', C: 'Chinese', KYH: 'Kayah', UM: 'Umbundu', CHE: 'Chechen',
  KAM: 'Kambaata', SLT: 'Silte', SD: 'Sindhi', BC: 'Baluchi', MIE: 'Mien', YUN: 'Yunnan languages',
  RUM: 'Palaung', SHT: 'Khamti Shan', KUR: 'Kurukh', BAJ: 'Bajau', LB: 'Lun Bawang', ROH: 'Rohingya',
  HMB: 'Blue Hmong', LIN: 'Lingala', L: 'Latin', KUN: 'Kunama', KAN: 'Kannada', PJ: 'Punjabi',
  MAL: 'Malayalam', TGR: 'Tigre', FUR: 'Fur', LTO: 'Eastern liturgy', GZ: 'Ge’ez', DA: 'Danish',
  COF: 'Cofán', WAO: 'Waorani', CHA: 'Chachi', SUA: 'Shuar', YAO: 'Yao', SGA: 'Tsonga',
  KOK: 'Kokang Shan', KWA: 'Kwanyama', UD: 'Udmurt', SWE: 'Swedish', SV: 'Slovenian',
  LT: 'Lithuanian', LV: 'Latvian', BY: 'Belarusian', GE: 'Georgian', AZ: 'Azerbaijani', UZ: 'Uzbek',
  TJ: 'Tajik', TK: 'Turkmen', KU: 'Kurdish', MA: 'Maltese', GU: 'Gujarati', OR: 'Odia',
  XH: 'Xhosa', AF: 'Afrikaans', IS: 'Icelandic', GL: 'Galician', CT: 'Catalan', AY: 'Aymara',
  GUA: 'Guarani', CEB: 'Cebuano', ZH: 'Zhuang', LU: 'Lunda', SHO: 'Shona', NDE: 'Ndebele',
  TO: 'Tongan', '-MX': 'Music',
};

/**
 * English country names where the browser's form is abbreviated or unusual (by ISO 3166-1 alpha-2
 * code). The browser's "&" and "St." are also written out (isoCountryName).
 */
export const ISO_NAME_EN: Record<string, string> = {
  CD: 'DR Congo',
  CG: 'Republic of the Congo',
  HK: 'Hong Kong',
  MO: 'Macao',
  MM: 'Myanmar',
  UM: 'US Outlying Islands',
  VI: 'US Virgin Islands',
  VC: 'Saint Vincent and the Grenadines',
};

/** English names for the ITU codes of ITU_NAME_ES (territories, and codes that are not countries). */
export const ITU_NAME_EN: Record<string, string> = {
  ALS: 'Alaska (USA)',
  HWA: 'Hawaii (USA)',
  AZR: 'Azores (Portugal)',
  MDR: 'Madeira (Portugal)',
  CNR: 'Canary Islands (Spain)',
  CEU: 'Ceuta (Spain)',
  MEL: 'Melilla (Spain)',
  KAL: 'Kaliningrad (Russia)',
  GPG: 'Galápagos (Ecuador)',
  PAQ: 'Easter Island (Chile)',
  JUF: 'Juan Fernández Islands (Chile)',
  SAP: 'San Andrés and Providencia (Colombia)',
  CG7: 'Guantánamo Bay',
  CLA: 'Clandestine station',
  IW: 'International waters',
  UN: 'United Nations',
  XUU: 'Unidentified country',
  CAB: 'Cabinda (Angola)',
  IWA: 'Ogasawara Islands (Japan)',
  PRV: 'Okinotorishima (Japan)',
  ROD: 'Rodrigues (Mauritius)',
  MRN: 'Marion and Prince Edward Islands (South Africa)',
  BIO: 'Diego Garcia (British Indian Ocean Territory)',
  ATN: 'Netherlands Antilles',
  XBY: 'Abyei',
  XSP: 'Spratly Islands',
  XGZ: 'Gaza Strip',
  XWB: 'West Bank',
  SVB: 'Svalbard (Norway)',
  JMY: 'Jan Mayen (Norway)',
  PHX: 'Phoenix Islands (Kiribati)',
};

/** Exact EiBi name -> English display name (the same names as STATION_ES, where English differs from EiBi). */
export const STATION_EN: Record<string, string> = {
  'Voice of Korea KCBS': 'Voice of Korea (KCBS)',
  'LRA36 RN Arcangel': 'LRA36 Radio Nacional Arcángel San Gabriel (Argentine Antarctica)',
  'VoA Radio Ashna': 'Voice of America – Radio Ashna',
  'Radio Exterior España': 'Radio Exterior de España',
  'Radio Vaticana': 'Vatican Radio',
  'NHK Radio Japan': 'NHK World Radio Japan',
  'AIR Akashvani Ext.Sce': 'All India Radio (External Services)',
  'Radio Marti': 'Radio Martí',
  'HCJB Voice of Andes': 'HCJB Voice of the Andes',
  'RNZ Pacific': 'RNZ Pacific (Radio New Zealand)',
  'IRIB Voice of I.R.Iran': 'Voice of the Islamic Republic of Iran',
  'Xinjiang RTV': 'Xinjiang Radio and Television',
  'Xizang RTV': 'Tibet Radio (Xizang)',
  'R.Argentina al Exterior': 'RAE Argentina al Mundo',
  'RAE Argentina al Mundo': 'RAE Argentina al Mundo',
  'CNR 2 China Business R.': 'China National Radio 2 (China Business Radio)',
  'CNR5 Cross-Strait Radio': 'China National Radio 5 (Cross-Strait Radio)',
  'CNR 7 Greater Bay Area': 'China National Radio 7 (Greater Bay Area)',
  'Radio Educación': 'Radio Educación (Mexico)',
  'Rádio Nacional Amazônia': 'Rádio Nacional da Amazônia',
  'PBS Yunnan Minority Sce': 'Yunnan Radio (minority languages service)',
  'Solomon Islands B.C.': 'Solomon Islands Broadcasting Corporation',
  'Radyo Pilipinas': 'Radyo Pilipinas (Philippines)',
};

/** English names of EiBi target-area codes (the same codes as TARGET_ES; shown in the details only). */
export const TARGET_EN: Record<string, string> = {
  Af: 'Africa', Am: 'The Americas', As: 'Asia', Car: 'Caribbean', Cau: 'Caucasus',
  CIS: 'Former Soviet Union', CNA: 'Central North America',
  ENA: 'Eastern North America', Eu: 'Europe', FE: 'Far East', Glo: 'Worldwide',
  In: 'Indian subcontinent', LAm: 'Latin America', ME: 'Middle East',
  NAO: 'North Atlantic', Oc: 'Oceania', SAO: 'South Atlantic', SEA: 'South-East Asia',
  SEE: 'South-eastern Europe', Sib: 'Siberia', Tib: 'Tibet', WIO: 'Western Indian Ocean',
  WNA: 'Western North America', NAm: 'North America', SAm: 'South America',
  CAm: 'Central America', EAf: 'East Africa', WAf: 'West Africa', NAf: 'North Africa',
  SAf: 'Southern Africa', CAf: 'Central Africa', EEu: 'Eastern Europe', WEu: 'Western Europe',
  NEu: 'Northern Europe', SEu: 'Southern Europe', CEu: 'Central Europe', SAs: 'South Asia',
  CAs: 'Central Asia', NAs: 'North Asia', EAs: 'East Asia', WAs: 'West Asia',
  NIn: 'Northern India', SIn: 'Southern India', NOc: 'Northern Oceania',
  SOc: 'Southern Oceania', EOc: 'Eastern Oceania', WOc: 'Western Oceania',
  Tas: 'Tasmania', NE: 'North-east', NW: 'North-west', SE: 'South-east', SW: 'South-west',
};

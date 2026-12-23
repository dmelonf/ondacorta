/**
 * Mapping from the ITU-style country codes used by EiBi (and HFCC) to ISO 3166-1 alpha-2 codes,
 * used to derive Unicode flag emojis and localized country names (Intl.DisplayNames).
 *
 * Territories that are part of another country (Alaska, Azores, Canary Islands, ...) map to the
 * flag of the sovereign state unless Unicode has a dedicated flag (e.g. IC Canary Islands,
 * AC Ascension, TA Tristan da Cunha, EA Ceuta & Melilla). Codes without a meaningful flag map
 * to null.
 */
export const ITU_TO_ISO: Record<string, string | null> = {
  ABW: 'AW', AFG: 'AF', AFS: 'ZA', AGL: 'AO', AIA: 'AI', ALB: 'AL', ALG: 'DZ', ALS: 'US', AMS: 'TF',
  AND: 'AD', AOE: 'EH', ARG: 'AR', ARM: 'AM', ARS: 'SA', ASC: 'AC', ATA: 'AQ', ATG: 'AG', ATN: 'CW',
  AUS: 'AU', AUT: 'AT', AZE: 'AZ', AZR: 'PT', B: 'BR', BAH: 'BS', BDI: 'BI', BEL: 'BE', BEN: 'BJ',
  BER: 'BM', BES: 'BQ', BFA: 'BF', BGD: 'BD', BHR: 'BH', BIH: 'BA', BIO: 'IO', BLM: 'BL', BLR: 'BY',
  BLZ: 'BZ', BOL: 'BO', BOT: 'BW', BRB: 'BB', BRU: 'BN', BTN: 'BT', BUL: 'BG', BVT: 'BV', CAB: 'AO',
  CAF: 'CF', CAN: 'CA', CBG: 'KH', CEU: 'EA', CG7: 'US', CHL: 'CL', CHN: 'CN', CHR: 'CX', CKH: 'CK',
  CLA: null, CLM: 'CO', CLN: 'LK', CME: 'CM', CNR: 'IC', COD: 'CD', COG: 'CG', COM: 'KM', CPT: 'CP',
  CPV: 'CV', CRO: 'TF', CTI: 'CI', CTR: 'CR', CUB: 'CU', CUW: 'CW', CVA: 'VA', CYM: 'KY', CYP: 'CY',
  CZE: 'CZ', D: 'DE', DJI: 'DJ', DMA: 'DM', DNK: 'DK', DOM: 'DO', E: 'ES', EGY: 'EG', EQA: 'EC',
  ERI: 'ER', EST: 'EE', ETH: 'ET', EUR: 'TF', F: 'FR', FIN: 'FI', FJI: 'FJ', FLK: 'FK', FRO: 'FO',
  FSM: 'FM', G: 'GB', GAB: 'GA', GEO: 'GE', GHA: 'GH', GIB: 'GI', GLP: 'GP', GMB: 'GM', GNB: 'GW',
  GNE: 'GQ', GPG: 'EC', GRC: 'GR', GRD: 'GD', GRL: 'GL', GTM: 'GT', GUF: 'GF', GUI: 'GN', GUM: 'GU',
  GUY: 'GY', HKG: 'HK', HMD: 'HM', HND: 'HN', HNG: 'HU', HOL: 'NL', HRV: 'HR', HTI: 'HT', HWA: 'US',
  HWL: 'UM', I: 'IT', ICO: 'CC', IND: 'IN', INS: 'ID', IRL: 'IE', IRN: 'IR', IRQ: 'IQ', ISL: 'IS',
  ISR: 'IL', IW: null, IWA: 'JP', J: 'JP', JAR: 'UM', JDN: 'TF', JMC: 'JM', JMY: 'SJ', JON: 'UM',
  JOR: 'JO', JUF: 'CL', KAL: 'RU', KAZ: 'KZ', KEN: 'KE', KER: 'TF', KGZ: 'KG', KIR: 'KI', KNA: 'KN',
  KOR: 'KR', KOS: 'XK', KRE: 'KP', KWT: 'KW', LAO: 'LA', LBN: 'LB', LBR: 'LR', LBY: 'LY', LCA: 'LC',
  LIE: 'LI', LSO: 'LS', LTU: 'LT', LUX: 'LU', LVA: 'LV', MAC: 'MO', MAF: 'MF', MAU: 'MU', MCO: 'MC',
  MDA: 'MD', MDG: 'MG', MDR: 'PT', MDW: 'UM', MEL: 'EA', MEX: 'MX', MHL: 'MH', MKD: 'MK', MLA: 'MY',
  MLD: 'MV', MLI: 'ML', MLT: 'MT', MNE: 'ME', MNG: 'MN', MOZ: 'MZ', MRA: 'MP', MRC: 'MA', MRN: 'ZA',
  MRT: 'MQ', MSR: 'MS', MTN: 'MR', MWI: 'MW', MYA: 'MM', MYT: 'YT', NCG: 'NI', NCL: 'NC', NFK: 'NF',
  NGR: 'NE', NIG: 'NG', NIU: 'NU', NMB: 'NA', NOR: 'NO', NPL: 'NP', NRU: 'NR', NZL: 'NZ', OCE: 'PF',
  OMA: 'OM', PAK: 'PK', PAQ: 'CL', PHL: 'PH', PHX: 'KI', PLM: 'UM', PLW: 'PW', PNG: 'PG', PNR: 'PA',
  POL: 'PL', POR: 'PT', PRG: 'PY', PRU: 'PE', PRV: 'JP', PSE: 'PS', PTC: 'PN', PTR: 'PR', QAT: 'QA',
  REU: 'RE', ROD: 'MU', ROU: 'RO', RRW: 'RW', RUS: 'RU', S: 'SE', SAP: 'CO', SDN: 'SD', SEN: 'SN',
  SEY: 'SC', SGA: 'GS', SHN: 'SH', SLM: 'SB', SLV: 'SV', SMA: 'AS', SMO: 'WS', SMR: 'SM', SNG: 'SG',
  SOK: 'AQ', SOM: 'SO', SPM: 'PM', SRB: 'RS', SRL: 'SL', SSD: 'SS', SSI: 'GS', STP: 'ST', SUI: 'CH',
  SUR: 'SR', SVB: 'SJ', SVK: 'SK', SVN: 'SI', SWZ: 'SZ', SXM: 'SX', SYR: 'SY', TCA: 'TC', TCD: 'TD',
  TGO: 'TG', THA: 'TH', TJK: 'TJ', TKL: 'TK', TKM: 'TM', TLS: 'TL', TON: 'TO', TRC: 'TA', TRD: 'TT',
  TUN: 'TN', TUR: 'TR', TUV: 'TV', TWN: 'TW', TZA: 'TZ', UAE: 'AE', UGA: 'UG', UKR: 'UA', UN: 'UN',
  URG: 'UY', USA: 'US', UZB: 'UZ', VCT: 'VC', VEN: 'VE', VIR: 'VI', VRG: 'VG', VTN: 'VN', VUT: 'VU',
  WAK: 'UM', WAL: 'WF', XBY: null, XGZ: 'PS', XSP: null, XUU: null, XWB: 'PS', YEM: 'YE', ZMB: 'ZM',
  ZWE: 'ZW',
};

/**
 * Names shown in every interface language: the Argentine names of the islands Argentina claims in
 * the South Atlantic (the user's decision). Browsers' Spanish data may add "(Islas Falkland)" and
 * spell "Georgia del Sur y Sándwich del Sur"; their English data says "Falkland Islands". By ISO
 * 3166-1 alpha-2 code, and by ITU code below.
 */
export const ISO_NAME_ALL: Record<string, string> = {
  FK: 'Islas Malvinas',
  GS: 'Islas Georgias del Sur y Sandwich del Sur',
};
export const ITU_NAME_ALL: Record<string, string> = {
  SOK: 'Islas Orcadas del Sur',
  SSI: 'Islas Sandwich del Sur',
  SGA: 'Islas Georgias del Sur',
};

/**
 * Spanish country names as used in Argentina, where the browser's Intl data may give another form
 * (by ISO 3166-1 alpha-2 code). Used for both station countries and the location search.
 */
export const ISO_NAME_ES: Record<string, string> = {
  // Browsers without Latin American Spanish data would say "Rumanía".
  RO: 'Rumania',
};

/**
 * Spanish names for codes that are not sovereign states, or whose ISO name would be misleading
 * (e.g. Alaska would otherwise be shown as "Estados Unidos" without qualification). The English
 * ones are ITU_NAME_EN in src/i18n/names-en.ts.
 */
export const ITU_NAME_ES: Record<string, string> = {
  ALS: 'Alaska (EE. UU.)',
  HWA: 'Hawái (EE. UU.)',
  AZR: 'Azores (Portugal)',
  MDR: 'Madeira (Portugal)',
  CNR: 'Islas Canarias (España)',
  CEU: 'Ceuta (España)',
  MEL: 'Melilla (España)',
  KAL: 'Kaliningrado (Rusia)',
  GPG: 'Galápagos (Ecuador)',
  PAQ: 'Isla de Pascua (Chile)',
  JUF: 'Islas Juan Fernández (Chile)',
  SAP: 'San Andrés y Providencia (Colombia)',
  CG7: 'Bahía de Guantánamo',
  CLA: 'Emisora clandestina',
  IW: 'Aguas internacionales',
  UN: 'Naciones Unidas',
  XUU: 'País sin identificar',
  CAB: 'Cabinda (Angola)',
  IWA: 'Islas Ogasawara (Japón)',
  PRV: 'Okinotorishima (Japón)',
  ROD: 'Rodrigues (Mauricio)',
  MRN: 'Islas Marion y Príncipe Eduardo (Sudáfrica)',
  BIO: 'Diego García (Territorio Británico del Océano Índico)',
  ATN: 'Antillas Neerlandesas',
  XBY: 'Abyei',
  XSP: 'Islas Spratly',
  XGZ: 'Franja de Gaza',
  XWB: 'Cisjordania',
  SVB: 'Svalbard (Noruega)',
  JMY: 'Jan Mayen (Noruega)',
  PHX: 'Islas Fénix (Kiribati)',
};

/**
 * Territories shown with another country's flag: the islands Argentina claims in the South
 * Atlantic carry the Argentine flag (the user's decision), in every language.
 */
const FLAG_OF: Record<string, string> = { FK: 'AR', GS: 'AR' };

/** Unicode regional-indicator flag for an ISO 3166-1 alpha-2 code. */
export function flagEmoji(iso2: string | null | undefined): string {
  if (!iso2 || !/^[A-Z]{2}$/.test(iso2)) return '';
  const cc = FLAG_OF[iso2] ?? iso2;
  const base = 0x1f1e6;
  return String.fromCodePoint(base + cc.charCodeAt(0) - 65, base + cc.charCodeAt(1) - 65);
}

/** Flag for an ITU-style code; a neutral radio symbol when no flag applies. */
export function flagForItu(itu: string): string {
  if (itu === 'IW') return '🌊';
  const iso = ITU_TO_ISO[itu];
  return iso ? flagEmoji(iso) : '📻';
}

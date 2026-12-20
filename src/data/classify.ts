/**
 * Classification of schedule entries into ordinary broadcasts and other signals.
 *
 * EiBi documents a "90 + persistence" code for utility stations, but the current files list
 * utility, numbers and jammer entries with ordinary persistence codes. These rules therefore
 * combine EiBi's own markers (language codes such as "-CW", "-TY", "-TS") with conservative name
 * patterns. Unknown cases default to 'broadcast', so a real broadcaster is never hidden because
 * of a missing rule; the explicit lists below are only for stations whose names do not reveal
 * their nature.
 *
 * "USB"/"LSB" (in the days field, or at the end of the name: "Warsan Radio USB", "WJHR Milton,
 * FL (USB)") set the reception mode only. They do not make an entry a utility: a few
 * broadcasters transmit in single sideband, and the sideband utilities are recognised by name.
 */
import type { Category, ReceptionMode } from './types';

/** Coast, aeronautical and similar stations whose names look like broadcaster names. */
const UTILITY_NAMES = new Set(
  [
    'Bay Islands Radio', 'Brisbane Radio', 'Colombo Radio', 'Seychelles Control',
    'Arrecife Radio', 'Las Palmas Radio', 'DWD Pinneberg', 'Lyngby Radio', 'Ejercito del Aire',
    'Nadi Radio', 'Olimpia Radio', 'Chennai Radio', 'Delhi Radio', 'Kolkata Radio', 'Mumbai Radio',
    'Iceland Radio', 'Reykjavik Radio', 'Tokyo Radio', 'Bodo Radio', 'Auckland Radio',
    'Tahiti Radio', 'Dakar Radio', 'Mogadishu Radio', 'New York Radio', 'Santa Maria Radio',
    'Gander Radio', 'Ben Thuy Radio', 'Ca Mau Radio', 'Can Tho Radio', 'Hon Gai Radio', 'Hue Radio',
    'Kien Giang Radio', 'Phan Rang Radio', 'Phan Tiet Radio', 'Phu Yen Radio', 'Quy Nhon Radio',
    'Vung Tau Radio', 'Duyen Hai Information', 'NZART Official Broadc.', 'IRTS Radio News Service',
    'Bangkok Meterolog.Radio', 'TAH Turk Radio Istanbul', 'Romaradio IAR',
    'Coruña Radio', 'Stockholm Radio', 'Valentia Radio', 'Cabo de Gata Radio', 'Cabo la Nao Radio',
    'Bjørnøya Radio', 'Turk Radio Istanbul', 'Armor French Ny',
  ].map((s) => s.toLowerCase()),
);

/** A mode marker at the end of an EiBi name ("USB", "(USB)", "USB/FSK"): not part of the name. */
export const RE_MODE_MARKER = /\s*\(?\b(USB|LSB)\b(\/[A-Z]+)?\)?$/;

const RE_JAMMER = /jammer|firedrake|\bnoise\b/i;
const RE_NUMBERS = /\bspy\b|numbers|\bbuzzer\b|squeaky wheel|^[EGMSVX]\d{2}[a-z]?\s|^HM\d{2}\b/i;
const RE_TIME = /time signal|^(WWVH?|CHU|BPM|RWM|BPL|HLA|LOL|YVTO|JJY)\b/i;
const RE_DIGITAL = /\bdigital\b|\bDRM\b/i;
/**
 * Data transmissions (weather fax, teletype, NAVTEX, FSK…). They are tuned in USB but carry tones
 * for a decoder, not voice, so they are labelled data. Tested on the full name ("… USB/FSK").
 */
const RE_DATA_SIGNAL = /\bfax\b|rtty|navtex|\bsitor\b|\bfsk\b|hfdl|squitter|\brfid\b|hf trading/i;
const RE_PIRATE = /pirate/i;
const RE_UTILITY =
  /\bfax\b|meteo|\bmet\b|volmet|aeradio|\buscg\b|coast ?guard|coastgd|navtex|radio wx|\bwx\b|maritime|marine r|kystradio|harbou?r|squitter|\bnavy\b|naval|air ?force|\bafb\b|military|\bldoc\b|hf trading|\brfid\b|rtty|\bsitor\b|\bale\b|aero|search and rescue|weather|beacon|channel marker|hfdl|\scontrol$/i;
/** ICAO HF network families ("Piarco Radio CAR-B") and amateur call signs ("WA0RCR ..."). */
const RE_AERO_NETWORK = /\b(NAT|SAM|SAT|AFI|CAR|CEP|CWP|NP|EUR|MID|SEA|INO)-[A-Z0-9]{1,2}\b/;
const RE_AMATEUR_CALL = /^[A-Z]{1,2}\d[A-Z]{1,4}\s/;
/** Three-letter call sign + place + "Radio"/"R." (typical of coast stations). */
const RE_COAST_CALLSIGN = /^[A-Z]{3}\d{0,2}\s.+\s(Radio|R\.)$/;
/** Broadcaster acronyms that would otherwise look like call signs ("KBS World Radio"). */
const RE_BROADCASTER_ACRONYM =
  /^(KBS|NHK|BBC|RFI|CRI|CNR|AIR|VOA|RRI|RTM|PBS|TWR|AWR|RNZ|ABC|RAE|RNE|REE|SBC|MWV|WRN|RFA|RTI|CMI|PAB|RBS|RTV|ORF|SRI|YLE|IRRS|ERT|RCI|DW)\d*\b/;
/** "<Place> Radio A", "San Francisco Radio CEP", "Ho Chi Minh City R.XVS", "... Radio x30". */
const RE_RADIO_SUFFIX = /\s(Radio|R\.)\s?([A-Z]{1,3}|x\d+)$/;
/** Three-letter call sign + place + region abbreviation ("KPH Rio Vista, CA", "VCP Placentia NL"). */
const RE_CALLSIGN_PLACE = /^[A-Z]{3}\d{0,2}\s.+(,\s?|\s)(CA|WA|NL|QC|NS|QL|QLD|NT|SA|TAS|VIC|NSW)(\s.*)?$/;

export interface Classification {
  category: Category;
  mode: ReceptionMode;
}

export function classifyEntry(
  stationName: string,
  languages: string[],
  days: string,
): Classification {
  const marker = RE_MODE_MARKER.exec(stationName.trim())?.[1];
  const name = stationName.trim().replace(RE_MODE_MARKER, '');
  const lang = languages[0] ?? '';
  const sideband: ReceptionMode | null =
    days === 'USB' || marker === 'USB' ? 'USB' : days === 'LSB' || marker === 'LSB' ? 'LSB' : null;

  if (RE_JAMMER.test(name)) return { category: 'jammer', mode: 'AM' };
  if (RE_NUMBERS.test(name)) return { category: 'numbers', mode: sideband ?? 'AM' };
  if (lang === '-TS' || RE_TIME.test(name)) return { category: 'time', mode: 'AM' };
  if (lang === '-CW') return { category: 'utility', mode: 'CW' };
  if (lang === '-TY' || lang === '-HF') return { category: 'utility', mode: 'DATA' };
  if (lang === '-EC') return { category: 'utility', mode: 'AM' };
  if (RE_DATA_SIGNAL.test(stationName)) return { category: 'utility', mode: 'DATA' };
  if (RE_DIGITAL.test(name)) return { category: 'digital', mode: 'DRM' };
  if (RE_UTILITY.test(name) || RE_AERO_NETWORK.test(name) || RE_AMATEUR_CALL.test(name)) return { category: 'utility', mode: sideband ?? 'USB' };
  const lower = name.toLowerCase();
  const baseName = lower.replace(/\s([a-z]{1,3}|x\d+)$/, '');
  if (
    UTILITY_NAMES.has(lower) ||
    UTILITY_NAMES.has(baseName) ||
    (!RE_BROADCASTER_ACRONYM.test(name) &&
      (RE_COAST_CALLSIGN.test(name) ||
        (RE_RADIO_SUFFIX.test(name) && !/^(Radio|R\.?)\s/.test(name)) ||
        RE_CALLSIGN_PLACE.test(name)))
  ) {
    return { category: 'utility', mode: sideband ?? 'USB' };
  }
  if (RE_PIRATE.test(name)) return { category: 'pirate', mode: sideband ?? 'AM' };
  return { category: 'broadcast', mode: sideband ?? 'AM' };
}

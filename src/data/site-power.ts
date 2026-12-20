/**
 * Transmitter powers written into EiBi site names.
 *
 * EiBi gives no power per transmission, but some of its site names carry the nominal power of
 * the site's transmitters, e.g. "Tiganesti 300kW", "Aligarh (4x250kW)",
 * "Guwahati (1x200kW, 1x50kW)". These are documented values for the site, not for a particular
 * transmission: when a name lists several, any of them may be in use.
 *
 * Some names tie a power to one broadcaster at the site: "Beijing-Matoucun (100 kW CNR1)",
 * "Shijiazhuang (Hebei; Nanpozhuang CRI 500 kW; Huikou CNR 100 kW)". Such a power is used only for
 * that broadcaster's transmissions; the site's other broadcasters keep an unknown power. A power is
 * tied to a broadcaster when the abbreviation stands in the same part of the name (the name split
 * at ";", "," and brackets), as in the examples above. An abbreviation in a part of its own, as in
 * "Tinang-2/portable 50kW (VoA)", names the site's operator and does not restrict the power.
 */

/** Nominal powers documented in a site name, and the broadcasters they are tied to, if any. */
export interface SitePower {
  /** Nominal powers (kW), ascending and without repeats. */
  kw: number[];
  /** Abbreviations of the broadcasters the name ties these powers to, as written (e.g. "CRI"); absent when they apply to the whole site. */
  broadcasters?: string[];
}

/** A number, or several separated by "/", immediately followed by "kW" ("4x250kW" yields 250). */
const KW = /(\d+(?:[.,]\d+)?(?:\s*\/\s*\d+(?:[.,]\d+)?)*)\s*kW\b/gi;

function powersIn(text: string): number[] {
  const out = new Set<number>();
  for (const m of text.matchAll(KW)) {
    for (const part of m[1].split('/')) {
      const kw = Number(part.trim().replace(',', '.'));
      if (kw > 0 && Number.isFinite(kw)) out.add(kw);
    }
  }
  return [...out].sort((a, b) => a - b);
}

const stripPunctuation = (w: string): string => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
const capitals = (w: string): number => (w.match(/\p{Lu}/gu) ?? []).length;

/**
 * Abbreviations (words with two or more capitals, such as "CRI", "CNR1", "VoA") in a part of a site
 * name; units and Roman numerals ("II") are not abbreviations.
 */
function abbreviationsIn(text: string): string[] {
  return text
    .replace(KW, ' ')
    .split(/[\s/]+/)
    .map(stripPunctuation)
    .filter((w) => capitals(w) >= 2 && !/^[kKmM]W$/.test(w) && !/^[IVX]+$/.test(w));
}

/**
 * Nominal powers written in a site name, grouped by the broadcasters they are tied to. A part such
 * as "1x100kW = 2x50kW" describes one transmitter in two ways; the first is used.
 */
export function sitePowersFromName(name: string): SitePower[] {
  const groups = new Map<string, SitePower>();
  for (const part of name.split(/[;,()]/)) {
    const described = part.split('=')[0];
    const kw = powersIn(described);
    if (!kw.length) continue;
    const broadcasters = [...new Set(abbreviationsIn(described))];
    const key = broadcasters.map((b) => b.toUpperCase()).sort().join('/');
    const g = groups.get(key) ?? (broadcasters.length ? { kw: [], broadcasters } : { kw: [] });
    g.kw = [...new Set([...g.kw, ...kw])].sort((a, b) => a - b);
    groups.set(key, g);
  }
  return [...groups.values()];
}

interface NameToken {
  /** What the token contributes to an abbreviation: its initial, or itself for abbreviations and numbers. */
  text: string;
  /** A word written in lower case ("of", "de"), which abbreviations may or may not include. */
  minor: boolean;
}

function nameTokens(name: string): NameToken[] {
  const out: NameToken[] = [];
  for (const raw of name.split(/[\s/]+/)) {
    const w = stripPunctuation(raw);
    if (!w) continue;
    if (capitals(w) >= 2 || /^\p{N}+$/u.test(w)) {
      // An abbreviation or a number, kept whole; "CNR1" counts as "CNR" followed by "1".
      for (const piece of w.toUpperCase().match(/\p{L}+|\p{N}+/gu) ?? []) out.push({ text: piece, minor: false });
    } else {
      out.push({ text: w[0].toUpperCase(), minor: w[0] !== w[0].toUpperCase() });
    }
  }
  return out;
}

/**
 * Whether a station name matches a broadcaster abbreviation written in a site name: the
 * abbreviation must equal the initials of consecutive words of the station name, with
 * abbreviations and numbers in the name taken as they are written and lower-case words either
 * counted or skipped. "China Radio Int." matches "CRI"; "China National Radio 1" and "CNR1 DIGITAL"
 * match "CNR1" and "CNR"; "China National Radio 13" matches "CNR" but not "CNR1"; "Voice of
 * America" matches "VoA".
 */
export function stationMatchesBroadcaster(stationName: string, abbreviation: string): boolean {
  const target = abbreviation.toUpperCase().replace(/[^\p{L}\p{N}]/gu, '');
  if (!target) return false;
  const tokens = nameTokens(stationName);
  for (let i = 0; i < tokens.length; i++) {
    let all = '';
    let major = '';
    for (let j = i; j < tokens.length && major.length < target.length; j++) {
      all += tokens[j].text;
      if (!tokens[j].minor) major += tokens[j].text;
      if (all === target || major === target) return true;
    }
  }
  return false;
}

/**
 * The nominal powers of a site that apply to one of its stations: those tied to that station's
 * broadcaster if the name has any, otherwise those that apply to the whole site; null when the
 * name documents none for this station.
 */
export function sitePowersForStation(powers: readonly SitePower[] | undefined, stationName: string): SitePower | null {
  if (!powers?.length) return null;
  const merge = (list: readonly SitePower[]): SitePower | null => {
    if (!list.length) return null;
    const kw = [...new Set(list.flatMap((p) => p.kw))].sort((a, b) => a - b);
    const broadcasters = [...new Set(list.flatMap((p) => p.broadcasters ?? []))];
    return broadcasters.length ? { kw, broadcasters } : { kw };
  };
  const tied = powers.filter((p) => p.broadcasters?.some((b) => stationMatchesBroadcaster(stationName, b)));
  return merge(tied) ?? merge(powers.filter((p) => !p.broadcasters?.length));
}

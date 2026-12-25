/**
 * The facts used from WRMI's schedule (sources/wrmi.ts), reduced to what the schedule merge needs:
 *
 *  - carriers: each transmitter's frequency, beam and the UTC hours it is on the air (the grid);
 *  - relays: the broadcasts of the international broadcasters listed below, and the programmes of
 *    WRMI's own listing whose labels name their language, with frequency, UTC times, days and
 *    language (the system tables, checked against the grid);
 *  - mentions: which of those broadcasters the grid names on each frequency and hour.
 *
 * This is all that is kept and published (public/data/wrmi.json): no programme titles or names of
 * time buyers, no programmes without a language, no text of the spreadsheet.
 *
 * How a table programme becomes a relay:
 *  1. Its label must name exactly one broadcaster of BROADCASTERS. A label that names none but
 *     names exactly one language ("Zion in Travail Spanish") is a programme of another time
 *     buyer, which EiBi lists as WRMI itself: it is read as WRMI's own, in that language (only the
 *     language is kept, not the programme's name). Other programmes are left to EiBi's listing of
 *     WRMI itself.
 *  2. The language is the one the label names ("RAE - Italian", "(Slovak)"), else the one implied
 *     by the name of the broadcaster's service in that language ("Radio Praga Internacional" is
 *     Radio Prague's Spanish service), else the one the grid's label gives for that broadcaster
 *     at that hour. A label naming two languages ("German (Spanish on Saturday and Sunday)") is
 *     not used. Otherwise the language is left open (resolved from EiBi in wrmi-merge.ts).
 *  3. Times in US Eastern Time are converted with the grid's own offset (its "EST" column) and
 *     are valid only while that offset is (until the next US daylight-saving change).
 *  4. The grid must show the programme's system on the air, on that transmitter, for the whole
 *     programme. A system is one programme feed: transmitters showing its letter in the same
 *     hour carry the same programme (the grid gives them the same label). When an hour of a
 *     transmitter is split between systems, the parts are taken as equal and in the order
 *     written (consistent with every such hour that EiBi also lists).
 *  5. The transmitter's frequency must also be one the table gives for the programme, or the
 *     grid's label for that hour must name the broadcaster. Some tables predate the grid: their
 *     frequency column can be out of date (the grid's labels then show where the programme moved),
 *     and their system letter too (a programme the grid now shows under another system).
 *  6. A relay is dropped on a transmitter where the grid names the same broadcaster in that hour
 *     only in languages the table never gives for that slot: the table is then older than the
 *     grid. (The grid labels a slot once for the whole week, so a language the table gives on
 *     other days of the slot is consistent with it: RAE in English on weekdays, in Spanish on
 *     Saturdays.)
 *  7. WRMI's own programmes (E Bible Fellowship, and those of rule 1) are used only with a
 *     language.
 *
 * Kept free of Node APIs so it can be unit-tested.
 */
import type { WrmiGridPart, WrmiSheet } from './sources/wrmi';

/** EiBi's name for WRMI's own programmes. */
export const WRMI_STATION = { station: 'WRMI Radio Miami Int.', country: 'USA' } as const;

interface Broadcaster {
  /** Station name and home country as EiBi writes them. */
  station: string;
  country: string;
  /** Finds the broadcaster's name in a label (global). */
  match: RegExp;
  /** Language implied by the form of the name the label uses for the service, if any. */
  nameLanguage?: (text: string) => string | null;
}

/**
 * Broadcasters whose WRMI relays are read. Their service names are language-specific: Radio
 * Prague's Spanish service is "Radio Praga Internacional", its French one "Radio Prague
 * Internationale", its English one "Radio Prague International"; likewise "Radio Eslovaquia
 * Internacional" / "Radio Slovakia International" (French: "Radio Slovaquie") and "Radio Taiwán
 * Internacional" / "Radio Taiwan International". A name that fits two services ("Radio Prague",
 * "Radio Taiwan") implies no language. RAE, the Voice of Indonesia and E Bible Fellowship (a time buyer EiBi lists as
 * WRMI itself) have no language-specific name: their language must be written in the label.
 */
export const BROADCASTERS: Broadcaster[] = [
  { station: 'R.Argentina al Exterior', country: 'ARG', match: /\bRAE\b/g },
  {
    station: 'Radio Prague',
    country: 'CZE',
    match: /\bR(?:adio)?\.?\s+Pra(?:gue|ga)\b/gi,
    // "Radio Prague" alone is both the English and the French name.
    nameLanguage: (t) => (/\bPraga\b/i.test(t) ? 'S' : /\bInternationale\b/i.test(t) ? 'F' : /\bInternational\b/i.test(t) ? 'E' : null),
  },
  {
    station: 'Radio Slovakia Int.',
    country: 'SVK',
    match: /\bR(?:adio)?\.?\s+(?:Slovakia|Eslovaquia)\b/gi,
    nameLanguage: (t) => (/\bEslovaquia\b/i.test(t) ? 'S' : 'E'),
  },
  {
    station: 'Radio Taiwan Int.',
    country: 'TWN',
    match: /\bR(?:adio)?\.?\s+Taiw[aá]n(?![a-z])/gi,
    nameLanguage: (t) => (/Taiwán|\bInternacional\b/i.test(t) ? 'S' : /\bInternational\b/i.test(t) ? 'E' : null),
  },
  { station: 'Voice of Indonesia', country: 'INS', match: /\bVoice\s+of\s+Indonesia\b/gi },
  // Pan American Broadcasting's Radio Africa Network: named in the grid only (its system has no table).
  { station: 'PAB Radio Africa', country: 'USA', match: /\bR(?:adio)?\.?\s+Africa\s+Net(?:work)?\b/gi },
  { station: WRMI_STATION.station, country: WRMI_STATION.country, match: /\bE\s+Bible\b/g },
];

/** Language names in WRMI's labels (English, Spanish or the language itself) → EiBi codes. */
const LANGUAGE_WORDS: [RegExp, string][] = [
  [/\b(?:english|eng|ingl[eé]s)(?![a-z])/i, 'E'],
  [/\b(?:spanish|espa[nñ]ol|castellano)(?![a-z])/i, 'S'],
  [/\b(?:portuguese|portugu[eé]s)(?![a-z])/i, 'P'],
  [/\b(?:french|fran[cç]ais|franc[eé]s)(?![a-z])/i, 'F'],
  [/\b(?:italian|italiano)(?![a-z])/i, 'I'],
  [/\b(?:german|deutsch|alem[aá]n)(?![a-z])/i, 'D'],
  [/\b(?:slovak|eslovaco)(?![a-z])|\(slo\)/i, 'SK'],
  [/\b(?:chinese|chino)(?![a-z])/i, 'C'],
  [/\bmandarin(?![a-z])/i, 'M'],
  [/\bhindi(?![a-z])/i, 'HI'],
  [/\b(?:arabic|[aá]rabe)(?![a-z])/i, 'A'],
  [/\b(?:russian|ruso)(?![a-z])/i, 'R'],
  [/\b(?:japanese|japon[eé]s)(?![a-z])/i, 'J'],
  [/\b(?:ukrainian|ucraniano)(?![a-z])/i, 'UK'],
];

/** WRMI's target areas → EiBi target codes. */
const AREA_TARGETS: Record<string, string> = {
  ENA: 'ENA', WNA: 'WNA', NAM: 'NAm', CAM: 'CAm', CAR: 'Car', LAM: 'LAm', SAM: 'SAm', EUR: 'Eu', AFR: 'Af',
};

export interface WrmiCarrier {
  khz: number;
  /** Beam azimuth (deg from true north), when the grid gives one. */
  azimuthDeg: number | null;
  /** EiBi target code of the beam's (first) area, or "". */
  target: string;
  /** UTC hours (0–23) in which the transmitter is on the air. */
  onAirHours: number[];
}

export interface WrmiRelay {
  station: string;
  country: string;
  /** EiBi language codes; empty when WRMI's labels do not say. */
  languages: string[];
  khz: number;
  /** UTC minutes; endMin <= startMin crosses midnight. */
  startMin: number;
  endMin: number;
  /** Weekdays in EiBi notation ("Mo-Fr", "Tu,Th"), "" for every day; the UTC day the broadcast starts. */
  days: string;
  validFrom: string | null;
  validTo: string | null;
  /** WRMI programme system, and the time basis of its table. */
  system: string;
  basis: 'UTC' | 'ET';
  /**
   * The date from which the table says it is effective (ISO), or null when it gives none. Several
   * tables carry dates older than the grid; wrmi-merge.ts weighs them against EiBi's logs.
   */
  tableEffective: string | null;
}

export interface WrmiMention {
  khz: number;
  hour: number;
  station: string;
  /** Language the label gives or implies; empty when it does not say. */
  languages: string[];
}

export interface WrmiExtract {
  formatVersion: 1;
  /** Season code and effective date of WRMI's grid. */
  season: string;
  effective: string | null;
  /**
   * The last day of the US time period the grid is written for (B seasons: Eastern Standard Time,
   * until the day before daylight saving time starts in March), or null when the season and time
   * zone do not give one. After it, programmes scheduled in Eastern Time move by an hour in UTC,
   * so the grid's on-air hours and the relays from Eastern Time tables no longer hold
   * (wrmi-merge.ts). Absent in extracts written before 2026-12-22.
   */
  easternTimeUntil?: string | null;
  /** When the spreadsheet was downloaded. */
  retrievedAt: string;
  carriers: WrmiCarrier[];
  relays: WrmiRelay[];
  mentions: WrmiMention[];
}

export interface WrmiExtractStats {
  tables: number;
  /** Table programmes (box × day) naming one of BROADCASTERS, or (WRMI's own) one language only. */
  recognised: number;
  /** Why recognised programmes were not used: counts by reason. */
  skipped: Record<string, number>;
}

const DAY_ABBR = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

/** ISO weekdays → EiBi notation: "" for all seven, runs of three or more as ranges ("Tu-Su", "Mo,We,Fr"). */
export function formatWeekdays(days: Iterable<number>): string {
  const set = new Set(days);
  if (set.size === 7) return '';
  const sorted = [...set].sort((a, b) => a - b);
  const runs: [number, number][] = [];
  for (const d of sorted) {
    const last = runs[runs.length - 1];
    if (last && last[1] === d - 1) last[1] = d;
    else runs.push([d, d]);
  }
  // A run that ends on Sunday continues into Monday's ("Sa-Mo" for Saturday, Sunday, Monday).
  if (runs.length > 1 && runs[0][0] === 1 && runs[runs.length - 1][1] === 7) {
    const first = runs.shift()!;
    runs[runs.length - 1][1] = first[1];
  }
  return runs
    .flatMap(([a, b]) => {
      const len = ((b - a + 7) % 7) + 1;
      if (len >= 3) return [`${DAY_ABBR[a - 1]}-${DAY_ABBR[b - 1]}`];
      return len === 2 ? [DAY_ABBR[a - 1], DAY_ABBR[b - 1]] : [DAY_ABBR[a - 1]];
    })
    .join(',');
}

/** A broadcaster named in a label, with the part of the label that follows its name. */
interface Named {
  broadcaster: Broadcaster;
  text: string;
}

/** The broadcasters a label names, in order; each takes the text up to the next one. */
export function namedBroadcasters(label: string): Named[] {
  const hits: { at: number; broadcaster: Broadcaster }[] = [];
  for (const b of BROADCASTERS) {
    for (const m of label.matchAll(b.match)) hits.push({ at: m.index, broadcaster: b });
  }
  hits.sort((a, b) => a.at - b.at);
  return hits.map((h, i) => ({ broadcaster: h.broadcaster, text: label.slice(h.at, hits[i + 1]?.at ?? label.length) }));
}

/**
 * The broadcasters of a table programme: those its label names, else WRMI's own listing when the
 * label names exactly one language (rule 1), else none.
 */
export function tableBroadcasters(label: string): Named[] {
  const named = namedBroadcasters(label);
  if (named.length || namedLanguages(label).length !== 1) return named;
  return [{ broadcaster: BROADCASTERS.find((b) => b.station === WRMI_STATION.station)!, text: label }];
}

/** Languages a text names explicitly. */
export function namedLanguages(text: string): string[] {
  return LANGUAGE_WORDS.filter(([re]) => re.test(text)).map(([, code]) => code);
}

/**
 * Language of one broadcaster's mention: the one named, else the one its service name implies.
 * null: two languages named (ambiguous); []: not said.
 */
function mentionLanguage(n: Named): string[] | null {
  const named = namedLanguages(n.text);
  if (named.length > 1) return null;
  if (named.length === 1) return named;
  const implied = n.broadcaster.nameLanguage?.(n.text);
  return implied ? [implied] : [];
}

/** The day before the second Sunday of March, or before the first Sunday of November, of a year (US DST changes). */
function dayBeforeNthSunday(year: number, month: number, n: number): string {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const firstSunday = 1 + ((7 - first.getUTCDay()) % 7);
  const d = new Date(Date.UTC(year, month - 1, firstSunday + 7 * (n - 1) - 1));
  return d.toISOString().slice(0, 10);
}

/**
 * Validity of times converted from US Eastern Time with the grid's offset: from the last change to
 * that offset before or at the grid's season, to the day before the next change.
 */
function easternValidity(season: string, offsetMin: number): { validFrom: string | null; validTo: string | null } | null {
  const m = /^([AB])(\d{2})$/.exec(season);
  if (!m) return null;
  const year = 2000 + Number(m[2]);
  if (m[1] === 'B' && offsetMin === -300) {
    // EST: from the first Sunday of November to the day before the second Sunday of March.
    const nov = dayBeforeNthSunday(year, 11, 1);
    const from = new Date(Date.parse(nov) + 86400_000).toISOString().slice(0, 10);
    return { validFrom: from, validTo: dayBeforeNthSunday(year + 1, 3, 2) };
  }
  if (m[1] === 'A' && offsetMin === -240) return { validFrom: null, validTo: dayBeforeNthSunday(year, 11, 1) };
  return null;
}

const languageKey = (l: string[]) => [...l].sort().join(',');

/** Read the carriers, relays and mentions from WRMI's parsed schedule. */
export function extractWrmi(
  sheet: WrmiSheet,
  retrievedAt: string,
): { extract: WrmiExtract; stats: WrmiExtractStats; warnings: string[] } {
  const warnings: string[] = [];
  const stats: WrmiExtractStats = { tables: sheet.tables.length, recognised: 0, skipped: {} };
  const skip = (reason: string, n = 1) => (stats.skipped[reason] = (stats.skipped[reason] ?? 0) + n);

  const seen = new Set<number>();
  const columns = sheet.grid.filter((c) => {
    if (seen.has(c.transmitter.khz)) {
      warnings.push(`${c.transmitter.khz} kHz appears twice in the grid; the second column is ignored`);
      return false;
    }
    seen.add(c.transmitter.khz);
    return true;
  });
  const carriers: WrmiCarrier[] = columns.map((c) => ({
    khz: c.transmitter.khz,
    azimuthDeg: c.transmitter.azimuthDeg,
    target: AREA_TARGETS[c.transmitter.areas[0] ?? ''] ?? '',
    onAirHours: c.hours.flatMap((parts, h) => (parts.length ? [h] : [])),
  }));

  // Mentions: each grid label part, split by broadcaster.
  const mentions: WrmiMention[] = [];
  const partMentions = (p: WrmiGridPart) =>
    namedBroadcasters(p.label).map((n) => ({ station: n.broadcaster.station, languages: mentionLanguage(n) ?? [] }));
  for (const c of columns) {
    c.hours.forEach((parts, hour) => {
      for (const p of parts) for (const m of partMentions(p)) mentions.push({ khz: c.transmitter.khz, hour, ...m });
    });
  }

  // Relays, grouped by everything but the day.
  const groups = new Map<string, { relay: Omit<WrmiRelay, 'days'>; days: Set<number> }>();
  for (const table of sheet.tables) {
    let offset = 0;
    let validity: { validFrom: string | null; validTo: string | null } = { validFrom: null, validTo: null };
    if (table.basis === 'ET') {
      const v = sheet.localOffsetMin !== null ? easternValidity(sheet.season, sheet.localOffsetMin) : null;
      if (!v) {
        const n = table.programmes.filter((p) => tableBroadcasters(p.label).length).length;
        if (n) {
          warnings.push(`${table.title}: Eastern Time cannot be converted (grid offset ${sheet.localOffsetMin}, season ${sheet.season})`);
          skip('no time conversion', n);
        }
        continue;
      }
      offset = -sheet.localOffsetMin!;
      validity = v;
    }
    // Languages of each broadcaster in each slot of the table, over all days: the grid labels a
    // slot once for the whole week, so it contradicts the table only if it names none of them.
    const slotLanguages = new Map<string, Set<string>>();
    const slotKey = (station: string, p: { start: number; end: number }) => `${station}|${p.start}|${p.end}`;
    for (const p of table.programmes) {
      for (const n of tableBroadcasters(p.label)) {
        const k = slotKey(n.broadcaster.station, p);
        const set = slotLanguages.get(k) ?? slotLanguages.set(k, new Set()).get(k)!;
        (mentionLanguage(n) ?? []).forEach((l) => set.add(l));
      }
    }
    for (const p of table.programmes) {
      const named = tableBroadcasters(p.label);
      if (!named.length) continue;
      stats.recognised++;
      const stations = new Set(named.map((n) => n.broadcaster));
      if (stations.size > 1) {
        skip('several broadcasters');
        continue;
      }
      const broadcaster = named[0].broadcaster;
      const langs = new Set<string>();
      let ambiguous = false;
      for (const n of named) {
        const l = mentionLanguage(n);
        if (l === null) ambiguous = true;
        else l.forEach((x) => langs.add(x));
      }
      if (ambiguous || langs.size > 1) {
        skip('several languages');
        continue;
      }
      // UTC, as minutes from Monday 00:00 (may exceed a week; wrapped below).
      const start = (p.day - 1) * 1440 + p.start + offset;
      const end = start + (p.end - p.start);
      let placed = 0, onAir = 0, contradicted = 0, unsaid = 0;
      for (const c of columns) {
        const check = onAirWithSystem(c.hours, table.system, start, end);
        if (!check) continue;
        onAir++;
        // Grid mentions of this broadcaster in the parts of this system during the programme.
        const said = check.parts.flatMap(partMentions).filter((m) => m.station === broadcaster.station);
        // The table's frequencies, or the grid's label, must also put the broadcaster there.
        if (!p.khz.includes(c.transmitter.khz) && !said.length) continue;
        let languages = [...langs];
        const saidLanguages = new Set(said.flatMap((m) => m.languages));
        const tableSays = slotLanguages.get(slotKey(broadcaster.station, p))!;
        if (languages.length && saidLanguages.size && ![...saidLanguages].some((l) => tableSays.has(l))) {
          contradicted++;
          continue;
        }
        if (!languages.length && saidLanguages.size === 1) languages = [...saidLanguages];
        // WRMI's own programmes are used only to give a language EiBi's listing of WRMI lacks.
        if (!languages.length && broadcaster.station === WRMI_STATION.station) {
          unsaid++;
          continue;
        }
        const startMin = ((start % 1440) + 1440) % 1440;
        const day = ((Math.floor(start / 1440) % 7) + 7) % 7 + 1;
        const relay: Omit<WrmiRelay, 'days'> = {
          station: broadcaster.station,
          country: broadcaster.country,
          languages,
          khz: c.transmitter.khz,
          startMin,
          endMin: (startMin + (end - start)) % 1440,
          ...validity,
          system: table.system,
          basis: table.basis,
          tableEffective: table.effective,
        };
        const key = JSON.stringify([relay.khz, relay.startMin, relay.endMin, relay.station, languageKey(languages), relay.system, relay.basis]);
        const g = groups.get(key) ?? groups.set(key, { relay, days: new Set() }).get(key)!;
        g.days.add(day);
        placed++;
      }
      if (!placed)
        skip(
          contradicted
            ? 'grid names another language'
            : unsaid
              ? 'language not given'
              : onAir
                ? 'not on a frequency the table or grid gives'
                : 'system not on the air',
        );
    }
  }
  const relays = [...groups.values()]
    .map(({ relay, days }) => ({ ...relay, days: formatWeekdays(days) }))
    .sort((a, b) => a.khz - b.khz || a.startMin - b.startMin || a.station.localeCompare(b.station));

  return {
    extract: {
      formatVersion: 1,
      season: sheet.season,
      effective: sheet.effective,
      easternTimeUntil:
        sheet.localOffsetMin !== null ? (easternValidity(sheet.season, sheet.localOffsetMin)?.validTo ?? null) : null,
      retrievedAt,
      carriers,
      relays,
      mentions,
    },
    stats,
    warnings,
  };
}

/**
 * Whether a transmitter carries a system throughout [start, end) (minutes from Monday 00:00 UTC),
 * and the grid parts of that system it spans. An hour split between n systems is taken as n
 * equal parts in the order written.
 */
function onAirWithSystem(hours: WrmiGridPart[][], system: string, start: number, end: number): { parts: WrmiGridPart[] } | null {
  const parts: WrmiGridPart[] = [];
  for (let t = Math.floor(start / 60); t * 60 < end; t++) {
    const hour = ((t % 24) + 24) % 24;
    const list = hours[hour];
    if (!list.length) return null;
    const from = Math.max(start, t * 60);
    const to = Math.min(end, t * 60 + 60);
    const n = list.length;
    // Every minute of the programme in this hour must fall in a part of the system.
    for (let i = 0; i < n; i++) {
      const a = t * 60 + (i * 60) / n;
      const b = t * 60 + ((i + 1) * 60) / n;
      const overlaps = Math.min(to, b) > Math.max(from, a);
      if (!overlaps) continue;
      if (list[i].system !== system) return null;
      parts.push(list[i]);
    }
  }
  return { parts };
}

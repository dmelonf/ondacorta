/**
 * Adds the transmitter parameters of the HFCC public schedule to the EiBi entries that describe
 * the same transmissions.
 *
 * EiBi lists what is on the air but not how it is transmitted; the HFCC schedule gives power,
 * azimuth and antenna for the transmissions its members co-ordinate. A transmission is the same in
 * both when it uses the same frequency, at overlapping times, on a common day and date, from the
 * same site. Only those parameters are copied, and only to EiBi entries: HFCC records without an
 * EiBi counterpart are not published.
 *
 * Sites. The two sources name and locate sites independently, so a crosswalk decides which HFCC
 * site corresponds to which EiBi site:
 *  - an HFCC site within 30 km of an EiBi site (the same place, coordinates rounded differently);
 *  - an HFCC site in the same country within 150 km sharing a place-name word with the EiBi
 *    site (HFCC often gives the city's coordinates: "Kunming" for EiBi's "Kunming-Anning", 46 km);
 *  - an HFCC site in the same country that shares the frequency and time of at least 5 EiBi
 *    entries and at least 80 % of the EiBi site's entries (a correspondence that chance cannot
 *    produce, whatever the coordinates say);
 *  - for an EiBi entry that names only the country (approximate site within 500 km), an HFCC site
 *    of that country inside the approximation radius.
 * Everything else is treated as a different transmitter on the same channel: hobby sites tens of
 * kilometres apart in the Netherlands, or broadcasters sharing a frequency on different continents.
 *
 * Time. The records with the same parameters must overlap the entry for at least half of the
 * shorter of the two (the entry, or those records together): one lies mostly within the other,
 * as when EiBi joins hours that HFCC lists one by one, or HFCC registers only part of a long
 * entry. A few minutes in common at the edges (the end of one broadcast and the start of the
 * next on the same frequency, with times rounded differently) are not the same transmission.
 *
 * Several records. When several HFCC records match one entry with different parameters (an
 * entry spanning hours in which the azimuth changes, for instance), the record that overlaps the
 * entry longest is used; when two overlap equally, the entry is left without parameters. The two
 * records of a bidirectional curtain (azimuths 180° apart) count as one.
 *
 * Kept free of Node APIs so it can be unit-tested.
 */
import { distanceKm } from '../geo/geodesy';
import { parseDays } from '../schedule/days';
import { antennaPatternForCode } from './codes/antenna-codes';
import type { HfccRecord, HfccSite } from './sources/hfcc';
import type { ScheduleData, ScheduleEntry, TransmitterSite } from './types';

export interface HfccData {
  records: HfccRecord[];
  sites: Map<string, HfccSite>;
  /** ITU designation per antenna code. */
  antennas: Map<number, string>;
}

export interface HfccMatchStats {
  /** EiBi entries that received HFCC parameters. */
  matched: number;
  /** EiBi entries with several equally good HFCC records that disagree, left without parameters. */
  ambiguous: number;
  /** Accepted site correspondences between the two sources. */
  sitePairs: number;
}

export const SAME_SITE_KM = 30;
export const SAME_CITY_KM = 150;
export const SHARED_MIN_ENTRIES = 5;
export const SHARED_MIN_FRACTION = 0.8;
/** Least time in common, as a fraction of the shorter of the entry and the matching records. */
export const MIN_OVERLAP_FRACTION = 0.5;
/** Largest approximation radius of a country-level EiBi site that can still be matched (as in the ranking). */
export const MAX_COUNTRY_RADIUS_KM = 500;

const MIN_PER_DAY = 1440;
const duration = (start: number, end: number) => (end > start ? end - start : end + MIN_PER_DAY - start);

function spans(start: number, end: number): [number, number][] {
  return end > start ? [[start, end]] : [[start, MIN_PER_DAY], [0, end]];
}

/** Minutes two daily windows have in common; windows may cross midnight (end <= start). */
export function overlapMinutes(a0: number, a1: number, b0: number, b1: number): number {
  let t = 0;
  for (const [x0, x1] of spans(a0, a1)) for (const [y0, y1] of spans(b0, b1)) t += Math.max(0, Math.min(x1, y1) - Math.max(x0, y0));
  return t;
}

const GENERIC_WORDS = new Set(['radio', 'station', 'island', 'islands', 'province', 'city', 'relay', 'transmitter']);
function placeWords(name: string): Set<string> {
  const ascii = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return new Set(ascii.split(/[^a-z]+/).filter((w) => w.length >= 4 && !GENERIC_WORDS.has(w)));
}
function sharePlaceWord(a: string, b: string): boolean {
  const wa = placeWords(a);
  for (const w of placeWords(b)) if (wa.has(w)) return true;
  return false;
}

function usableSite(s: TransmitterSite | undefined): s is TransmitterSite {
  return !!s && (s.precision === 'site' || (s.precision === 'country' && (s.radiusKm ?? Infinity) <= MAX_COUNTRY_RADIUS_KM));
}

function entryDays(e: ScheduleEntry): Set<number> {
  const spec = parseDays(e.days);
  return new Set(spec.kind === 'weekdays' ? spec.days : [1, 2, 3, 4, 5, 6, 7]);
}

/** Records grouped by the parameters they give; bidirectional azimuths are taken modulo 180°. */
function parameterKey(r: HfccRecord): string {
  const az = antennaPatternForCode(r.antennaCode) === 'bidirectional' ? r.azimuthDeg % 180 : r.azimuthDeg;
  return [r.site, r.powerKw, az, r.slewDeg, r.antennaCode, r.designKhz ?? ''].join('|');
}

/** A candidate correspondence between an EiBi site and an HFCC site that share transmissions. */
export interface SitePair {
  siteId: number;
  code: string;
  km: number;
  sameCountry: boolean;
  /** EiBi entries of the site with a coinciding HFCC record from this HFCC site, and all EiBi entries of the site. */
  shared: number;
  entries: number;
  /** The rule that accepts the pair, or null when it is rejected. */
  rule: 'same-site' | 'same-city' | 'shared' | 'country-site' | null;
}

/**
 * Every pair of EiBi and HFCC sites with at least one coinciding transmission (same frequency at
 * overlapping times), with the rule of the crosswalk that accepts it, if any (see the module
 * comment).
 */
export function siteCrosswalk(
  data: ScheduleData,
  onAir: (e: ScheduleEntry) => HfccRecord[],
  hfccSites: Map<string, HfccSite>,
): SitePair[] {
  const shared = new Map<string, number>(); // "siteId|code" -> entries with a coinciding record
  const entriesAtSite = new Map<number, number>();
  for (const e of data.entries) {
    if (!usableSite(data.sites[e.siteId])) continue;
    entriesAtSite.set(e.siteId, (entriesAtSite.get(e.siteId) ?? 0) + 1);
    for (const code of new Set(onAir(e).map((r) => r.site))) {
      const k = `${e.siteId}|${code}`;
      shared.set(k, (shared.get(k) ?? 0) + 1);
    }
  }
  const out: SitePair[] = [];
  for (const [k, n] of shared) {
    const [id, code] = k.split('|');
    const es = data.sites[Number(id)];
    const hs = hfccSites.get(code)!;
    const km = distanceKm(es, hs);
    const sameCountry = hs.adm === es.country;
    const entries = entriesAtSite.get(es.id)!;
    let rule: SitePair['rule'] = null;
    if (es.precision === 'country') {
      if (sameCountry && km <= (es.radiusKm ?? 0) + SAME_SITE_KM) rule = 'country-site';
    } else if (km <= SAME_SITE_KM) rule = 'same-site';
    else if (sameCountry && km <= SAME_CITY_KM && sharePlaceWord(es.name, hs.name)) rule = 'same-city';
    else if (sameCountry && n >= SHARED_MIN_ENTRIES && n / entries >= SHARED_MIN_FRACTION) rule = 'shared';
    out.push({ siteId: es.id, code, km, sameCountry, shared: n, entries, rule });
  }
  return out;
}

/**
 * Write HFCC parameters into the matching entries (powerKw, azimuthDeg, antennaSlewDeg, antennaCode,
 * antennaDesignKhz, technicalSource "hfcc", and "hfcc" in sources) and the designations of the
 * antenna codes used into data.antennas. Entries that already have parameters are left alone, and
 * only entries for which `eligible` is true are matched or used to pair sites.
 */
export function enrichFromHfcc(data: ScheduleData, hfcc: HfccData, eligible: (e: ScheduleEntry) => boolean = () => true): HfccMatchStats {
  const byKhz = new Map<number, HfccRecord[]>();
  for (const r of hfcc.records) {
    if (!hfcc.sites.has(r.site)) continue;
    const list = byKhz.get(r.khz) ?? [];
    list.push(r);
    byKhz.set(r.khz, list);
  }
  const onAir = (e: ScheduleEntry): HfccRecord[] =>
    (byKhz.get(e.khz) ?? []).filter((r) => overlapMinutes(e.startMin, e.endMin, r.startMin, r.endMin) > 0);

  // --- Site crosswalk ------------------------------------------------------------------------
  const pairs = new Set(
    siteCrosswalk({ ...data, entries: data.entries.filter(eligible) }, onAir, hfcc.sites)
      .filter((p) => p.rule)
      .map((p) => `${p.siteId}|${p.code}`),
  );

  // --- Entries -------------------------------------------------------------------------------
  const stats: HfccMatchStats = { matched: 0, ambiguous: 0, sitePairs: pairs.size };
  const usedAntennas = new Set<number>();
  for (const e of data.entries) {
    if (e.powerKw !== undefined || e.azimuthDeg !== undefined || e.antennaCode !== undefined) continue;
    if (!eligible(e) || !usableSite(data.sites[e.siteId])) continue;
    const days = entryDays(e);
    const from = e.validFrom ?? data.season.start.slice(0, 10);
    const to = e.validTo ?? data.season.end.slice(0, 10);
    const candidates = onAir(e).filter(
      (r) =>
        pairs.has(`${e.siteId}|${r.site}`) &&
        r.days.some((d) => days.has(d)) &&
        r.validFrom <= to &&
        r.validTo >= from,
    );
    if (!candidates.length) continue;
    const groups = new Map<string, { record: HfccRecord; minutes: number; recordMinutes: number }>();
    for (const r of candidates) {
      const k = parameterKey(r);
      const g = groups.get(k) ?? { record: r, minutes: 0, recordMinutes: 0 };
      g.minutes += overlapMinutes(e.startMin, e.endMin, r.startMin, r.endMin);
      g.recordMinutes += duration(r.startMin, r.endMin);
      groups.set(k, g);
    }
    const entryMinutes = duration(e.startMin, e.endMin);
    const ranked = [...groups.values()]
      .filter((g) => g.minutes >= MIN_OVERLAP_FRACTION * Math.min(entryMinutes, g.recordMinutes))
      .sort((a, b) => b.minutes - a.minutes);
    if (!ranked.length) continue;
    if (ranked.length > 1 && ranked[0].minutes === ranked[1].minutes) {
      stats.ambiguous++;
      continue;
    }
    const r = ranked[0].record;
    const pattern = antennaPatternForCode(r.antennaCode);
    e.powerKw = r.powerKw;
    // Azimuth 0 is what the format asks for with non-directional antennas, so it is kept only
    // where the antenna type says the beam has a direction and the value is not that default.
    if (pattern !== 'non-directional' && r.azimuthDeg > 0) {
      e.azimuthDeg = r.azimuthDeg;
      // The slew says where the beam points relative to the antenna, which matters only with a beam azimuth.
      if (r.slewDeg !== 0) e.antennaSlewDeg = r.slewDeg;
    }
    if (hfcc.antennas.has(r.antennaCode)) {
      e.antennaCode = r.antennaCode;
      usedAntennas.add(r.antennaCode);
    }
    if (r.designKhz !== null) e.antennaDesignKhz = r.designKhz;
    e.technicalSource = 'hfcc';
    if (!e.sources.includes('hfcc')) e.sources = [...e.sources, 'hfcc'];
    stats.matched++;
  }
  if (usedAntennas.size) {
    data.antennas = { ...(data.antennas ?? {}) };
    for (const code of [...usedAntennas].sort((a, b) => a - b)) data.antennas[code] = hfcc.antennas.get(code)!;
  }
  return stats;
}

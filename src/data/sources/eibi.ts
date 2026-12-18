/**
 * Parser for the EiBi shortwave schedules (http://www.eibispace.de/).
 *
 * EiBi conditions of use (README.TXT, section A): "All my frequency lists are free of cost, and
 * any person is absolutely free to download, use, copy, or distribute these files or to use them
 * within third-party software." Source attribution is preserved in the published data.
 *
 * Files: sked-<season>.csv (semicolon separated, ISO-8859-1) and README.TXT (code tables,
 * including the transmitter-site list with coordinates).
 */
import type { LanguageInfo } from '../types';

export interface EibiRow {
  khz: number;
  startMin: number;
  endMin: number;
  days: string;
  /** ITU code of the station's home country. */
  itu: string;
  station: string;
  languages: string[];
  target: string;
  /** Transmitter-site field ("b", "/ROU", "/PHL-t", ...). */
  site: string;
  persistence: number;
  start: string;
  stop: string;
  line: number;
}

export interface EibiSite {
  country: string;
  /** Site code; "" for a country's default (uncoded) site. */
  code: string;
  name: string;
  lat: number;
  lon: number;
}

export interface EibiReadme {
  languages: Record<string, LanguageInfo>;
  countries: Record<string, string>;
  targets: Record<string, string>;
  sites: EibiSite[];
}

function hhmmToMin(s: string): number | null {
  if (!/^\d{4}$/.test(s)) return null;
  const h = Number(s.slice(0, 2));
  const m = Number(s.slice(2));
  if (h > 24 || m > 59 || (h === 24 && m !== 0)) return null;
  return h * 60 + m;
}

export function parseEibiCsv(text: string): { rows: EibiRow[]; warnings: string[] } {
  const rows: EibiRow[] = [];
  const warnings: string[] = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    if (i === 0 && /^kHz/i.test(line)) continue; // header
    const f = line.split(';');
    if (f.length < 11) {
      warnings.push(`line ${i + 1}: expected 11 fields, got ${f.length}`);
      continue;
    }
    const khz = Number(f[0].replace(',', '.'));
    const tm = /^(\d{4})-(\d{4})$/.exec(f[1].trim());
    const startMin = tm ? hhmmToMin(tm[1]) : null;
    const endMin = tm ? hhmmToMin(tm[2]) : null;
    if (!Number.isFinite(khz) || khz <= 0 || startMin === null || endMin === null) {
      warnings.push(`line ${i + 1}: invalid frequency or time`);
      continue;
    }
    rows.push({
      khz,
      startMin,
      endMin,
      days: f[2].trim(),
      itu: f[3].trim(),
      station: f[4].trim(),
      languages: f[5]
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      target: f[6].trim(),
      site: f[7].trim(),
      persistence: Number(f[8].trim() || '1'),
      start: f[9].trim(),
      stop: f[10].trim(),
      line: i + 1,
    });
  }
  return { rows, warnings };
}

/**
 * Parse EiBi coordinates such as `34S37'19"-58W21'18"`, `26S35-28E08`, `20S 43'31"-139E29'14"`
 * or the occasional malformed `20S09'06"146E15'34"`. Returns the first coordinate pair in s.
 */
export function parseCoordinates(s: string): { lat: number; lon: number } | null {
  const re =
    /(\d{1,2})\s*([NS])\s*(\d{1,2})(?:'\s*(\d{1,2}(?:\.\d+)?)"?)?'?\s*-?\s*(\d{1,3})\s*([EW])\s*(\d{1,2})(?:'\s*(\d{1,2}(?:\.\d+)?)"?)?/;
  const m = re.exec(s);
  if (!m) return null;
  const lat = (Number(m[1]) + Number(m[3]) / 60 + Number(m[4] ?? 0) / 3600) * (m[2] === 'S' ? -1 : 1);
  const lon = (Number(m[5]) + Number(m[7]) / 60 + Number(m[8] ?? 0) / 3600) * (m[6] === 'W' ? -1 : 1);
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}

function sectionBounds(lines: string[], header: RegExp, next: RegExp | null): [number, number] {
  // The README lists the section titles twice (overview and body); the body is the last match.
  let start = -1;
  for (let i = 0; i < lines.length; i++) if (header.test(lines[i])) start = i;
  if (start < 0) return [-1, -1];
  let end = lines.length;
  if (next) {
    for (let i = start + 1; i < lines.length; i++) {
      if (next.test(lines[i])) {
        end = i;
        break;
      }
    }
  }
  return [start + 1, end];
}

function parseSiteText(country: string, text: string): EibiSite | null {
  let body = text.trim().replace(/\s+except:\s*$/i, '');
  let code = '';
  const cm = /^([A-Za-z0-9]{1,3})-(.+)$/.exec(body);
  if (cm) {
    code = cm[1];
    body = cm[2];
  }
  const coords = parseCoordinates(body);
  if (!coords) return null;
  const name = body
    .slice(0, body.search(/\d{1,2}\s*[NS]\s*\d/))
    .replace(/[\s,;:(-]+$/, '')
    .trim();
  return { country, code, name: name || body.trim(), lat: coords.lat, lon: coords.lon };
}

export function parseEibiReadme(text: string): EibiReadme {
  const lines = text.split(/\r?\n/);

  // I) Language codes
  const languages: Record<string, LanguageInfo> = {};
  const [l0, l1] = sectionBounds(lines, /^\s*I\)\s+Language codes\./, /^\s*II\)\s+Country codes\./);
  for (let i = l0; i >= 0 && i < l1; i++) {
    const m = /^ {3}(\S+)\s{2,}(.+?)\s*$/.exec(lines[i]);
    if (!m) continue;
    const isoM = /\[([a-z]{3})\]\s*$/.exec(m[2]);
    const en = m[2].replace(/\s*\[[^\]]*\]\s*$/, '').trim();
    languages[m[1]] = { code: m[1], en, ...(isoM ? { iso: isoM[1] } : {}) };
  }

  // II) Country codes
  const countries: Record<string, string> = {};
  const [c0, c1] = sectionBounds(lines, /^\s*II\)\s+Country codes\./, /^\s*III\)\s+Target-area codes\./);
  for (let i = c0; c0 >= 0 && i < c1; i++) {
    const m = /^ {3}([A-Z0-9]{1,3})\s{2,}(.+?)\s*$/.exec(lines[i]);
    if (m) countries[m[1]] = m[2].replace(/\s*\*\s*$/, '');
  }

  // III) Target-area codes
  const targets: Record<string, string> = {};
  const [t0, t1] = sectionBounds(lines, /^\s*III\)\s+Target-area codes\./, /^\s*IV\)\s+Transmitter site codes\./);
  for (let i = t0; t0 >= 0 && i < t1; i++) {
    const m = /^ {3}(\S+)\s+-\s+(.+?)\s*$/.exec(lines[i]);
    if (m) targets[m[1]] = m[2];
  }

  // IV) Transmitter sites
  const sites: EibiSite[] = [];
  const [s0] = sectionBounds(lines, /^\s*IV\)\s+Transmitter site codes\./, null);
  let country = '';
  for (let i = s0; s0 >= 0 && i < lines.length; i++) {
    const line = lines[i];
    const head = /^ {3}([A-Z0-9]{1,3}):\s*(.*)$/.exec(line);
    if (head) {
      country = head[1];
      const s = parseSiteText(country, head[2]);
      if (s) sites.push(s);
      continue;
    }
    if (/^\S/.test(line)) country = ''; // free text after the list
    const cont = /^ {6,}(\S.*)$/.exec(line);
    if (cont && country) {
      const s = parseSiteText(country, cont[1]);
      if (s) sites.push(s);
    }
  }
  return { languages, countries, targets, sites };
}

/** Split the EiBi site field into host country and site code. */
export function splitSiteField(
  homeCountry: string,
  field: string,
): { country: string; code: string } {
  const m = /^(?:\/([A-Z0-9]{1,3}))?(?:-?([A-Za-z0-9]{1,3}))?$/.exec(field.trim());
  if (!m) return { country: homeCountry, code: '' };
  return { country: m[1] ?? homeCountry, code: m[2] ?? '' };
}

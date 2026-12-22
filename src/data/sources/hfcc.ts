/**
 * Parsers for the HFCC public operational schedule (http://www.hfcc.org/data/).
 *
 * The HFCC (High Frequency Coordination Conference) publishes each season's coordinated
 * international shortwave schedule as a ZIP file ("b26allx2.zip") with a fixed-width text file in
 * the ITU format for HF broadcasting requirements ("File format for submission of HFBC
 * requirements in accordance with Article 12 of the Radio Regulations", ITU-R BR, 24.10.2014) and
 * reference tables. Onda Corta reads only what it needs to describe the transmitters of
 * transmissions that EiBi also lists: frequency, time, days, dates and site (to find the
 * transmission), and power, azimuth, antenna code and antenna design frequency (to describe it).
 * Target zones, broadcaster and frequency-manager codes, languages and contact tables are not read.
 *
 * Kept free of Node APIs so it can be unit-tested and reused.
 */

export interface HfccRecord {
  khz: number;
  /** Minutes after 00:00 UTC; endMin is 1440 for "2400" and may be <= startMin (crosses midnight). */
  startMin: number;
  endMin: number;
  /** ITU site code (reference table site.txt). */
  site: string;
  /** Transmitter power, kW. The ITU format asks for 1 when the power is below 1 kW. */
  powerKw: number;
  /** Azimuth of maximum radiation, degrees from true north; the format uses 0 for non-directional antennas. */
  azimuthDeg: number;
  /** Slew angle (deg, −30…30): azimuth of maximum radiation minus the antenna's physical orientation. */
  slewDeg: number;
  /** ITU reference antenna code (reference table antenna.txt). */
  antennaCode: number;
  /** Frequency the antenna is designed for (kHz), or null when it is the operating frequency. */
  designKhz: number | null;
  /** Days of operation, ISO numbering (1 = Monday … 7 = Sunday). */
  days: number[];
  /** Validity, ISO dates (YYYY-MM-DD, inclusive). */
  validFrom: string;
  validTo: string;
}

export interface HfccSite {
  code: string;
  name: string;
  /** ITU administration code of the site's country. */
  adm: string;
  lat: number;
  lon: number;
}

/** Text of a column given by its first and last column number (1-based, inclusive) in the ITU format. */
const col = (line: string, first: number, last: number): string => line.slice(first - 1, last).trim();

function hhmm(s: string): number | null {
  if (!/^\d{4}$/.test(s)) return null;
  const h = Number(s.slice(0, 2));
  const m = Number(s.slice(2));
  if (h > 24 || m > 59 || (h === 24 && m > 0)) return null;
  return h * 60 + m;
}

/** "251026" (25 October 2026) -> "2026-10-25". */
function ddmmyy(s: string): string | null {
  const m = /^(\d{2})(\d{2})(\d{2})$/.exec(s);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  if (day < 1 || day > 31 || month < 1 || month > 12) return null;
  return `20${m[3]}-${m[2]}-${m[1]}`;
}

/** ITU days of operation use 1 = Sunday … 7 = Saturday; converted to ISO 1 = Monday … 7 = Sunday. */
function isoDays(s: string): number[] | null {
  if (!/^[1-7]+$/.test(s)) return null;
  return [...new Set([...s].map((d) => ((Number(d) + 5) % 7) + 1))].sort((a, b) => a - b);
}

/**
 * Parse the schedule file ("B26all00.TXT"). Lines starting with ";" are comments. Requirements
 * filed for a band rather than a frequency, and lines that do not follow the format, are skipped
 * (the latter with a warning).
 */
export function parseHfccSchedule(text: string): { records: HfccRecord[]; warnings: string[]; processed?: string } {
  const records: HfccRecord[] = [];
  const warnings: string[] = [];
  let processed: string | undefined;
  text.split(/\r?\n/).forEach((line, i) => {
    const date = /^;\s*Processed on (\S+)/i.exec(line);
    if (date) processed = date[1];
    if (!line.trim() || line.startsWith(';')) return;
    const khz = Number(col(line, 1, 5));
    if (Number.isInteger(khz) && khz > 0 && khz < 100) return; // a band in MHz, not a frequency
    const startMin = hhmm(col(line, 7, 10));
    const stopMin = hhmm(col(line, 12, 15));
    const site = col(line, 48, 50);
    const powerKw = Number(col(line, 52, 55));
    const azimuthDeg = Number(col(line, 57, 63) || '0');
    const slewDeg = Number(col(line, 65, 67) || '0');
    const antennaCode = Number(col(line, 69, 71));
    const days = isoDays(col(line, 73, 79));
    const validFrom = ddmmyy(col(line, 81, 86));
    const validTo = ddmmyy(col(line, 88, 93));
    const design = col(line, 97, 101);
    const designKhz = design ? Number(design) : 0;
    const ok =
      Number.isInteger(khz) && khz >= 1000 && khz <= 30000 &&
      startMin !== null && stopMin !== null && startMin !== stopMin &&
      /^[A-Z0-9-]{1,3}$/.test(site) &&
      Number.isFinite(powerKw) && powerKw > 0 &&
      Number.isFinite(azimuthDeg) && azimuthDeg >= 0 && azimuthDeg < 360 &&
      Number.isFinite(slewDeg) && Math.abs(slewDeg) <= 30 &&
      Number.isInteger(antennaCode) && antennaCode > 0 &&
      days !== null && validFrom !== null && validTo !== null &&
      Number.isFinite(designKhz);
    if (!ok) {
      warnings.push(`line ${i + 1}: not in the expected format`);
      return;
    }
    records.push({
      khz,
      startMin: startMin!,
      endMin: stopMin!,
      site,
      powerKw,
      azimuthDeg,
      slewDeg,
      antennaCode,
      designKhz: designKhz > 0 && designKhz !== khz ? designKhz : null,
      days: days!,
      validFrom: validFrom!,
      validTo: validTo!,
    });
  });
  return { records, warnings, ...(processed ? { processed } : {}) };
}

/** "43N17" -> 43.283; "077E00" -> 77; "067W50" -> -67.833. */
function degMin(s: string): number | null {
  const m = /^(\d{2,3})([NSEW])(\d{2})$/.exec(s);
  if (!m) return null;
  const v = Number(m[1]) + Number(m[3]) / 60;
  return m[2] === 'S' || m[2] === 'W' ? -v : v;
}

/** Parse the site reference table ("site.txt"): code, name, administration, latitude, longitude. */
export function parseHfccSites(text: string): Map<string, HfccSite> {
  const out = new Map<string, HfccSite>();
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.startsWith(';')) continue;
    // Longitudes have three degree digits ("012E54"), but a few lines give two ("06E15").
    const m = /^(.{3}) (.{30}) (.{3}) (\d{2}[NS]\d{2}) (\d{2,3}[EW]\d{2})/.exec(line);
    if (!m) continue;
    const lat = degMin(m[4]);
    const lon = degMin(m[5]);
    const code = m[1].trim();
    if (lat === null || lon === null || !code || out.has(code)) continue;
    out.set(code, { code, name: m[2].trim(), adm: m[3].trim(), lat, lon });
  }
  return out;
}

/** Parse the antenna reference table ("antenna.txt"): code and ITU designation, e.g. 216 -> "AHR(S)4/4/0.5". */
export function parseHfccAntennas(text: string): Map<number, string> {
  const out = new Map<number, string>();
  for (const line of text.split(/\r?\n/)) {
    const m = /^(\d{3}) +(\S+)/.exec(line);
    if (m && !out.has(Number(m[1]))) out.set(Number(m[1]), m[2]);
  }
  return out;
}

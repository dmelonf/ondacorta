/**
 * Parser for the operational schedule of WRMI (Radio Miami International, Okeechobee, Florida).
 *
 * WRMI publishes its schedule as a spreadsheet, linked from https://wrmi.net/schedule/ as "WRMI's
 * official transmission schedule". The first worksheet has two parts, which this module reads:
 *
 *  1. The grid ("WRMI B26 Schedule effective November 1, 2026"): one column per transmitter, with
 *     its frequency and beam ("44° ENA"), and one block of four rows per UTC hour. The first row
 *     of a block gives the letter of the programme system on the air in that hour; the next three
 *     hold a short label ("RAE Argentina / Italian"). A single letter among the labels means a
 *     second system takes over within the hour. An empty block means the transmitter is off. A
 *     frequency written among the labels ("17790 kHz") is an annotation, not a programme.
 *  2. One table per programme system ("WRMI System D Schedule"), giving the programme of each day
 *     of the week, slot by slot, in UTC or in US Eastern Time, with the frequencies used. These
 *     tables are laid out for reading: a programme is written once inside a box drawn with cell
 *     borders (or a merged range) that covers its days and slots, often over two lines. Each box
 *     is read as one programme, for the days and slots it covers.
 *
 * The tables carry their own "effective" dates, and some are older than the grid. A programme of
 * a table is therefore used only where the current grid agrees with it (wrmi-extract.ts).
 *
 * Other parts of the worksheet (a stand-alone RAE table of 2024, a 2024 list of broadcasts via a
 * French site, notes) are not read. Kept free of Node APIs so it can be unit-tested.
 */
import type { SheetCells } from './xlsx';

export interface WrmiTransmitter {
  /** Column label, e.g. "Transmitter 2". */
  name: string;
  column: number;
  khz: number;
  /** Beam as written, e.g. "44° ENA" or "SAM/AFR". */
  beam: string;
  /** Azimuth of the beam (deg from true north) when the beam gives one. */
  azimuthDeg: number | null;
  /** Target areas of the beam, e.g. ["ENA"]. */
  areas: string[];
}

/** One system's share of a grid hour: its letter and the label written for it. */
export interface WrmiGridPart {
  system: string;
  label: string;
}

export interface WrmiGridColumn {
  transmitter: WrmiTransmitter;
  /** For each UTC hour 0–23, the systems on the air (none: off air), in order. */
  hours: WrmiGridPart[][];
}

/** A programme of a system table: one box, on one day of the week. */
export interface WrmiProgramme {
  /** Text of the box, lines joined with spaces. */
  label: string;
  /** Day of the week in the table's own time basis (ISO, 1 = Monday). */
  day: number;
  /** Minutes after midnight of that day, in the table's time basis; end > start, both may exceed 1440. */
  start: number;
  end: number;
  /** Frequencies (kHz) the table gives for the slots of the box (none: "Internet only" or not given). */
  khz: number[];
  /** First row of the box in the sheet, for messages. */
  row: number;
}

export interface WrmiTable {
  system: string;
  title: string;
  /** Effective date of the table (ISO), when it gives one. */
  effective: string | null;
  /** UTC, or US Eastern Time (EST in a B season, EDT in an A season). */
  basis: 'UTC' | 'ET';
  programmes: WrmiProgramme[];
}

export interface WrmiSheet {
  title: string;
  /** Season code of the grid, e.g. "B26". */
  season: string;
  /** Effective date of the grid (ISO). */
  effective: string | null;
  /** Offset of the grid's local clock column from UTC (minutes, e.g. −300 for EST), or null. */
  localOffsetMin: number | null;
  grid: WrmiGridColumn[];
  tables: WrmiTable[];
  warnings: string[];
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

/** "November 1, 2026" (also "1 November 2026") → "2026-11-01", or null. */
export function englishDate(s: string): string | null {
  const t = s.toLowerCase().replace(/,/g, ' ');
  let m = /([a-z]+)\s+(\d{1,2})\s+(\d{4})/.exec(t);
  let month = m ? MONTHS.indexOf(m[1]) : -1;
  let day = m ? Number(m[2]) : 0;
  let year = m ? Number(m[3]) : 0;
  if (month < 0) {
    m = /(\d{1,2})\s+([a-z]+)\s+(\d{4})/.exec(t);
    month = m ? MONTHS.indexOf(m[2]) : -1;
    day = m ? Number(m[1]) : 0;
    year = m ? Number(m[3]) : 0;
  }
  if (month < 0 || day < 1 || day > 31) return null;
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** "44° ENA" → 44 and ["ENA"]; "SAM/AFR" → null and ["SAM", "AFR"]. */
export function parseBeam(s: string): { azimuthDeg: number | null; areas: string[] } {
  const m = /^(\d{1,3})\s*°?\s*(.*)$/.exec(s.trim());
  const az = m ? Number(m[1]) : null;
  const rest = m ? m[2] : s;
  return {
    azimuthDeg: az !== null && az >= 0 && az < 360 ? az : null,
    areas: rest.split(/[\s/,]+/).map((a) => a.trim().toUpperCase()).filter((a) => /^[A-Z]{2,4}$/.test(a)),
  };
}

/** Clock time in a cell: "7 PM", "7:30 pm", "8:45pm", "19:00", or a day fraction (0.3125 = 07:30) → minutes. */
export function clockMinutes(s: string): number | null {
  const t = s.trim();
  let m = /^(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s*m\.?$/i.exec(t);
  if (m) {
    const h = Number(m[1]) % 12 + (m[3].toLowerCase() === 'p' ? 12 : 0);
    const min = Number(m[2] ?? 0);
    return h <= 23 && min <= 59 ? h * 60 + min : null;
  }
  m = /^(\d{1,2}):(\d{2})$/.exec(t);
  if (m) return Number(m[1]) <= 23 && Number(m[2]) <= 59 ? Number(m[1]) * 60 + Number(m[2]) : null;
  if (/^(?:0(?:\.\d+)?|\.\d+)$/.test(t)) {
    const v = Math.round((Number(t) * 1440) / 5) * 5;
    return v >= 0 && v < 1440 ? v : null;
  }
  return null;
}

/** "1200-1215" → [720, 735]; "2330-0000" → [1410, 1440]. */
export function utcSlot(s: string): [number, number] | null {
  const m = /^(\d{2})(\d{2})\s*-\s*(\d{2})(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const a = Number(m[1]) * 60 + Number(m[2]);
  let b = Number(m[3]) * 60 + Number(m[4]);
  if (Number(m[1]) > 23 || Number(m[2]) > 59 || Number(m[3]) > 24 || Number(m[4]) > 59) return null;
  if (b <= a) b += 1440;
  return [a, b];
}

/** Frequencies written in a cell ("9955.0", "5850, 9395", "7730 kHz"); [] for "Internet only" and the like. */
export function cellFrequencies(s: string): number[] {
  const out = new Set<number>();
  for (const m of s.matchAll(/(?<![\d.])(\d{4,5})(?:\.\d+)?(?![\d])/g)) {
    const k = Number(m[1]);
    if (k >= 1700 && k <= 30000) out.add(k);
  }
  return [...out].sort((a, b) => a - b);
}

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

// --- Grid ----------------------------------------------------------------------------------------

function parseGrid(cells: SheetCells, warnings: string[]): Pick<WrmiSheet, 'title' | 'season' | 'effective' | 'localOffsetMin' | 'grid'> | null {
  let title = '', season = '', effective: string | null = null;
  for (const r of cells.rows.slice(0, 10)) {
    for (let c = 1; c <= cells.maxCol && !title; c++) {
      const m = /^WRMI\s+([AB]\d{2})\s+Schedule\s+effective\s+(.+)$/i.exec(clean(cells.get(r, c)));
      if (m) {
        title = clean(cells.get(r, c));
        season = m[1].toUpperCase();
        effective = englishDate(m[2]);
      }
    }
  }
  if (!title) {
    warnings.push('no grid title ("WRMI <season> Schedule effective <date>")');
    return null;
  }
  // The header: a row naming the transmitters, then their frequencies, then their beams.
  const header = cells.rows.find((r) => countMatches(cells, r, /^Transmitter\s+\d+$/i) >= 5);
  if (header === undefined) {
    warnings.push('no transmitter header row');
    return null;
  }
  const khzRow = header + 1;
  const beamRow = header + 2;
  const transmitters: WrmiTransmitter[] = [];
  let utcCol = -1, localCol = -1;
  for (let c = 1; c <= cells.maxCol; c++) {
    const f = clean(cells.get(khzRow, c));
    if (/^UTC$/i.test(f) && utcCol < 0) utcCol = c;
    if (/^(EST|EDT|ET)$/i.test(f)) localCol = c;
    const name = clean(cells.get(header, c));
    const k = /^(\d{4,5})\s*kHz$/i.exec(f);
    if (/^Transmitter\s+\d+$/i.test(name) && k) {
      const beam = clean(cells.get(beamRow, c));
      transmitters.push({ name, column: c, khz: Number(k[1]), beam, ...parseBeam(beam) });
    }
  }
  if (utcCol < 0) {
    warnings.push('no UTC column in the grid');
    return null;
  }
  // Hour blocks: a row with "hh00" in the UTC column, followed by up to three label rows.
  const hourRows: { hour: number; row: number }[] = [];
  for (let r = beamRow + 1; r <= cells.maxRow; r++) {
    const m = /^(\d{2})00$/.exec(clean(cells.get(r, utcCol)));
    if (m && Number(m[1]) <= 23) hourRows.push({ hour: Number(m[1]), row: r });
    if (hourRows.length && countMatches(cells, r, /^Transmitter\s+\d+$/i) >= 5) break; // the repeated header ends the grid
  }
  const hours = new Set(hourRows.map((h) => h.hour));
  if (hours.size !== 24 || hourRows.length !== 24) {
    warnings.push(`grid has ${hourRows.length} hour rows (expected 24)`);
    return null;
  }
  let localOffsetMin: number | null = null;
  if (localCol > 0) {
    const offsets = new Set<number>();
    for (const { hour, row } of hourRows) {
      const local = clockMinutes(clean(cells.get(row, localCol)));
      if (local !== null) offsets.add((((local - hour * 60 + 720) % 1440) + 1440) % 1440 - 720);
    }
    if (offsets.size === 1) localOffsetMin = [...offsets][0];
    else warnings.push('the grid\'s local-time column does not give one offset from UTC');
  }
  const grid: WrmiGridColumn[] = transmitters.map((t) => ({ transmitter: t, hours: Array.from({ length: 24 }, () => []) }));
  for (let i = 0; i < hourRows.length; i++) {
    const { hour, row } = hourRows[i];
    const last = Math.min(row + 3, (hourRows[i + 1]?.row ?? row + 4) - 1);
    for (const col of grid) {
      const c = col.transmitter.column;
      const parts: WrmiGridPart[] = [];
      const head = clean(cells.get(row, c));
      if (/^[A-Z](?:[\s,/]+[A-Z])*$/.test(head)) for (const s of head.split(/[\s,/]+/)) parts.push({ system: s, label: '' });
      else if (head) warnings.push(`grid ${col.transmitter.khz} kHz ${String(hour).padStart(2, '0')}00: "${head}" is not a system letter`);
      for (let r = row + 1; r <= last; r++) {
        for (const line of cells.get(r, c).split('\n').map(clean).filter(Boolean)) {
          if (/^[A-Z]$/.test(line)) parts.push({ system: line, label: '' });
          else if (/^\d{4,5}\s*kHz$/i.test(line)) continue; // a frequency annotation, not a programme
          else if (parts.length) parts[parts.length - 1].label = clean(`${parts[parts.length - 1].label} ${line}`);
          else warnings.push(`grid ${col.transmitter.khz} kHz ${String(hour).padStart(2, '0')}00: label "${line}" without a system`);
        }
      }
      col.hours[hour] = parts;
    }
  }
  return { title, season, effective, localOffsetMin, grid };
}

function countMatches(cells: SheetCells, r: number, re: RegExp): number {
  let n = 0;
  for (let c = 1; c <= cells.maxCol; c++) if (re.test(clean(cells.get(r, c)))) n++;
  return n;
}

// --- System tables -------------------------------------------------------------------------------

interface Slot {
  row: number;
  start: number;
  end: number;
  khz: number[];
}

function parseTables(cells: SheetCells, warnings: string[]): WrmiTable[] {
  const tables: WrmiTable[] = [];
  for (const r of cells.rows) {
    let system = '', title = '';
    for (let c = 1; c <= cells.maxCol; c++) {
      const m = /^WRMI\s+System\s+([A-Z])\s+Schedule$/i.exec(clean(cells.get(r, c)));
      if (m) {
        system = m[1].toUpperCase();
        title = clean(cells.get(r, c));
      }
    }
    if (!system) continue;
    // The header row: the time basis in the first column, the days of the week, the frequencies.
    let headerRow = -1, effective: string | null = null;
    for (let h = r + 1; h <= r + 4 && headerRow < 0; h++) {
      const first = clean(cells.get(h, 1));
      if (/^(UTC|ET|EST|EDT)$/i.test(first) && countMatches(cells, h, /^(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day$/i) === 7) headerRow = h;
      else if (!effective && /(Effective|Updated)/i.test(first)) effective = englishDate(first.replace(/^.*?(Effective|Updated)\s*/i, ''));
    }
    if (headerRow < 0) {
      warnings.push(`${title}: no header row with the days of the week`);
      continue;
    }
    const basis: WrmiTable['basis'] = /^UTC$/i.test(clean(cells.get(headerRow, 1))) ? 'UTC' : 'ET';
    const dayCols: number[] = [];
    let freqCol = -1;
    for (let c = 2; c <= cells.maxCol; c++) {
      const h = clean(cells.get(headerRow, c)).toLowerCase();
      const d = DAYS.indexOf(h);
      if (d >= 0) dayCols[d] = c;
      if (/frequenc/.test(h)) freqCol = c;
    }
    // Slot rows, until the first row that is neither a slot nor empty.
    const slots: Slot[] = [];
    let previousStart = -1;
    for (let s = headerRow + 1; s <= cells.maxRow; s++) {
      const first = clean(cells.get(s, 1));
      const anyText = dayCols.some((c) => cells.get(s, c)) || (freqCol > 0 && cells.get(s, freqCol));
      if (!first) {
        if (anyText) warnings.push(`${title}, row ${s}: programme without a time`);
        continue;
      }
      let start: number, end: number;
      if (basis === 'UTC') {
        const t = utcSlot(first);
        if (!t) break;
        [start, end] = t;
      } else {
        const t = clockMinutes(first);
        if (t === null) break;
        start = t;
        // Eastern-time tables give only the start; the slot lasts until the next one.
        while (start < previousStart) start += 1440;
        end = start;
      }
      previousStart = start;
      const f = freqCol > 0 ? clean(cells.get(s, freqCol)) : '';
      const prev = slots[slots.length - 1];
      const contiguous = prev && prev.row === s - 1 && (basis === 'ET' || prev.end % 1440 === start % 1440);
      slots.push({ row: s, start, end, khz: f ? cellFrequencies(f) : contiguous ? prev.khz : [] });
    }
    if (basis === 'ET') {
      for (let i = 0; i < slots.length; i++) {
        const next = slots[i + 1];
        // The last slot of a table, or of a block, ends at the next full hour.
        slots[i].end = next && next.row === slots[i].row + 1 && next.start > slots[i].start ? next.start : Math.floor(slots[i].start / 60) * 60 + 60;
      }
    }
    if (dayCols.filter(Boolean).length !== 7 || !slots.length) {
      warnings.push(`${title}: no slots`);
      continue;
    }
    tables.push({ system, title, effective, basis, programmes: boxes(cells, slots, dayCols, title, warnings) });
  }
  return tables;
}

/**
 * The boxes of a table: cells of the day columns joined unless a border line or a gap in time
 * separates them, and every merged range kept whole. Each box with text is one programme, on each
 * of its days for the slots it covers on that day.
 */
function boxes(cells: SheetCells, slots: Slot[], dayCols: number[], title: string, warnings: string[]): WrmiProgramme[] {
  const n = slots.length;
  const parent = Array.from({ length: n * 7 }, (_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const join = (a: number, b: number) => {
    parent[find(a)] = find(b);
  };
  const id = (i: number, d: number) => i * 7 + d;
  for (let i = 0; i < n; i++) {
    const r = slots[i].row;
    for (let d = 0; d < 7; d++) {
      const c = dayCols[d];
      if (d < 6) {
        const c2 = dayCols[d + 1];
        const apart = c2 !== c + 1 || cells.borders(r, c).right || cells.borders(r, c2).left;
        if (!apart) join(id(i, d), id(i, d + 1));
      }
      if (i + 1 < n) {
        const below = slots[i + 1];
        const timeContiguous = slots[i].end % 1440 === below.start % 1440;
        const apart = below.row !== r + 1 || !timeContiguous || cells.borders(r, c).bottom || cells.borders(below.row, c).top;
        if (!apart) join(id(i, d), id(i + 1, d));
      }
    }
  }
  const rowIndex = new Map(slots.map((s, i) => [s.row, i]));
  const colIndex = new Map(dayCols.map((c, d) => [c, d]));
  for (const g of cells.merges) {
    let first = -1;
    for (let r = g.r0; r <= g.r1; r++) {
      const i = rowIndex.get(r);
      if (i === undefined) continue;
      for (let c = g.c0; c <= g.c1; c++) {
        const d = colIndex.get(c);
        if (d === undefined) continue;
        if (first < 0) first = id(i, d);
        else join(first, id(i, d));
      }
    }
  }
  const groups = new Map<number, number[]>();
  for (let k = 0; k < n * 7; k++) {
    const root = find(k);
    const g = groups.get(root);
    if (g) g.push(k);
    else groups.set(root, [k]);
  }
  const out: WrmiProgramme[] = [];
  for (const members of groups.values()) {
    members.sort((a, b) => a - b); // row-major: slots in order, days in order within a slot
    const texts: string[] = [];
    for (const k of members) {
      const t = clean(cells.get(slots[Math.floor(k / 7)].row, dayCols[k % 7]));
      if (t && texts[texts.length - 1] !== t) texts.push(t);
    }
    if (!texts.length) continue;
    const label = texts.join(' ');
    const byDay = new Map<number, number[]>();
    for (const k of members) {
      const list = byDay.get(k % 7) ?? [];
      list.push(Math.floor(k / 7));
      byDay.set(k % 7, list);
    }
    for (const [d, rows] of byDay) {
      rows.sort((a, b) => a - b);
      if (rows[rows.length - 1] - rows[0] !== rows.length - 1) {
        warnings.push(`${title}, row ${slots[rows[0]].row}: box "${label}" is not continuous on ${DAYS[d]}`);
        continue;
      }
      const khz = rows.map((i) => slots[i].khz).reduce((a, b) => a.filter((k) => b.includes(k)));
      let end = slots[rows[rows.length - 1]].end;
      const start = slots[rows[0]].start;
      while (end <= start) end += 1440;
      out.push({ label, day: d + 1, start, end, khz, row: slots[rows[0]].row });
    }
  }
  return out.sort((a, b) => a.row - b.row || a.day - b.day);
}

/** Read WRMI's schedule worksheet. Returns null (with the reasons in `warnings`) when its grid cannot be read. */
export function parseWrmiSheet(cells: SheetCells): WrmiSheet | null {
  const warnings: string[] = [];
  const grid = parseGrid(cells, warnings);
  if (!grid) return null;
  return { ...grid, tables: parseTables(cells, warnings), warnings };
}

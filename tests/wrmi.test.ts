/**
 * WRMI's schedule: reading the spreadsheet (xlsx.ts, wrmi.ts), reducing it to facts
 * (wrmi-extract.ts), merging them into the schedule (wrmi-merge.ts), the update pipeline, and the
 * model's use of WRMI's documented power levels.
 *
 * The spreadsheet is synthetic, laid out like WRMI's (grid, then one table per system, programme
 * boxes drawn with borders and merged cells); its programmes are made up for the tests.
 */
import { describe, expect, it } from 'vitest';
import { readWrmiSchedule, updateSchedule, wrmiChanges, type WrmiFiles, type WrmiLimits } from '../scripts/lib/schedule-update';
import type { DataMeta } from '../src/data/meta';
import { parseWrmiSheet } from '../src/data/sources/wrmi';
import { cellRef, firstSheetPath, parseCellBorders, parseSharedStrings, parseSheet } from '../src/data/sources/xlsx';
import type { ScheduleData, ScheduleEntry } from '../src/data/types';
import { extractWrmi, formatWeekdays, namedBroadcasters, namedLanguages, tableBroadcasters, type WrmiExtract, type WrmiRelay } from '../src/data/wrmi-extract';
import { WRMI_ANTENNAS, wrmiAntennasFor } from '../src/data/wrmi-antennas';
import { WRMI_SITE } from '../src/data/wrmi-facility';
import { addWrmiAzimuths, mergeWrmi } from '../src/data/wrmi-merge';
import { inferAntenna, powerFor, rangeSigmaDb, type TransmissionContext } from '../src/propagation/antenna';
import { computePattern, parseAntennaDesignation } from '../src/propagation/antenna-pattern';
import { TX_MODEL_PIECES } from '../src/propagation/model-pieces';
import { transmissionContext } from '../src/propagation/transmission-context';
import { onAirStatus } from '../src/ranking/certainty';
import { CSV, README } from './fixtures/eibi-fixture';

// --- A synthetic spreadsheet -------------------------------------------------------------------

const STYLES = `<styleSheet><borders count="4">
<border><left/><right/><top/><bottom/></border>
<border><left style="thin"/><right style="thin"/><top style="thin"/><bottom style="thin"/></border>
<border><left style="thin"/><right style="thin"/><top style="thin"/><bottom/></border>
<border><left style="thin"/><right style="thin"/><top/><bottom style="thin"/></border>
</borders><cellXfs count="4"><xf borderId="0"/><xf borderId="1"/><xf borderId="2"/><xf borderId="3"/></cellXfs></styleSheet>`;
/** Cell styles: every side bordered, a box's top cell (open below), a box's bottom cell (open above). */
const BOX = 1, TOP = 2, BOTTOM = 3;

class Sheet {
  private cells: string[] = [];
  private merges: string[] = [];
  set(ref: string, text: string, style = 0): this {
    const esc = text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    this.cells.push(`<c r="${ref}"${style ? ` s="${style}"` : ''} t="inlineStr"><is><t>${esc}</t></is></c>`);
    return this;
  }
  style(ref: string, style: number): this {
    this.cells.push(`<c r="${ref}" s="${style}"/>`);
    return this;
  }
  merge(range: string): this {
    this.merges.push(`<mergeCell ref="${range}"/>`);
    return this;
  }
  /** A programme written once in a merged range with a border around it. */
  box(range: string, text: string): this {
    const [a, b] = range.split(':').map((r) => cellRef(r)!);
    for (let r = a.row; r <= b.row; r++) {
      for (let c = a.col; c <= b.col; c++) {
        const ref = `${COLS[c - 1]}${r}`;
        if (r === a.row && c === a.col) this.set(ref, text, BOX);
        else this.style(ref, BOX);
      }
    }
    return this.merge(range);
  }
  xml(): string {
    return `<worksheet><sheetData>${this.cells.join('')}</sheetData><mergeCells>${this.merges.join('')}</mergeCells></worksheet>`;
  }
}

const COLS = 'ABCDEFGHI';
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** Grid: transmitters in B–F, UTC in A, EST in G; hour h in rows 5 + 4h … 8 + 4h. */
function grid(s: Sheet, season = 'B26'): void {
  s.set('A1', `WRMI ${season} Schedule effective November 1, 2026`);
  const tx: [string, string][] = [['5850', '315° NAM'], ['15770', '44° EUR'], ['9955', '160° LAM'], ['7780', '222° CAM'], ['9455', '315° NAM']];
  tx.forEach(([khz, beam], i) => {
    s.set(`${COLS[i + 1]}2`, `Transmitter ${i + 2}`).set(`${COLS[i + 1]}3`, `${khz} kHz`).set(`${COLS[i + 1]}4`, beam);
  });
  s.set('A3', 'UTC').set('G3', 'EST');
  const hours: Record<string, Record<number, string[]>> = {
    B: { 11: ['C'], 22: ['F', 'R Slovakia', 'D', 'RAE English'], 23: ['H', 'R Prague français', 'Radio Prague'] },
    C: { 6: ['H', 'Radio Eslovaquia'], 7: ['H'], 12: ['C', 'RAE Argentina', 'Italian'] },
    D: { 0: ['B'], 3: ['H', 'R Praga Intl', 'Radio Eslovaquia'], 13: ['B'], 22: ['B'], 23: ['B'] },
    E: { 9: ['C'] },
    F: { 23: ['D', 'RAE Argentina', 'portugués'] },
  };
  for (let h = 0; h < 24; h++) {
    const r = 5 + 4 * h;
    const local = (h + 19) % 24;
    s.set(`A${r}`, `${String(h).padStart(2, '0')}00`).set(`G${r}`, `${local % 12 || 12} ${local < 12 ? 'AM' : 'PM'}`);
    for (const c of 'BCDEF') {
      const lines = hours[c][h] ?? (c === 'C' ? ['J'] : []);
      lines.forEach((t, i) => s.set(`${c}${r + i}`, t));
    }
  }
  tx.forEach((_, i) => s.set(`${COLS[i + 1]}101`, `Transmitter ${i + 2}`)); // the repeated header
}

function tableHeader(s: Sheet, row: number, system: string, basis: string): void {
  s.set(`A${row}`, `WRMI System ${system} Schedule`).set(`A${row + 1}`, 'Effective March 10, 2024');
  s.set(`A${row + 2}`, basis);
  DAYS.forEach((d, i) => s.set(`${COLS[i + 1]}${row + 2}`, d));
  s.set(`I${row + 2}`, 'Frequencies kHz');
}

/** One programme in every day column of a row, each in its own box. */
function row(s: Sheet, r: number, time: string, texts: (string | null)[], freq: string): void {
  s.set(`A${r}`, time).set(`I${r}`, freq);
  texts.forEach((t, i) => (t ? s.set(`${COLS[i + 1]}${r}`, t, BOX) : s.style(`${COLS[i + 1]}${r}`, BOX)));
}

function syntheticFiles(season = 'B26'): WrmiFiles {
  const s = new Sheet();
  grid(s, season);
  // System D (UTC): RAE in English on weekdays, in Spanish on Saturdays (a box over two slots).
  tableHeader(s, 110, 'D', 'UTC');
  s.set('A113', '2230-2245').set('I113', '5850').box('B113:F114', 'RAE Argentina English');
  s.set('G113', 'RAE Argentina', TOP).set('H113', 'Show A', TOP);
  s.set('A114', '2245-2300').set('G114', 'español', BOTTOM).style('H114', BOTTOM);
  s.set('A115', '2300-2330').set('I115', '9455').set('B115', 'Show B', BOX).set('C115', 'RAE Argentina', TOP);
  for (const c of 'DEFGH') s.style(`${c}115`, BOX);
  s.set('A116', '2330-0000').set('C116', 'portugués', BOTTOM);
  for (const c of 'BDEFGH') s.style(`${c}116`, BOX);
  // System H (UTC): the 0300 programme is older than the grid, which names Radio Praga there.
  tableHeader(s, 120, 'H', 'UTC');
  s.set('A123', '0300-0330').set('I123', '9955').box('B123:H123', 'Radio Prague International');
  s.set('A124', '0630-0700').set('I124', '15770').box('B124:H124', 'Radio Eslovaquia Internacional');
  s.set('A125', '2300-2330').set('I125', '5850, 7730').box('B125:H125', 'Radio Prague Internationale (français)');
  // System B (US Eastern Time).
  tableHeader(s, 130, 'B', 'ET');
  s.set('A133', '8:00 AM').set('I133', '9955').box('B133:H133', 'Radio Prague International');
  s.set('A134', '8:30 AM').set('I134', '9955').box('B134:F134', 'Radio Eslovaquia Internacional');
  s.set('G134', 'Show C', BOX).set('H134', 'Show D', BOX);
  s.set('A135', '9:00 AM').set('I135', '9955').box('B135:H135', 'Show E');
  // System C (UTC).
  tableHeader(s, 140, 'C', 'UTC');
  row(s, 143, '0900-1000', ['Show F', 'Voice of Indonesia', 'Show F', 'Show F', 'Show F', 'Show F', 'Show F'], '7780 kHz');
  s.set('A144', '1100-1130').set('I144', '5850').box('B144:H144', 'E Bible Fellowship (Chinese)');
  s.set('A145', '1200-1215').set('I145', '15770 kHz').box('B145:D146', 'RAE - Italian');
  for (const c of 'EFGH') s.set(`${c}145`, 'Show G', BOX);
  s.set('A146', '1215-1230').set('I146', '15770 kHz');
  for (const c of 'EFGH') s.style(`${c}146`, BOX);
  return { sheet: s.xml(), sharedStrings: '', styles: STYLES };
}

const SMALL_WRMI: WrmiLimits = { minCarriers: 5, minOnAirHours: 10, minTables: 4, minRelays: 5 };

const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}${String(m % 60).padStart(2, '0')}`;
const relayKey = (r: WrmiExtract['relays'][number]) => `${r.khz} ${hm(r.startMin)}-${hm(r.endMin)} ${r.days || 'daily'} ${r.station} ${r.languages.join(',') || '?'}`;

// --- Spreadsheet reading -----------------------------------------------------------------------

describe('xlsx reading', () => {
  it('reads shared and rich-text strings, cell references and the first worksheet', () => {
    expect(parseSharedStrings('<sst><si><t>A &amp; B</t></si><si><r><t>Radio </t></r><r><t xml:space="preserve">Praga</t></r></si><si/></sst>')).toEqual([
      'A & B',
      'Radio Praga',
      '',
    ]);
    expect(cellRef('AB12')).toEqual({ row: 12, col: 28 });
    const workbook = '<workbook><sheets><sheet name="Sheet1" sheetId="1" r:id="rId3"/><sheet name="x" r:id="rId4"/></sheets></workbook>';
    const rels = '<Relationships><Relationship Id="rId4" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Target="worksheets/sheet1.xml"/></Relationships>';
    expect(firstSheetPath(workbook, rels)).toBe('xl/worksheets/sheet1.xml');
  });

  it('reads cell text, borders and merged ranges', () => {
    const cells = parseSheet(
      '<sheetData><c r="A1" t="s"><v>1</v></c><c r="B1" s="2"/><c r="C2" t="n"><v>9955.0</v></c></sheetData><mergeCells><mergeCell ref="B1:D2"/></mergeCells>',
      ['x', 'Radio\nPraga'],
      parseCellBorders(STYLES),
    );
    expect(cells.get(1, 1)).toBe('Radio\nPraga');
    expect(cells.get(2, 3)).toBe('9955.0');
    expect(cells.borders(1, 2)).toEqual({ left: true, right: true, top: true, bottom: false });
    expect(cells.borders(2, 3)).toEqual({ left: false, right: false, top: false, bottom: false });
    expect(cells.merges).toEqual([{ r0: 1, c0: 2, r1: 2, c1: 4 }]);
  });
});

describe("WRMI's schedule", () => {
  const files = syntheticFiles();
  const cells = parseSheet(files.sheet, parseSharedStrings(files.sharedStrings), parseCellBorders(files.styles));
  const sheet = parseWrmiSheet(cells)!;

  it('reads the grid: transmitters, beams, on-air hours and the offset of its local-time column', () => {
    expect(sheet).toMatchObject({ season: 'B26', effective: '2026-11-01', localOffsetMin: -300 });
    expect(sheet.grid.map((c) => [c.transmitter.khz, c.transmitter.azimuthDeg, c.transmitter.areas])).toEqual([
      [5850, 315, ['NAM']],
      [15770, 44, ['EUR']],
      [9955, 160, ['LAM']],
      [7780, 222, ['CAM']],
      [9455, 315, ['NAM']],
    ]);
    const hour22 = sheet.grid[0].hours[22];
    expect(hour22).toEqual([
      { system: 'F', label: 'R Slovakia' },
      { system: 'D', label: 'RAE English' },
    ]);
    expect(sheet.grid[1].hours.every((h) => h.length === 1)).toBe(true);
  });

  it('reads the programme boxes of the system tables', () => {
    const d = sheet.tables.find((t) => t.system === 'D')!;
    expect(d.basis).toBe('UTC');
    const rae = d.programmes.filter((p) => p.label.startsWith('RAE'));
    expect(rae.map((p) => [p.label, p.day, p.start, p.end])).toEqual([
      ['RAE Argentina English', 1, 1350, 1380],
      ['RAE Argentina English', 2, 1350, 1380],
      ['RAE Argentina English', 3, 1350, 1380],
      ['RAE Argentina English', 4, 1350, 1380],
      ['RAE Argentina English', 5, 1350, 1380],
      ['RAE Argentina español', 6, 1350, 1380],
      ['RAE Argentina portugués', 2, 1380, 1440],
    ]);
    const b = sheet.tables.find((t) => t.system === 'B')!;
    expect(b.basis).toBe('ET');
    expect(b.programmes.find((p) => p.label === 'Radio Eslovaquia Internacional')).toMatchObject({ start: 510, end: 540, khz: [9955] });
  });

  const { extract, stats } = extractWrmi(sheet, '2026-12-22T05:00:00.000Z');

  it('keeps the relays the grid supports, with UTC times, days and languages', () => {
    expect(extract.relays.map(relayKey)).toEqual([
      '5850 1100-1130 daily WRMI Radio Miami Int. C',
      '5850 2230-2300 Mo-Fr R.Argentina al Exterior E',
      '5850 2230-2300 Sa R.Argentina al Exterior S',
      '5850 2300-2330 daily Radio Prague F',
      '7780 0900-1000 Tu Voice of Indonesia ?',
      '9455 2300-0000 Tu R.Argentina al Exterior P',
      '9955 1300-1330 daily Radio Prague E',
      '9955 1330-1400 Mo-Fr Radio Slovakia Int. S',
      '15770 0630-0700 daily Radio Slovakia Int. S',
      '15770 1200-1230 Mo-We R.Argentina al Exterior I',
    ]);
    // Eastern Time: valid while the grid's offset (EST) is.
    expect(extract.relays.find((r) => r.khz === 9955 && r.startMin === 780)).toMatchObject({
      validFrom: '2026-11-01',
      validTo: '2027-03-13',
      basis: 'ET',
    });
    // The 0300 programme of System H: the grid names Radio Praga (Spanish) there instead.
    expect(stats.skipped['grid names another language']).toBe(7);
  });

  it('records the transmitters and what the grid names', () => {
    expect(extract.carriers.find((c) => c.khz === 9955)).toEqual({ khz: 9955, azimuthDeg: 160, target: 'LAm', onAirHours: [0, 3, 13, 22, 23] });
    expect(extract.carriers.find((c) => c.khz === 15770)!.onAirHours).toHaveLength(24);
    expect(extract.mentions).toContainEqual({ khz: 9955, hour: 3, station: 'Radio Prague', languages: ['S'] });
    expect(extract.mentions).toContainEqual({ khz: 5850, hour: 23, station: 'Radio Prague', languages: [] });
  });

  it('places a relay only on frequencies the table or the grid gives for it', () => {
    // System H at 2300 lists 5850 and 7730; 7730 is not in the grid.
    expect(extract.relays.filter((r) => r.station === 'Radio Prague' && r.startMin === 1380).map((r) => r.khz)).toEqual([5850]);
  });

  it('rejects a spreadsheet that is not the schedule, and an incomplete one', () => {
    expect(parseWrmiSheet(parseSheet('<sheetData><c r="A1" t="inlineStr"><is><t>Hello</t></is></c></sheetData>', []))).toBeNull();
    expect(() => readWrmiSchedule(files, 'now', { ...SMALL_WRMI, minRelays: 50 })).toThrow(/incomplete/);
  });

  it("reads another time buyer's programme as WRMI's own when its label names one language", () => {
    const s = new Sheet();
    grid(s);
    tableHeader(s, 110, 'B', 'ET');
    row(s, 113, '7:00 PM', ['Zion in Travail Spanish', 'Dialogando en el Camino', 'Show A', 'German (Spanish on Saturday)', 'Show A', 'Show A', 'Show A'], '9955');
    row(s, 114, '7:30 PM', ['Show B', 'Show B', 'Show B', 'Show B', 'Show B', 'Show B', 'Show B'], '9955');
    const own = parseWrmiSheet(parseSheet(s.xml(), [], parseCellBorders(STYLES)))!;
    const r = extractWrmi(own, 'now');
    // Monday 7 PM EST is Tuesday 0000 UTC; a title in Spanish names no language, two languages are ambiguous.
    expect(r.extract.relays.map(relayKey)).toEqual(['9955 0000-0030 Tu WRMI Radio Miami Int. S']);
    expect(r.extract.relays[0]).toMatchObject({ validFrom: '2026-11-01', validTo: '2027-03-13', basis: 'ET', system: 'B' });
    expect(r.stats.recognised).toBe(1);
  });
});

describe('labels', () => {
  it('finds broadcasters and the languages their names or labels give', () => {
    const n = namedBroadcasters('R Slovakia (Slo) Radio Slovakia (English)');
    expect(n.map((x) => [x.broadcaster.station, namedLanguages(x.text)])).toEqual([
      ['Radio Slovakia Int.', ['SK']],
      ['Radio Slovakia Int.', ['E']],
    ]);
    expect(namedBroadcasters('WRN Russian Radio Prague International').map((x) => x.text)).toEqual(['Radio Prague International']);
    expect(namedLanguages('RAE Argentina in German (Spanish on Saturday and Sunday)')).toEqual(['S', 'D']);
    expect(namedBroadcasters('Ledbetter\'s Bible A. Living the Bible')).toEqual([]);
  });

  it("takes a programme naming no broadcaster but one language as WRMI's own", () => {
    const station = (label: string) => tableBroadcasters(label).map((n) => [n.broadcaster.station, namedLanguages(n.text)]);
    expect(station('Zion in Travail Spanish')).toEqual([['WRMI Radio Miami Int.', ['S']]]);
    expect(station("God's Mighty Word (español)")).toEqual([['WRMI Radio Miami Int.', ['S']]]);
    expect(station('Radio Prague International')).toEqual([['Radio Prague', []]]); // a named broadcaster first
    expect(station('Dialogando en el Camino')).toEqual([]); // the language of a title is not read
    expect(station('German (Spanish on Saturday and Sunday)')).toEqual([]);
  });

  it('writes weekdays as EiBi does', () => {
    expect(formatWeekdays([1, 2, 3, 4, 5, 6, 7])).toBe('');
    expect(formatWeekdays([1, 2, 3, 4, 5])).toBe('Mo-Fr');
    expect(formatWeekdays([2, 4, 5])).toBe('Tu,Th,Fr');
    expect(formatWeekdays([6, 7, 1])).toBe('Sa-Mo');
    expect(formatWeekdays([1, 2])).toBe('Mo,Tu');
  });
});

// --- Merge ---------------------------------------------------------------------------------------

function entry(id: number, over: Partial<ScheduleEntry>): ScheduleEntry {
  return {
    id,
    khz: 5850,
    startMin: 0,
    endMin: 60,
    days: '',
    stationId: 0,
    languages: ['E'],
    target: 'NAm',
    siteId: 0,
    category: 'broadcast',
    mode: 'AM',
    validFrom: null,
    validTo: null,
    lastHeard: null,
    sources: ['eibi'],
    ...over,
  };
}

const T = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(2));

function dataset(): ScheduleData {
  return {
    formatVersion: 1,
    season: { code: 'B26', start: '2026-10-25T01:00:00.000Z', end: '2027-03-28T01:00:00.000Z' },
    generatedAt: '2026-12-22T05:00:00.000Z',
    sources: [],
    stations: [
      { id: 0, name: 'WRMI Radio Miami Int.', country: 'USA' },
      { id: 1, name: 'R.Argentina al Exterior', country: 'ARG' },
      { id: 2, name: 'Radio Prague', country: 'CZE' },
      { id: 3, name: 'Radio Slovakia Int.', country: 'SVK' },
      { id: 4, name: 'Voice of Indonesia', country: 'INS' },
      { id: 5, name: 'Other', country: 'D' },
    ],
    sites: [
      { id: 0, country: 'USA', code: 'o', name: 'Okeechobee', lat: 27.4583, lon: -80.9333, precision: 'site' },
      { id: 1, country: 'D', code: 'n', name: 'Nauen', lat: 52.65, lon: 12.91, precision: 'site' },
    ],
    languages: { E: { code: 'E', en: 'English' }, S: { code: 'S', en: 'Spanish' }, P: { code: 'P', en: 'Portuguese' }, M: { code: 'M', en: 'Mandarin' } },
    entries: [
      entry(0, { khz: 9955, startMin: T('2200'), endMin: T('0300') }),
      entry(1, { khz: 5850, startMin: T('2230'), endMin: T('2300') }),
      entry(2, { khz: 9455, startMin: T('2300'), endMin: T('2400') % 1440, days: 'irr', stationId: 1, languages: ['P'], lastHeard: '2026-11' }),
      entry(3, { khz: 15770, startMin: T('0630'), endMin: T('0700'), stationId: 3, languages: ['S'], lastHeard: '2023-07' }),
      entry(4, { khz: 15770, startMin: 0, endMin: 0, lastHeard: '2024-07' }),
      entry(5, { khz: 7780, startMin: T('0900'), endMin: T('1000'), stationId: 4, lastHeard: '2026-12' }),
      entry(6, { khz: 5850, startMin: T('1100'), endMin: T('1130'), languages: ['M'] }),
      entry(7, { khz: 5850, startMin: T('2300'), endMin: T('2330'), stationId: 2, languages: ['F'] }),
      entry(8, { khz: 5850, startMin: T('2230'), endMin: T('2300'), stationId: 5, siteId: 1 }),
      entry(9, { khz: 9955, startMin: T('0100'), endMin: T('0200'), stationId: 5, days: '24Dec' }),
      entry(10, { khz: 9955, startMin: T('1300'), endMin: T('1330'), stationId: 2 }),
    ],
  };
}

describe('merging WRMI\'s schedule', () => {
  const files = syntheticFiles();
  const { extract } = readWrmiSchedule(files, '2026-12-22T05:00:00.000Z', SMALL_WRMI);
  const describeEntries = (d: ScheduleData, khz: number) =>
    d.entries
      .filter((e) => e.khz === khz && e.siteId === 0)
      .map((e) => `${hm(e.startMin)}-${hm(e.endMin)} ${e.days || 'daily'} ${d.stations[e.stationId].name} ${e.languages.join(',')} [${e.sources.join(',')}]`)
      .sort();

  it('applies the operator\'s on-air hours, days and languages, and keeps EiBi elsewhere', () => {
    const d = dataset();
    const r = mergeWrmi(d, extract, { I: { code: 'I', en: 'Italian' }, C: { code: 'C', en: 'Chinese' } });
    expect(r.siteId).toBe(0);
    expect(describeEntries(d, 9955)).toEqual([
      '0100-0200 24Dec Other E [eibi]', // a dated broadcast need not follow the grid
      '1300-1330 daily Radio Prague E [eibi,wrmi]',
      '1330-1400 Mo-Fr Radio Slovakia Int. S [wrmi]',
      '2200-0100 daily WRMI Radio Miami Int. E [eibi,wrmi]', // off the air from 0100
    ]);
    expect(describeEntries(d, 5850)).toEqual([
      '1100-1130 daily WRMI Radio Miami Int. M [eibi,wrmi]', // EiBi's more specific language kept
      '2230-2300 Mo-Fr R.Argentina al Exterior E [wrmi]',
      '2230-2300 Sa R.Argentina al Exterior S [wrmi]',
      '2230-2300 Su WRMI Radio Miami Int. E [eibi,wrmi]',
      '2300-2330 daily Radio Prague F [eibi,wrmi]',
    ]);
    expect(describeEntries(d, 9455)).toEqual(['2300-0000 Tu R.Argentina al Exterior P [eibi,wrmi]']);
    expect(d.entries.find((e) => e.khz === 9455)!.lastHeard).toBe('2026-11');
    // WRMI's table (2024) gives Tuesdays only, but a listener logged EiBi's daily entry since.
    expect(describeEntries(d, 7780)).toEqual(['0900-1000 daily Voice of Indonesia E [eibi]']);
    expect(r.warnings.some((w) => /7780 kHz Voice of Indonesia Tu: WRMI's System C table \(2024-03-10\).*logged 2026-12/.test(w))).toBe(true);
    expect(describeEntries(d, 15770)).toEqual([
      '0000-0000 daily WRMI Radio Miami Int. E [eibi,wrmi]', // a longer listing containing the relay is kept
      '0630-0700 daily Radio Slovakia Int. S [eibi,wrmi]',
      '1200-1230 Mo-We R.Argentina al Exterior I [wrmi]',
    ]);
    // Another site's entry on the same frequency is not touched.
    expect(d.entries.find((e) => e.siteId === 1)).toMatchObject({ days: '', sources: ['eibi'] });
    expect(d.languages.I).toBeDefined();
    expect(d.entries.map((e) => e.id)).toEqual(d.entries.map((_, i) => i));
    expect(r.stats).toEqual({ added: 4, corrected: 1, confirmed: 7, trimmed: 2, removed: 0, unused: 0, superseded: 1, expired: 0 });
  });

  it('reports the end of the grid\'s US time period, and does not let it remove broadcasts silently', () => {
    expect(extract.easternTimeUntil).toBe('2027-03-13'); // EST grid: until US daylight saving time starts
    const clock = (w: string[]) => w.filter((x) => /Eastern Time|clocks/.test(x));

    // Well before: nothing to report.
    expect(clock(mergeWrmi(dataset(), extract, {}, '2026-12-22T05:00:00.000Z').warnings)).toEqual([]);

    // Within 14 days: the relays that will end are named; everything still applies.
    const soon = dataset();
    const r1 = mergeWrmi(soon, extract, {}, '2027-03-01T05:23:00.000Z');
    expect(clock(r1.warnings)).toHaveLength(1);
    expect(clock(r1.warnings)[0]).toMatch(/^2 relays from Eastern Time tables end on 2027-03-13, when US clocks change/);
    expect(clock(r1.warnings)[0]).toContain('9955 kHz 1300 daily Radio Prague; 9955 kHz 1330 Mo-Fr Radio Slovakia Int.');
    expect(r1.stats).toMatchObject({ expired: 0, trimmed: 2 });
    expect(describeEntries(soon, 9955)).toContain('1330-1400 Mo-Fr Radio Slovakia Int. S [wrmi]');

    // After: the ended relays are not applied, the grid's hours cut nothing, and both are reported.
    const after = dataset();
    const r2 = mergeWrmi(after, extract, {}, '2027-03-20T05:23:00.000Z');
    expect(clock(r2.warnings)).toHaveLength(1);
    expect(clock(r2.warnings)[0]).toMatch(/grid ended on 2027-03-13 \(clocks changed\): its on-air hours are no longer applied, and 2 relays from Eastern Time tables have ended \(9955 kHz 1300/);
    expect(r2.stats).toMatchObject({ expired: 2 });
    expect(describeEntries(after, 9955)).toEqual([
      '0100-0200 24Dec Other E [eibi]',
      '1300-1330 daily Radio Prague E [eibi]',
      '2200-0300 daily WRMI Radio Miami Int. E [eibi]', // neither cut nor confirmed by the standard-time grid
    ]);

    // An extract written before the period was recorded: taken from its Eastern Time relays.
    const older: WrmiExtract = { ...extract };
    delete older.easternTimeUntil;
    expect(clock(mergeWrmi(dataset(), older, {}, '2027-03-20T05:23:00.000Z').warnings)).toEqual(clock(r2.warnings));
  });

  it('lets a table change an entry logged before its date, or one EiBi gives no days for', () => {
    const d = dataset();
    d.entries[5].lastHeard = '2024-02';
    const r = mergeWrmi(d, extract);
    expect(describeEntries(d, 7780)).toEqual(['0900-1000 Tu Voice of Indonesia E [eibi,wrmi]']); // EiBi's language
    // EiBi's "irregular" names no days: WRMI's refine it, though the entry was logged since.
    expect(describeEntries(d, 9455)).toEqual(['2300-0000 Tu R.Argentina al Exterior P [eibi,wrmi]']);
    expect(r.stats).toMatchObject({ corrected: 2, superseded: 0 });
  });

  it('replaces EiBi\'s language for WRMI\'s own programme when WRMI names another', () => {
    const d = dataset();
    d.entries = [entry(0, { khz: 5850, startMin: T('1100'), endMin: T('1130'), languages: ['E'] })];
    const r = mergeWrmi(d, extract, { C: { code: 'C', en: 'Chinese' } });
    // EiBi's entry, corrected: still listed by EiBi.
    expect(describeEntries(d, 5850).filter((e) => e.includes('WRMI'))).toEqual(['1100-1130 daily WRMI Radio Miami Int. C [eibi,wrmi]']);
    expect(d.languages.C).toBeDefined();
    expect(r.stats).toMatchObject({ corrected: 1, removed: 0 });
    // Not if a listener logged EiBi's language after the table's date.
    const logged = dataset();
    logged.entries = [entry(0, { khz: 5850, startMin: T('1100'), endMin: T('1130'), languages: ['E'], lastHeard: '2025-01' })];
    expect(mergeWrmi(logged, extract).stats).toMatchObject({ corrected: 0, superseded: 1 });
    expect(describeEntries(logged, 5850).filter((e) => e.includes('WRMI'))).toEqual(['1100-1130 daily WRMI Radio Miami Int. E [eibi]']);
  });

  it('changes nothing without a site at WRMI\'s coordinates', () => {
    const d = dataset();
    d.sites[0] = { ...d.sites[0], lat: 26.9 };
    const before = JSON.stringify(d);
    expect(mergeWrmi(d, extract).siteId).toBe(-1);
    expect(JSON.stringify(d)).toBe(before);
  });

  it('gives entries without parameters the azimuth of WRMI\'s beam, and keeps the schedule\'s', () => {
    const d = dataset();
    d.entries = [
      entry(0, { khz: 15770, startMin: T('1800'), endMin: T('2100'), days: '24Dec' }),
      entry(1, { khz: 9955, startMin: T('1300'), endMin: T('1330'), powerKw: 100, azimuthDeg: 150, technicalSource: 'hfcc' }),
    ];
    const warnings: string[] = [];
    expect(addWrmiAzimuths(d, extract, warnings)).toBe(1);
    expect(d.entries[0]).toMatchObject({ azimuthDeg: 44, technicalSource: 'wrmi', sources: ['eibi', 'wrmi'] });
    expect(d.entries[1]).toMatchObject({ azimuthDeg: 150, technicalSource: 'hfcc' });
    expect(warnings[0]).toMatch(/9955 kHz/);
  });

  it('gives a beam the grid leaves without an azimuth the one WRMI gave by email, for that season only', () => {
    // "I think Transmitter 7 (17790 kHz) may not have the azimuth indicated. It is 160 degrees."
    const noAzimuth = (season: string): WrmiExtract => ({
      ...extract,
      season,
      carriers: [...extract.carriers, { khz: 17790, azimuthDeg: null, target: 'SAm', onAirHours: [15] }, { khz: 5800, azimuthDeg: null, target: 'SAm', onAirHours: [1] }],
    });
    const bare = (): ScheduleData => {
      const d = dataset();
      d.entries = [entry(0, { khz: 17790, startMin: T('1500'), endMin: T('1600'), sources: ['wrmi'] }), entry(1, { khz: 5800, startMin: T('0100'), endMin: T('0200'), sources: ['wrmi'] })];
      return d;
    };
    const d = bare();
    expect(addWrmiAzimuths(d, noAzimuth('B26'))).toBe(1);
    expect(d.entries[0]).toMatchObject({ azimuthDeg: 160, technicalSource: 'wrmi' });
    expect(d.entries[1].azimuthDeg).toBeUndefined(); // no azimuth from WRMI for this beam
    const later = bare();
    expect(addWrmiAzimuths(later, noAzimuth('A27'))).toBe(0);
    expect(later.entries[0].azimuthDeg).toBeUndefined();
    // The grid's own azimuth, when it gives one, comes first.
    const given = bare();
    const withAz = noAzimuth('B26');
    withAz.carriers = withAz.carriers.map((c) => (c.khz === 17790 ? { ...c, azimuthDeg: 142 } : c));
    addWrmiAzimuths(given, withAz);
    expect(given.entries[0].azimuthDeg).toBe(142);
  });

  it('lists what changed since the previous extract', () => {
    const previous: WrmiExtract = { ...extract, relays: extract.relays.slice(1), carriers: extract.carriers.map((c) => (c.khz === 9955 ? { ...c, onAirHours: [0] } : c)) };
    expect(wrmiChanges(previous, extract)).toEqual(['new relay: 5850 kHz 1100 daily WRMI Radio Miami Int. (C)', '9955 kHz: beam or on-air hours changed']);
  });
});

// --- Update pipeline -----------------------------------------------------------------------------

describe("merging WRMI's own programmes", () => {
  const ALL_HOURS = [...Array(24).keys()];
  const own = (over: Partial<WrmiRelay>): WrmiRelay => ({
    station: 'WRMI Radio Miami Int.',
    country: 'USA',
    languages: ['S'],
    khz: 9955,
    startMin: 0,
    endMin: 30,
    validFrom: null,
    validTo: null,
    system: 'B',
    basis: 'UTC',
    tableEffective: '2024-03-10',
    days: 'Tu',
    ...over,
  });
  const extractOf = (...relays: WrmiRelay[]): WrmiExtract => ({
    formatVersion: 1,
    season: 'B26',
    effective: '2026-11-01',
    easternTimeUntil: '2027-03-13',
    retrievedAt: '2026-12-25T12:00:00.000Z',
    carriers: [...new Set(relays.map((r) => r.khz))].map((khz) => ({ khz, azimuthDeg: 160, target: 'LAm', onAirHours: ALL_HOURS })),
    relays,
    mentions: [],
  });
  const withEntries = (...entries: ScheduleEntry[]): ScheduleData => ({ ...dataset(), entries });
  const listed = (d: ScheduleData, khz: number, dates = false) =>
    d.entries
      .filter((e) => e.khz === khz)
      .map(
        (e) =>
          `${hm(e.startMin)}-${hm(e.endMin)} ${e.days || 'daily'} ${d.stations[e.stationId].name.split(' ')[0]} ${e.languages.join(',')}` +
          (dates ? ` ${e.validFrom ?? '…'}/${e.validTo ?? '…'}` : ` [${e.sources.join(',')}]`),
      )
      .sort();
  const block = (over: Partial<ScheduleEntry> = {}) => entry(0, { khz: 9955, startMin: T('2200'), endMin: T('0100'), ...over });

  it("gives a programme in another language its slot in WRMI's longer entry, on its own days", () => {
    const d = withEntries(block());
    const r = mergeWrmi(d, extractOf(own({})));
    expect(listed(d, 9955)).toEqual([
      '0000-0030 Tu WRMI S [wrmi]',
      '0030-0100 Tu WRMI E [eibi,wrmi]', // after midnight: Tuesday, the day this piece starts
      '2200-0000 Mo WRMI E [eibi,wrmi]',
      '2200-0100 Tu-Su WRMI E [eibi,wrmi]',
    ]);
    expect(r.stats).toMatchObject({ added: 1, trimmed: 1, superseded: 0 });
  });

  it('only confirms a programme EiBi already lists in its language, and takes no days from it', () => {
    // EiBi: Russian daily inside the English block; WRMI's labels give Russian Mon–Sat only.
    const d = withEntries(
      block({ khz: 15770, startMin: 0, endMin: 0 }),
      entry(1, { khz: 15770, startMin: T('0700'), endMin: T('0730'), languages: ['R'] }),
    );
    const r = mergeWrmi(d, extractOf(own({ khz: 15770, startMin: T('0700'), endMin: T('0730'), days: 'Mo-Sa', languages: ['R'] })));
    expect(listed(d, 15770)).toEqual([
      '0000-0000 Su WRMI E [eibi,wrmi]',
      '0000-0700 Mo-Sa WRMI E [eibi,wrmi]',
      '0700-0730 daily WRMI R [eibi,wrmi]',
      '0730-0000 Mo-Sa WRMI E [eibi,wrmi]',
    ]);
    // Confirmed: the Russian entry (by the programme) and the three pieces of the block (by the grid).
    expect(r.stats).toMatchObject({ added: 0, corrected: 0, confirmed: 4, trimmed: 1 });
    // In the language of the longer entry: nothing changes.
    const same = withEntries(block({ khz: 5850, startMin: T('0100'), endMin: T('1300') }));
    mergeWrmi(same, extractOf(own({ khz: 5850, startMin: T('0830'), endMin: T('0900'), days: 'Mo,Sa', languages: ['E'] })));
    expect(listed(same, 5850)).toEqual(['0100-1300 daily WRMI E [eibi,wrmi]']);
  });

  it('applies a programme from an Eastern Time table until the US clock change only', () => {
    const d = withEntries(block());
    mergeWrmi(d, extractOf(own({ validFrom: '2026-11-01', validTo: '2027-03-13', basis: 'ET' })), {}, '2026-12-25T05:23:00.000Z');
    expect(listed(d, 9955, true)).toEqual([
      '0000-0030 Tu WRMI S 2026-11-01/2027-03-13',
      '0030-0100 Tu WRMI E 2026-11-01/2027-03-13',
      '2200-0000 Mo WRMI E 2026-11-01/2027-03-13',
      '2200-0100 Tu-Su WRMI E 2026-11-01/2027-03-13',
      '2200-0100 daily WRMI E 2027-03-14/…', // daylight time: the programme airs an hour earlier in UTC
      '2200-0100 daily WRMI E …/2026-10-31',
    ]);
  });

  it("is not stopped by a log of WRMI's longer entry, which does not say when it was heard", () => {
    const d = withEntries(block({ lastHeard: '2024-07' }));
    expect(mergeWrmi(d, extractOf(own({}))).stats).toMatchObject({ added: 1, superseded: 0 });
    // A log of an entry with the programme's own times, after the table's date, does stop it.
    const logged = withEntries(block(), entry(1, { khz: 9955, startMin: 0, endMin: T('0030'), lastHeard: '2025-01' }));
    const r = mergeWrmi(logged, extractOf(own({})));
    expect(r.stats).toMatchObject({ added: 0, superseded: 1 });
    // Kept as EiBi lists them; the logged entry is not confirmed by WRMI, the longer one still is (by the grid).
    expect(listed(logged, 9955)).toEqual(['0000-0030 daily WRMI E [eibi]', '2200-0100 daily WRMI E [eibi,wrmi]']);
  });

  it("splits by date an entry that a broadcaster's Eastern Time relay changes", () => {
    // Previously such a relay was not used: EiBi's entry runs to the end of the season.
    const d = withEntries(entry(0, { khz: 9955, startMin: T('1300'), endMin: T('1330'), stationId: 2 }));
    const relay = own({ station: 'Radio Prague', country: 'CZE', languages: ['E'], startMin: T('1300'), endMin: T('1330'), days: 'Mo-Fr' });
    const r = mergeWrmi(d, extractOf({ ...relay, validFrom: '2026-11-01', validTo: '2027-03-13', basis: 'ET' }));
    expect(listed(d, 9955, true)).toEqual([
      '1300-1330 Mo-Fr Radio E 2026-11-01/2027-03-13',
      '1300-1330 daily Radio E 2027-03-14/…',
      '1300-1330 daily Radio E …/2026-10-31',
    ]);
    expect(r.stats).toMatchObject({ corrected: 1, unused: 0 });
  });
});

describe('schedule update with WRMI', () => {
  const csv = [
    CSV,
    '5850;2230-2300;;USA;WRMI Radio Miami Int.;E;WNA;o;1;;',
    '9455;2300-2400;irr;ARG;R.Argentina al Exterior;P;CAm;/USA-o;1;;[1126]',
  ].join('\r\n');
  const readme = README.replace('   ROU  Romania', '   ROU  Romania\n   USA  United States of America').replace(
    '   ROU: Tiganesti',
    '   USA: o-Okeechobee, FL (WYFR) 27N27\'30"-80W56\'00"\n   ROU: Tiganesti',
  );
  const meta: DataMeta = { formatVersion: 1, schedule: { status: 'ok', season: 'B26', wrmi: { status: 'ok', updatedAt: '2026-12-21T05:00:00.000Z' } } };
  const base = {
    now: new Date('2026-12-22T05:00:00Z'),
    load: async () => ({ csv, readme }),
    meta,
    limits: { minRows: 3, minSites: 3, minLanguages: 2 },
    wrmiLimits: SMALL_WRMI,
  };

  it('applies WRMI\'s schedule and records it', async () => {
    const r = await updateSchedule({ ...base, loadWrmi: async () => syntheticFiles() });
    expect(r.errors).toEqual([]);
    expect(r.wrmi).toMatchObject({ fresh: true });
    expect(r.data!.sources.map((s) => s.id)).toEqual(['eibi', 'wrmi']);
    expect(r.data!.sources[1]).toMatchObject({ version: 'B26, effective 2026-11-01', retrievedAt: '2026-12-22T05:00:00.000Z' });
    // RAE's Portuguese broadcast is EiBi's (corrected); the other relays are new.
    expect(r.meta.schedule!.wrmi).toMatchObject({ status: 'ok', season: 'B26', effective: '2026-11-01', corrected: 1, added: 8 });
    const rae = r.data!.entries.filter((e) => r.data!.stations[e.stationId].name === 'R.Argentina al Exterior');
    expect(rae.map((e) => `${e.khz} ${e.days} ${e.languages.join()}`).sort()).toEqual(['15770 Mo-We I', '5850 Mo-Fr E', '5850 Sa S', '9455 Tu P']);
  });

  it('applies the previous extract of the same season when the spreadsheet cannot be used', async () => {
    const previous = (await updateSchedule({ ...base, loadWrmi: async () => syntheticFiles() })).wrmi!.extract!;
    const failing = async (): Promise<WrmiFiles> => {
      throw new Error('HTTP 500');
    };
    const r = await updateSchedule({ ...base, loadWrmi: failing, previousWrmi: { ...previous, retrievedAt: '2026-12-20T05:00:00.000Z' } });
    expect(r.wrmi).toMatchObject({ fresh: false, error: 'HTTP 500' });
    expect(r.data!.sources.find((s) => s.id === 'wrmi')!.retrievedAt).toBe('2026-12-20T05:00:00.000Z');
    expect(r.meta.schedule!.wrmi).toMatchObject({
      status: 'failed',
      updatedAt: '2026-12-21T05:00:00.000Z',
      lastError: 'HTTP 500',
      retainedFrom: '2026-12-20T05:00:00.000Z',
    });

    const otherSeason = await updateSchedule({ ...base, loadWrmi: failing, previousWrmi: { ...previous, season: 'A26' } });
    expect(otherSeason.data!.sources.map((s) => s.id)).toEqual(['eibi']);
    expect(otherSeason.meta.schedule!.wrmi).toMatchObject({ status: 'failed', lastError: 'HTTP 500' });
  });

  it('reports in the update when the grid\'s US time period has ended', async () => {
    const r = await updateSchedule({ ...base, now: new Date('2027-03-20T05:23:00Z'), loadWrmi: async () => syntheticFiles() });
    expect(r.data!.season.code).toBe('B26');
    expect(r.warnings.filter((w) => w.startsWith('WRMI: the US time period of WRMI\'s B26 grid ended on 2027-03-13'))).toHaveLength(1);
    expect(r.meta.schedule!.wrmi).toMatchObject({ status: 'ok', expired: 2 });
  });

  it('does not apply a schedule for another season', async () => {
    const r = await updateSchedule({ ...base, loadWrmi: async () => syntheticFiles('A27') });
    expect(r.wrmi!.error).toMatch(/season A27, not B26/);
    expect(r.data!.sources.map((s) => s.id)).toEqual(['eibi']);
  });
});

// --- Model ---------------------------------------------------------------------------------------

describe("WRMI's facility in the model", () => {
  const ctx: TransmissionContext = {
    tx: WRMI_SITE,
    txCountry: 'USA',
    homeCountry: 'ARG',
    target: 'NAm',
    category: 'broadcast',
    azimuthDeg: 315,
    powerKw: 100,
    technicalSource: 'hfcc',
    operatorPowersKw: [100],
    operatorPowerSource: 'wrmi',
  };

  it('keeps the power filed for a transmission, and uses the operator\'s power only without one', () => {
    expect(powerFor(ctx, inferAntenna(ctx))).toMatchObject({ source: 'schedule', kw: 100, assumed: false, documentedBy: 'hfcc' });
    // "Our nominal power on all frequencies is 100 kw": documented, with no spread.
    const bare: TransmissionContext = { ...ctx, powerKw: undefined, technicalSource: 'wrmi', siblingPowersKw: [50], siblingPowerSigmaDb: 1.8 };
    expect(powerFor(bare, inferAntenna(bare))).toEqual({ kw: 100, assumed: false, sigmaDb: 0, source: 'operator', documentedKw: [100], documentedBy: 'wrmi' });
    // Several levels (as WRMI's technical page gives them): the middle of the range in dB, with its spread.
    const levels: TransmissionContext = { ...bare, operatorPowersKw: [50, 100] };
    const p = powerFor(levels, inferAntenna(levels));
    expect(p).toMatchObject({ source: 'operator', assumed: true, documentedKw: [50, 100], documentedBy: 'wrmi' });
    expect(p.kw).toBeCloseTo(Math.sqrt(5000), 6);
    expect(p.sigmaDb).toBeCloseTo(rangeSigmaDb(50, 100), 9);
    const saved = TX_MODEL_PIECES.operatorPowerRange;
    try {
      TX_MODEL_PIECES.operatorPowerRange = false;
      expect(powerFor(ctx, inferAntenna(ctx))).toMatchObject({ source: 'schedule', kw: 100 });
      expect(powerFor(bare, inferAntenna(bare))).toMatchObject({ source: 'same-broadcaster-site', kw: 50 });
    } finally {
      TX_MODEL_PIECES.operatorPowerRange = saved;
    }
  });

  it('applies them to the transmissions of WRMI\'s site only', () => {
    const d = dataset();
    expect(transmissionContext(d, d.entries[1])).toMatchObject({ operatorPowersKw: [100], operatorPowerSource: 'wrmi' });
    expect(transmissionContext(d, d.entries[8])!.operatorPowersKw).toBeUndefined();
  });

  it('lists the antennas WRMI could use for a beam', () => {
    expect(WRMI_ANTENNAS.reduce((n, a) => n + a.ids.length, 0)).toBe(18); // 23 antennas, nested pairs counted once
    expect(wrmiAntennasFor(44, 15.77).map((a) => a.model)).toEqual(['TCI 611, 2×4 (2/4/1)', 'Double rhomboid, Type 1 (nested pair)', 'Double rhomboid, Type 1 (nested pair)']);
    expect(wrmiAntennasFor(44, 7.73).map((a) => a.type)).toEqual(['double-rhomboid', 'double-rhomboid']);
  });

  it('models a double rhomboid; with equal legs it is a rhombic', () => {
    const dr = parseAntennaDesignation('DRH168/36/223/29.6/55');
    expect(dr).toMatchObject({ kind: 'double-rhomboid', shortM: 168, longM: 223, heightM: 55 });
    for (const f of [5.05, 9.955, 17.79]) {
      const a = computePattern(parseAntennaDesignation('RH155/68/40')!, { fMHz: f })!;
      const b = computePattern(parseAntennaDesignation('DRH155/22/155/22/40')!, { fMHz: f })!;
      for (const [az, el] of [[0, 10], [15, 6], [-30, 20], [180, 12]]) expect(b.rawGainDbi(az, el)).toBeCloseTo(a.rawGainDbi(az, el), 6);
    }
  });
});

describe('listings in an operator\'s schedule', () => {
  it('are not unconfirmed for want of a recent log', () => {
    const now = new Date('2026-12-22T00:00:00Z');
    const old = entry(0, { lastHeard: '2023-07' });
    expect(onAirStatus(old, now)).toBe('unconfirmed');
    expect(onAirStatus({ ...old, sources: ['eibi', 'wrmi'] }, now)).toBe('scheduled');
  });
});

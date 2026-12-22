/**
 * Minimal reader for one worksheet of an Office Open XML spreadsheet (.xlsx), enough for the
 * schedule that WRMI publishes as a Google Sheets document (see wrmi.ts): cell text, merged ranges
 * and cell borders, which carry meaning there (one programme written once in a box drawn across
 * several day columns and time slots).
 *
 * Only what the schedule uses is read: shared strings (with rich-text runs), inline strings,
 * formula results and numbers, merged ranges, and of the styles only the cell borders (they draw
 * the programme boxes). Formulas, fonts, colours, drawings and the other worksheets are ignored.
 * The ZIP container is opened by the caller (scripts/lib/zip.ts), so this module has no Node APIs.
 */

export interface CellRange {
  /** First and last row and column, 1-based and inclusive. */
  r0: number;
  c0: number;
  r1: number;
  c1: number;
}

/** Which sides of a cell have a border line. */
export interface CellBorders {
  left: boolean;
  right: boolean;
  top: boolean;
  bottom: boolean;
}

const NO_BORDERS: CellBorders = { left: false, right: false, top: false, bottom: false };

export interface SheetCells {
  /** Text of a cell (trimmed of line breaks at the ends, inner line breaks kept as "\n"), "" when empty. */
  get(row: number, col: number): string;
  /** The border lines drawn on a cell's sides (from its style). */
  borders(row: number, col: number): CellBorders;
  /** Rows (1-based) that contain at least one non-empty cell, in order. */
  rows: number[];
  maxRow: number;
  maxCol: number;
  merges: CellRange[];
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** Decode the XML character and entity references of a text node. */
export function xmlText(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_, e: string) =>
    e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITIES[e],
  );
}

/** Concatenated text of the <t> elements inside an <si> or <is> element (plain or rich text). */
function runsText(xml: string): string {
  let out = '';
  for (const m of xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) out += xmlText(m[1]);
  return out;
}

/** The shared-string table (xl/sharedStrings.xml). */
export function parseSharedStrings(xml: string): string[] {
  const out: string[] = [];
  for (const m of xml.matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>|<si\s*\/>/g)) out.push(m[1] === undefined ? '' : runsText(m[1]));
  return out;
}

/** "AB12" → { row: 12, col: 28 }. */
export function cellRef(ref: string): { row: number; col: number } | null {
  const m = /^([A-Z]{1,3})(\d+)$/.exec(ref);
  if (!m) return null;
  let col = 0;
  for (const ch of m[1]) col = col * 26 + ch.charCodeAt(0) - 64;
  return { row: Number(m[2]), col };
}

/**
 * Path of the first worksheet listed in the workbook (xl/workbook.xml and its relationships), e.g.
 * "xl/worksheets/sheet1.xml", or null.
 */
export function firstSheetPath(workbookXml: string, relsXml: string): string | null {
  const sheet = /<sheet\s[^>]*?r:id="([^"]+)"/.exec(workbookXml);
  if (!sheet) return null;
  for (const m of relsXml.matchAll(/<Relationship\s([^>]*?)\/?>/g)) {
    const id = /\bId="([^"]+)"/.exec(m[1])?.[1];
    const target = /\bTarget="([^"]+)"/.exec(m[1])?.[1];
    if (id === sheet[1] && target) return target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
  }
  return null;
}

/**
 * The borders of each cell style (xl/styles.xml): for every entry of <cellXfs>, in order, the sides
 * of its <border> that have a line style.
 */
export function parseCellBorders(stylesXml: string): CellBorders[] {
  const section = (name: string) => new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(stylesXml)?.[1] ?? '';
  const borders = [...section('borders').matchAll(/<border(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/border>)/g)].map((m): CellBorders => {
    const body = m[1] ?? '';
    const side = (name: string) => new RegExp(`<${name}\\s[^>]*?style="(?!none")[^"]+"`).test(body);
    return { left: side('left'), right: side('right'), top: side('top'), bottom: side('bottom') };
  });
  return [...section('cellXfs').matchAll(/<xf\s([^>]*?)(?:\/>|>[\s\S]*?<\/xf>)/g)].map((m) => {
    const id = /\bborderId="(\d+)"/.exec(m[1]);
    return (id && borders[Number(id[1])]) || NO_BORDERS;
  });
}

/** Cells and merged ranges of a worksheet (xl/worksheets/sheetN.xml), with the cell borders when the styles are given. */
export function parseSheet(sheetXml: string, sharedStrings: readonly string[], cellBorders: readonly CellBorders[] = []): SheetCells {
  const cells = new Map<number, Map<number, string>>();
  const styles = new Map<string, number>();
  let maxRow = 0, maxCol = 0;
  const cellRe = /<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
  for (const m of sheetXml.matchAll(cellRe)) {
    const attrs = m[1];
    const body = m[2] ?? '';
    const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1];
    const at = ref ? cellRef(ref) : null;
    if (!at) continue;
    const style = /\bs="(\d+)"/.exec(attrs)?.[1];
    if (style !== undefined && style !== '0') styles.set(`${at.row}:${at.col}`, Number(style));
    const type = /\bt="([^"]+)"/.exec(attrs)?.[1] ?? 'n';
    let text = '';
    if (type === 'inlineStr') text = runsText(/<is>([\s\S]*?)<\/is>/.exec(body)?.[1] ?? '');
    else {
      const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      if (v === undefined) continue;
      text = type === 's' ? (sharedStrings[Number(v)] ?? '') : xmlText(v);
    }
    text = text.replace(/\r\n?/g, '\n').replace(/^\n+|\n+$/g, '');
    if (!text.trim()) continue;
    let row = cells.get(at.row);
    if (!row) cells.set(at.row, (row = new Map()));
    row.set(at.col, text);
    maxRow = Math.max(maxRow, at.row);
    maxCol = Math.max(maxCol, at.col);
  }
  const merges: CellRange[] = [];
  for (const m of sheetXml.matchAll(/<mergeCell\s+ref="([A-Z]+\d+):([A-Z]+\d+)"/g)) {
    const a = cellRef(m[1]), b = cellRef(m[2]);
    if (a && b) merges.push({ r0: Math.min(a.row, b.row), c0: Math.min(a.col, b.col), r1: Math.max(a.row, b.row), c1: Math.max(a.col, b.col) });
  }
  return {
    get: (r, c) => cells.get(r)?.get(c) ?? '',
    borders: (r, c) => cellBorders[styles.get(`${r}:${c}`) ?? 0] ?? NO_BORDERS,
    rows: [...cells.keys()].sort((a, b) => a - b),
    maxRow,
    maxCol,
    merges,
  };
}

/**
 * Drawing of coverage maps on a canvas: the land of the app's world map (Natural Earth outlines,
 * public/geo/world.json), the grid's cells in the colour of their band, and the transmitter and
 * the receiver. The same drawing goes into the downloadable image, with the details around it.
 *
 * Projection: equirectangular, with the scale of longitude reduced by the cosine of the region's
 * middle latitude so that regional maps keep their shapes (1 for the world map).
 */
import {
  BAND_COLOURS,
  MUTED_BAND_COLOURS,
  PROGRESSIVE_FACTORS,
  RELIABILITY_BAND_COLOURS,
  bandOf,
  type CoverageGridResult,
  type GridSpec,
} from '../../propagation/coverage-grid';

export type Quantity = 'snr' | 'reliability';

const COLOURS = {
  sea: '#191c20',
  land: '#32353a',
  // Coastlines: a light line on a dark casing, visible on the dark sea and on the lightest bands.
  coast: 'rgba(226, 226, 233, 0.85)',
  coastCasing: 'rgba(17, 19, 24, 0.4)',
  graticule: 'rgba(142, 144, 153, 0.22)',
  transmitter: '#ffb951',
  receiver: '#e2e2e9',
  ring: '#111318',
};

export interface Projection {
  /** The map's window (deg), the grid's bounds widened by half a cell. */
  south: number;
  north: number;
  west: number;
  east: number;
  /** Pixels per degree of longitude and latitude. */
  sx: number;
  sy: number;
  width: number;
  height: number;
  x(lon: number): number;
  y(lat: number): number;
  lon(x: number): number;
  lat(y: number): number;
}

/** The projection of a grid onto a map `width` pixels wide (height follows). */
export function projection(g: GridSpec, width: number): Projection {
  const h = g.stepDeg / 2;
  const south = Math.max(-90, g.bounds.south - h), north = Math.min(90, g.bounds.north + h);
  const west = g.wrap ? -180 : g.bounds.west - h, east = g.wrap ? 180 : g.bounds.east + h;
  const k = g.wrap ? 1 : Math.cos((((south + north) / 2) * Math.PI) / 180);
  const sx = width / (east - west);
  const sy = sx / k;
  const height = Math.round((north - south) * sy);
  return {
    south,
    north,
    west,
    east,
    sx,
    sy,
    width,
    height,
    x: (lon) => (lon - west) * sx,
    y: (lat) => (north - lat) * sy,
    lon: (x) => west + x / sx,
    lat: (y) => north - y / sy,
  };
}

/** Width/height ratio of a grid's map. */
export function aspect(g: GridSpec): number {
  const p = projection(g, 1000);
  return p.width / p.height;
}

let landPath: Path2D | null = null;
let landD: string | null = null;
/** The land outlines as a Path2D in (lon, −lat) coordinates (the SVG path of world.json). */
export function land(d: string): Path2D | null {
  if (!d || typeof Path2D === 'undefined') return null;
  if (d !== landD) {
    landPath = new Path2D(d);
    landD = d;
  }
  return landPath;
}

export interface Marker {
  lat: number;
  lon: number;
  kind: 'transmitter' | 'receiver';
}

export interface MapDrawing {
  grid: GridSpec;
  result: CoverageGridResult | null;
  quantity: Quantity;
  land: Path2D | null;
  markers: Marker[];
  /** The hour is off air: the cells are drawn in the muted colours (MUTED_BAND_COLOURS). */
  hypothetical: boolean;
}

const rgb = (hex: string) => [1, 3, 5].map((o) => parseInt(hex.slice(o, o + 2), 16));
const BAND_RGB = BAND_COLOURS.map(rgb);
const RELIABILITY_RGB = RELIABILITY_BAND_COLOURS.map(rgb);
const MUTED_RGB = MUTED_BAND_COLOURS.map(rgb);
let layer: HTMLCanvasElement | null = null;

/**
 * The node whose value is shown at a node of the grid: the node itself once computed, otherwise
 * the nearest node of the finest finished pass around it (cells of a pass with factor f are f
 * nodes wide and centred on their node), or −1 while nothing around it is computed.
 */
export function shownNode(g: GridSpec, done: Uint8Array, row: number, col: number): number {
  for (let k = PROGRESSIVE_FACTORS.length - 1; k >= 0; k--) {
    const f = PROGRESSIVE_FACTORS[k];
    const pr = Math.min(Math.round(row / f) * f, Math.floor((g.nLat - 1) / f) * f);
    let pc = Math.round(col / f) * f;
    pc = g.wrap ? pc % g.nLon : Math.min(pc, Math.floor((g.nLon - 1) / f) * f);
    const i = pr * g.nLon + pc;
    if (done[i]) return i;
  }
  return -1;
}

/** The grid as an image, one pixel per node (north up), in the colour of each node's band. */
function cellImage(r: CoverageGridResult, quantity: Quantity, muted: boolean): HTMLCanvasElement {
  const g = r.grid;
  // The probability shown is VOACAP's reliability (a share of days of the month); the app's, with the
  // power and antenna uncertainties folded in, goes only into the CSV.
  const v = quantity === 'snr' ? r.values.snrDb : r.values.reliabilityVoacap;
  layer ??= document.createElement('canvas');
  if (layer.width !== g.nLon || layer.height !== g.nLat) {
    layer.width = g.nLon;
    layer.height = g.nLat;
  }
  const c = layer.getContext('2d')!;
  const img = c.createImageData(g.nLon, g.nLat);
  const px = img.data;
  const colours = muted ? MUTED_RGB : quantity === 'snr' ? BAND_RGB : RELIABILITY_RGB;
  for (let row = 0; row < g.nLat; row++) {
    for (let col = 0; col < g.nLon; col++) {
      const i = shownNode(g, r.done, row, col);
      const k = i < 0 ? -1 : bandOf(quantity, v[i]);
      if (k < 0) continue;
      const o = ((g.nLat - 1 - row) * g.nLon + col) * 4;
      px[o] = colours[k][0];
      px[o + 1] = colours[k][1];
      px[o + 2] = colours[k][2];
      px[o + 3] = 255;
    }
  }
  c.putImageData(img, 0, 0);
  return layer;
}

/**
 * Draws the map into a rectangle of the context (CSS pixels, any transform already applied for
 * the device pixel ratio). A map still being computed shows each area at the finest pass reached
 * (see shownNode); a finished one shows every node as its own cell.
 */
export function drawMap(ctx: CanvasRenderingContext2D, ox: number, oy: number, p: Projection, m: MapDrawing): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(ox, oy, p.width, p.height);
  ctx.clip();
  ctx.fillStyle = COLOURS.sea;
  ctx.fillRect(ox, oy, p.width, p.height);

  const toMap = () => ctx.setTransform(...withBase(ctx, p.sx, 0, 0, p.sy, ox - p.west * p.sx, oy + p.north * p.sy));
  const base = ctx.getTransform();
  // A region past 180° (Oceania and the Pacific) shows the land west of −180° again, shifted.
  const land = (paint: (path: Path2D) => void) => {
    toMap();
    paint(m.land!);
    if (p.east > 180) {
      ctx.translate(360, 0);
      paint(m.land!);
    }
    ctx.setTransform(base);
  };
  if (m.land) {
    ctx.fillStyle = COLOURS.land;
    land((path) => ctx.fill(path));
  }

  // Graticule: every 30° on the world map, every 10° on regional ones.
  const every = m.grid.wrap ? 30 : 10;
  ctx.strokeStyle = COLOURS.graticule;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let lon = Math.ceil(p.west / every) * every; lon <= p.east; lon += every) {
    const x = Math.round(ox + p.x(lon)) + 0.5;
    ctx.moveTo(x, oy);
    ctx.lineTo(x, oy + p.height);
  }
  for (let lat = Math.ceil(p.south / every) * every; lat <= p.north; lat += every) {
    const y = Math.round(oy + p.y(lat)) + 0.5;
    ctx.moveTo(ox, y);
    ctx.lineTo(ox + p.width, y);
  }
  ctx.stroke();

  const r = m.result;
  if (r) {
    // One opaque image, one pixel per node, scaled up without smoothing and drawn once at a
    // uniform opacity: no cell is painted twice, and a node of the uncoloured band hides the
    // coarser cell that stood there before it was computed.
    const g = r.grid;
    const image = cellImage(r, m.quantity, m.hypothetical);
    const half = g.stepDeg / 2;
    const x0 = ox + p.x(g.bounds.west - half);
    const y0 = oy + p.y(g.bounds.south + (g.nLat - 1) * g.stepDeg + half);
    const w = g.nLon * g.stepDeg * p.sx, h = g.nLat * g.stepDeg * p.sy;
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 0.9;
    ctx.drawImage(image, x0, y0, w, h);
    // The world wraps: the cells at −180° also show at +180°.
    if (g.wrap) ctx.drawImage(image, x0 + 360 * p.sx, y0, w, h);
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = true;
  }

  if (m.land) {
    const px = 1 / Math.sqrt(p.sx * p.sy); // one CSS pixel in map units
    ctx.lineJoin = 'round';
    ctx.strokeStyle = COLOURS.coastCasing;
    ctx.lineWidth = 1.8 * px;
    land((path) => ctx.stroke(path));
    ctx.strokeStyle = COLOURS.coast;
    ctx.lineWidth = 0.8 * px;
    land((path) => ctx.stroke(path));
  }

  for (const mk of m.markers) {
    const lon = p.east > 180 && mk.lon < p.west ? mk.lon + 360 : mk.lon;
    if (mk.lat < p.south || mk.lat > p.north || lon < p.west || lon > p.east) continue;
    const x = ox + p.x(lon), y = oy + p.y(mk.lat);
    ctx.beginPath();
    ctx.arc(x, y, mk.kind === 'transmitter' ? 6 : 5, 0, 2 * Math.PI);
    ctx.fillStyle = mk.kind === 'transmitter' ? COLOURS.transmitter : COLOURS.receiver;
    ctx.strokeStyle = COLOURS.ring;
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/** A transform composed with the context's current one (device pixel ratio). */
function withBase(ctx: CanvasRenderingContext2D, a: number, b: number, c: number, d: number, e: number, f: number): [number, number, number, number, number, number] {
  const t = ctx.getTransform().multiply(new DOMMatrix([a, b, c, d, e, f]));
  return [t.a, t.b, t.c, t.d, t.e, t.f];
}

/** The node under a point of the map (CSS pixels from its corner), if computed. */
export function nodeAt(r: CoverageGridResult, p: Projection, x: number, y: number): number | null {
  const g = r.grid;
  const lat = p.lat(y), lon = p.lon(x);
  const row = Math.round((lat - g.bounds.south) / g.stepDeg);
  let col = Math.round((lon - g.bounds.west) / g.stepDeg);
  if (g.wrap) col = ((col % g.nLon) + g.nLon) % g.nLon;
  if (row < 0 || row >= g.nLat || col < 0 || col >= g.nLon) return null;
  const i = shownNode(g, r.done, row, col);
  return i < 0 ? null : i;
}

export interface LegendItem {
  colour: string | null;
  label: string;
}

export interface ExportText {
  title: string;
  lines: string[];
  legendTitle: string;
  legend: LegendItem[];
  notes: string[];
  credit: string;
}

/** The downloadable image: the details, the map, the colour scale, the notes and the credit. */
export function drawExport(m: MapDrawing, t: ExportText): HTMLCanvasElement {
  const W = 1200, pad = 40, mapW = W - 2 * pad;
  const p = projection(m.grid, mapW);
  const font = (size: number, weight = 400) => `${weight} ${size}px system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', Arial, sans-serif`;
  const measure = document.createElement('canvas').getContext('2d')!;
  // Lay out the text first, to size the canvas.
  const wrap = (text: string, size: number, maxW: number): string[] => {
    measure.font = font(size);
    const out: string[] = [];
    let line = '';
    for (const word of text.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (measure.measureText(next).width > maxW && line) {
        out.push(line);
        line = word;
      } else line = next;
    }
    if (line) out.push(line);
    return out;
  };
  const lines = t.lines.flatMap((l) => wrap(l, 18, mapW));
  const notes = t.notes.flatMap((l) => wrap(l, 16, mapW));
  measure.font = font(16);
  const legendRows: LegendItem[][] = [];
  let row: LegendItem[] = [], rowW = 0;
  for (const it of t.legend) {
    const w = 28 + measure.measureText(it.label).width + 28;
    if (rowW + w > mapW && row.length) {
      legendRows.push(row);
      row = [];
      rowW = 0;
    }
    row.push(it);
    rowW += w;
  }
  if (row.length) legendRows.push(row);
  const H = pad + 34 + lines.length * 26 + 16 + p.height + 24 + 24 + legendRows.length * 28 + 12 + notes.length * 22 + 20 + 22 + pad;

  const c = document.createElement('canvas');
  c.width = W;
  c.height = Math.ceil(H);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#111318';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.textBaseline = 'top';
  let y = pad;
  ctx.fillStyle = '#e2e2e9';
  ctx.font = font(28, 500);
  ctx.fillText(t.title, pad, y);
  y += 40;
  ctx.font = font(18);
  ctx.fillStyle = '#c4c6d0';
  for (const l of lines) {
    ctx.fillText(l, pad, y);
    y += 26;
  }
  y += 10;
  drawMap(ctx, pad, y, p, m);
  ctx.strokeStyle = '#44474e';
  ctx.lineWidth = 1;
  ctx.strokeRect(pad + 0.5, y + 0.5, p.width - 1, p.height - 1);
  y += p.height + 20;
  ctx.font = font(16, 500);
  ctx.fillStyle = '#e2e2e9';
  ctx.fillText(t.legendTitle, pad, y);
  y += 26;
  ctx.font = font(16);
  for (const r of legendRows) {
    let x = pad;
    for (const it of r) {
      if (it.colour) {
        ctx.fillStyle = it.colour;
        ctx.fillRect(x, y + 1, 18, 18);
      } else {
        ctx.strokeStyle = '#8e9099';
        ctx.strokeRect(x + 0.5, y + 1.5, 17, 17);
      }
      ctx.fillStyle = '#c4c6d0';
      ctx.fillText(it.label, x + 26, y + 2);
      x += 28 + ctx.measureText(it.label).width + 28;
    }
    y += 28;
  }
  y += 10;
  ctx.fillStyle = '#c4c6d0';
  for (const l of notes) {
    ctx.fillText(l, pad, y);
    y += 22;
  }
  y += 16;
  ctx.font = font(15, 500);
  ctx.fillStyle = '#80d5ca';
  ctx.fillText(t.credit, pad, y);
  return c;
}

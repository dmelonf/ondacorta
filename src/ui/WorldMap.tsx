/**
 * Lightweight SVG world map (equirectangular, x = lon, y = −lat) drawn from Natural Earth land
 * outlines. No tiles and no third-party requests.
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { DATA_PATHS } from '../config/app';
import type { LatLon } from '../geo/geodesy';
import { es } from '../i18n/es';
import { Icon } from './primitives';

let landPromise: Promise<string> | null = null;
function loadLand(): Promise<string> {
  landPromise ??= fetch(import.meta.env.BASE_URL + DATA_PATHS.worldMap)
    .then((r) => (r.ok ? (r.json() as Promise<{ d: string }>) : { d: '' }))
    .then((j) => j.d)
    .catch(() => '');
  return landPromise;
}

function useLand(): string {
  const [d, setD] = useState('');
  useEffect(() => {
    let alive = true;
    void loadLand().then((x) => alive && setD(x));
    return () => {
      alive = false;
    };
  }, []);
  return d;
}

/** Split a polyline where it crosses the antimeridian so it does not streak across the map. */
function pathD(points: LatLon[]): string {
  let d = '';
  let prev: LatLon | null = null;
  for (const p of points) {
    const jump = prev && Math.abs(p.lon - prev.lon) > 180;
    d += `${!prev || jump ? 'M' : 'L'}${p.lon.toFixed(2)} ${(-p.lat).toFixed(2)}`;
    prev = p;
  }
  return d;
}

/** Night-side polygon for a given instant (simple solar position, ample for display). */
export function nightPolygon(date: Date): string {
  const start = Date.UTC(date.getUTCFullYear(), 0, 0);
  const doy = (date.getTime() - start) / 86400_000;
  const decl = 23.44 * Math.sin(((2 * Math.PI) / 365) * (doy - 81));
  const b = ((2 * Math.PI) / 364) * (doy - 81);
  const eot = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b); // minutes
  const utcH = date.getUTCHours() + date.getUTCMinutes() / 60;
  const subLon = -15 * (utcH - 12 + eot / 60);
  const d2r = Math.PI / 180;
  const td = Math.tan((Math.abs(decl) < 0.1 ? 0.1 : decl) * d2r);
  const pts: string[] = [];
  for (let lon = -180; lon <= 180; lon += 3) {
    const lat = Math.atan(-Math.cos((lon - subLon) * d2r) / td) / d2r;
    pts.push(`${lon} ${(-lat).toFixed(2)}`);
  }
  // Night lies on the pole opposite to the subsolar latitude.
  const poleY = decl > 0 ? 90 : -90;
  return `M-180 ${poleY}L${pts.join('L')}L180 ${poleY}Z`;
}

const GRATICULE = (() => {
  let d = '';
  for (let lon = -150; lon <= 150; lon += 30) d += `M${lon} -90V90`;
  for (let lat = -60; lat <= 60; lat += 30) d += `M-180 ${-lat}H180`;
  return d;
})();

/**
 * Initial view that frames a path with some margin. Paths that cross the antimeridian or span
 * most of the globe keep the whole-world view.
 */
export function fitView(points: LatLon[]): { center: LatLon; zoom: number } {
  if (points.length < 2) return { center: { lat: 0, lon: 0 }, zoom: 1 };
  let minLat = 90, maxLat = -90, minLon = 180, maxLon = -180;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (i > 0 && Math.abs(p.lon - points[i - 1].lon) > 180) return { center: { lat: 0, lon: 0 }, zoom: 1 };
    minLat = Math.min(minLat, p.lat);
    maxLat = Math.max(maxLat, p.lat);
    minLon = Math.min(minLon, p.lon);
    maxLon = Math.max(maxLon, p.lon);
  }
  const zoom = Math.max(1, Math.min(6, 360 / (Math.max(maxLon - minLon, 10) * 1.8), 180 / (Math.max(maxLat - minLat, 10) * 1.8)));
  return { center: { lat: (minLat + maxLat) / 2, lon: (minLon + maxLon) / 2 }, zoom };
}

/** Keep the visible window inside the map. */
function clampView(v: ViewState): ViewState {
  const hw = 180 / v.zoom;
  const hh = 90 / v.zoom;
  return {
    zoom: v.zoom,
    cx: Math.min(180 - hw, Math.max(-180 + hw, v.cx)),
    cy: Math.min(90 - hh, Math.max(-90 + hh, v.cy)),
  };
}

export interface Marker {
  at: LatLon;
  color: string;
  label: string;
}

interface ViewState {
  cx: number;
  cy: number;
  zoom: number;
}

export function WorldMap({
  markers = [],
  path,
  night,
  interactive = false,
  onPick,
  initial,
}: {
  markers?: Marker[];
  path?: LatLon[];
  night?: Date;
  interactive?: boolean;
  onPick?: (p: LatLon) => void;
  initial?: { center: LatLon; zoom: number };
}) {
  const land = useLand();
  const svgRef = useRef<SVGSVGElement>(null);
  const [view, setView] = useState<ViewState>(() =>
    clampView({ cx: initial?.center.lon ?? 0, cy: -(initial?.center.lat ?? 0), zoom: initial?.zoom ?? 1 }),
  );
  const drag = useRef<{ x: number; y: number; cx: number; cy: number; moved: boolean; id: number } | null>(null);

  const w = 360 / view.zoom;
  const h = 180 / view.zoom;
  const vb = `${view.cx - w / 2} ${view.cy - h / 2} ${w} ${h}`;
  const markerR = 3.2 / view.zoom;

  const toLonLat = (clientX: number, clientY: number): LatLon | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const ctm = svg.getScreenCTM();
    if (!ctm) return null;
    const pt = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    return { lat: Math.max(-90, Math.min(90, -pt.y)), lon: Math.max(-180, Math.min(180, pt.x)) };
  };

  const onDown = (e: RPointerEvent<SVGSVGElement>) => {
    if (!interactive) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, cx: view.cx, cy: view.cy, moved: false, id: e.pointerId };
  };
  const onMove = (e: RPointerEvent<SVGSVGElement>) => {
    const dr = drag.current;
    if (!dr || dr.id !== e.pointerId || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const dx = ((e.clientX - dr.x) / rect.width) * w;
    const dy = ((e.clientY - dr.y) / rect.height) * h;
    if (Math.abs(e.clientX - dr.x) + Math.abs(e.clientY - dr.y) > 6) dr.moved = true;
    if (dr.moved) setView((v) => clampView({ ...v, cx: dr.cx - dx, cy: dr.cy - dy }));
  };
  const onUp = (e: RPointerEvent<SVGSVGElement>) => {
    const dr = drag.current;
    drag.current = null;
    if (!dr || dr.moved || !onPick) return;
    const p = toLonLat(e.clientX, e.clientY);
    if (p) onPick(p);
  };
  const zoomBy = (f: number) => setView((v) => clampView({ ...v, zoom: Math.min(24, Math.max(1, v.zoom * f)) }));

  const pathString = useMemo(() => (path ? pathD(path) : ''), [path]);
  const nightString = useMemo(() => (night ? nightPolygon(night) : ''), [night]);

  return (
    <div className="map-wrap">
      <svg
        ref={svgRef}
        viewBox={vb}
        preserveAspectRatio="xMidYMid slice"
        role={interactive ? 'application' : 'img'}
        aria-label={interactive ? es.location.mapHint : es.details.mapCaption}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={() => (drag.current = null)}
        style={{ aspectRatio: '2 / 1', cursor: interactive ? 'crosshair' : 'default' }}
      >
        <rect x={-180} y={-90} width={360} height={180} fill="#0d1a26" />
        <path className="map-grid" d={GRATICULE} />
        {land && <path className="map-land" d={land} />}
        {nightString && <path className="map-night" d={nightString} />}
        {pathString && <path className="map-path" d={pathString} />}
        {markers.map((m) => (
          <g key={m.label}>
            <circle cx={m.at.lon} cy={-m.at.lat} r={markerR * 2.2} fill={m.color} opacity={0.22} />
            <circle cx={m.at.lon} cy={-m.at.lat} r={markerR} fill={m.color} stroke="#0d1a26" strokeWidth={markerR * 0.35}>
              <title>{m.label}</title>
            </circle>
          </g>
        ))}
      </svg>
      {interactive && (
        <div className="map-tools">
          <button type="button" onClick={() => zoomBy(2)} aria-label={es.location.zoomIn}>
            <Icon name="plus" size={18} />
          </button>
          <button type="button" onClick={() => zoomBy(0.5)} aria-label={es.location.zoomOut}>
            <Icon name="minus" size={18} />
          </button>
        </div>
      )}
    </div>
  );
}

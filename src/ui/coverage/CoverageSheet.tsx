/**
 * The coverage map of one transmission: how it is received over a region at each hour of the
 * day, as the point predictions estimate it everywhere (src/propagation/coverage.ts). Loaded only
 * when opened (its code, styles and workers are a separate chunk).
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { DATA_PATHS, type ReceiverLocation } from '../../config/app';
import type { ScheduleData } from '../../data/types';
import { requestCoverageSetup } from '../../hooks/usePredictions';
import { ui } from '../../i18n';
import { coverageUi } from '../../i18n/coverage';
import { boundedPercent } from '../../i18n/es';
import { formatDate, formatDec1, formatInt, formatKhz, formatTime } from '../../i18n/format';
import { countryName, locationLabel, stationDisplayName } from '../../i18n/names';
import {
  BAND_COLOURS,
  MUTED_BAND_COLOURS,
  REGION_ORDER,
  RELIABILITY_BAND_COLOURS,
  RELIABILITY_BANDS,
  SNR_BANDS,
  coverageCsv,
  gridSpec,
  nodeLatLon,
  smallestRegionContaining,
  type CoverageGridResult,
  type RegionId,
} from '../../propagation/coverage-grid';
import type { CoverageJob } from '../../propagation/coverage';
import {
  AM_BANDWIDTH_HZ,
  BANDWIDTH_DB,
  NOISE_ENVIRONMENTS,
  QUALITY_THRESHOLDS_DB,
  SNR_DISPLAY_FLOOR_DB,
  qualityFromSnr,
  type NoiseEnvironment,
} from '../../propagation/reception';
import type { CoverageSetupResponse } from '../../worker/protocol';
import { Icon, Sheet, qualityText } from '../primitives';
import { CoveragePool } from './pool';
import { aspect, drawExport, drawMap, land, nodeAt, projection, type LegendItem, type Quantity } from './render';
import './coverage.css';

const C = coverageUi;
const HOUR = 3600_000;
/** Powers offered when the transmitter's power is assumed (kW), besides the assumed one. */
const POWER_CHOICES_KW = [1, 5, 10, 25, 50, 100, 250, 500];

/** Wait after the last change of the hour or region before computing (the slider moves in steps). */
const DEBOUNCE_MS = 150;
/** Time each hour stays on screen when playing, at least. */
const PLAY_DWELL_MS = 800;
/** Time a point's values stay on screen after a finger or pen leaves the map. */
const TIP_TOUCH_MS = 4000;

let pool: CoveragePool | null = null;
function getPool(): CoveragePool {
  pool ??= new CoveragePool();
  return pool;
}

let landPromise: Promise<string> | null = null;
function loadLand(): Promise<string> {
  landPromise ??= fetch(import.meta.env.BASE_URL + DATA_PATHS.worldMap)
    .then((r) => (r.ok ? (r.json() as Promise<{ d: string }>) : { d: '' }))
    .then((j) => j.d)
    .catch(() => '');
  return landPromise;
}

type Setup = NonNullable<CoverageSetupResponse['setup']>;
type Status = { kind: 'loading' } | { kind: 'computing'; fraction: number } | { kind: 'done' } | { kind: 'failed' } | { kind: 'none' };

export default function CoverageSheet({
  open,
  onClose,
  data,
  entryId,
  timeMs,
  location,
  noise: initialNoise,
}: {
  open: boolean;
  onClose: () => void;
  data: ScheduleData;
  entryId: number;
  /** The time the map opens at. Read once: the app's minute tick must not reload an open map. */
  timeMs: number;
  location: ReceiverLocation;
  /** The noise the map opens with (the app's setting); the sheet has its own choice. */
  noise: NoiseEnvironment;
}) {
  const entry = data.entries[entryId];
  const station = data.stations[entry.stationId];
  const site = entry.siteId >= 0 ? data.sites[entry.siteId] : null;
  // The day and hour of the map are those at which the sheet was opened. timeMs changes with the
  // app's minute tick; following it would reload the setup, reset the region and leave the map
  // "loading" when nothing else changes.
  const [openedAtMs] = useState(timeMs);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [status, setStatus] = useState<Status>({ kind: 'loading' });
  // The map opens on the smallest region showing both the listener and the transmitter, else on
  // the whole world (set once the transmitter is known).
  const [region, setRegion] = useState<RegionId>('world');
  const [quantity, setQuantity] = useState<Quantity>('snr');
  const [noise, setNoise] = useState<NoiseEnvironment>(initialNoise);
  // A power chosen in place of an assumed one (kW); null: the assumption.
  const [chosenKw, setChosenKw] = useState<number | null>(null);
  const [hour, setHour] = useState(() => new Date(openedAtMs).getUTCHours());
  const [playing, setPlaying] = useState(false);
  const [result, setResult] = useState<CoverageGridResult | null>(null);
  const [landD, setLandD] = useState('');
  const [tip, setTip] = useState<{ x: number; y: number; node: number } | null>(null);
  const tipTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [width, setWidth] = useState(0);
  const [tick, setTick] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let alive = true;
    void loadLand().then((d) => alive && setLandD(d));
    setStatus({ kind: 'loading' });
    requestCoverageSetup(entryId, openedAtMs)
      .then((r) => {
        if (!alive) return;
        if (!r.setup) return setStatus({ kind: 'none' });
        setSetup(r.setup);
        setRegion(smallestRegionContaining(location, r.setup.tx));
      })
      .catch(() => alive && setStatus({ kind: 'failed' }));
    return () => {
      alive = false;
    };
  }, [entryId, openedAtMs]);

  const grid = useMemo(() => gridSpec(region), [region]);

  // A point's values belong to the grid they were read on.
  const hideTip = () => {
    if (tipTimer.current) clearTimeout(tipTimer.current);
    tipTimer.current = null;
    setTip(null);
  };
  useEffect(() => hideTip, [region]);
  const hourInfo = setup?.hours[hour] ?? null;
  // A chosen power is taken as given: no uncertainty (it only widens reliability_app in the CSV).
  const power = useMemo(
    () => (setup ? (chosenKw === null ? setup.assumptions.power : { ...setup.assumptions.power, kw: chosenKw, sigmaDb: 0 }) : null),
    [setup, chosenKw],
  );

  const job: CoverageJob | null = useMemo(
    () =>
      setup && hourInfo
        ? {
            tx: setup.tx,
            freqMHz: setup.freqMHz,
            antenna: setup.assumptions.antenna,
            power: power!,
            month: hourInfo.month,
            ssn: hourInfo.ssn,
            utcHour: hour + 0.5,
            noise,
          }
        : null,
    [setup, hourInfo, hour, noise, power],
  );
  const key = job
    ? [entryId, job.month, job.ssn, hour, region, grid.stepDeg, noise, setup!.patternKey ?? JSON.stringify(job.antenna), job.power.kw, job.power.sigmaDb].join('|')
    : '';

  // Compute the map (from the cache at once, else after a short pause), progressively.
  useEffect(() => {
    if (!job) return;
    const p = getPool();
    const hit = p.cached(key);
    if (hit) {
      p.cancel();
      setResult(hit);
      setStatus({ kind: 'done' });
      return;
    }
    let alive = true;
    const t = setTimeout(() => {
      setStatus({ kind: 'computing', fraction: 0 });
      setResult(null);
      let frame = 0;
      p.run(key, job, grid, (r) => {
        if (!alive) return;
        if (!frame)
          frame = requestAnimationFrame(() => {
            frame = 0;
            if (!alive) return;
            setResult(r);
            setStatus({ kind: 'computing', fraction: r.computed / r.done.length });
            setTick((x) => x + 1);
          });
      })
        .then((r) => {
          if (!alive) return;
          cancelAnimationFrame(frame);
          setResult(r);
          setStatus({ kind: 'done' });
          setTick((x) => x + 1);
        })
        .catch((e: Error) => {
          if (alive && e.name !== 'AbortError') setStatus({ kind: 'failed' });
        });
    }, DEBOUNCE_MS);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // Playing: the next hour once this one is drawn.
  useEffect(() => {
    if (!playing || status.kind !== 'done') return;
    const t = setTimeout(() => setHour((h) => (h + 1) % 24), PLAY_DWELL_MS);
    return () => clearTimeout(t);
  }, [playing, status.kind, hour]);

  // The canvas follows the width of the sheet.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, [setup]);

  const markers = useMemo(
    () => [
      ...(site ? [{ lat: site.lat, lon: site.lon, kind: 'transmitter' as const }] : []),
      { lat: location.lat, lon: location.lon, kind: 'receiver' as const },
    ],
    [site, location.lat, location.lon],
  );
  const landPath = useMemo(() => land(landD), [landD]);
  const hypothetical = hourInfo ? !hourInfo.onAir : false;

  // Fit the map in the sheet: its width, and at most 62 % of the window's height.
  const mapWidth = useMemo(() => {
    if (!width) return 0;
    const maxH = Math.max(220, window.innerHeight * 0.62);
    return Math.floor(Math.min(width, maxH * aspect(grid)));
  }, [width, grid]);
  const proj = useMemo(() => (mapWidth ? projection(grid, mapWidth) : null), [grid, mapWidth]);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !proj) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(proj.width * dpr);
    c.height = Math.round(proj.height * dpr);
    c.style.width = `${proj.width}px`;
    c.style.height = `${proj.height}px`;
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawMap(ctx, 0, 0, proj, { grid, result: result && result.grid.region === grid.region ? result : null, quantity, land: landPath, markers, hypothetical });
  }, [proj, result, quantity, landPath, markers, hypothetical, tick, grid]);

  // Off air the map and its legend are in the muted colours: the same bands, so the labels hold.
  // On air, SNR in teal and probability in violet.
  const legend: LegendItem[] = useMemo(() => {
    const colours = hypothetical ? MUTED_BAND_COLOURS : quantity === 'snr' ? BAND_COLOURS : RELIABILITY_BAND_COLOURS;
    if (quantity === 'snr') {
      const items: LegendItem[] = [...SNR_BANDS]
        .reverse()
        .map((b, k, arr) => ({
          colour: colours[SNR_BANDS.length - 1 - k],
          label:
            k === 0
              ? C.bandAtLeast(ui.quality[b.level], `${formatInt(b.minDb)} dB`)
              : C.bandBetween(ui.quality[b.level], formatInt(b.minDb), `${formatInt(arr[k - 1].minDb)} dB`),
        }));
      items.push({ colour: null, label: C.bandBelow(ui.quality.unlikely, `${formatInt(QUALITY_THRESHOLDS_DB.weak)} dB`) });
      return items;
    }
    const pct = (x: number) => (ui.htmlLang === 'en' ? `${formatInt(x * 100)}%` : `${formatInt(x * 100)} %`);
    const items: LegendItem[] = [...RELIABILITY_BANDS]
      .reverse()
      .map((from, k, arr) => ({
        colour: colours[RELIABILITY_BANDS.length - 1 - k],
        label: k === 0 ? C.percentAtLeast(pct(from)) : C.percentBetween(pct(from), pct(arr[k - 1])),
      }));
    items.push({ colour: null, label: C.belowPercent(pct(RELIABILITY_BANDS[0])) });
    return items;
  }, [quantity, hypothetical]);
  const legendTitle = quantity === 'snr' ? C.legendSnr : C.legendReliability(ui.quality.fair, formatInt(QUALITY_THRESHOLDS_DB.fair));

  const name = stationDisplayName(station.name);
  const a = setup?.assumptions;
  const antennaText = a
    ? a.antenna.kind === 'directional' && a.antenna.azimuthDeg !== undefined
      ? C.antennaDirectional(formatInt(a.antenna.gainDbi), formatInt(a.antenna.azimuthDeg))
      : C.antennaOmni(formatInt(a.antenna.gainDbi))
    : '';
  const powerText = a ? (chosenKw === null ? C.power(formatInt(a.power.kw), a.power.assumed) : C.powerChosen(formatInt(chosenKw))) : '';
  const powerChoices = a?.power.assumed ? [...new Set([...POWER_CHOICES_KW, a.power.kw])].sort((x, y) => x - y) : [];
  const siteText = site ? `${site.name}, ${countryName(site.country)}` : '';
  const hourStart = setup ? setup.dayStartMs + hour * HOUR : openedAtMs;
  const utc = (ms: number) => formatTime(ms, 'UTC');
  const whenText = C.when(formatDate(hourStart, 'UTC'), utc(hourStart), utc(hourStart + HOUR), utc(hourStart + HOUR / 2));
  const captionText = C.caption(ui.advanced.noise[noise], formatInt(grid.stepDeg));

  const download = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const fileBase = () => {
    const d = new Date(hourStart).toISOString().slice(0, 10);
    return `onda-corta-${ui.htmlLang === 'en' ? 'coverage' : 'cobertura'}-${entry.khz}khz-${d}-${String(hour).padStart(2, '0')}utc-${region}`;
  };

  const savePng = () => {
    if (!result || status.kind !== 'done') return;
    const canvas = drawExport(
      { grid, result, quantity, land: landPath, markers, hypothetical },
      {
        title: `${name} · ${formatKhz(entry.khz)} kHz`,
        lines: [
          `${C.transmitter}: ${siteText} · ${antennaText} · ${powerText}`,
          whenText,
          `${C.regions[region]}${hypothetical ? ` · ${C.offAir}` : ''}`,
        ],
        legendTitle,
        legend,
        notes: [captionText],
        credit: C.credit,
      },
    );
    canvas.toBlob((b) => b && download(b, `${fileBase()}.png`), 'image/png');
  };

  const saveCsv = () => {
    if (!result || !setup || !hourInfo || status.kind !== 'done') return;
    const an = setup.assumptions.antenna;
    const pw = setup.assumptions.power;
    const b = grid.bounds;
    const meta: [string, string][] = [
      ['generator', `Onda Corta ${import.meta.env.VITE_APP_VERSION ?? ''} (commit ${import.meta.env.VITE_APP_COMMIT ?? 'unknown'})`],
      ['model', 'VOACAP method 30, TypeScript port of DVOACAP; monthly median and deciles; isotropic receiving antenna'],
      ['station', station.name],
      ['frequency_khz', String(entry.khz)],
      ['schedule_entry', `${entryId} (season ${data.season.code}, schedule generated ${data.generatedAt}, sources ${entry.sources.join('+')})`],
      ['transmitter_site', `${site?.name ?? ''}; ${setup.tx.lat.toFixed(4)}, ${setup.tx.lon.toFixed(4)}`],
      [
        'antenna',
        `${an.kind}${an.designation ? ` ${an.designation}` : ''}; azimuth ${an.azimuthDeg ?? 'none'} deg (${an.basis}); max gain ${an.gainDbi.toFixed(1)} dBi; ${setup.patternKey ? `pattern in VOACAP: ${setup.patternKey}` : 'generic pattern added after VOACAP'}`,
      ],
      [
        'power',
        chosenKw === null
          ? `${pw.kw} kW (${pw.source}${pw.assumed ? ', assumed' : ''}; sigma ${pw.sigmaDb.toFixed(1)} dB)`
          : `${chosenKw} kW (chosen on the map in place of the assumed ${pw.kw} kW, ${pw.source}; sigma 0 dB)`,
      ],
      ['date_utc', new Date(hourStart).toISOString().slice(0, 10)],
      ['hour_utc', `${hour}:00-${hour + 1}:00, evaluated at ${hour}:30 (${hourInfo.onAir ? 'on air' : 'off air: hypothetical'})`],
      ['month', String(hourInfo.month)],
      ['ssn_r12', String(hourInfo.ssn)],
      ['noise_environment', `${noise} (man-made noise ${NOISE_ENVIRONMENTS[noise]} dBW/Hz at 3 MHz)`],
      ['bandwidth', `${AM_BANDWIDTH_HZ} Hz (snr_dbhz = snr_db_5khz + ${BANDWIDTH_DB.toFixed(2)} dB)`],
      [
        'reliability',
        `reliability_voacap (the map's probability): P(SNR >= ${QUALITY_THRESHOLDS_DB.fair} dB in 5 kHz) from VOACAP's deciles, the share of days of the month, given the power and antenna above; reliability_app: the same with the power and antenna uncertainties folded in (a degree of belief, not a share of days); reliability_NNdbhz: P(SNR >= NN dB-Hz) from VOACAP's deciles only`,
      ],
      ['grid', `${region}, step ${grid.stepDeg} deg, lat ${b.south}..${b.north}, lon ${b.west}..${b.east > 180 ? `${b.east - 360} (across 180)` : b.east}; empty field: no value (no propagating mode, or none computed)`],
    ];
    const csv = coverageCsv(result, meta, BANDWIDTH_DB);
    download(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${fileBase()}.csv`);
  };

  const onPointer = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!result || !proj) return;
    if (tipTimer.current) clearTimeout(tipTimer.current);
    tipTimer.current = null;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    const node = nodeAt(result, proj, x, y);
    setTip(node === null ? null : { x, y, node });
  };
  // With a mouse the values follow the pointer and go when it leaves the map. A finger or pen
  // leaves them for a few seconds after a tap, and none after a drag that scrolled the sheet.
  const onPointerEnd = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse') return;
    if (tipTimer.current) clearTimeout(tipTimer.current);
    tipTimer.current = setTimeout(hideTip, TIP_TOUCH_MS);
  };

  const tipText = (() => {
    if (!tip || !result) return null;
    const { lat, lon } = nodeLatLon(result.grid, tip.node);
    const c = ui.compass;
    const where = `${formatInt(Math.abs(lat))}° ${lat < 0 ? c.S : c.N} · ${formatInt(Math.abs(lon))}° ${lon < 0 ? c.W : c.E}`;
    const snr = result.values.snrDb[tip.node];
    const rel = result.values.reliabilityVoacap[tip.node];
    if (Number.isNaN(snr)) return `${where}: ${C.noValue}`;
    const snrText = snr < SNR_DISPLAY_FLOOR_DB ? `< ${formatInt(SNR_DISPLAY_FLOOR_DB)}` : formatDec1(snr);
    const values = C.tooltip(snrText, qualityText(qualityFromSnr(snr)), boundedPercent(Math.round(rel * 100)));
    return `${where}: ${hypothetical ? C.tooltipIfOnAir(values) : values}`;
  })();

  const localPlace = locationLabel(location);
  const fraction = status.kind === 'computing' ? status.fraction : status.kind === 'done' ? 1 : 0;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      className="sheet-wide"
      labelledBy="coverage-title"
      title={C.title}
    >
      <div className="coverage">
        <p className="coverage-head">
          <strong>{formatKhz(entry.khz)} kHz</strong> · {name}
          <br />
          {C.transmitter}: {siteText}
          {a ? ` · ${antennaText} · ${powerText}` : ''}
        </p>

        {status.kind === 'none' && <p>{C.noMap}</p>}
        {status.kind === 'failed' && <p className="status-note">{C.failed}</p>}

        {setup && (
          <>
            <div className="coverage-controls">
              <div className="field">
                <label htmlFor="coverage-region">{C.region}</label>
                <select id="coverage-region" value={region} onChange={(e) => setRegion(e.target.value as RegionId)}>
                  {REGION_ORDER.map((id) => (
                    <option key={id} value={id}>
                      {C.regions[id]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="coverage-noise">{C.noise}</label>
                <select id="coverage-noise" value={noise} onChange={(e) => setNoise(e.target.value as NoiseEnvironment)}>
                  {(Object.keys(ui.advanced.noise) as NoiseEnvironment[]).map((k) => (
                    <option key={k} value={k}>
                      {ui.advanced.noise[k]}
                    </option>
                  ))}
                </select>
              </div>
              {powerChoices.length > 0 && (
                <div className="field">
                  <label htmlFor="coverage-power">{C.powerLabel}</label>
                  <select
                    id="coverage-power"
                    value={chosenKw ?? a!.power.kw}
                    onChange={(e) => {
                      const kw = Number(e.target.value);
                      setChosenKw(kw === a!.power.kw ? null : kw);
                    }}
                  >
                    {powerChoices.map((kw) => (
                      <option key={kw} value={kw}>
                        {C.power(formatInt(kw), kw === a!.power.kw)}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="segmented" role="group" aria-label={C.quantity}>
                <button type="button" aria-pressed={quantity === 'snr'} onClick={() => setQuantity('snr')}>
                  {C.showSnr}
                </button>
                <button type="button" aria-pressed={quantity === 'reliability'} onClick={() => setQuantity('reliability')}>
                  {C.showReliability}
                </button>
              </div>
            </div>

            <div className="coverage-map" ref={wrapRef}>
              <canvas
                ref={canvasRef}
                role="img"
                aria-label={`${C.title}: ${name}, ${formatKhz(entry.khz)} kHz, ${C.regions[region]}, ${whenText}`}
                onPointerMove={onPointer}
                onPointerDown={onPointer}
                onPointerUp={onPointerEnd}
                onPointerCancel={hideTip}
                onPointerLeave={(e) => e.pointerType === 'mouse' && hideTip()}
              />
              {tip && tipText && proj && (
                <div className="coverage-tip" style={{ left: Math.min(tip.x, proj.width - 8), top: tip.y }}>
                  {tipText}
                </div>
              )}
              {hypothetical && (
                <p className="coverage-offair" role="status">
                  {C.offAir}
                </p>
              )}
              {status.kind === 'computing' && (
                <div className="coverage-progress" role="status">
                  <div style={{ width: `${Math.round(fraction * 100)}%` }} />
                  <span>{C.computing(formatInt(fraction * 100))}</span>
                </div>
              )}
            </div>

            <div className="coverage-time">
              <div className="coverage-time-row">
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => setPlaying((x) => !x)}
                  aria-label={playing ? C.pause : C.play}
                  title={playing ? C.pause : C.play}
                >
                  <Icon name={playing ? 'pause' : 'play'} />
                </button>
                <div className="coverage-hour">
                  <span className="coverage-hour-value">
                    {C.hourValue(utc(hourStart), formatTime(hourStart, location.timeZone), localPlace)}
                  </span>
                  <span className={hourInfo?.onAir ? 'badge' : 'chip'}>{hourInfo?.onAir ? C.onAir : C.offAir}</span>
                </div>
              </div>
              <div className="coverage-strip" aria-hidden="true">
                {setup.hours.map((h) => (
                  <button
                    type="button"
                    tabIndex={-1}
                    key={h.utcHour}
                    className={`${h.onAir ? 'on' : ''}${h.utcHour === hour ? ' current' : ''}`}
                    onClick={() => {
                      setPlaying(false);
                      setHour(h.utcHour);
                    }}
                  />
                ))}
              </div>
              <input
                type="range"
                min={0}
                max={23}
                step={1}
                value={hour}
                aria-label={`${C.hour} (UTC)`}
                aria-valuetext={C.hourValue(utc(hourStart), formatTime(hourStart, location.timeZone), localPlace)}
                onChange={(e) => {
                  setPlaying(false);
                  setHour(Number(e.target.value));
                }}
              />
              <div className="coverage-axis">
                {[0, 6, 12, 18].map((h) => (
                  <span key={h}>{String(h).padStart(2, '0')} UTC</span>
                ))}
              </div>
              <ul className="forecast-legend">
                <li><i className="on" />{C.onAir}</li>
                <li><i />{C.offAir}</li>
              </ul>
            </div>

            <div className="coverage-legend">
              <p className="coverage-legend-title">{legendTitle}</p>
              <ul>
                {legend.map((it) => (
                  <li key={it.label}>
                    <i style={it.colour ? { background: it.colour } : undefined} className={it.colour ? '' : 'empty'} />
                    {it.label}
                  </li>
                ))}
              </ul>
            </div>

            <p className="map-caption">{whenText}</p>
            <p className="map-caption">{captionText}</p>
            <p className="map-caption">{C.tapHint}</p>

            <div className="button-row coverage-downloads">
              <button type="button" className="secondary" onClick={savePng} disabled={status.kind !== 'done'}>
                <Icon name="download" size={18} />
                {C.downloadPng}
              </button>
              <button type="button" className="secondary" onClick={saveCsv} disabled={status.kind !== 'done'}>
                <Icon name="download" size={18} />
                {C.downloadCsv}
              </button>
            </div>
          </>
        )}
        {status.kind === 'loading' && !setup && <div className="progress" role="progressbar" aria-label={ui.loading} />}
      </div>
    </Sheet>
  );
}

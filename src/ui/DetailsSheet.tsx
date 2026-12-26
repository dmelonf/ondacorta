import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import type { ReceiverLocation } from '../config/app';
import { flagForItu } from '../data/codes/countries';
import type { ScheduleData } from '../data/types';
import { distanceKm, greatCirclePoints } from '../geo/geodesy';
import { ui } from '../i18n';
import { dayOffset, formatDec1, formatInt, formatKhz, formatKm, formatMonth, formatTime, meterBand } from '../i18n/format';
import { countryName, languageList, locationLabel, stationDisplayName, targetName } from '../i18n/names';
import type { NoiseEnvironment } from '../propagation/reception';
import { QUALITY_THRESHOLDS_DB, SNR_DISPLAY_FLOOR_DB } from '../propagation/reception';
import { locationUsable } from '../ranking/certainty';
import { frequencyTimeline, hasLanguageChange } from '../ranking/languages';
import type { Programme, RankedTransmission } from '../ranking/rank';
import { isSuspended } from '../data/suspensions';
import { isContinuous, occurrenceAt, occurrencesBetween } from '../schedule/occurrence';
import type { ForecastHour, ForecastResponse, RankContext } from '../worker/protocol';
import { Icon, InfoTip, QualityBlock, Sheet, SignalBars, qualityText } from './primitives';
import { modeLabel, unconfirmedReason } from './StationCard';
import { WorldMap, fitView } from './WorldMap';

const D = ui.details;

/** The coverage map, a separate chunk loaded when first opened. */
const CoverageSheet = lazy(() => import('./coverage/CoverageSheet'));

export function DetailsSheet({
  programme,
  data,
  rank,
  location,
  noise,
  onClose,
  onCopy,
  requestForecast,
  selectEntryId,
  when,
}: {
  programme: Programme | null;
  data: ScheduleData;
  rank: RankContext | null;
  location: ReceiverLocation;
  noise: NoiseEnvironment;
  onClose: () => void;
  onCopy: (khz: number) => void;
  requestForecast: (entryId: number, fromMs: number, rx: { lat: number; lon: number }, noise: NoiseEnvironment) => Promise<ForecastResponse>;
  /** The frequency selected first (a broadcast opened from the station search); else the best one. */
  selectEntryId?: number;
  /** When the broadcast is, for details opened from the station search ("Mañana, 05:00–09:00"). */
  when?: string;
}) {
  const open = programme !== null;
  const [selected, setSelected] = useState<RankedTransmission | null>(null);
  const [forecast, setForecast] = useState<ForecastHour[] | null>(null);
  const [coverageFor, setCoverageFor] = useState<number | null>(null);

  useEffect(() => {
    const all = programme ? [programme.best, ...programme.alternatives, ...programme.standby] : [];
    setSelected(all.find((t) => t.entryId === selectEntryId) ?? programme?.best ?? null);
    setCoverageFor(null);
  }, [programme, selectEntryId]);

  const tx = selected ?? programme?.best ?? null;
  const timeMs = rank?.timeMs ?? Date.now();
  // The coverage map opens at the listing's time, when the station is on the air. Details opened
  // from the station search are about a broadcast that may come later: their map opens at the
  // actual time, so that a station off the air now is shown off the air.
  const mapTimeMs = when === undefined ? timeMs : Date.now();

  useEffect(() => {
    if (!tx) return;
    let alive = true;
    setForecast(null);
    requestForecast(tx.entryId, timeMs, { lat: location.lat, lon: location.lon }, noise)
      .then((r) => alive && setForecast(r.hours))
      .catch(() => alive && setForecast([]));
    return () => {
      alive = false;
    };
  }, [tx, timeMs, location.lat, location.lon, noise, requestForecast]);

  const entry = tx ? data.entries[tx.entryId] : null;
  const station = programme ? data.stations[programme.stationId] : null;
  const site = entry && entry.siteId >= 0 ? data.sites[entry.siteId] : null;
  const assumptions = tx && rank ? rank.assumptions[tx.entryId] : undefined;
  const est = tx?.estimate ?? null;

  const siteKnown = locationUsable(site ?? undefined);
  const pathPts = useMemo(() => {
    if (!site || !siteKnown) return undefined;
    const rx = { lat: location.lat, lon: location.lon };
    return greatCirclePoints({ lat: site.lat, lon: site.lon }, rx, 96, est?.path === 'long');
  }, [site, siteKnown, location.lat, location.lon, est?.path]);

  /**
   * Upcoming schedule of this programme (same station and languages) on all its frequencies:
   * 24-hour services once, other transmissions for the next 24 hours with back-to-back blocks
   * on the same frequency merged.
   */
  const schedule = useMemo(() => {
    if (!programme) return { continuous: [] as number[], rows: [] as { start: number; end: number; khz: number }[] };
    const from = new Date(timeMs - 2 * 3600_000);
    const until = timeMs + 24 * 3600_000;
    const continuous = new Set<number>();
    const rows: { start: number; end: number; khz: number }[] = [];
    const category = data.entries[programme.best.entryId].category;
    for (const e of data.entries) {
      if (e.stationId !== programme.stationId || e.languages.join(',') !== programme.languages.join(',')) continue;
      if (e.category !== category || isSuspended(data, e)) continue;
      if (isContinuous(e)) {
        if (occurrenceAt(e, new Date(timeMs))) continuous.add(e.khz);
        continue;
      }
      for (const o of occurrencesBetween(e, from, 26)) {
        const start = o.start.getTime();
        const end = o.end.getTime();
        if (end > timeMs && start < until) rows.push({ start, end, khz: e.khz });
      }
    }
    rows.sort((a, b) => a.khz - b.khz || a.start - b.start);
    const merged: typeof rows = [];
    for (const r of rows) {
      const last = merged[merged.length - 1];
      if (last && last.khz === r.khz && r.start <= last.end) last.end = Math.max(last.end, r.end);
      else merged.push({ ...r });
    }
    merged.sort((a, b) => a.start - b.start || a.khz - b.khz);
    return { continuous: [...continuous].sort((a, b) => a - b), rows: merged.slice(0, 40) };
  }, [programme, data, timeMs]);

  /** Which language the station carries on the selected frequency over the next 24 hours. */
  const languageRows = useMemo(() => {
    if (!tx) return [];
    const rows = frequencyTimeline(data, data.entries[tx.entryId], timeMs, 24);
    return hasLanguageChange(rows) ? rows.slice(0, 40) : [];
  }, [tx, data, timeMs]);

  if (!programme || !station || !tx || !entry) return <Sheet open={false} title="" onClose={onClose}>{null}</Sheet>;

  const name = stationDisplayName(station.name);
  const all = [programme.best, ...programme.alternatives];
  const standby = programme.standby;
  const isStandby = standby.some((t) => t.entryId === tx.entryId);
  const band = meterBand(tx.khz);
  const tz = location.timeZone;
  const txCountryDiffers = site && site.country !== station.country;
  const unconfirmed = unconfirmedReason(data, tx.entryId, tx.onAir);

  return (
    <>
    <Sheet open={open} title={<span><span aria-hidden="true">{flagForItu(station.country)} </span>{name}</span>} onClose={onClose} labelledBy="details-title">
      <div className="detail-top">
        {when && (
          <p className="detail-when">
            <Icon name="clock" size={18} />
            {when}
          </p>
        )}
        <button type="button" className="freq" onClick={() => onCopy(tx.khz)} aria-label={`${formatKhz(tx.khz)} kHz. ${ui.copyHint}`}>
          <span>{formatKhz(tx.khz)}</span>
          <span className="unit">kHz</span>
          <span className="copy-icon"><Icon name="copy" size={18} /></span>
        </button>
        <div className="meta">
          <span className="chip">{ui.band} · {modeLabel(entry.mode)}</span>
          <SignalBars quality={est?.quality ?? null} />
          <span>{ui.estimatedReception}: {qualityText(est?.quality ?? null)}</span>
        </div>
        {(entry.mode === 'USB' || entry.mode === 'LSB') && <p className="status-note">{D.sideband(entry.mode)}</p>}
        {isStandby && <p className="status-note">{D.statusStandby}</p>}
        {tx.onAir === 'irregular' && <p className="status-note">{D.statusIrregular}</p>}
        {unconfirmed && <p className="status-note">{unconfirmed}</p>}
        {!tx.locationKnown && <p className="status-note">{D.statusNoLocation}</p>}
        {/* The coverage map, at the top where it is seen (it needs the transmitter's location). */}
        {pathPts && site && (
          <div className="button-row coverage-open">
            <button type="button" className="primary" onClick={() => setCoverageFor(tx.entryId)}>
              <Icon name="map" size={18} />
              {ui.coverage.button}
            </button>
          </div>
        )}
      </div>

      {/* The selected frequency's next 24 hours, right under it, before the other frequencies. */}
      {tx.locationKnown && (
        <section className="sheet-section">
          <h3>{D.forecast}</h3>
          <Forecast hours={forecast} tz={tz} nowMs={timeMs} />
          <p className="map-caption">{D.forecastHint}</p>
        </section>
      )}

      {all.length > 1 && (
        <section className="sheet-section">
          <h3>{D.alternatives}</h3>
          <ul className="alt-list">
            {all.map((t, i) => (
              <li key={t.entryId}>
                <button type="button" className="freq" onClick={() => { setSelected(t); onCopy(t.khz); }} aria-label={`${formatKhz(t.khz)} kHz`}>
                  <span>{formatKhz(t.khz)}</span>
                  <span className="unit">kHz</span>
                </button>
                <span className="alt-right">
                  {i === 0 && <span className="badge">{D.best}</span>}
                  <QualityBlock estimate={t.estimate} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {standby.length > 0 && (
        <section className="sheet-section">
          <h3>{D.standby}</h3>
          <ul className="alt-list">
            {standby.map((t) => (
              <li key={t.entryId}>
                <button type="button" className="freq" onClick={() => { setSelected(t); onCopy(t.khz); }} aria-label={`${formatKhz(t.khz)} kHz`}>
                  <span>{formatKhz(t.khz)}</span>
                  <span className="unit">kHz</span>
                </button>
                <span className="alt-right">
                  {data.entries[t.entryId].mode !== data.entries[programme.best.entryId].mode && (
                    <span className="chip">{modeLabel(data.entries[t.entryId].mode)}</span>
                  )}
                  <SignalBars quality={t.estimate?.quality ?? null} />
                  <span className="quality-label">{qualityText(t.estimate?.quality ?? null)}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="map-caption">{D.standbyNote}</p>
        </section>
      )}

      {languageRows.length > 0 && (
        <section className="sheet-section">
          <h3>{D.languagesOn(formatKhz(tx.khz))}</h3>
          <ul className="schedule-list">
            {languageRows.map((r) => {
              const tomorrow = dayOffset(r.start, timeMs, tz) > 0;
              const wholeWindow = r.start <= timeMs && r.end >= timeMs + 24 * 3600_000;
              const otherSite = r.siteId !== entry.siteId && r.siteId >= 0 ? data.sites[r.siteId]?.name : undefined;
              const status = !r.locationKnown
                ? ui.locationUnknown
                : r.onAir === 'irregular'
                  ? ui.irregular
                  : r.onAir === 'scheduled'
                    ? null
                    : ui.unconfirmed;
              const why = r.locationKnown ? unconfirmedReason(data, r.entryId, r.onAir) : null;
              return (
                <li key={`${r.start}-${r.entryId}`} className={r.start <= timeMs && timeMs < r.end ? 'on-air' : undefined}>
                  {wholeWindow ? (
                    ui.allDay
                  ) : (
                    <>
                      {tomorrow && <span className="schedule-day">{D.scheduleTomorrow} </span>}
                      {formatTime(r.start, tz)}–{formatTime(r.end, tz)}
                    </>
                  )}{' '}
                  · {languageList(r.languages, data.languages) || '—'}
                  {otherSite ? ` (${D.fromSite(otherSite)})` : ''}
                  {status && (
                    <span className="status-tag">
                      {' '}
                      · {status}
                      {why && <InfoTip label={ui.unconfirmedHelp} text={why} />}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="map-caption">{D.languagesNote(locationLabel(location))}</p>
        </section>
      )}
      <section className="sheet-section">
        <h3>{D.scheduleAll}</h3>
        <ul className="schedule-list">
          {schedule.continuous.map((khz) => (
            <li key={`c-${khz}`} className="on-air">
              {ui.allDay} · {formatKhz(khz)} kHz
            </li>
          ))}
          {schedule.rows.map((r) => {
            const tomorrow = dayOffset(r.start, timeMs, tz) > 0;
            return (
              <li key={`${r.start}-${r.khz}`} className={r.start <= timeMs && timeMs < r.end ? 'on-air' : undefined}>
                {tomorrow && <span className="schedule-day">{D.scheduleTomorrow} </span>}
                {formatTime(r.start, tz)}–{formatTime(r.end, tz)} · {formatKhz(r.khz)} kHz
              </li>
            );
          })}
        </ul>
        {schedule.continuous.length === 0 && schedule.rows.length === 0 && <p className="map-caption">{D.scheduleNone}</p>}
        <p className="map-caption">{D.scheduleNote(locationLabel(location))}</p>
      </section>

      <section className="sheet-section">
        <h3>{D.transmitter}</h3>
        {pathPts && site && (
          <>
            <WorldMap
              key={`${tx.entryId}-${location.lat}-${location.lon}`}
              initial={fitView(pathPts)}
              path={pathPts}
              night={new Date(timeMs)}
              markers={[
                { at: { lat: site.lat, lon: site.lon }, color: '#ffb951', label: site.name },
                { at: { lat: location.lat, lon: location.lon }, color: '#80d5ca', label: D.receiver },
              ]}
            />
            <p className="map-caption">{D.mapCaption}{est?.path === 'long' ? ` · ${D.longPath}` : ''}. {D.nightNote}</p>
          </>
        )}
        <dl className="kv" style={{ marginTop: 12 }}>
          <dt>{D.transmitterIn}</dt>
          <dd>
            {site ? (
              <>
                {site.precision === 'site'
                  ? site.name
                  : site.precision === 'country' && siteKnown && site.radiusKm !== undefined
                    ? D.approxRadius(formatKm(site.radiusKm))
                    : site.precision === 'country'
                      ? D.approxSite
                      : D.noSite}
                , {flagForItu(site.country)} {countryName(site.country)}
              </>
            ) : D.noSite}
          </dd>
          {site && siteKnown && (
            <>
              <dt>{D.distance}</dt>
              <dd>
                {formatKm(est?.path === 'long' && est ? est.distanceKm : distanceKm({ lat: site.lat, lon: site.lon }, location))}
                {site.precision !== 'site' ? ` (${ui.approximate})` : ''}
              </dd>
            </>
          )}
          <dt>{D.power}</dt>
          <dd>
            {assumptions
              ? (assumptions.power.source === 'operator' || assumptions.power.source === 'cited') &&
                assumptions.power.documentedKw?.length === 2
                ? D.powerRange(
                    formatInt(assumptions.power.documentedKw[0]),
                    formatInt(assumptions.power.documentedKw[1]),
                    formatInt(assumptions.power.kw),
                  )
                : assumptions.power.assumed
                  ? D.powerAssumed(formatInt(assumptions.power.kw))
                  : `${formatInt(assumptions.power.kw)} kW`
              : D.powerUnknown}
          </dd>
          <dt>{D.language}</dt>
          <dd>{languageList(entry.languages, data.languages) || '—'}</dd>
          {entry.target && (
            <>
              <dt>{D.target}</dt>
              <dd>{targetName(entry.target)}</dd>
            </>
          )}
          <dt>{D.mode}</dt>
          <dd>
            {ui.bandLong}
            {band ? `, ${ui.meterBand(band)}` : ''} · {modeLabel(entry.mode)}
          </dd>
        </dl>
        {txCountryDiffers && <p style={{ marginTop: 10 }}>{D.differentCountry(name, countryName(site.country))}</p>}
      </section>

      <section className="sheet-section">
        <details className="disclosure">
          <summary>{D.howEstimated}</summary>
          <div className="disclosure-body">
            {D.howEstimatedText.map((text) => (
              <p key={text}>{text}</p>
            ))}
          </div>
        </details>
      </section>

      <section className="sheet-section">
        <details className="disclosure">
          <summary>{D.technical}</summary>
          <div className="disclosure-body">
            {est && Number.isFinite(est.snrDb) ? (
              <dl className="kv">
                <dt>{D.snr}</dt>
                <dd>
                  {est.snrDb < SNR_DISPLAY_FLOOR_DB
                    ? D.snrBelow(formatDec1(SNR_DISPLAY_FLOOR_DB))
                    : D.snrValue(
                        formatDec1(est.snrDb),
                        formatDec1(est.snrDbHz),
                        formatDec1(est.voacapLowerDecileDb),
                        formatDec1(est.voacapUpperDecileDb),
                      )}
                </dd>
                {/* VOACAP's own deciles and reliability: day-to-day variability, a share of days. The
                    app's widened ones (power and antenna uncertainty folded in) are kept for analysis. */}
                <dt>{D.reliability}</dt>
                <dd>{D.reliabilityValue(Math.round(est.reliabilityVoacap * 100), ui.quality.fair, String(QUALITY_THRESHOLDS_DB.fair))}</dd>
                <dt>{D.signal}</dt>
                <dd>
                  {est.snrDb < SNR_DISPLAY_FLOOR_DB ? '—' : `${formatDec1(est.signalDbw)} dBW`} · {D.noise(formatDec1(est.noiseDbw))}
                </dd>
                <dt>{D.field}</dt>
                <dd>{est.snrDb < SNR_DISPLAY_FLOOR_DB ? '—' : `${formatDec1(est.fieldDbuV)} dBµV/m`}</dd>
                <dt>{D.muf}</dt>
                <dd>{D.mufValue(formatDec1(est.mufMHz), formatInt(est.mufDay * 100))}</dd>
                <dt>{D.mode2}</dt>
                <dd>
                  {est.mode || '—'} · {D.hops(est.hops)} · {D.takeoff(formatDec1(est.takeoffDeg))} · {est.path === 'long' ? D.longPath : D.shortPath}
                </dd>
                <dt>{D.antenna}</dt>
                <dd>
                  {assumptions?.antenna.kind === 'directional'
                    ? D.antennaDirectional(
                        formatInt(assumptions.antenna.gainDbi),
                        assumptions.antenna.azimuthCandidatesDeg
                          ? assumptions.antenna.azimuthCandidatesDeg.map(formatInt)
                          : [formatInt(assumptions.antenna.azimuthDeg ?? 0)],
                        assumptions.antenna.azimuthCandidatesDeg
                          ? D.azimuthDisputed
                          : assumptions.antenna.basis === 'source'
                            ? D.azimuthFromSource
                            : D.azimuthFromTarget,
                        formatDec1(est.txGainDbi),
                      )
                    : D.antennaOmni(formatInt(assumptions?.antenna.gainDbi ?? 0))}
                </dd>
                {rank && (
                  <>
                    <dt>{ui.info.solar}</dt>
                    <dd>
                      R12 ≈ {formatInt(rank.solar.r12)}
                      {rank.solar.f107 ? D.solarFlux(formatInt(rank.solar.f107)) : ''}
                      {rank.solar.basis === 'assumed' ? ` · ${ui.info.solarAssumed}` : ''}
                      {rank.kp !== null
                        ? ` · Kp ${formatDec1(rank.kp.kp)}${rank.kp.kind === 'predicted' ? ` (${ui.info.kpPredicted})` : ''}`
                        : ''}
                    </dd>
                  </>
                )}
                <dt>{D.sources}</dt>
                <dd>
                  {entry.sources.map((s) => (s === 'eibi' ? 'EiBi' : s.toUpperCase())).join(', ')}
                  {entry.lastHeard ? ` · ${D.lastHeard}: ${formatMonth(entry.lastHeard)}` : ''}
                </dd>
              </dl>
            ) : (
              <>
                <p>{tx.locationKnown ? D.noEstimateMode : D.noEstimateLocation}</p>
                <dl className="kv">
                  <dt>{D.sources}</dt>
                  <dd>
                    {entry.sources.map((s) => (s === 'eibi' ? 'EiBi' : s.toUpperCase())).join(', ')}
                    {entry.lastHeard ? ` · ${D.lastHeard}: ${formatMonth(entry.lastHeard)}` : ''}
                  </dd>
                </dl>
              </>
            )}
          </div>
        </details>
      </section>
    </Sheet>
    {/* Outside the details sheet, so that its close and cancel events do not reach that sheet's handlers. */}
    {coverageFor !== null && (
      <Suspense fallback={null}>
        <CoverageSheet
          open
          onClose={() => setCoverageFor(null)}
          data={data}
          entryId={coverageFor}
          timeMs={mapTimeMs}
          location={location}
          noise={noise}
        />
      </Suspense>
    )}
    </>
  );
}

interface Segment {
  from: number;
  to: number;
  /** The station on this frequency (in any language), or nothing. */
  kind: 'on' | 'off';
}

/** The parts of a forecast hour, left to right, as fractions of the hour. */
function segments(x: ForecastHour): Segment[] {
  const out: Segment[] = [];
  let pos = 0;
  for (const [from, to] of x.onAirSpans) {
    if (from > pos) out.push({ from: pos, to: from, kind: 'off' });
    out.push({ from, to, kind: 'on' });
    pos = to;
  }
  if (pos < 1) out.push({ from: pos, to: 1, kind: 'off' });
  return out;
}

/** A bar's background: each part of the hour in its colour (--on, --off in styles.css). */
function barFill(segs: Segment[]): string {
  if (segs.length === 1) return `var(--${segs[0].kind})`;
  const pct = (f: number) => `${+(f * 100).toFixed(2)}%`;
  return `linear-gradient(to right, ${segs.map((g) => `var(--${g.kind}) ${pct(g.from)} ${pct(g.to)}`).join(', ')})`;
}

function Forecast({ hours, tz, nowMs }: { hours: ForecastHour[] | null; tz: string; nowMs: number }) {
  if (!hours) return <div className="progress" role="progressbar" aria-label={ui.loading} />;
  if (!hours.length) return <p>—</p>;
  const h = (snr: number | null) => (snr === null ? 3 : Math.max(3, Math.min(84, ((snr + 3) / 48) * 84)));
  const at = (x: ForecastHour, f: number) => formatTime(x.timeMs + f * 3600_000, tz);
  return (
    <div>
      <div className="forecast" role="img" aria-label={D.forecast}>
        {hours.map((x) => {
          const segs = segments(x);
          const label = { on: qualityText(x.quality), off: D.forecastOffTitle };
          const title =
            segs.length === 1
              ? `${at(x, 0)} · ${label[segs[0].kind]}`
              : segs.map((g) => `${at(x, g.from)}–${at(x, g.to)} · ${label[g.kind]}`).join('; ');
          return (
            <span
              key={x.timeMs}
              className={`${x.quality === 'weak' || x.quality === 'unlikely' ? 'weak' : ''} ${
                nowMs >= x.timeMs && nowMs < x.timeMs + 3600_000 ? 'now' : ''
              }`}
              style={{ height: h(x.snrDb), background: barFill(segs) }}
              title={title}
            />
          );
        })}
      </div>
      <div className="forecast-axis">
        {hours.filter((_, i) => i % 3 === 0).map((x) => (
          <span key={x.timeMs}>{formatTime(x.timeMs, tz)}</span>
        ))}
      </div>
      <ul className="forecast-legend">
        <li><i className="on" />{D.forecastOn}</li>
        <li><i className="weak" />{D.forecastWeak}</li>
        <li><i />{D.forecastOff}</li>
      </ul>
    </div>
  );
}

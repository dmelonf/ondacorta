/**
 * The search of all stations ("Todas las emisoras"): result cards grouped by station with their
 * next broadcasts, and the station's full schedule in a sheet. See src/ranking/directory.ts.
 */
import { memo, useEffect, useMemo, useSyncExternalStore } from 'react';
import { flagForItu } from '../data/codes/countries';
import type { ScheduleData } from '../data/types';
import { useSlotEstimates, type SlotItem } from '../hooks/usePredictions';
import { lang, ui } from '../i18n';
import { broadcastWhen, datesLabel, formatDayMonth, formatKhz, formatMonth, formatPeriod, timeWindow, weekdaysLabel } from '../i18n/format';
import { countryName, inOwnLanguage, languageList } from '../i18n/names';
import type { NoiseEnvironment } from '../propagation/reception';
import {
  stationRows,
  upcomingSlots,
  type ScheduleRow,
  type StationMatch,
  type UpcomingSlot,
} from '../ranking/directory';
import type { SlotEstimate } from '../worker/protocol';
import { Icon, InfoTip, ReceptionBlock, Sheet, qualityText } from './primitives';
import { modeLabel, unconfirmedReason } from './StationCard';

const S = ui.search;

/** Broadcasts shown on a card. */
const CARD_SLOTS = 3;

/* ── Reception estimates for broadcasts (one store for all cards and the sheet) ───────────── */

const store = {
  cache: new Map<string, SlotEstimate | null>(),
  pending: new Set<string>(),
  version: 0,
  listeners: new Set<() => void>(),
};
const subscribe = (f: () => void) => {
  store.listeners.add(f);
  return () => store.listeners.delete(f);
};
const getVersion = () => store.version;

function itemKey(prefix: string, it: SlotItem): string {
  return `${prefix}|${it.entryId}|${it.startMs}|${it.endMs}`;
}

/**
 * Estimated reception of the given broadcasts at the receiver: a lookup that returns the
 * estimate, null when there is none, or undefined while it is being computed.
 */
function useSlotQuality(
  items: SlotItem[],
  rx: { lat: number; lon: number },
  noise: NoiseEnvironment,
): (it: SlotItem) => SlotEstimate | null | undefined {
  const request = useSlotEstimates();
  useSyncExternalStore(subscribe, getVersion);
  const prefix = `${rx.lat.toFixed(4)},${rx.lon.toFixed(4)},${noise}`;
  const missing = items.filter((it) => !store.cache.has(itemKey(prefix, it)) && !store.pending.has(itemKey(prefix, it)));
  const missingKey = missing.map((it) => itemKey(prefix, it)).join(';');
  useEffect(() => {
    if (!missing.length) return;
    const keys = missing.map((it) => itemKey(prefix, it));
    keys.forEach((k) => store.pending.add(k));
    const done = (estimates: (SlotEstimate | null)[]) => {
      if (store.cache.size > 5000) store.cache.clear();
      keys.forEach((k, i) => {
        store.pending.delete(k);
        store.cache.set(k, estimates[i] ?? null);
      });
      store.version++;
      store.listeners.forEach((f) => f());
    };
    request(missing, rx, noise)
      .then((r) => done(r.estimates))
      .catch(() => done([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missingKey]);
  return (it) => store.cache.get(itemKey(prefix, it));
}

/** The broadcast a row's quality refers to: its next one (rows without a site get none). */
function rowItem(r: ScheduleRow): SlotItem | null {
  return r.next && r.locationKnown && r.entryId >= 0 ? { entryId: r.entryId, startMs: r.next.start, endMs: r.next.end } : null;
}

/* ── Labels ───────────────────────────────────────────────────────────────────────────── */

function qualityLabel(est: SlotEstimate | null | undefined): string {
  if (est === undefined) return '';
  if (!est) return qualityText(null);
  return est.best === est.worst ? qualityText(est.best) : S.qualityRange(qualityText(est.worst), qualityText(est.best));
}

/** The probability over a broadcast as text ("62 %", or "30–62 %" when it changes with the hour) and what it is. */
function probabilityText(est: SlotEstimate): { text: string; title: string } | null {
  if (!Number.isFinite(est.relMin) || !Number.isFinite(est.relMax)) return null;
  const lo = Math.round(est.relMin * 100);
  const hi = Math.round(est.relMax * 100);
  const text = lo === hi ? ui.probabilityPercent(lo) : ui.probabilityRange(lo, hi);
  return { text, title: S.probabilityTitle(text, ui.quality.fair, lo !== hi) };
}

/** The reception of a broadcast at its right: bars, quality and probability, as the programme's frequencies give them. */
function SlotReception({ est, row }: { est: SlotEstimate | null | undefined; row: ScheduleRow }) {
  if (!row.next) return null;
  const label = !row.locationKnown ? qualityText(null) : est === undefined ? '…' : qualityLabel(est);
  const p = est ? probabilityText(est) : null;
  return <ReceptionBlock quality={est?.best ?? null} label={label} percent={p?.text ?? null} percentTitle={p?.title} lines />;
}

/** A row's days: weekdays, specific dates, or nothing for an irregular schedule (its tag says so). */
function daysText(r: ScheduleRow, tz: string): string {
  if (r.status === 'irregular') return '';
  if (r.dates) return datesLabel(r.dates, tz);
  const days = weekdaysLabel(r.weekdays);
  const limits = [r.validFrom ? S.validFrom(formatDayMonth(r.validFrom)) : '', r.validTo ? S.validTo(formatDayMonth(r.validTo)) : '']
    .filter(Boolean)
    .join(' ');
  return limits ? `${days} ${limits}` : days;
}

/**
 * The status tag of a row and its explanation, or null for an ordinary scheduled broadcast. Out of
 * service and inactive come first; then, as on the cards of stations on the air, an unknown site.
 */
function rowStatus(data: ScheduleData, r: ScheduleRow): { label: string; help: string; why: string } | null {
  if (!r.locationKnown && r.status !== 'suspended' && r.status !== 'inactive') {
    return { label: ui.locationUnknown, help: S.noLocationHelp, why: ui.details.statusNoLocation };
  }
  switch (r.status) {
    case 'suspended': {
      const s = r.suspension;
      const why = s ? `${s.reason[lang]} ${S.lastReported}: ${formatMonth(s.lastHeard)}.` : '';
      return { label: S.suspended, help: S.suspendedHelp, why };
    }
    case 'inactive': {
      const e = data.inactive?.find((x) => x.id === r.entryId);
      return { label: S.inactive, help: S.inactiveHelp, why: S.inactiveReason(e?.lastHeard ? formatMonth(e.lastHeard) : null) };
    }
    case 'irregular':
      return { label: ui.irregular, help: S.irregularHelp, why: ui.details.statusIrregular };
    case 'unconfirmed':
    case 'conflict':
      return { label: ui.unconfirmed, help: ui.unconfirmedHelp, why: unconfirmedReason(data, r.entryId, r.status) ?? '' };
    case 'scheduled':
      return null;
  }
}

function StatusTag({ data, row }: { data: ScheduleData; row: ScheduleRow }) {
  const st = rowStatus(data, row);
  if (!st) return null;
  return (
    <span className="sep status-tag">
      {st.label}
      {st.why && <InfoTip label={st.help} text={st.why} />}
    </span>
  );
}

function FreqButton({ khz, onCopy }: { khz: number; onCopy: (khz: number) => void }) {
  return (
    <button type="button" className="freq freq-small" onClick={() => onCopy(khz)} aria-label={`${formatKhz(khz)} kHz. ${ui.copyHint}`}>
      <span>{formatKhz(khz)}</span>
      <span className="unit">kHz</span>
    </button>
  );
}

/* ── Result card ──────────────────────────────────────────────────────────────────────── */

/** A broadcast whose details to open: an entry and the occurrence shown. */
export interface BroadcastRef {
  entryId: number;
  startMs: number;
  endMs: number;
  allDay: boolean;
}

/** The broadcast a row's details open on: its next one (rows without one open nothing). */
function rowBroadcast(r: ScheduleRow): BroadcastRef | null {
  return r.next && r.entryId >= 0 ? { entryId: r.entryId, startMs: r.next.start, endMs: r.next.end, allDay: r.allDay } : null;
}

/** The chevron at the end of a broadcast's row; its button covers the row (.more-link::after). */
function OpenBroadcast({ row, onOpen }: { row: ScheduleRow; onOpen: (b: BroadcastRef) => void }) {
  const b = rowBroadcast(row);
  if (!b) return null;
  return (
    <button type="button" className="more-link" onClick={() => onOpen(b)} aria-label={S.broadcastDetails} title={S.broadcastDetails}>
      <Icon name="chevron" size={18} />
    </button>
  );
}

export interface ResultProps {
  match: StationMatch;
  data: ScheduleData;
  nowMs: number;
  timeZone: string;
  rx: { lat: number; lon: number };
  noise: NoiseEnvironment;
  onCopy: (khz: number) => void;
  onOpen: (m: StationMatch) => void;
  onOpenBroadcast: (b: BroadcastRef) => void;
}

/**
 * A station found: its flag and name, its next broadcasts as rows laid out like the cards of
 * stations on the air (each opens its details), and a link to its full schedule.
 */
export const StationResult = memo(function StationResult({ match, data, nowMs, timeZone, rx, noise, onCopy, onOpen, onOpenBroadcast }: ResultProps) {
  const rows = useMemo(() => stationRows(data, match, nowMs, timeZone), [data, match, nowMs, timeZone]);
  const slots = useMemo(() => upcomingSlots(rows, CARD_SLOTS), [rows]);
  const items = useMemo(() => slots.flatMap((s) => s.rows.map(rowItem).filter((x): x is SlotItem => x !== null)), [slots]);
  const quality = useSlotQuality(items, rx, noise);
  const g = match.group;
  const name = g.name;
  // Nothing upcoming: a station off the air shows its last frequencies and why it is off.
  const off = slots.length === 0 ? rows.find((r) => r.status === 'suspended' || r.status === 'inactive') : undefined;
  const offFreqs = [...new Set(rows.filter((r) => r.status === off?.status).map((r) => r.khz))].sort((a, b) => a - b);

  return (
    <li>
      <article className="card result-card" aria-label={name}>
        <div className="station">
          <span className="flag" role="img" aria-label={countryName(g.country)}>
            {flagForItu(g.country)}
          </span>
          <span className="station-name">{name}</span>
        </div>

        {slots.length > 0 ? (
          <ul className="slot-list" aria-label={S.upcoming}>
            {slots.map((s) => (
              <Slot
                key={`${s.start}|${s.languages.join(',')}`}
                slot={s}
                data={data}
                nowMs={nowMs}
                tz={timeZone}
                quality={quality}
                onCopy={onCopy}
                onOpen={onOpenBroadcast}
              />
            ))}
          </ul>
        ) : (
          <div className="meta idle">
            {off ? (
              <>
                <span>{offFreqs.map((k) => formatKhz(k)).join(' · ')} kHz</span>
                <StatusTag data={data} row={off} />
              </>
            ) : (
              <span>{S.noUpcoming}</span>
            )}
          </div>
        )}

        <div className="result-foot">
          <button type="button" className="schedule-link" onClick={() => onOpen(match)}>
            {S.fullSchedule}
            <Icon name="chevron" size={16} />
          </button>
        </div>
      </article>
    </li>
  );
});

function Slot({
  slot,
  data,
  nowMs,
  tz,
  quality,
  onCopy,
  onOpen,
}: {
  slot: UpcomingSlot;
  data: ScheduleData;
  nowMs: number;
  tz: string;
  quality: (it: SlotItem) => SlotEstimate | null | undefined;
  onCopy: (khz: number) => void;
  onOpen: (b: BroadcastRef) => void;
}) {
  // The frequency with the best estimate (the lowest one until the estimates arrive).
  const score = (r: ScheduleRow) => {
    const it = rowItem(r);
    const est = it ? quality(it) : null;
    return est ? est.snrDb : -1e9;
  };
  const sorted = [...slot.rows].sort((a, b) => score(b) - score(a) || a.khz - b.khz);
  const best = sorted[0];
  const it = rowItem(best);
  const est = it ? quality(it) : null;
  const onAir = best.next!.start <= nowMs && nowMs < best.next!.end;
  const langs = languageList(slot.languages, data.languages);
  const days = daysText(best, tz);
  const others = sorted.length - 1;
  return (
    <li className={`slot reception-row${onAir ? ' on-air' : ''}`}>
      <div className="row-main">
        <span className="slot-when">{broadcastWhen(best.next!.start, best.next!.end, best.allDay, nowMs, tz)}</span>
        <div className="freq-row">
          <FreqButton khz={best.khz} onCopy={onCopy} />
        </div>
      </div>
      <SlotReception est={est} row={best} />
      <div className="meta">
        {best.mode !== 'AM' && <span className="chip">{modeLabel(best.mode)}</span>}
        {langs && <span>{langs}</span>}
        {days && <span className="sep">{days}</span>}
        {others > 0 && <span className="sep">{ui.alsoOn(others)}</span>}
        <StatusTag data={data} row={best} />
      </div>
      <OpenBroadcast row={best} onOpen={onOpen} />
    </li>
  );
}

/* ── Full schedule sheet ──────────────────────────────────────────────────────────────── */

export function ScheduleSheet({
  match,
  data,
  nowMs,
  timeZone,
  place,
  rx,
  noise,
  includeOther,
  onCopy,
  onOpenBroadcast,
  onClose,
}: {
  match: StationMatch | null;
  data: ScheduleData;
  nowMs: number;
  timeZone: string;
  place: string;
  rx: { lat: number; lon: number };
  noise: NoiseEnvironment;
  includeOther: boolean;
  onCopy: (khz: number) => void;
  onOpenBroadcast: (b: BroadcastRef) => void;
  onClose: () => void;
}) {
  // The whole schedule of the station, in every language (the search may have matched only one).
  const rows = useMemo(() => {
    if (!match) return [];
    const entries = match.group.entries.filter((e) => includeOther || e.category === 'broadcast');
    return stationRows(data, { group: match.group, entries }, nowMs, timeZone);
  }, [match, data, nowMs, timeZone, includeOther]);
  const items = useMemo(() => rows.map(rowItem).filter((x): x is SlotItem => x !== null), [rows]);
  const quality = useSlotQuality(items, rx, noise);

  // By language: those the search found the station by first (when it was a language), then
  // Spanish, then alphabetically.
  const byLanguage = useMemo(() => {
    const groups = new Map<string, ScheduleRow[]>();
    for (const r of rows) {
      const k = r.languages.join(',');
      (groups.get(k) ?? groups.set(k, []).get(k)!).push(r);
    }
    const found = new Set(match && !match.byName ? match.entries.map((e) => e.languages.join(',')) : []);
    const name = (codes: string[]) => languageList(codes, data.languages) || '—';
    const first = (codes: string[]) => Number(found.has(codes.join(',')));
    return [...groups.values()].sort(
      (a, b) =>
        first(b[0].languages) - first(a[0].languages) ||
        Number(inOwnLanguage(b[0].languages)) - Number(inOwnLanguage(a[0].languages)) ||
        name(a[0].languages).localeCompare(name(b[0].languages), ui.locale),
    );
  }, [rows, data, match]);

  if (!match) return <Sheet open={false} title="" onClose={onClose}>{null}</Sheet>;
  const g = match.group;
  const suspended = g.suspended;

  return (
    <Sheet
      open
      title={<span><span aria-hidden="true">{flagForItu(g.country)} </span>{g.name}</span>}
      onClose={onClose}
      labelledBy="schedule-title"
    >
      {suspended && (
        <div className="sheet-section">
          <p className="status-note">
            <strong>{S.suspended}.</strong> {suspended.reason[lang]} {S.lastReported}: {formatMonth(suspended.lastHeard)}.
          </p>
          <dl className="kv" style={{ marginTop: 12 }}>
            <dt>{S.lastFrequency}</dt>
            <dd>
              {suspended.khz.map((k) => formatKhz(k)).join(', ')} kHz · {modeLabel(suspended.mode)} ·{' '}
              {languageList(suspended.languages, data.languages)}
            </dd>
            <dt>{S.transmitter}</dt>
            <dd>
              {suspended.site.name}, {flagForItu(suspended.site.country)} {countryName(suspended.site.country)}
            </dd>
          </dl>
        </div>
      )}

      {byLanguage.map((list) => (
        <section className="sheet-section" key={list[0].languages.join(',')}>
          <h3>
            {suspended
              ? S.lastSchedule(formatPeriod(suspended.lastSchedule.period.from, suspended.lastSchedule.period.to))
              : languageList(list[0].languages, data.languages) || '—'}
          </h3>
          <ul className="schedule-rows">
            {list.map((r) => {
              const it = rowItem(r);
              const onAir = r.next !== null && r.next.start <= nowMs && nowMs < r.next.end;
              const days = daysText(r, timeZone);
              return (
                <li key={r.key} className={`slot reception-row${onAir ? ' on-air' : ''}`}>
                  <div className="row-main">
                    <span className="slot-when">{r.allDay ? ui.allDay : timeWindow(r.start, r.end)}</span>
                    <div className="freq-row">
                      <FreqButton khz={r.khz} onCopy={onCopy} />
                    </div>
                  </div>
                  <SlotReception est={it ? quality(it) : null} row={r} />
                  <div className="meta">
                    {r.mode !== 'AM' && <span className="chip">{modeLabel(r.mode)}</span>}
                    {days && <span>{days}</span>}
                    {!suspended && <StatusTag data={data} row={r} />}
                  </div>
                  {!suspended && <OpenBroadcast row={r} onOpen={onOpenBroadcast} />}
                </li>
              );
            })}
          </ul>
          {suspended && <p className="map-caption">{S.lastScheduleSource(suspended.lastSchedule.source[lang])}</p>}
        </section>
      ))}

      <p className="map-caption">{suspended ? S.lastScheduleNote(place) : S.scheduleNote(place)}</p>
    </Sheet>
  );
}

import { useEffect, useState } from 'react';
import { APP } from '../config/app';
import type { DataMeta } from '../data/meta';
import type { ScheduleData } from '../data/types';
import { ui } from '../i18n';
import { formatDate, formatInt, localDateParts, zonedTimeToUtc } from '../i18n/format';
import type { NoiseEnvironment } from '../propagation/reception';
import type { Settings } from '../state/settings';
import type { SolarIndex } from '../spaceweather';
import { Icon, Logo, Sheet } from './primitives';
import { Credits } from './Credits';

/* ── Escuchar más tarde ─────────────────────────────────── */
const pad2 = (n: number) => String(n).padStart(2, '0');

export function LaterSheet({
  open,
  timeZone,
  onClose,
  onPick,
}: {
  open: boolean;
  timeZone: string;
  onClose: () => void;
  onPick: (ms: number) => void;
}) {
  const [day, setDay] = useState<0 | 1>(0);
  const [time, setTime] = useState('21:00');
  const [chips, setChips] = useState(false);
  useEffect(() => {
    if (!open) return;
    const p = localDateParts(Date.now() + 3600_000, timeZone);
    setTime(`${pad2(p.hh)}:00`);
    setDay(0);
    setChips(false);
  }, [open, timeZone]);
  const [hh, mm] = time.split(':').map(Number);
  // Hours already past today (the current one stays: its later quarters are still ahead).
  const nowHour = localDateParts(Date.now(), timeZone).hh;
  const past = (h: number) => day === 0 && h < nowHour;
  const pickDay = (d: 0 | 1) => {
    setDay(d);
    if (d === 0 && hh < nowHour) setTime(`${pad2((nowHour + 1) % 24)}:00`);
  };

  const submit = () => {
    const [hh, mm] = time.split(':').map(Number);
    if (!Number.isFinite(hh) || !Number.isFinite(mm)) return;
    const today = localDateParts(Date.now(), timeZone);
    const base = Date.UTC(today.y, today.m - 1, today.d + day);
    const d = new Date(base);
    let ms = zonedTimeToUtc(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), hh, mm, timeZone);
    if (day === 0 && ms < Date.now() - 30 * 60_000) ms += 86400_000; // a past time today means tomorrow
    onPick(ms);
  };

  return (
    <Sheet open={open} title={ui.later.title} onClose={onClose} labelledBy="later-title">
      <div className="sheet-section">
        <div className="segmented" role="group" aria-label={ui.later.chooseTime}>
          <button type="button" aria-pressed={day === 0} onClick={() => pickDay(0)}>{ui.later.today}</button>
          <button type="button" aria-pressed={day === 1} onClick={() => pickDay(1)}>{ui.later.tomorrow}</button>
        </div>
      </div>
      <div className="sheet-section field">
        <label htmlFor="later-time">{ui.later.chooseTime}</label>
        <div className="time-input">
          <input id="later-time" type="time" step={900} value={time} onChange={(e) => setTime(e.target.value)} />
          {/* With a mouse or trackpad the time can be typed as before; the clock opens the hours
              and quarter hours as buttons instead of the browser's small lists (whose icon CSS
              hides). Touch screens keep the system's picker and have no such button. */}
          <button
            type="button"
            className="icon-button time-picker-toggle"
            aria-expanded={chips}
            aria-controls="later-chips"
            aria-label={ui.later.pickTime}
            title={ui.later.pickTime}
            onClick={() => setChips((v) => !v)}
          >
            <Icon name="clock" size={20} />
          </button>
        </div>
        <span className="hint">{ui.later.timeHint}</span>
      </div>
      {chips && (
        <div className="sheet-section time-grid" id="later-chips">
          <h3 id="later-hour">{ui.later.hour}</h3>
          <div className="hour-grid" role="group" aria-labelledby="later-hour">
            {Array.from({ length: 24 }, (_, h) => (
              <button key={h} type="button" aria-pressed={h === hh} disabled={past(h)} onClick={() => setTime(`${pad2(h)}:${pad2(mm)}`)}>
                {pad2(h)}
              </button>
            ))}
          </div>
          <h3 id="later-minutes">{ui.later.minutes}</h3>
          <div className="hour-grid minute-grid" role="group" aria-labelledby="later-minutes">
            {[0, 15, 30, 45].map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={m === mm}
                onClick={() => {
                  setTime(`${pad2(hh)}:${pad2(m)}`);
                  setChips(false);
                }}
              >
                {`${pad2(hh)}:${pad2(m)}`}
              </button>
            ))}
          </div>
        </div>
      )}
      <button type="button" className="primary" style={{ width: '100%' }} onClick={submit}>{ui.later.show}</button>
    </Sheet>
  );
}

/* ── Fuentes de datos y créditos ────────────────────────── */
export function InfoSheet({
  open,
  onClose,
  data,
  meta,
  solar,
  outdated,
}: {
  open: boolean;
  onClose: () => void;
  data: ScheduleData | null;
  meta: DataMeta | null;
  solar: SolarIndex | null;
  outdated: boolean;
}) {
  const s = meta?.schedule;
  return (
    <Sheet open={open} title={ui.info.title} onClose={onClose} labelledBy="info-title">
      <div className="sheet-section" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <Logo size={40} />
        <div>
          <div className="brand-name">{APP.name}</div>
          <div style={{ color: 'var(--md-on-surface-variant)', fontSize: 14 }}>{ui.tagline}</div>
        </div>
      </div>

      <div className="sheet-section">
        <h3>{ui.info.season}</h3>
        {data ? (
          <p>
            {ui.info.seasonLine(data.season.code, formatDate(Date.parse(data.season.start)), formatDate(Date.parse(data.season.end)))}
            <br />
            {ui.info.updated}: {s?.updatedAt ? formatDate(Date.parse(s.updatedAt)) : formatDate(Date.parse(data.generatedAt))}.
            {outdated && <><br /><span className="notice">{ui.info.outdated}</span></>}
          </p>
        ) : (
          <p>—</p>
        )}
        {solar && (
          <p>
            {ui.info.solar}: R12 ≈ {formatInt(solar.r12)}
            {solar.f107 ? ui.info.solarFlux(formatInt(solar.f107)) : ''}.
            {solar.basis === 'assumed' && ` ${ui.info.solarAssumed}.`}
          </p>
        )}
      </div>

      <div className="sheet-section">
        <h3>{ui.info.sources}</h3>
        <Credits />
        <p>
          <a href={`${import.meta.env.BASE_URL}THIRD_PARTY_NOTICES.txt`}>{ui.info.notices}</a>
          {' · '}
          <a href={`${import.meta.env.BASE_URL}LICENSE.txt`}>{ui.info.codeLicense}</a>
        </p>
      </div>

      <div className="sheet-section">
        <h3>{ui.info.about}</h3>
        <p>{ui.disclaimer}</p>
        <p>{ui.info.privacy}</p>
        <p>{ui.info.scheduleWarning}</p>
      </div>
    </Sheet>
  );
}

/* ── Opciones avanzadas ─────────────────────────────────── */
export function AdvancedSheet({
  open,
  onClose,
  settings,
  onChange,
}: {
  open: boolean;
  onClose: () => void;
  settings: Settings;
  onChange: (s: Partial<Settings>) => void;
}) {
  const A = ui.advanced;
  return (
    <Sheet open={open} title={A.title} onClose={onClose} labelledBy="adv-title">
      <div className="sheet-section">
        <label className="switch-row">
          <span>
            {A.includeOther}
            <p>{A.includeOtherHint}</p>
          </span>
          <input type="checkbox" className="switch" checked={settings.includeOther} onChange={(e) => onChange({ includeOther: e.target.checked })} />
        </label>
        <label className="switch-row">
          <span>
            {A.includeUncertain}
            <p>{A.includeUncertainHint}</p>
          </span>
          <input type="checkbox" className="switch" checked={settings.includeUncertain} onChange={(e) => onChange({ includeUncertain: e.target.checked })} />
        </label>
        <label className="switch-row">
          <span>{A.includeUnlikely}</span>
          <input type="checkbox" className="switch" checked={settings.includeUnlikely} onChange={(e) => onChange({ includeUnlikely: e.target.checked })} />
        </label>
      </div>
      <div className="sheet-section field">
        <label htmlFor="noise">{A.noiseLabel}</label>
        <select id="noise" value={settings.noise} onChange={(e) => onChange({ noise: e.target.value as NoiseEnvironment })}>
          {(Object.keys(A.noise) as NoiseEnvironment[]).map((k) => (
            <option key={k} value={k}>{A.noise[k]}</option>
          ))}
        </select>
        <span className="hint">{A.noiseHint}</span>
      </div>
    </Sheet>
  );
}

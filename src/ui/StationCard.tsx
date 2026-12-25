import { memo } from 'react';
import type { ScheduleData } from '../data/types';
import { flagForItu } from '../data/codes/countries';
import { lang, ui } from '../i18n';
import { endLabel, formatKhz, formatMonth, switchLabel } from '../i18n/format';
import { countryName, languageList, stationDisplayName } from '../i18n/names';
import { QUALITY_THRESHOLDS_DB } from '../propagation/reception';
import { listingFlags, type OnAirStatus } from '../ranking/certainty';
import type { Programme } from '../ranking/rank';
import { Icon, InfoTip, SignalBars, qualityText } from './primitives';

export interface CardProps {
  programme: Programme;
  data: ScheduleData;
  nowMs: number;
  timeZone: string;
  onCopy: (khz: number) => void;
  onOpen: (p: Programme) => void;
}

export function modeLabel(mode: string): string {
  return mode === 'DATA' ? ui.modeData : mode;
}

/**
 * Why a transmission is listed as "Sin confirmar" (statuses 'unconfirmed' and 'conflict'), as the
 * details sheet explains it; null for other statuses.
 */
export function unconfirmedReason(data: ScheduleData, entryId: number, onAir: OnAirStatus): string | null {
  const entry = data.entries[entryId];
  if (onAir === 'unconfirmed') {
    const reported = listingFlags(data).reportedInactive.get(entryId);
    if (reported) return ui.details.statusReported(reported[lang]);
    return entry.lastHeard ? ui.details.statusUnconfirmed(formatMonth(entry.lastHeard)) : ui.details.statusRegistration;
  }
  if (onAir === 'conflict') {
    const others = (listingFlags(data).conflicts.get(entryId) ?? []).map((id) =>
      stationDisplayName(data.stations[data.entries[id].stationId].name),
    );
    return ui.details.statusConflict(ui.list([...new Set(others)]));
  }
  return null;
}

export const StationCard = memo(function StationCard({ programme, data, nowMs, timeZone, onCopy, onOpen }: CardProps) {
  const best = programme.best;
  const entry = data.entries[best.entryId];
  const station = data.stations[programme.stationId];
  const name = stationDisplayName(station.name);
  const quality = best.estimate?.quality ?? null;
  // VOACAP's reliability, as in the details: the share of days with "fair" reception or better.
  const reliability = best.estimate?.reliabilityVoacap;
  const percent = reliability !== undefined && Number.isFinite(reliability) ? Math.round(reliability * 100) : null;
  const langs = languageList(programme.languages, data.languages);
  // When the station continues on this frequency in another language, say so instead of the end time.
  const end = best.next
    ? switchLabel(languageList(best.next.languages, data.languages, true), best.next.startUtc, nowMs, timeZone)
    : endLabel(best.endUtc, nowMs, timeZone);
  const alts = programme.alternatives.length;
  const unconfirmed = best.onAir === 'unconfirmed' || best.onAir === 'conflict' ? unconfirmedReason(data, best.entryId, best.onAir) : null;

  return (
    <li>
      <article
        className="card"
        aria-label={`${name}, ${ui.khzSpoken(formatKhz(best.khz))}`}
      >
        <div className="card-head">
          <div className="station">
            <span className="flag" role="img" aria-label={countryName(station.country)}>
              {flagForItu(station.country)}
            </span>
            <span className="station-name">{name}</span>
          </div>
          <div className="quality" title={ui.estimatedReception}>
            {/* Bars and label on one line, the probability under it: two lines that fit beside the
                station's name, centred on it. */}
            <span className="quality-main">
              <SignalBars quality={quality} />
              <span className="quality-label">
                <span className="visually-hidden">{ui.estimatedReception}: </span>
                {qualityText(quality)}
              </span>
            </span>
            {percent !== null && (
              <span className="probability" title={ui.details.reliabilityValue(percent, ui.quality.fair, String(QUALITY_THRESHOLDS_DB.fair))}>
                {ui.probability(percent)}
              </span>
            )}
          </div>
        </div>

        <div className="freq-row">
          <button
            type="button"
            className="freq"
            onClick={() => onCopy(best.khz)}
            aria-label={`${formatKhz(best.khz)} kHz. ${ui.copyHint}`}
          >
            <span>{formatKhz(best.khz)}</span>
            <span className="unit">kHz</span>
            <span className="copy-icon">
              <Icon name="copy" size={18} />
            </span>
          </button>
        </div>

        <div className="meta">
          <span className="chip">
            {ui.band} · {modeLabel(entry.mode)}
          </span>
          {langs && <span>{langs}</span>}
          {/* Separators are drawn by CSS (.sep::before) and hidden at the start of a wrapped line. */}
          <span className={[langs ? 'sep' : '', best.next ? 'lang-change' : ''].join(' ').trim() || undefined}>{end}</span>
          {(best.onAir !== 'scheduled' || !best.locationKnown) && (
            <span className="sep status-tag">
              {!best.locationKnown ? ui.locationUnknown : best.onAir === 'irregular' ? ui.irregular : ui.unconfirmed}
              {best.locationKnown && unconfirmed && <InfoTip label={ui.unconfirmedHelp} text={unconfirmed} />}
            </span>
          )}
        </div>

        <div className="more-row">
          <span className="alt-hint">{alts > 0 ? ui.alsoOn(alts) : ''}</span>
          <button type="button" className="more-link" onClick={() => onOpen(programme)}>
            {ui.moreInfo}
            <Icon name="chevron" size={16} />
          </button>
        </div>
      </article>
    </li>
  );
});

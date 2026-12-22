import { memo } from 'react';
import type { ScheduleData } from '../data/types';
import { flagForItu } from '../data/codes/countries';
import { es } from '../i18n/es';
import { endLabel, formatKhz, formatMonth, switchLabel } from '../i18n/format';
import { countryName, languageList, stationDisplayName } from '../i18n/names';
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
  return mode === 'DATA' ? 'Datos' : mode;
}

/**
 * Why a transmission is listed as "Sin confirmar" (statuses 'unconfirmed' and 'conflict'), as the
 * details sheet explains it; null for other statuses.
 */
export function unconfirmedReason(data: ScheduleData, entryId: number, onAir: OnAirStatus): string | null {
  const entry = data.entries[entryId];
  if (onAir === 'unconfirmed') {
    const reported = listingFlags(data).reportedInactive.get(entryId);
    if (reported) return es.details.statusReported(reported);
    return entry.lastHeard ? es.details.statusUnconfirmed(formatMonth(entry.lastHeard)) : es.details.statusRegistration;
  }
  if (onAir === 'conflict') {
    const others = (listingFlags(data).conflicts.get(entryId) ?? []).map((id) =>
      stationDisplayName(data.stations[data.entries[id].stationId].name),
    );
    return es.details.statusConflict([...new Set(others)].join(' y '));
  }
  return null;
}

export const StationCard = memo(function StationCard({ programme, data, nowMs, timeZone, onCopy, onOpen }: CardProps) {
  const best = programme.best;
  const entry = data.entries[best.entryId];
  const station = data.stations[programme.stationId];
  const name = stationDisplayName(station.name);
  const quality = best.estimate?.quality ?? null;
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
        aria-label={`${name}, ${formatKhz(best.khz)} kilohercios`}
      >
        <div className="card-head">
          <div className="station">
            <span className="flag" role="img" aria-label={countryName(station.country)}>
              {flagForItu(station.country)}
            </span>
            <span className="station-name">{name}</span>
          </div>
          <div className="quality" title={es.estimatedReception}>
            <SignalBars quality={quality} />
            <span className="quality-label">
              <span className="visually-hidden">{es.estimatedReception}: </span>
              {qualityText(quality)}
            </span>
          </div>
        </div>

        <div className="freq-row">
          <button
            type="button"
            className="freq"
            onClick={() => onCopy(best.khz)}
            aria-label={`${formatKhz(best.khz)} kHz. ${es.copyHint}`}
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
            {es.band} · {modeLabel(entry.mode)}
          </span>
          {langs && <span>{langs}</span>}
          {/* Separators are drawn by CSS (.sep::before) and hidden at the start of a wrapped line. */}
          <span className={[langs ? 'sep' : '', best.next ? 'lang-change' : ''].join(' ').trim() || undefined}>{end}</span>
          {(best.onAir !== 'scheduled' || !best.locationKnown) && (
            <span className="sep status-tag">
              {!best.locationKnown ? es.locationUnknown : best.onAir === 'irregular' ? es.irregular : es.unconfirmed}
              {best.locationKnown && unconfirmed && <InfoTip label={es.unconfirmedHelp} text={unconfirmed} />}
            </span>
          )}
        </div>

        <div className="more-row">
          <span className="alt-hint">{alts > 0 ? es.alsoOn(alts) : ''}</span>
          <button type="button" className="more-link" onClick={() => onOpen(programme)}>
            {es.moreInfo}
            <Icon name="chevron" size={16} />
          </button>
        </div>
      </article>
    </li>
  );
});

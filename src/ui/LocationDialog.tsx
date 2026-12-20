import { useEffect, useMemo, useState } from 'react';
import { DEFAULT_LOCATION, type ReceiverLocation } from '../config/app';
import { flagEmoji } from '../data/codes/countries';
import { normalizeLon } from '../geo/geodesy';
import { searchPlaces, type Place } from '../geo/place-search';
import { timeZoneFor, zoneChoices } from '../geo/timezone';
import { es } from '../i18n/es';
import { formatCoords } from '../i18n/format';
import { Icon, Sheet } from './primitives';
import { WorldMap } from './WorldMap';

const T = es.location;

interface Draft {
  label: string;
  lat: number;
  lon: number;
}

function regionName(cc: string): string {
  try {
    return new Intl.DisplayNames(['es-419', 'es'], { type: 'region' }).of(cc) ?? cc;
  } catch {
    return cc;
  }
}

export function LocationDialog({
  open,
  current,
  onClose,
  onSave,
}: {
  open: boolean;
  current: ReceiverLocation;
  onClose: () => void;
  onSave: (loc: ReceiverLocation) => void;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Place[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [geoState, setGeoState] = useState<'idle' | 'locating' | 'denied' | 'unavailable'>('idle');
  const [latText, setLatText] = useState('');
  const [lonText, setLonText] = useState('');
  const [manualZone, setManualZone] = useState<string>('UTC');

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setResults(null);
    setDraft(null);
    setGeoState('idle');
    setLatText(String(current.lat));
    setLonText(String(current.lon));
  }, [open, current.lat, current.lon]);

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults(null);
      return;
    }
    let alive = true;
    setSearching(true);
    const t = setTimeout(() => {
      searchPlaces(query)
        .then((r) => alive && setResults(r))
        .catch(() => alive && setResults([]))
        .finally(() => alive && setSearching(false));
    }, 160);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [query]);

  const tz = useMemo(() => (draft ? timeZoneFor(draft.lat, draft.lon) : null), [draft]);

  const latNum = Number(latText.replace(',', '.'));
  const lonNum = Number(lonText.replace(',', '.'));
  const latErr = latText.trim() === '' || !Number.isFinite(latNum) || Math.abs(latNum) > 90 ? T.invalidLat : null;
  const lonErr = lonText.trim() === '' || !Number.isFinite(lonNum) || Math.abs(lonNum) > 180 ? T.invalidLon : null;

  /**
   * A place picked by search, map, geolocation or coordinates is used at once. Only a point with no
   * civil time zone (open sea) waits, so that the user can choose the zone first.
   */
  const pick = (lat: number, lon: number, label?: string) => {
    const d = { lat: Math.round(lat * 1e4) / 1e4, lon: Math.round(normalizeLon(lon) * 1e4) / 1e4 };
    const picked = { ...d, label: label ?? `${T.custom} (${formatCoords(d.lat, d.lon)})` };
    const guess = timeZoneFor(d.lat, d.lon);
    if (guess.zone && !guess.nautical) {
      onSave({ ...picked, timeZone: guess.zone });
      return;
    }
    setManualZone('UTC');
    setDraft(picked);
    setLatText(String(d.lat));
    setLonText(String(d.lon));
  };

  const useGeolocation = () => {
    if (!('geolocation' in navigator)) {
      setGeoState('unavailable');
      return;
    }
    setGeoState('locating');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoState('idle');
        pick(pos.coords.latitude, pos.coords.longitude, `${es.myLocation} (${formatCoords(pos.coords.latitude, pos.coords.longitude)})`);
      },
      (err) => setGeoState(err.code === err.PERMISSION_DENIED ? 'denied' : 'unavailable'),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 },
    );
  };

  const confirm = () => {
    if (!draft) return;
    onSave({ label: draft.label, lat: draft.lat, lon: draft.lon, timeZone: manualZone });
  };

  return (
    <Sheet open={open} title={T.title} onClose={onClose} labelledBy="location-title">
      <section className="sheet-section" aria-labelledby="loc-search">
        <div className="field">
          <label id="loc-search" htmlFor="place-q">{T.searchLabel}</label>
          <div className="search">
            <Icon name="search" />
            <input
              id="place-q"
              type="search"
              autoComplete="off"
              placeholder={T.searchPlaceholder}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>
        {searching && !results && <p className="hint">{T.searching}</p>}
        {results && results.length === 0 && <p>{T.noMatches}</p>}
        {results && results.length > 0 && (
          <ul className="results">
            {results.map((p) => {
              const country = regionName(p.country);
              const sub = [p.admin1, country].filter((x, i, a) => x && a.indexOf(x) === i).join(', ');
              return (
                <li key={`${p.name}-${p.lat}-${p.lon}`}>
                  <button
                    type="button"
                    onClick={() => {
                      pick(p.lat, p.lon, `${p.name}, ${country}`);
                      setResults(null);
                      setQuery('');
                    }}
                  >
                    <span className="flag" aria-hidden="true">{flagEmoji(p.country)}</span>
                    <span className="place">
                      <span>{p.name}</span>
                      <small>{sub}</small>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Right below the search: a point at sea, which needs a time zone chosen before it is used. */}
      {draft && tz && (
        <section className="sheet-section" aria-live="polite">
          <h3>{T.selectedPoint}</h3>
          <p style={{ color: 'var(--md-on-surface)' }}>{draft.label}</p>
          <div className="field">
            <label htmlFor="tz">{T.timeZone}</label>
            <select id="tz" value={manualZone} onChange={(e) => setManualZone(e.target.value)}>
              {zoneChoices(tz.zone).map((z) => (
                <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>
              ))}
            </select>
            <span className="hint">{T.timeZoneNone}</span>
          </div>
        </section>
      )}

      <div className="button-row sheet-section">
        {draft && (
          <button type="button" className="primary" onClick={confirm}>
            {T.useThisPlace}
          </button>
        )}
        <button type="button" className="secondary" onClick={() => onSave(DEFAULT_LOCATION)}>
          {T.restoreDefault}
        </button>
      </div>

      <section className="sheet-section">
        <button type="button" className="secondary" style={{ width: '100%' }} onClick={useGeolocation}>
          <Icon name="locate" /> {geoState === 'locating' ? T.locating : T.useMyLocation}
        </button>
        <p className="hint" style={{ marginTop: 8, fontSize: 13 }}>
          {geoState === 'denied' ? T.geoDenied : geoState === 'unavailable' ? T.geoUnavailable : T.geoPrivacy}
        </p>
      </section>

      <section className="sheet-section">
        <h3>{T.mapLabel}</h3>
        <WorldMap
          interactive
          onPick={(p) => pick(p.lat, p.lon)}
          initial={{ center: { lat: draft?.lat ?? current.lat, lon: draft?.lon ?? current.lon }, zoom: 2 }}
          markers={[
            ...(draft ? [] : [{ at: { lat: current.lat, lon: current.lon }, color: '#80d5ca', label: current.label }]),
            ...(draft ? [{ at: { lat: draft.lat, lon: draft.lon }, color: '#ffb951', label: T.selectedPoint }] : []),
          ]}
        />
        <p className="map-caption">{T.mapHint}</p>
      </section>

      <section className="sheet-section">
        <details className="disclosure">
          <summary>{T.enterCoordinates}</summary>
          <div className="disclosure-body">
            <div className="grid-2">
              <div className="field">
                <label htmlFor="lat">{T.latitude}</label>
                <input id="lat" inputMode="decimal" value={latText} onChange={(e) => setLatText(e.target.value)} aria-invalid={!!latErr} aria-describedby="lat-hint" />
                <span id="lat-hint" className={latErr ? 'error' : 'hint'}>{latErr ?? T.latHint}</span>
              </div>
              <div className="field">
                <label htmlFor="lon">{T.longitude}</label>
                <input id="lon" inputMode="decimal" value={lonText} onChange={(e) => setLonText(e.target.value)} aria-invalid={!!lonErr} aria-describedby="lon-hint" />
                <span id="lon-hint" className={lonErr ? 'error' : 'hint'}>{lonErr ?? T.lonHint}</span>
              </div>
            </div>
            <button
              type="button"
              className="secondary"
              style={{ marginTop: 12, width: '100%' }}
              disabled={!!latErr || !!lonErr}
              onClick={() => pick(latNum, lonNum)}
            >
              {T.useThisPlace}: {latErr || lonErr ? '—' : formatCoords(latNum, lonNum)}
            </button>
          </div>
        </details>
      </section>
    </Sheet>
  );
}

import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { APP, INITIAL_VISIBLE, MORE_STEP, STORM_LOOKAHEAD_H, STORM_MIN_KP, SWITCH_SOON_MIN, type ReceiverLocation } from './config/app';
import { useFollowDevice, useLegacyLocationName } from './hooks/useFollowDevice';
import { requestProgramme, useForecast, useRanking, useScheduleData } from './hooks/usePredictions';
import { otherLang, setLang, ui } from './i18n';
import { broadcastWhen, formatTime, relativeDayTime, stormLabel } from './i18n/format';
import { countryName, inOwnLanguage, languageList, locationLabel, stationDisplayName } from './i18n/names';
import { normalizeForSearch } from './geo/search-normalize';
import { searchStations, type StationMatch } from './ranking/directory';
import { sortProgrammes, switchingProgramme, type Programme } from './ranking/rank';
import { stormNotice } from './spaceweather';
import { loadSettings, saveSettings, type Settings } from './state/settings';
import { DetailsSheet } from './ui/DetailsSheet';
import { AdvancedSheet, InfoSheet, LaterSheet } from './ui/OtherSheets';
import { Icon, Logo, Toast } from './ui/primitives';
import { StationCard } from './ui/StationCard';
import { ScheduleSheet, StationResult, type BroadcastRef } from './ui/StationSearch';
import type { RankContext } from './worker/protocol';

// The location dialog carries the time-zone boundary table and the place search; it is loaded
// only when first needed, which keeps the first load light on old phones.
const LocationDialog = lazy(() => import('./ui/LocationDialog').then((m) => ({ default: m.LocationDialog })));

const MINUTE = 60_000;

function useMinuteClock(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const tick = () => {
      setNow(Date.now());
      t = setTimeout(tick, MINUTE - (Date.now() % MINUTE) + 50);
    };
    t = setTimeout(tick, MINUTE - (Date.now() % MINUTE) + 50);
    const onVisible = () => document.visibilityState === 'visible' && setNow(Date.now());
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(t);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
  return now;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

export default function App() {
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  /** A patch, or a function of the current settings giving one (null: no change). */
  const updateSettings = useCallback((patch: Partial<Settings> | ((s: Settings) => Partial<Settings> | null)) => {
    setSettings((s) => {
      const p = typeof patch === 'function' ? patch(s) : patch;
      if (!p) return s;
      const next = { ...s, ...p };
      saveSettings(next);
      return next;
    });
  }, []);
  /** True while the first place of the device is awaited (the list waits for it). */
  const locating = useFollowDevice(settings, updateSettings);
  useLegacyLocationName(settings.location, updateSettings);

  const now = useMinuteClock();
  const [laterMs, setLaterMs] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  /**
   * What the page lists: the stations available at the chosen time (the default), or all
   * stations whatever the time and the predicted reception, in alphabetical order or as found by
   * the search. Chosen with the chips under the search bar, for this visit only.
   */
  const [scope, setScope] = useState<'now' | 'all'>('now');
  const allMode = scope === 'all';
  const [schedule, setSchedule] = useState<StationMatch | null>(null);
  const [visible, setVisible] = useState(INITIAL_VISIBLE);
  const [sheet, setSheet] = useState<'location' | 'later' | 'info' | 'advanced' | null>(null);
  const [locationUsed, setLocationUsed] = useState(false);
  /** Session-only: show transmissions predicted as unlikely (the persistent switch is in Opciones avanzadas). */
  const [revealUnlikely, setRevealUnlikely] = useState(false);
  useEffect(() => {
    if (sheet === 'location') setLocationUsed(true);
  }, [sheet]);
  const [details, setDetails] = useState<Programme | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const { data, meta, error: dataError, retry } = useScheduleData();
  const loc = settings.location;
  const rx = useMemo(() => ({ lat: loc.lat, lon: loc.lon }), [loc.lat, loc.lon]);
  const timeMs = laterMs ?? Math.floor(now / MINUTE) * MINUTE;
  const params = useMemo(
    () =>
      data && !locating
        ? {
            timeMs,
            rx: { lat: loc.lat, lon: loc.lon },
            noise: settings.noise,
            includeOther: settings.includeOther,
            includeUncertain: settings.includeUncertain,
          }
        : null,
    [data, locating, timeMs, loc.lat, loc.lon, settings.noise, settings.includeOther, settings.includeUncertain],
  );
  const { result, busy, error: rankError } = useRanking(params);
  // The storm notice follows the actual time, also while a later time is shown, and changes as
  // the clock moves (a storm forecast from 19:00 becomes "hasta …" at 19:00).
  const kpSeries = result?.kpSeries ?? null;
  const storm = useMemo(
    () => stormNotice(new Date(now), kpSeries, STORM_MIN_KP, STORM_LOOKAHEAD_H * 60 * MINUTE),
    [kpSeries, now],
  );
  const requestForecast = useForecast();

  useEffect(() => setVisible(INITIAL_VISIBLE), [settings.language, query, loc.lat, loc.lon, laterMs, allMode]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  const showUnlikely = settings.includeUnlikely || revealUnlikely;
  const { filtered, hiddenUnlikely, uncertainCount } = useMemo(() => {
    if (!result || !data) return { filtered: [], hiddenUnlikely: 0, uncertainCount: 0 };
    const q = normalizeForSearch(query);
    let hidden = 0;
    const keep = (p: Programme): boolean => {
      if (q) {
        const st = data.stations[p.stationId];
        const hay = normalizeForSearch(
          [stationDisplayName(st.name), st.name, countryName(st.country), languageList(p.languages, data.languages)].join(' '),
        );
        if (!hay.includes(q)) return false;
      }
      const q0 = p.best.estimate?.quality;
      // A transmitter of unknown location has no estimate: that is "sin estimar", not
      // "improbable". Such listings are only present when the user asked for uncertain ones.
      const unlikely = q0 === 'unlikely' || (!q0 && p.best.locationKnown);
      if (!showUnlikely && unlikely) {
        hidden++;
        return false;
      }
      return true;
    };
    const list: Programme[] = [];
    for (const p of result.programmes) {
      // "En castellano" ("In English"): also programmes whose frequency switches to that language
      // soon, shown on that frequency.
      const view =
        settings.language === 'own' && !inOwnLanguage(p.languages)
          ? switchingProgramme(p, inOwnLanguage, result.timeMs, SWITCH_SOON_MIN * MINUTE)
          : p;
      if (view && keep(view)) list.push(view);
    }
    sortProgrammes(list);
    const uncertain = list.filter((p) => p.best.onAir !== 'scheduled' || !p.best.locationKnown).length;
    return { filtered: list, hiddenUnlikely: hidden, uncertainCount: uncertain };
  }, [result, data, query, settings.language, showUnlikely]);

  // All stations: the actual time, to the minute (not the chosen one).
  const nowMin = Math.floor(now / MINUTE) * MINUTE;
  const matches = useMemo(
    () =>
      allMode && data
        ? searchStations(data, query, { includeOther: settings.includeOther, ownLanguageOnly: settings.language === 'own' })
        : [],
    [allMode, data, query, settings.includeOther, settings.language],
  );

  const onCopy = useCallback(async (khz: number) => {
    const ok = await copyText(String(khz));
    setToast(ok ? `${ui.copied}: ${khz} kHz` : `${khz} kHz`);
  }, []);

  // A broadcast opened from the station search: its programme at that time (now, if it is on the
  // air; else when it starts), with the same details as the listing.
  const [broadcast, setBroadcast] = useState<{ programme: Programme; rank: RankContext; entryId: number; when: string } | null>(null);
  const openBroadcast = useCallback(
    (b: BroadcastRef) => {
      const nowMs = Math.floor(Date.now() / MINUTE) * MINUTE;
      const at = b.startMs <= nowMs && nowMs < b.endMs ? nowMs : b.startMs;
      requestProgramme({ entryId: b.entryId, timeMs: at, rx, noise: settings.noise, includeOther: settings.includeOther })
        .then((r) => {
          if (r.programme) {
            setBroadcast({ programme: r.programme, rank: r, entryId: b.entryId, when: broadcastWhen(b.startMs, b.endMs, b.allDay, nowMs, loc.timeZone) });
          } else setToast(ui.search.noDetails);
        })
        .catch(() => setToast(ui.search.noDetails));
    },
    [rx, settings.noise, settings.includeOther, loc.timeZone],
  );

  const outdated = useMemo(() => {
    if (!data) return false;
    const end = Date.parse(data.season.end);
    const updated = Date.parse(meta?.schedule?.updatedAt ?? data.generatedAt);
    return now > end + 2 * 86400_000 || now - updated > 21 * 86400_000;
  }, [data, meta, now]);

  const title = allMode
    ? ui.search.title
    : laterMs === null
      ? ui.pageTitle
      : ui.pageTitleAt(relativeDayTime(laterMs, now, loc.timeZone));
  const loading = !result && !dataError && !rankError;
  const shown = filtered.slice(0, visible);

  return (
    <div className="app">
      <header>
        <div className="topbar">
          <a className="brand" href={import.meta.env.BASE_URL} aria-label={APP.name}>
            <Logo wordmark />
            <span className="brand-name">{APP.name}</span>
          </a>
          <div className="topbar-actions">
            <button
              type="button"
              className="lang-switch"
              lang={otherLang.lang}
              onClick={() => setLang(otherLang.lang)}
              aria-label={otherLang.long}
              title={otherLang.long}
            >
              <Icon name="language" size={18} />
              <span className="lang-long">{otherLang.name}</span>
              <span className="lang-short" aria-hidden="true">{otherLang.code}</span>
            </button>
            <button type="button" className="icon-button" onClick={() => setSheet('advanced')} aria-label={ui.advanced.title} title={ui.advanced.title}>
              <Icon name="tune" size={22} />
            </button>
            <button type="button" className="icon-button" onClick={() => setSheet('info')} aria-label={ui.info.button} title={ui.info.button}>
              <Icon name="info" size={22} />
            </button>
          </div>
        </div>
        <div className="location-bar">
          <span aria-hidden="true">📍</span>
          <span className="visually-hidden">{ui.myLocation}: </span>
          <span className="location-label">
            {locating ? ui.location.locating : loc.approximate ? ui.location.approximate(locationLabel(loc)) : locationLabel(loc)}
          </span>
          <span className="dot" aria-hidden="true">·</span>
          <button type="button" className="link-button" onClick={() => setSheet('location')} aria-label={ui.changeLocation}>
            {ui.change}
          </button>
          {!locating && <span className="local-time">{ui.localTime}: {formatTime(now, loc.timeZone)}</span>}
        </div>
      </header>

      <main>
        <section className="hero" aria-labelledby="main-title">
          <h1 id="main-title">{title}</h1>
          {laterMs !== null && !allMode && (
            <button type="button" className="later-pill" onClick={() => setLaterMs(null)}>
              <Icon name="back" size={16} /> {ui.backToNow}
            </button>
          )}
          {allMode && data && (
            <p className="subtitle" aria-live="polite">
              {query.trim() ? ui.search.count(matches.length) : ui.search.countAll(matches.length)}, {ui.search.localTimes}
            </p>
          )}
          {!allMode && result && !dataError && (
            <p className="subtitle" aria-live="polite">
              {showUnlikely ? ui.countAll(filtered.length) : ui.countLikely(filtered.length - uncertainCount)}
              {!showUnlikely && uncertainCount > 0 ? ui.countUncertain(uncertainCount) : ''}, {ui.sortedHint}
              {busy ? ` · ${ui.updating}` : ''}
            </p>
          )}
          {/* Storms are flagged, not modelled: the model predicts monthly medians (see STORM_MIN_KP). */}
          {storm && <p className="notice storm">{stormLabel(storm, now, loc.timeZone)}</p>}
        </section>

        <div className="filters">
          <div className="segmented" role="group" aria-label={ui.languageGroup}>
            <button type="button" aria-pressed={settings.language === 'all'} onClick={() => updateSettings({ language: 'all' })}>
              {settings.language === 'all' && <Icon name="check" size={18} />}
              {ui.allLanguages}
            </button>
            <button type="button" aria-pressed={settings.language === 'own'} onClick={() => updateSettings({ language: 'own' })}>
              {settings.language === 'own' && <Icon name="check" size={18} />}
              {ui.inOwnLanguage}
            </button>
          </div>
          <div className="filter-row">
            <div className="search">
              <Icon name="search" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={ui.searchPlaceholder}
                aria-label={ui.searchLabel}
                autoComplete="off"
              />
              {query && (
                <button type="button" className="icon-button clear" style={{ border: 0 }} onClick={() => setQuery('')} aria-label={ui.clearSearch}>
                  <Icon name="close" size={18} />
                </button>
              )}
            </div>
            <button type="button" className="later-button" onClick={() => setSheet('later')} aria-label={ui.listenLater}>
              <Icon name="clock" /> <span className="later-long">{ui.listenLater}</span>
              <span className="later-short" aria-hidden="true">{ui.listenLaterShort}</span>
            </button>
          </div>
          <div className="scope" role="group" aria-label={ui.search.scopeLabel}>
            <button type="button" className="filter-chip" aria-pressed={!allMode} onClick={() => setScope('now')}>
              {!allMode && <Icon name="check" size={18} />}
              {laterMs === null ? ui.search.scopeNow : ui.search.scopeAt(relativeDayTime(laterMs, now, loc.timeZone))}
            </button>
            <button type="button" className="filter-chip" aria-pressed={allMode} onClick={() => setScope('all')}>
              {allMode && <Icon name="check" size={18} />}
              {ui.search.scopeAll}
            </button>
          </div>
        </div>

        {dataError && (
          <div className="status">
            <p>{ui.dataError}</p>
            <button type="button" className="secondary" onClick={retry}>{ui.retry}</button>
          </div>
        )}
        {rankError && !dataError && !allMode && <div className="status"><p>{ui.dataError}</p></div>}

        {allMode && data && (
          <>
            {matches.length === 0 ? (
              <div className="status">
                <p>{ui.search.noResults}</p>
                {settings.language === 'own' && (
                  <button type="button" className="secondary" onClick={() => updateSettings({ language: 'all' })}>
                    {ui.tryAllLanguages}
                  </button>
                )}
              </div>
            ) : (
              <ul className="list">
                {matches.slice(0, visible).map((m) => (
                  <StationResult
                    key={m.group.key}
                    match={m}
                    data={data}
                    nowMs={nowMin}
                    timeZone={loc.timeZone}
                    rx={rx}
                    noise={settings.noise}
                    onCopy={onCopy}
                    onOpen={setSchedule}
                    onOpenBroadcast={openBroadcast}
                  />
                ))}
              </ul>
            )}
            {matches.length > visible && (
              <button type="button" className="show-more" onClick={() => setVisible((v) => v + MORE_STEP)}>
                {ui.moreStations} ({matches.length - visible})
              </button>
            )}
          </>
        )}

        {(allMode ? !data && !dataError : loading) && (
          <div aria-busy="true" aria-label={ui.loading}>
            <div className="progress" role="progressbar" aria-label={ui.loading} />
            <p className="status">{data ? ui.loading : ui.loadingData}</p>
          </div>
        )}

        {!allMode && result && data && (
          <>
            {filtered.length === 0 ? (
              <div className="status">
                <p>{laterMs === null ? ui.noResults : ui.noResultsLater}</p>
                <div className="button-row status-actions">
                  {query.trim() && (
                    <button type="button" className="secondary" onClick={() => setScope('all')}>
                      {ui.search.searchAll}
                    </button>
                  )}
                  {settings.language === 'own' && (
                    <button type="button" className="secondary" onClick={() => updateSettings({ language: 'all' })}>
                      {ui.tryAllLanguages}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <ul className="list">
                {shown.map((p) => (
                  <StationCard
                    key={p.key}
                    programme={p}
                    data={data}
                    nowMs={timeMs}
                    timeZone={loc.timeZone}
                    onCopy={onCopy}
                    onOpen={setDetails}
                  />
                ))}
              </ul>
            )}
            {filtered.length > visible && (
              <button type="button" className="show-more" onClick={() => setVisible((v) => v + MORE_STEP)}>
                {ui.moreStations} ({filtered.length - visible})
              </button>
            )}
            {filtered.length <= visible && !settings.includeUnlikely && (hiddenUnlikely > 0 || revealUnlikely) && (
              <button type="button" className="link-button unlikely-toggle" onClick={() => setRevealUnlikely((v) => !v)}>
                {revealUnlikely ? ui.hideUnlikely : ui.showUnlikely(hiddenUnlikely)}
              </button>
            )}
          </>
        )}
      </main>

      <footer className="footer">
        <p>{ui.disclaimer}</p>
        {outdated && <p className="notice">{ui.info.outdated}</p>}
        <div className="footer-links">
          <button type="button" className="link-button" onClick={() => setSheet('info')}>{ui.info.button}</button>
          <button type="button" className="link-button" onClick={() => setSheet('advanced')}>{ui.advanced.title}</button>
          <button type="button" className="link-button" lang={otherLang.lang} onClick={() => setLang(otherLang.lang)}>
            {otherLang.long}
          </button>
        </div>
      </footer>

      {(locationUsed || sheet === 'location') && (
        <Suspense fallback={null}>
          <LocationDialog
            open={sheet === 'location'}
            current={loc}
            onClose={() => setSheet(null)}
            onSave={(l: ReceiverLocation, followDevice: boolean) => {
              updateSettings({ location: l, followDevice });
              setSheet(null);
            }}
          />
        </Suspense>
      )}
      <LaterSheet
        open={sheet === 'later'}
        timeZone={loc.timeZone}
        onClose={() => setSheet(null)}
        onPick={(ms) => {
          setLaterMs(ms);
          setScope('now'); // a chosen time asks what is on the air then
          setSheet(null);
        }}
      />
      <InfoSheet open={sheet === 'info'} onClose={() => setSheet(null)} data={data} meta={meta} solar={result?.solar ?? null} outdated={outdated} />
      <AdvancedSheet open={sheet === 'advanced'} onClose={() => setSheet(null)} settings={settings} onChange={updateSettings} />
      {data && (
        <DetailsSheet
          programme={details}
          data={data}
          rank={result}
          location={loc}
          noise={settings.noise}
          onClose={() => setDetails(null)}
          onCopy={onCopy}
          requestForecast={requestForecast}
        />
      )}
      {data && (
        <ScheduleSheet
          match={schedule}
          data={data}
          nowMs={nowMin}
          timeZone={loc.timeZone}
          place={locationLabel(loc)}
          rx={rx}
          noise={settings.noise}
          includeOther={settings.includeOther}
          onCopy={onCopy}
          onOpenBroadcast={openBroadcast}
          onClose={() => setSchedule(null)}
        />
      )}
      {data && (
        <DetailsSheet
          programme={broadcast?.programme ?? null}
          data={data}
          rank={broadcast?.rank ?? null}
          location={loc}
          noise={settings.noise}
          onClose={() => setBroadcast(null)}
          onCopy={onCopy}
          requestForecast={requestForecast}
          selectEntryId={broadcast?.entryId}
          when={broadcast?.when}
        />
      )}
      <Toast message={toast} />
    </div>
  );
}

# Onda Corta

*Emisoras disponibles ahora.* A shortwave listening guide for portable radios. It lists the
broadcasts on air right now for the listener's location, ranked by **predicted reception**,
not by distance. The interface is in Argentine Spanish, with an English version one tap away.
The code and developer documentation are in English.

- **Languages:** Spanish for everyone by default, whatever the browser's language. The switch in
  the top bar ("English"; "EN" on narrow phones) and in the footer ("Switch to English version")
  reloads the page in English, and "Español" / "Cambiar a español" switches back; the choice is
  remembered on the device. A link can open the English version directly:
  https://dmelonf.github.io/ondacorta/?lang=en (the address of an English page always carries
  `?lang=en`, so it can be shared as it is). In English the "En castellano" filter becomes "In English". Station,
  language, country and place names follow the language ("Munich, Germany"), except the islands
  Argentina claims in the South Atlantic, which keep their Argentine names and flag in both
  ("Puerto Argentino, Islas Malvinas"; see docs/DATA.md).
- **Location:** by default the device's own position (browser geolocation), refreshed on each
  visit and named after the nearest place in the app's place list ("Heidelberg, Alemania";
  "Cerca de …" beyond 15 km). The app never makes the browser ask on its own: until the user taps
  "Usar mi ubicación" (and allows it), the location is the main city of the device's time zone,
  marked approximate ("Berlín, Alemania (aprox.)"). Mar del Plata, Argentina, is used when the
  time zone gives no city (UTC). Any place can be chosen by city search, map or coordinates, and
  "Volver a mi ubicación" follows the device again.
- **All stations:** two chips under the search bar choose between the stations available now
  (the default) and "Todas las emisoras": the whole schedule, whatever the time and the predicted
  reception, in alphabetical order or narrowed by the search. Results are grouped by station,
  with the next broadcasts (frequency, language, days, local times, estimated reception and its
  probability) and the full schedule; unconfirmed, inactive and out-of-service broadcasts are
  labelled. Each broadcast opens the same details as the listing, with the 24-hour forecast
  and the coverage map from its time.
- **Coverage map:** from a station's details, the predicted reception of that transmission over
  the world or a region, hour by hour. It opens on the smallest region that shows you and the
  transmitter, else on the world; region, electrical noise and, when the transmitter's power is
  not known, the power can be changed on the map.
- **Schedules:** EiBi, the current season, updated daily. Transmitter power, azimuth and
  antenna from the HFCC public schedule, for the transmissions it also lists. For WRMI's site
  (Okeechobee, Florida), WRMI's own published schedule corrects and completes EiBi.
- **Propagation:** VOACAP method 30 (a TypeScript port of DVOACAP), run in a Web Worker, with
  solar activity from NOAA SWPC and, for antennas the HFCC documents, their radiation patterns
  after ITU-R BS.705-2.
- **Hosting:** a static site for GitHub Pages. No backend, accounts, cookies, analytics or
  third-party requests at run time.

> **Live at <https://dmelonf.github.io/ondacorta/>.** Search-engine indexing is disabled
> (see [Publishing](#publishing)).

## Quick start

Requirements: Node.js ≥ 22.12 (Vite 8).

```sh
npm install
npm run dev          # http://localhost:5173/ondacorta/
npm test             # unit and end-to-end tests (Vitest)
npm run build        # type-check and build into dist/
npm run preview      # serve dist/ at http://localhost:4173/ondacorta/
```

The repository already contains processed data, so the app works right after `npm install`.

## Scripts

| Command | What it does |
|---|---|
| `npm run data:schedules` | Download the current EiBi season, validate it, apply WRMI's schedule to WRMI's site, add HFCC transmitter parameters, write `public/data/schedule.json` (and `public/data/wrmi.json`). `--no-hfcc` and `--no-wrmi` leave those sources out |
| `npm run data:spaceweather` | Download NOAA SWPC indices into `public/data/space-weather.json` |
| `npm run data:all` | Both of the above |
| `npm run data:geo` | Rebuild the place-search shards and world map from GeoNames and Natural Earth (rarely needed) |
| `npm run data:iono` | Rebuild the ionospheric coefficient files from DVOACAP (never needed in normal use) |
| `npx tsx scripts/rank-cli.ts [--lat … --lon … --time ISO --top N --es --uncertain]` | Print the ranking for a place and time (same code path as the app) |
| `npx tsx scripts/diagnose-cli.ts [--lat … --lon … --time ISO --match "Name,Name" --khz 3955,5900]` | Step-by-step breakdown of the estimate for chosen stations or frequencies, including hidden listings: schedule status, site, antenna, power range, VOACAP result, MUFday, final SNR distribution |
| `npx tsx scripts/compare-pieces.ts [--schedule … --date … --hours 0,3,… --rx "Name:lat,lon;…" --threshold 6 --json out.json]` | Switch the pieces of the transmitter model on one by one (antenna patterns, azimuth average, screen uncertainty, narrow-screen front-to-back correction, borrowed powers, operator power levels) and report what each changes in the ranking |
| `npx tsx scripts/wrmi-antennas.ts [--rx "Name:lat,lon;…"]` | WRMI's published antennas against the patterns the model uses for its transmissions, with the double rhomboids computed from WRMI's geometry and their sensitivity to it |
| `npx tsx scripts/voacap-probe.ts txLat txLon rxLat rxLon month ssn MHz` | Raw VOACAP output for one circuit over 24 h |

Raw downloads go to `data-raw/`, which is git-ignored.

## Project layout

```
src/
  config/app.ts        app name, default location, list sizes, data paths
  data/                schedule model, EiBi, HFCC and WRMI parsers, HFCC matching, WRMI merge, classification, seasons, compact file format
  schedule/            day rules, occurrences, midnight crossing (UTC)
  propagation/         reception model, antenna/power assumptions
    voacap/            VOACAP method 30 engine (port of DVOACAP, MIT)
  spaceweather/        solar index (R12 from F10.7) and Kp
  ranking/             selection, grouping by programme, ranking by SNR; search of all stations
  worker/              Web Worker and the testable EngineHost
  geo/                 geodesy, offline place search and nearest place, time zones
  i18n/                interface strings (es.ts, en.ts; index.ts chooses the language), names, number/time formatting
  state/               settings in localStorage
  ui/                  React components (cards, sheets, map)
scripts/               data update and build scripts (Node)
tests/                 Vitest suites and fixtures
docs/                  MODEL.md, DATA.md, PROPAGATION_ENGINE.md, reports/
public/                static data served with the site
```

## Documentation

- [docs/MODEL.md](docs/MODEL.md): how reception is estimated, with thresholds, assumptions,
  validation and limitations.
- [docs/DATA.md](docs/DATA.md): data sources, processing, update and failure handling.
- [docs/PROPAGATION_ENGINE.md](docs/PROPAGATION_ENGINE.md): the VOACAP port and its validation.
- [docs/reports/](docs/reports/): one-off studies behind data decisions, such as why HFCC
  records without an EiBi entry are not imported.
- [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md): licenses, attribution, and sources that
  were investigated and excluded.

## Customising

- **Name:**
  - `APP.name` in `src/config/app.ts`;
  - `<title>` in `index.html`;
  - `name`/`short_name` in `public/manifest.webmanifest`.

  The logo is the `Logo` component in `src/ui/primitives.tsx` and `public/favicon.svg`.
- **Look:** `src/styles.css` follows Material Design 3 (colour roles as `--md-*` variables).
  The first, darker design is archived in `docs/design/v1-dark/` with instructions to restore it.
- **URL path:** `base` in `vite.config.ts`. It defaults to `/ondacorta/` and can be
  overridden with the `BASE_PATH` environment variable at build time. The workflow sets it
  from the repository name, so renaming the repository needs no code change.
- **Default location:** `DEFAULT_LOCATION` in `src/config/app.ts`.
- **Languages:** all interface text is in `src/i18n/es.ts` and `src/i18n/en.ts` (same keys,
  checked by the type `Strings`), except the credits, written whole per language in
  `src/ui/Credits.tsx`. Components read the active strings as `ui` from `src/i18n/index.ts`,
  which picks the language once per page load: the one the address names (`?lang=en`, then
  remembered), else the one in localStorage (`onda-corta:lang`), else Spanish. English pages
  keep `?lang=en` in the address; the switch stores the choice and loads the other address. The strings also carry the language's formatting
  rules (locale for `Intl`, list conjunction, compass letters, thousands separator in kHz, lower
  case for language and weekday names, the EiBi code of the "own language" filter). Names of
  languages, countries, stations and target areas are in `src/i18n/names.ts` (Spanish) and
  `names-en.ts` (English); place names come in both languages from `public/geo`. The few texts
  stored with data (why a station is out of service or unconfirmed) are `Localized`, one string
  per language. A saved location keeps what its label names (`LocationName`), not the text, so
  it is shown in the language of each visit; locations saved before carried only a Spanish label
  and are named again once (`src/geo/legacy-location-name.ts`). To add a language, add a sibling
  file of type `Strings`, the name tables and credits, and register it in `index.ts`.
- **Thresholds and assumptions:**
  - `QUALITY_THRESHOLDS_DB` and `NOISE_ENVIRONMENTS` in `src/propagation/reception.ts`;
  - antenna and power constants in `src/propagation/antenna.ts`.

  Document any change in `docs/MODEL.md`.

## Privacy

- **No tracking.** No accounts, cookies, analytics or external scripts. Text uses the
  device's own fonts, and the flag font for Windows is self-hosted.
- **Location stays local.** The location and filters are stored only in the browser's
  `localStorage`. Place search runs on static files from the site itself, so typed text and
  coordinates are not sent anywhere; the site only sees which file is fetched (the one for the
  first two letters typed).
- **Geolocation** is requested only when the user taps "Usar mi ubicación" or "Volver a mi
  ubicación". After that, while the location follows the device (the default), the position is
  read again on each visit if the browser still allows it without asking (checked with the
  Permissions API, which never asks). The position stays in the browser. To name it, the app
  fetches from the site the place list of the 5° square that holds it (about 550 km across), so
  the site sees which square that is; the IP address of any web request usually says as much or
  more.
- **Time zone:** until then, the approximate location comes from the time zone the browser
  reports, looked up in `public/geo/zones.json`, the same file for every visitor.
- The page sets `referrer: no-referrer`.

## Publishing

The site is served by GitHub Pages from its own repository, `dmelonf/ondacorta`, at
<https://dmelonf.github.io/ondacorta/>. One workflow, `.github/workflows/data-and-pages.yml`,
does everything. Its two outward-facing jobs are switched on by repository variables
(Settings → Secrets and variables → Actions → Variables), and both are on:

- `PAGES_ENABLED = true`: type-check, test, build and deploy on every push to `main`.
  Settings → Pages → Source is set to **GitHub Actions**.
- `DATA_UPDATES_ENABLED = true`: refresh EiBi, HFCC, WRMI and NOAA data daily at 05:23 UTC, commit only
  the changed files in `public/data/`, then build and deploy in the same run.

Without the variables the workflow only type-checks, tests and builds.

To publish a copy elsewhere, push to a new, dedicated repository (not a personal-site
repository), set the Pages source and the two variables there. The site is then at
`https://<user>.github.io/<repository>/`. The base path follows the repository name, so no
code change is needed.

**Search engines.** A project site cannot set the domain's `robots.txt`, because that belongs
to the user site. Every page therefore carries
`<meta name="robots" content="noindex, nofollow, noarchive, nosnippet, noimageindex">`. Don't
link the app from other sites, and don't submit it to search engines or directories.

**Scheduled workflows.** In public repositories GitHub disables scheduled workflows after 60
days without repository activity. The daily data commits normally count as activity. If the
schedule stops, re-enable it in the Actions tab.

## Tests

`npm test` runs these suites:

| Suite | Covers |
|---|---|
| `tests/schedule.test.ts` | Day rules, midnight crossing, validity dates, seasons |
| `tests/eibi.test.ts` | EiBi parsing, site resolution and precision, corrected site coordinates, season-only entries, classification, file round trip |
| `tests/ranking.test.ts` | Selection, run extension, grouping, ranking; irregular, unconfirmed and unknown-site listings; contradictions inside the schedule; language changes on one frequency and the "En castellano" filter |
| `tests/reception.test.ts` | SNR distribution (VOACAP's deciles widened by the power and antenna uncertainties), estimate from the 1 kW reference, documented patterns inside VOACAP (equivalent to a gain added afterwards when it does not depend on the angle) |
| `tests/engine.test.ts` | End to end with the real coefficients (poles, antimeridian, sea, antipodes, no space-weather data, documented and generic antennas on one site and frequency) |
| `tests/propagation/voacap.test.ts` | Engine against VOACAP/DVOACAP reference output |
| `tests/propagation/voacapl.test.ts` | Engine against the original VOACAP 16.1207 (voacapl) on 16 circuits |
| `tests/spaceweather.test.ts` | R12 conversion, fallbacks, Kp, update parsing |
| `tests/update.test.ts` | Schedule database update: season choice, validation, keeping the last good data, EiBi-only data or the last validated HFCC parameters when HFCC fails |
| `tests/hfcc.test.ts` | HFCC file parsing (ITU format, days, dates, slew), ITU antenna classes, site pairing and entry matching (time overlap; only entries EiBi lists) |
| `tests/zip.test.ts` | ZIP reader for the HFCC download |
| `tests/wrmi.test.ts` | WRMI's spreadsheet (cells, borders, merged boxes), grid and tables, extraction rules, merge into EiBi (confirm, correct, add, trim; tables older than EiBi's logs do not override them), update with fallback and season check, operator power (WRMI's nominal 100 kW), beam given by email, double-rhomboid pattern, on-air status of operator-listed entries |
| `tests/format.test.ts` | Spanish formatting, local times, time zones, "Hasta las …" and "Cambia a … a las …" labels, language lists |
| `tests/english.test.ts` | The English interface (loaded with the language stored): formatting, labels, names of languages, countries, stations and targets, the Argentine names kept in English, location labels, the time-zone place and the place search in English, no Spanish in the English strings |
| `tests/flat-map.test.ts` | Land outlines on the flat map: rings across the antimeridian cut in two with their area kept, a ring round a pole closed at the map's edge, no edge across the map in `world.json` |
| `tests/geo.test.ts` | Distances, bearings, great circles, dateline; place search (word matching, small Argentine towns) |
| `tests/antenna.test.ts` | Antenna assumptions, documented antenna patterns and types (directional, bidirectional, non-directional), power sources (schedule, site name, borrowed, class range), switching off each piece |
| `tests/antenna-pattern.test.ts` | Antenna patterns against ITU-R BS.80-3 tables and BS.705-2 figures, slew, floor, integration step; documented gain uncertainty; the narrow-screen front-to-back correction (size, continuity, normalisation) |
| `tests/site-power.test.ts` | Nominal transmitter powers read from EiBi site names, and the broadcasters they are tied to |
| `tests/settings.test.ts` | Stored preferences and validation; following the device by default, and settings saved before it |
| `tests/language-address.test.ts` | The language in the address: a `?lang=en` link opens and remembers English, English pages carry it, `?lang=es` overrides, unknown values are dropped, the switch loads the other address, also without storage |
| `tests/nearest-place.test.ts` | Nearest-place tiles (edges, date line, poles), the nearest place against a full scan, labels, when a new position replaces the location, naming locations saved with only a Spanish label |
| `tests/zone-location.test.ts` | The approximate location from the time zone: the place each zone is named after, older zone names (America/Buenos_Aires), no crossing of countries (Oslo, Bangkok), zones without a place |

## License

The code is MIT-licensed ([LICENSE](LICENSE)). Data, fonts and other third-party material keep
their own licenses ([THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)).

# Data

All data the app uses are static files under `public/`, served by GitHub Pages. Nothing is
fetched from third parties at run time, and the user's location never leaves the browser.

| File | Built by | Updated |
|---|---|---|
| `public/data/schedule.json` | `npm run data:schedules` | Daily, by the workflow (if enabled) |
| `public/data/space-weather.json` | `npm run data:spaceweather` | Daily, by the workflow (if enabled) |
| `public/data/meta.json` | both of the above | With each update attempt |
| `public/iono/month01.bin` … `month12.bin`, `manifest.json` | `npm run data:iono` | Never (static coefficients) |
| `public/geo/index.json`, `cities-*.json`, `world.json`; `src/data/codes/country-centers.json` | `npm run data:geo` | Manually, rarely |

Licenses and attribution: see [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).

## Schedules (EiBi)

`scripts/update-schedules.ts` → `scripts/lib/schedule-update.ts` → `src/data/build.ts`.

1. **Season.** Broadcasting seasons follow HFCC/EiBi:
   - A runs from the last Sunday of March, B from the last Sunday of October, both at 01:00 UTC.
   - The current season is used. Within 7 days of a change, the next season's file is tried
     first, with a fallback to the current one.
2. **Download.**
   - Files: `sked-<season>.csv` and `README.TXT` from `http://www.eibispace.de/dx/`.
   - Plain HTTP, because the site's TLS certificate has expired. The content is validated
     structurally instead.
   - Encoding: ISO-8859-1.
3. **Validate.**
   - At least 1,000 rows, 200 transmitter sites and 100 languages.
   - Otherwise nothing is written, the previous files stay, and `meta.json` records
     `status: "failed"`, `lastError` and `lastAttempt` while keeping the last successful
     `updatedAt`.
4. **Build.**
   - Keep 1,700–30,000 kHz. Drop inactive entries (persistence code 8) and exact duplicates.
   - **Persistence codes 4 and 5.** EiBi keeps both daylight-saving variants of some schedules
     in the same file: 4 = active only in the winter (B) season, 5 = only in the summer (A)
     season. Only the variant for the file's season is kept (`activeInSeason` in
     `src/data/build.ts`); B26 has 345 summer-only rows. Utility entries may add 90 to the code.
   - Times are UTC minutes. An end ≤ start means the transmission crosses midnight; `2400` is
     the end of the day.
   - **Days** (EiBi field 3) are kept raw and parsed at run time (`src/schedule/days.ts`):
     - weekday lists and ranges (`Mo-Fr`, `Sa,Su`) and ISO-number forms (`1245`);
     - "n-th weekday of the month" and "last …";
     - specific dates;
     - `irr`/`tent`/`test` (marked irregular: hidden by default, shown on request with a label);
     - `alt` and unrecognised forms: never shown, so nothing is guessed.
   - Day restrictions apply to the UTC day on which a transmission **starts**.
   - **Validity dates** (EiBi `DDMM` start/stop) are placed inside the season. A start date
     outside the season is treated as already passed, a stop date as still to come.
   - **Last heard** markers (`[MMYY]`) are kept and shown in the details. Entries last confirmed
     more than 24 months ago are "unconfirmed" and hidden by default (see MODEL.md).
   - **Contradictions** are recognised at run time, not removed from the data
     (`src/ranking/certainty.ts`, see MODEL.md): two stations on the same transmitter and
     frequency overlapping for at least an hour ("conflict", shown with a label), and stations
     listed around the clock on more than three frequencies at once from one site (their
     unconfirmed entries count as "unconfirmed").
   - **Sites:** EiBi's `/CCC-code` remark is resolved against the README site table (section IV).
     Order:
     1. code `xx` ("unknown site"): `precision: "unknown"`, never an approximation;
     2. exact code;
     3. the country's default site;
     4. the country's only site;
     5. the mean of the country's sites: `precision: "country"`, with `radiusKm`, the largest
        distance from that mean to any of the sites;
     6. a country without listed sites: `precision: "unknown"` (its centre is kept only for
        display).

     Only exact sites, and approximate ones with `radiusKm` ≤ 500 km, are used for propagation.
   - **Corrected site coordinates** (`src/data/site-corrections.ts`). A site's coordinates are
     replaced only when independent sources show EiBi's to be wrong, and only while EiBi still
     gives those exact coordinates (within 0.01°). If EiBi fixes or moves the site, the
     correction stops applying and the update log warns that it can be removed. Each correction
     applied is listed in `meta.json` (`schedule.siteCorrections`: site, old and new coordinates,
     reason, evidence, date checked). In B26 there is one:
     - **Baoji-Sifangshan (`CHN`, code `as`, station "724"): 37.45° N 107.6833° E → 34.45° N
       107.6833° E.** EiBi gives 37°27′ N 107°41′ E, a point in Dingbian County (Yulin, northern
       Shaanxi), about 340 km north of Baoji. Evidence, checked on 20 December 2026:
       - Chinese Wikipedia, "国家广播电视总局无线电台管理局" (revision 90249567), puts station 724 at
         画鲁路, Qishan County, Baoji (and station 722, EiBi's Baoji-Xinjie, at 新街镇, Chencang
         District, Baoji);
       - OpenStreetMap has 四方山村 (Sifangshan village) in Gujun, Qishan County, at 34.484° N
         107.692° E (node 14045804797);
       - with the latitude read as 34°27′ N, EiBi's own longitude puts the site in Gujun too,
         4 km from that village (OpenStreetMap reverse geocoding); one mistyped digit explains
         the error;
       - the 34 transmissions EiBi lists there are all filed in HFCC B26 at its only site near
         Baoji, BJI (34°30′ N 107°10′ E, 48 km away).

       The site keeps HFCC's parameters (it now pairs with HFCC "Baoji" by place name). On the
       B26 schedule with HFCC parameters (16 cases: Heidelberg and Mar del Plata, every 3 hours,
       20 December 2026), 3 of 1,776 listed programmes moved by more than 1 dB and 2 dropped a
       level, both in Mar del Plata.
   - **Categories** (`src/data/classify.ts`): broadcast, digital (DRM), utility, time signal,
     numbers, jammer, pirate.
     - Rules combine EiBi's own markers (language codes `-CW`, `-TY`, `-TS`, `-HF`, `-EC`)
       with conservative name patterns.
     - `USB`/`LSB` (in the days field, or at the end of the name, as in "Warsan Radio USB")
       set the reception mode only, and the marker is removed from the displayed name. A few
       broadcasters transmit in single sideband; the sideband utilities are recognised by name.
       The details sheet tells the listener to switch the radio to SSB and pick USB or LSB.
     - Data transmissions (weather fax, teletype, NAVTEX, FSK…) are labelled data ("Datos"), not
       USB: they are tuned in USB but carry tones for a decoder, not voice.
     - Unknown cases default to **broadcast**, so a real broadcaster is never hidden by a
       missing rule.
     - Only broadcast is shown by default.
5. **Add transmitter parameters from HFCC** (next section).
6. **Write** `schedule.json` in a compact tuple format (`src/data/schedule-file.ts`): about
   760 KB, 125 KB gzipped. Each file records its sources, season and retrieval time.

`npm run data:schedules -- --from data-raw/eibi` builds from local copies (and uses
`b26allx2.zip` from the same folder if present). `--season B26` forces a season. `--no-hfcc`
leaves out the HFCC parameters.

## Transmitter parameters (HFCC)

EiBi gives no power, azimuth or antenna. The HFCC's public operational schedule does, for the
transmissions its members co-ordinate. The updater adds those parameters to the EiBi entries
that describe the same transmissions (`src/data/sources/hfcc.ts`, `src/data/hfcc-match.ts`).
Terms and what is and is not taken: [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md), "HFCC".

1. **Download** `http://www.hfcc.org/data/<season>/<season>allx2.zip` over plain HTTP (the site
   does not answer HTTPS), and read three of its files with a small ZIP reader
   (`scripts/lib/zip.ts`, which checks each file's CRC):
   - the schedule (`B26all00.TXT`), in the ITU file format for HF broadcasting requirements
     (fixed columns; days numbered 1 = Sunday; dates DDMMYY);
   - `site.txt` (site code, name, administration, coordinates in degrees and minutes);
   - `antenna.txt` (ITU antenna code and designation, e.g. 216 = AHR(S)4/4/0.5).
2. **Validate:** at least 500 records, 100 sites and 100 antennas. If the download or the
   validation fails, `meta.json` records why (`schedule.hfcc`), and the parameters of the last
   validated dataset are kept for the entries that still describe the same transmissions
   (`retainHfccParameters` in `scripts/lib/schedule-update.ts`):
   - same season, and the previous dataset must carry HFCC parameters;
   - same station name, site (country, code, name, coordinates to 0.01°), frequency, times,
     days, validity dates and category. Any change, such as a new frequency or a new time,
     drops the parameters for that entry: they described a different transmission;
   - if the previous dataset gave one such transmission two different sets of parameters, none
     are kept.

   The previous HFCC source entry (with its retrieval date) is kept in `sources`, and
   `meta.json` records how many entries were kept and from which file (`retained`,
   `retainedFrom`). A temporary HFCC outage thus loses only the transmissions that changed.
3. **Pair the sites.** The two sources locate sites independently, and HFCC often uses a city's
   coordinates (HFCC "Kunming" lies 46 km from EiBi's "Kunming-Anning"; "Kashi" 26 km from
   EiBi's site). An HFCC site corresponds to an EiBi site when:
   - it lies within 30 km;
   - or it is in the same country, within 150 km, and shares a place-name word;
   - or it is in the same country and shares frequency and time with at least 5 entries and at
     least 80 % of the EiBi site's entries (B26: none since EiBi's Baoji-Sifangshan was
     corrected; before, it paired with HFCC "Baoji" this way, 34 of 34 entries, 331 km apart);
   - for an EiBi site known only by country (radius ≤ 500 km): it is in that country, inside
     the radius.

   Other coincidences are different transmitters on the same channel. In B26 these include
   Dutch hobby sites 90–190 km apart, and broadcasters on different continents. 96 of 1,015
   candidate pairs are accepted: 80 within 30 km, 10 by place name, 3 by shared transmissions and
   3 for sites known by country.

   **Audit of the accepted pairs (B26).** No EiBi site is paired with more than one HFCC site.
   The 13 pairs farther apart than 30 km were checked one by one:
   - **Baoji-Sifangshan ↔ Baoji, 331 km** (shared transmissions, 34 of 34). The match was right
     and EiBi's location wrong: 37.45° N instead of 34.45° N. The coordinates are now corrected
     (see "Corrected site coordinates" above), and the pair is 48 km apart, by place name.
   - **Hezuo ↔ Lanzhou, 145 km** (6 of 6). The Gannan Tibetan service (3990 and 5970 kHz,
     10 and 50 kW, quadrant antenna); HFCC names the site after the provincial capital.
   - Jinhua 116 km, Urumqi 79 and 48 km, Hohhot/Huhhot (a spelling variant) 54 and 50 km, and
     sites in Tajikistan, Guiyang, Kunming, Beijing, Shijiazhuang, Lhasa and Bengaluru: the
     names agree, and HFCC uses the city's coordinates.
4. **Match the entries:** same frequency, overlapping time, a common day, overlapping validity
   dates, and paired sites. The time overlap must cover at least half of the shorter of the
   entry and the matching records (records with the same parameters summed, so that hourly
   HFCC records still match a long EiBi entry). An entry that only touches a record at its edge
   is a different transmission or a schedule change: in B26, 2–5 minute coincidences on
   7260 and 9960 kHz (Vanuatu), 9470 kHz (Xinjiang) and 9490 kHz (Bible Voice), 7 entries in
   all, which earlier received parameters. When several records with different parameters
   match, the one that overlaps the entry longest is used. If two overlap equally, the entry gets no parameters
   (28 entries in B26). The two records of a bidirectional curtain (azimuths 180° apart) count
   as one. The broadcaster codes are not compared: HFCC lists the organisation that files the
   requirement (USAGM for VOA, CNR for provincial Chinese services, the site operator for leased
   airtime), so they often differ from EiBi's station names without the match being wrong.
5. **Copy** to the entry: `powerKw`, `azimuthDeg` (only for antennas with a direction, and not
   0, which the format uses for "non-directional"), `antennaSlewDeg` (the slew, columns 65–67:
   azimuth of maximum radiation minus the antenna's physical orientation, when non-zero and the
   azimuth is kept; 286 entries in B26), `antennaCode`, `antennaDesignKhz` (when the antenna is
   designed for another frequency), `technicalSource: "hfcc"`, and `hfcc` in `sources`. The designations of the antenna codes used go into the file's `antennas` table.

B26 (HFCC file of 18 Dec 2026, EiBi of 20 Dec): 2,909 of 7,723 entries get parameters, 2,806 of
them AM broadcasts (54 % of 5,224). Most unmatched broadcasts are not in the HFCC
schedule at all:
- 1,620 Sound of Hope entries (Taiwan);
- North Korea, Cuba, Vietnam and Brazil;
- RTI, whose Taiwan sites HFCC lists under different names and coordinates;
- most hobby stations.

Without Sound of Hope, about 80 % of the broadcasts are matched. The match is checked against
the nominal powers in EiBi's site names: all 151 entries that have both agree.

**HFCC records without an EiBi entry are deliberately not imported.** In B26, 776 of 3,148 HFCC
records (659 transmissions) have no EiBi entry. A study of them found mostly alternative
frequencies, reserves, spares and registrations that outlived the service, and no confirmed
broadcast that EiBi lacks. The method, the counts, the cross-checks with their limitations, and
the reasons for not merging the two schedules are in
[reports/hfcc-only-transmissions-b26.md](reports/hfcc-only-transmissions-b26.md).

## Space weather (NOAA SWPC)

`scripts/update-space-weather.ts` → `scripts/lib/space-weather-update.ts`.

- **Sources** (https://services.swpc.noaa.gov/):
  - observed monthly indices;
  - predicted smoothed indices;
  - daily F10.7 with its 90-day mean;
  - 3-hourly planetary Kp with NOAA's forecast (`noaa-planetary-k-index-forecast.json`): the
    last two days measured, NOAA's estimate for the rest of the current day and the forecast for
    the next three days, each labelled. If that product fails, the measured-only Kp product is
    used.
- **Validation:** missing, negative or non-numeric values become `null`; nothing is filled in.
  If the solar-cycle files look wrong, the previous snapshot is kept and the failure is
  recorded.
- **Use:** see "Solar activity" in [MODEL.md](MODEL.md).

## Place search (GeoNames)

`scripts/build-geodata.ts` downloads `cities1000.zip`, `admin1CodesASCII.txt`,
`alternateNamesV2.zip` and the full dump of each country in `EXTRA_COUNTRIES` (currently
`AR.zip`) into `data-raw/geonames/` (git-ignored). The Spanish rows of the alternate names
(about 730,000 of 17 million) are kept there as `alternateNames-es.txt`; delete it to read a
newer `alternateNamesV2.zip`. It writes:

- `public/geo/cities-<k>.json`:
  - places: all of `cities1000` (more than 1000 inhabitants), plus every populated place of
    Argentina, including small towns without a recorded population (Purmamarca, Uspallata,
    Villa Pehuenia…). Abandoned, historical and destroyed places and sections of places are
    left out. About 186,000 places;
  - one shard per two-letter prefix of the search key (accents removed, lower case);
  - records: name in Spanish, administrative division, country, coordinates, population, and
    the GeoNames name when the Spanish name differs (format version 2);
  - a sorted key list for prefix search. Each name is indexed from its start and from the start
    of every later word that is not a linking word, so "Bariloche" finds San Carlos de
    Bariloche and "Carlos Paz" finds Villa Carlos Paz. The alternate Latin names of large
    places (≥ 300,000 inhabitants) are indexed too.

  Results: exact names (Spanish or GeoNames: "Londres" and "London" both put London first),
  then by population. The largest shard ("sa") is about 270 KB
  gzipped, and only the shard for what the user types is loaded.
- `public/geo/index.json`: the list of shards and the names of first-level divisions.
- `public/geo/world.json`: Natural Earth 1:50m land as a single SVG path (0.1° precision, about
  130 KB gzipped), loaded only when a map is shown.
- `src/data/codes/country-centers.json`: the most populous place per country, used as an
  approximate location when a schedule gives no site.

Names are shown in Spanish, for now the only interface language. GeoNames names most places in
English or the local language ("Munich", "Bavaria", "Cordoba"); `scripts/lib/spanish-place-names.ts`
chooses a Spanish name from GeoNames' own Spanish alternate names ("Múnich", "Baviera",
"Córdoba"). Those rows are reliable for large places and noisy for small ones (copies without
diacritics, Basque or Irish names labelled Spanish, word-for-word translations such as "Sable
sobre Sarthe"), so:

- places under 15,000 inhabitants (GeoNames' `cities15000` tier) keep their GeoNames name;
- in Spanish-speaking countries the GeoNames name is already Spanish, and only a row GeoNames
  marks as preferred replaces it ("Mexico City" → "Ciudad de México");
- a row is used only in Spanish spelling, without English generic words, not historic, and not
  colloquial unless preferred;
- a row that only adds or drops words ("Ciudad de Salta", "Bariloche") is not a translation;
- divisions lose the word for the kind of unit ("Provincia de Córdoba", "Santa Cruz
  Department" → "Córdoba", "Santa Cruz");
- `PLACE_NAME_ES` and `ADMIN1_NAME_ES` correct the errors found when every resulting
  translation was read once (download of 2026-12-20): old or colonial names (Allahabad,
  Krasnovodsk), other places (Bahawalpur for Bahawalnagar), other languages (Auschwitz, Sachsen,
  Girne) and garbled rows. They also give La Habana, which GeoNames does not mark as preferred.

About 890 places and 1,500 of the 3,800 divisions get a Spanish name. Country names come from the browser
(`Intl.DisplayNames`, Latin American Spanish) with the Argentine forms in `ISO_NAME_ES`
("Rumania"). A location saved earlier keeps the label it was saved with.

Time zones come from `@photostructure/tz-lookup`, bundled with the location dialog. Oceanic
`Etc/GMT±N` results are treated as "no civil time zone". The user then picks a zone or uses UTC.

## Ionospheric coefficients

`scripts/build-iono-data.ts` packs DVOACAP's `CoeffMM.dat` and `FOF2CCIRMM.dat` for each month
into `public/iono/monthMM.bin` (46,400 bytes each, about 39 KB gzipped). The worker loads only
the month it needs. Layout and checksums: `src/propagation/voacap/ionodata.ts`,
`public/iono/manifest.json`, [PROPAGATION_ENGINE.md](PROPAGATION_ENGINE.md).

## Adding another schedule source

EiBi is the only source of entries; HFCC only adds parameters to them. For HFCC this is a
decision, not a gap: see
[reports/hfcc-only-transmissions-b26.md](reports/hfcc-only-transmissions-b26.md). No merging of
entries is implemented yet. The data model is prepared for it: every entry has a `sources` list, optional
`powerKw`, `azimuthDeg`, `antennaCode`, `antennaDesignKhz` and `technicalSource`, and a
`conflicts` list. To add a source:

1. Write an adapter that produces `ScheduleEntry` objects.
2. Merge them in `src/data/build.ts`. Same frequency, overlapping time and same station → one
   entry with both sources listed, and any disagreement recorded in `conflicts`.
3. Where a source gives power or azimuth, the model uses it instead of the assumptions (for
   power, an entry's own value comes before the nominal powers EiBi writes into some site names;
   see MODEL.md, "Transmitter"). Add the
source to `THIRD_PARTY_NOTICES.md` and the in-app credits. **Check a source's terms before
adding it**, record what is taken and any remaining uncertainty in `THIRD_PARTY_NOTICES.md`, and
take only the facts the model needs. AOKI and other shortwave websites are not used.

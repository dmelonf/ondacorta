# Data

All data the app uses are static files under `public/`, served by GitHub Pages. Nothing is
fetched from third parties at run time, and the user's location never leaves the browser.

| File | Built by | Updated |
|---|---|---|
| `public/data/schedule.json` | `npm run data:schedules` | Daily, by the workflow (if enabled) |
| `public/data/wrmi.json` (facts read from WRMI's schedule; not loaded by the app) | `npm run data:schedules` | Daily, when WRMI's spreadsheet can be read |
| `public/data/space-weather.json` | `npm run data:spaceweather` | Daily, by the workflow (if enabled) |
| `public/data/meta.json` | `npm run data:schedules`, `npm run data:spaceweather` | With each update attempt |
| `public/iono/month01.bin` … `month12.bin`, `manifest.json` | `npm run data:iono` | Never (static coefficients) |
| `public/geo/index.json`, `cities-*.json`, `near/*.json`, `zones.json`, `world.json`; `src/data/codes/country-centers.json` | `npm run data:geo` | Manually, rarely |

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
   - Keep 1,700–30,000 kHz. Drop exact duplicates.
   - **Inactive entries** (persistence code 8, "inactive entry", or 98 for a utility station)
     are EiBi's own judgement that a listing is not on the air for now; EiBi leaves them out of
     its own frequency lists. They are kept apart, in `inactive` (`ScheduleData.inactive`),
     never scheduled, estimated or matched to the HFCC or WRMI, and appear only in the search
     of all stations, labelled "Inactiva según EiBi". This is not a documented suspension
     ("Documented suspensions" below). B26 has 122, from Voice of Indonesia's 3325 kHz to
     frequencies of IRIB, Voice of Korea, Voice of Mongolia and Radio Cairo. They are numbered
     after the active entries when the file is read, and the site counters of the build
     count only active entries.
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
     - `alt` (EiBi: "Alternative frequency, not usually in use"): never listed as on air. During
       its time slot, and within its validity dates, such an entry appears in the details of the
       programme with the same station and languages, under "Frecuencias alternativas", with
       the reception it would have if it were on air (`standbyTransmissions` in
       `src/ranking/rank.ts`). In B26 all 13 `alt` entries are Radio Romania International's.
       RRI's own winter schedule also lists alternative frequencies, for example 17700 and
       17800 kHz at 12–13 UTC.
       - **DRM broadcasts.** EiBi lists RRI's DRM transmissions under a separate station,
         "Radio Romania DIGITAL", while their analogue alternatives stay under "Radio Romania
         Int.". When the main station has no programme in that language on air, an AM
         alternative joins the DRM programme from the same site, in the same languages, to the
         same target, by a station of the same country. If there isn't exactly one such
         programme, it is not shown. RRI's English at 18–19 UTC is on 9570 kHz DRM, with 9770 kHz
         AM as its alternative (RRI's own schedule), and this is the case the rule covers.
       - **Limitation.** DRM programmes are listed only when "otras señales" are shown, so 9770
         appears only there, in the details of the 9570 DRM programme, with an "AM" tag. The
         default AM list never shows it: RRI has no English AM broadcast at that hour, and an
         alternative is never listed as a broadcast on its own.
       - At 04–05 and 06:30–07 UTC, RRI's other two analogue alternatives for DRM broadcasts
         (15210 and 17780 kHz) join RRI's English AM programme on air at those hours, because
         the main station has one.
       - If no programme matches, the entry is not shown.
     - Unrecognised forms: never shown, so nothing is guessed.
   - Day restrictions apply to the UTC day on which a transmission **starts**.
   - **Validity dates** (EiBi `DDMM` start/stop) are placed inside the season. A start date
     outside the season is treated as already passed, a stop date as still to come.
   - **Last heard** markers (`[MMYY]`) are kept and shown in the details. Entries last confirmed
     more than 24 months ago are "unconfirmed" and hidden by default (see MODEL.md).
   - **Contradictions** are recognised at run time, not removed from the data
     (`src/ranking/certainty.ts`, see MODEL.md): two stations on the same transmitter and
     frequency overlapping for at least an hour ("conflict", shown with a label), and stations
     listed around the clock on more than three frequencies at once from one site (their
     unconfirmed entries at that site, around the clock or not, count as "unconfirmed").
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
   - **Corrected schedule entries** (`src/data/schedule-corrections.ts`). An entry's days are
     replaced only when a regulator or the operator shows EiBi's to be wrong, and only while
     EiBi still gives the replaced value for that station, site and frequency. If EiBi changes
     the entry, the correction stops applying and the update log warns that it can be removed.
     Each correction applied is listed in `meta.json` (`schedule.scheduleCorrections`). In B26
     there is one:
     - **Radio Ambience (`FIN`, code `lp`), 6095 kHz: daily → Saturdays and Sundays.** Its
       licence in Traficom's register of radio licences (BC2019529, checked 22 December 2026)
       allows 30 W "weekends only".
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

A few lines of `site.txt` give the longitude with two degree digits ("06E15" instead of
"006E15"); until 22 December 2026 the parser skipped them, and with them the sites Ankum,
Waldheim and Winterswijk. Reading them adds 18 matches in B26: Radio Horizon 5900 kHz (5 kW),
Radio Casanova 6020 and 6060 kHz (1 kW) and 15 single-date DRM broadcasts from Waldheim on
6195 kHz (2 kW), all with a CH1/1 dipole.

**HFCC records without an EiBi entry are deliberately not imported.** In B26, 776 of 3,148 HFCC
records (659 transmissions) have no EiBi entry. A study of them found mostly alternative
frequencies, reserves, spares and registrations that outlived the service, and no confirmed
broadcast that EiBi lacks. The method, the counts, the cross-checks with their limitations, and
the reasons for not merging the two schedules are in
[reports/hfcc-only-transmissions-b26.md](reports/hfcc-only-transmissions-b26.md).

## WRMI's own schedule (Okeechobee, Florida)

WRMI (Radio Miami International) runs the former WYFR site at Okeechobee and sells airtime on
its transmitters, among others to Radiodifusión Argentina al Exterior (RAE), Radio Prague, Radio
Slovakia International and Radio Taiwan International. As the operator, it publishes the
schedule its transmitters actually follow. For that one site the updater uses it to correct and
complete EiBi (`src/data/sources/wrmi.ts`, `src/data/wrmi-extract.ts`, `src/data/wrmi-merge.ts`).
Terms and what is taken: [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md), "WRMI".

1. **Download.** <https://wrmi.net/schedule/> links "WRMI's official transmission schedule
   (full spreadsheet)", a Google Sheets document. The updater reads the link from that page
   each time and downloads the document through Google's `.xlsx` export. Of the file it reads
   only the first worksheet, the shared strings and the cell borders (`src/data/sources/xlsx.ts`,
   with the ZIP reader of `scripts/lib/zip.ts`). WRMI's web page shows the schedule only as an
   hourly grid, and its own reading of the spreadsheet is unreliable (it shows programmes
   written once across all days as Monday's only), so the spreadsheet is read directly.
2. **Read the worksheet** (`sources/wrmi.ts`):
   - **The grid** ("WRMI B26 Schedule effective November 1, 2026"): one column per transmitter
     with its frequency and beam ("44° ENA"; "SAM/AFR" without an azimuth), and per UTC hour the
     letter of the programme system on the air (none: off the air) and a short label. A second
     letter within the hour means a second system takes over. The local-time column ("EST")
     gives the offset of Eastern Time.
   - **One table per system** ("WRMI System D Schedule"), in UTC or in Eastern Time, with the
     programme of each weekday and slot. A programme is written once in a box drawn with cell
     borders or a merged range, often over two lines and several days; each box is read as one
     programme for the days and slots it covers. Programmes are recognised by their boxes, not by
     the empty cells beside them: a name often overflows into the empty cells of other days.
   - Not read: a stand-alone RAE table ("effective March 10, 2024", which contradicts the grid),
     a 2024 list of WRMI broadcasts from Issoudun, and notes.
3. **Reduce to facts** (`wrmi-extract.ts`): the transmitters (frequency, beam, on-air hours);
   the relays of the broadcasters EiBi lists under these names: R.Argentina al Exterior, Radio
   Prague, Radio Slovakia Int., Radio Taiwan Int., Voice of Indonesia, and E Bible Fellowship
   (a time buyer that EiBi lists as WRMI itself); the programmes of the other time buyers, which
   EiBi also lists as WRMI itself, whose labels name exactly one language ("Zion in Travail
   Spanish", "God's Mighty Word (español)"): read as WRMI's own in that language, and only the
   language is kept, not the name; and which of the broadcasters, and Radio Africa Network
   (PAB), the grid names in each hour. Rules:
   - one broadcaster per programme;
   - a title written in a language ("Dialogando en el Camino") names none: such programmes are
     left to EiBi's listing of WRMI;
   - the language as the label writes it ("RAE - Italian", "(Slovak)"), or as the service's
     name implies it ("Radio Praga Internacional" is Radio Prague's Spanish service; "Radio
     Prague" alone fits English and French and implies nothing), or as the grid's label for that
     hour gives it. Two languages in one label ("German (Spanish on Saturday and Sunday)"):
     not used;
   - Eastern Time converted with the grid's offset, valid until the next US daylight-saving
     change (B26: 1 November 2026 to 13 March 2027);
   - the grid must show the table's system on the transmitter for the whole programme; parts of
     an hour shared by two systems are taken as equal and in the order written (every such hour
     that EiBi also lists agrees);
   - the table must give the transmitter's frequency for the programme, or the grid's label
     must name the broadcaster there. Several tables predate the grid (System H "effective
     March 10, 2024" still lists 7730 kHz at 2200 UTC, which now carries another system, but not
     17790 kHz, where the grid now names the same programme);
   - not used where the grid names the same broadcaster in that hour only in languages the
     table never gives for the slot (System H's English and French Radio Prague at 0300 UTC on
     9955 kHz, where the grid, and EiBi, have Radio Praga and Radio Eslovaquia in Spanish);
   - WRMI's own programmes only with a language.

   B26 (spreadsheet read 25 December 2026): 13 transmitters, 153 on-air transmitter-hours, 9
   system tables. Of 288 table programmes (one per day and slot) naming one of the broadcasters
   or, for WRMI's own listing, one language, 202 give 56 relays (frequency, times, days,
   broadcaster, language, table date), 20 of them WRMI's own; the grid names the broadcasters
   48 times (frequency and hour). Not used: 30 programmes whose system is not on the air then
   (Internet-only, or a slot that moved), 21 contradicted by the grid's language, 15 on no
   frequency the table or grid gives, 13 without a language, 7 with two languages.
4. **Validate and keep.** At least 8 transmitters, 60 on-air hours, 5 tables and 10 relays, and
   the grid's season must be the dataset's. The facts are written to `public/data/wrmi.json`
   (16 KB). If the page links no spreadsheet, the download fails or the checks fail, the
   previous `wrmi.json` is applied again while it is for the same season; `meta.json` records
   the failure (`schedule.wrmi`, with `retainedFrom`). Otherwise `schedule.wrmi` records the
   counts below and how many relays or transmitters changed since the previous update (each
   change is printed in the update log).
   - **US clock changes.** The grid and the Eastern Time tables hold for one US time period:
     B26's grid gives Eastern Standard Time, so `wrmi.json` records its end, 13 March 2027
     (`easternTimeUntil`), two weeks before EiBi's season ends on 28 March. Relays from Eastern
     Time tables are valid until then. From 14 days before, each update's log names the relays
     that will end ("N relays from Eastern Time tables end on …"). After it, those relays are
     not applied (`meta.json`: `expired`), and the grid's on-air hours no longer cut EiBi's
     entries, since programmes scheduled in Eastern Time then air an hour earlier in UTC and
     the grid could remove broadcasts that are on the air. The log says so on every update
     ("the US time period of WRMI's B26 grid ended on …"), until WRMI's schedule for the new
     period can be applied. WRMI's grids change with the US clocks (B26 is "effective November
     1, 2026", the end of daylight time), so its next grid is likely to be an A27 one, which
     is applied once EiBi's A27 season starts. Until then the last B26 extract is used, and
     the season mismatch is logged too.
5. **Merge** (`wrmi-merge.ts`) into the entries of the EiBi site within 2 km of WRMI's published
   coordinates (EiBi's "Okeechobee, FL (WYFR)", 0 km), before the HFCC parameters are matched:
   - **Precedence.** WRMI runs the transmitters, so for this site its schedule decides when a
     transmitter is on the air (the grid, effective from the season's start) and, for the
     relays its tables give, the days, times and language. Authority is weighed against age:
     several tables are dated March 2024, so a table does not change an EiBi entry that a
     listener logged after the table's date (EiBi's `[MMYY]` marker later than the table's
     month; any log when the table has no date). The relay is then not used ("superseded"),
     and EiBi's entries stay as they are, without `wrmi` in their sources. EiBi's "irregular"
     names no days, so WRMI's days refine it and are applied. A log of a longer WRMI entry
     (WRMI around the clock on 15770 kHz, logged July 2024) does not say when in its slot it
     was heard, so it does not count against a programme inside it. EiBi, compiled from many sources,
     is kept for everything else; HFCC registrations say what may be transmitted, not what is,
     and give only the transmitter parameters.
   - **On-air hours:** a weekly entry loses the hours its transmitter is off the air. Dated
     entries (special broadcasts) are left alone.
   - **Relays:** an entry of the same broadcaster with the same times and a compatible language
     takes WRMI's days (EiBi's language is kept: EiBi's "Mandarin" for WRMI's "Chinese").
     EiBi's only entry of the broadcaster at those times, in another language, takes WRMI's
     language when WRMI gives one for the whole slot; it stays EiBi's entry, corrected.
     Otherwise a new entry is added, in WRMI's language, or EiBi's for that broadcaster and
     slot when WRMI's labels give none; with neither, the relay is not used. Overlapping
     entries give way: the same broadcaster's on every day (the table gives the slot for the
     whole week), others on the relay's days. A longer entry containing the relay is kept, as
     EiBi lists WRMI's own schedule (a long WRMI entry with programmes inside it).
   - **WRMI's own programmes** (in a language the label names): WRMI's table gives the other
     days of the slot to other programmes, in languages it does not say, so a programme changes
     EiBi's listing on its own days only, and takes no days from EiBi's entries. Where EiBi's
     WRMI entries already give its language on all its days, they are confirmed (EiBi's
     Russian on 15770 kHz at 0700 UTC stays daily, though WRMI's labels give Russian Mon–Sat
     only). Otherwise EiBi's only WRMI entry with the same times and days takes WRMI's
     language, or a new entry is added. Either way, WRMI's entries in another language give
     way on its days, a longer one containing it too, since a transmitter carries one programme
     at a time: EiBi's English 2200–0100 UTC on 9955 kHz gives way on Tuesdays 0000–0030 to
     Spanish ("Zion in Travail Spanish", Monday 7 PM EST), and its English around the clock on
     9395 and 5850 kHz to the Mandarin it lists itself at 1100–1130.
   - **Dates:** a relay changes an entry only within the relay's validity. An entry valid
     beyond it is split by date, and its parts outside the relay's dates stay as EiBi lists
     them: an entry for the whole season and a relay from an Eastern Time table give a part
     until 31 October (daylight time), a part from 1 November to 13 March that the relay
     changes, and a part from 14 March, EiBi's again once US clocks change.
   - **Confirmation:** an entry gets `wrmi` in `sources` when WRMI's schedule shows it: WRMI's
     own listing with its transmitter on the air at all its hours, a broadcaster named by the
     grid in every hour of the entry (in a compatible language or none), or a relay. Its
     language is still EiBi's. An entry WRMI lists is not treated as unconfirmed because of an
     old EiBi log (MODEL.md, "On air").
   - **HFCC parameters** are matched afterwards, only to entries EiBi lists (`eibi` in
     `sources`), the use the HFCC agreed to (THIRD_PARTY_NOTICES.md, "HFCC"). The new entries
     only WRMI lists get none, though HFCC registers their transmitters: extending HFCC's
     parameters to them would need the HFCC's agreement first (`hfccEligible` in
     `scripts/lib/schedule-update.ts`).
   - **Beam:** after the HFCC parameters, an entry with none gets the azimuth of its
     transmitter's beam (`technicalSource: "wrmi"`). Where both exist they agree (all 12 beams
     with an azimuth; for 17790 kHz, "SAM/AFR", the grid gives none and HFCC 160°). WRMI
     confirmed that beam by email: "Transmitter 7 (17790 kHz) may not have the azimuth
     indicated. It is 160 degrees." For B26, an entry on 17790 kHz without HFCC parameters gets
     that azimuth (`WRMI_EMAIL` in `src/data/wrmi-facility.ts`; none at present). Such entries
     have no documented antenna: the model uses WRMI's nominal power (100 kW on all frequencies,
     also by email) and its generic directional antenna (MODEL.md, "Transmitter").

B26 (WRMI grid effective 1 November 2026, read 25 December; EiBi of 25 December): of 64 EiBi
entries at the site, 4 take WRMI's days, 1 takes WRMI's language (`meta.json`: corrected 5), and
11 are shortened or split (trimmed 11): 2 by off-air hours or another broadcaster's relay, and 9
more WRMI entries that give way to WRMI programmes in another language, as one of the 2 does too
(9955 kHz, 2200 UTC); 3 are split by date as well. 3 relays
are superseded by later EiBi logs; 24 relays are new (added 24), 11 of them WRMI programmes in a
language their labels name. The site has 123 entries; `confirmed` (84) counts each piece of a
split entry. The 24 new entries and one EiBi entry without HFCC parameters (NDR's Christmas Eve
broadcast) get WRMI's azimuth (azimuths 25); the pieces of EiBi entries keep the HFCC parameters
of the entry they come from (HFCC-matched entries: 2,962, each piece counted; 2,927 before the
split).

| | Frequency, UTC, days | Broadcast |
|---|---|---|
| New | 15770 kHz, 1200–1230, Mo–We | RAE, Italian |
| | 5850 kHz, 2230–2300, Mo–Fr / Sa | RAE, English / Spanish |
| | 5850 kHz, 0300–0330 and 0330–0400, Mo–Sa | Radio Slovakia Int. and Radio Prague, English |
| | 5950 kHz, 0100–0130, Tu–Th (ET table) | Radio Prague, English |
| | 9395 kHz, 0000–0030 Tu–Sa and 0200–0300 Tu–Fr (ET table) | Radio Prague, English |
| | 9955 kHz, 1300–1330 daily and 1330–1400 Mo–Fr (ET table) | Radio Prague, English; Radio Slovakia Int., Spanish |
| | 15770 kHz, 0600–0630, Mo, Tu | Radio Prague, English |
| | 15770 kHz, 1000–1100 Su, 2000–2100 Mo | WRMI (E Bible Fellowship), Arabic, Russian |
| | 9955 kHz, 0000–0030 Tu and 1430–1500 Su (ET table) | WRMI, Spanish (System B, March 2024) |
| | 9395 kHz, 0030–0100 Tu (ET table) | WRMI, Spanish (System G, February 2026) |
| | 5010 kHz, 0100–0130 Tu; 7780 kHz, 0000–0030 Mo, Fr; 7570 and 7780 kHz, 0330–0400 Mo | WRMI, Spanish (System D, March 2024) |
| | 7730 kHz, 2000–2030 Mo | WRMI, Russian (System D, March 2024) |
| | 5850 kHz, 0100–0130 Mo, Fr and 1000–1100 Tu, Th | WRMI, Chinese and Japanese (System F, July 2026) |
| | 15770 kHz, 1630–1700 Mo | WRMI, Arabic (System F, July 2026) |
| Corrected | 9455 kHz, 2300–0000 | RAE, Portuguese: irregular → Tu, Th, Fr (the grid names RAE Portuguese there) |
| | 15770 kHz, 0730–0800 | Radio Prague: daily → Tu–Su |
| | 5800 and 17790 kHz, 0130–0200 | Radio Slovakia Int.: daily → Tu–Sa |
| | 5010 kHz, 2300–0000 | WRMI: English → Spanish ("E Bible Fellowship Spanish", also in the grid) |
| Superseded (EiBi kept) | 7780 kHz, 0900–1000 | Voice of Indonesia daily, logged 12/2026; System C table (March 2024): Tu |
| | 15770 and 17790 kHz, 2230–2300 | Radio Prague daily, logged 11/2026; System H table (March 2024): Mo–Fr |
| Shortened | 9955 kHz | WRMI 2200–0300 → 2200–0100 (off the air 0100–0300) |
| | 5850 kHz, 2230–2300 | WRMI: daily → Su (RAE on the other days) |
| | WRMI on 5010, 5850, 7570, 7730, 7780, 9395, 9955 and 15770 kHz | English gives way to the WRMI programmes above in another language, and to EiBi's own Mandarin (5850, 9395 kHz, 1100–1130) and Russian (15770 kHz, 0700–0730 Mo–Sa) |

Among the confirmed: WRMI's 15770 kHz around the clock, last logged in July 2024 and so far
hidden as unconfirmed, and Radio Slovakia's Spanish 0630 UTC (15770 kHz, last logged 2023) and
Radio Prague's French 2300 UTC (5850 kHz, 2023), both in WRMI's current tables.

**Discrepancies.**
- Voice of Indonesia, 7780 kHz: EiBi lists it daily 0900–1000, logged in December 2026; WRMI's
  System C table ("effective March 10, 2024") gives it on Tuesdays only and other programmes on
  the other days, and the grid labels no programme in that hour. EiBi's later evidence is kept.
- Radio Prague, 15770 and 17790 kHz, 2230–2300: EiBi daily, logged November 2026; WRMI's System
  H table (March 2024) Mon–Fri. EiBi also lists Mystery for Joy on 15770 kHz on Saturdays at
  that time, which agrees with WRMI's table; EiBi's later log is kept all the same, since the
  rule does not weigh such partial support.
- The corrections that remain rest on tables dated March 2024 too (Systems C, D and H), where
  EiBi's entry has no later log. For each of them the grid of November 2026 names the
  broadcaster, in that language, in the same hour; only the days come from the older tables.
- WRMI's own programmes: most labels name no language, so EiBi's language for WRMI stays. On
  9955 kHz, 2200–0100 UTC, EiBi has English every day; System B's table also has programmes
  with Spanish titles in that slot ("Dialogando en el Camino", Wednesdays 2300 UTC), which are
  left as English. The programmes taken from the labels rest on the tables alone: the grid
  names the programme in 2 of the 13 slots (15770 kHz at 0700 and 1000 UTC) and shows only the
  system letter in the others, and Systems B, C, D and H are dated March 2024.
- 9455 kHz, 0400–0500: on the air in WRMI's grid, with no EiBi entry and no language in WRMI's
  labels. Not added.
- Radio Liberty, 15770 kHz, 0400–0500 Mo–Fr (EiBi, logged July 2025): not in WRMI's System K
  table, whose system the grid shows then. Left as EiBi lists it.
- Radio Prague, 7780 kHz 0100–0130 (EiBi: French) and 9455 kHz 0100–0200: WRMI's grid names
  Radio Prague in English, or nothing, there. Not confirmed, not changed.

## Facts about individual transmitters (cited sources)

For some transmitters that HFCC does not cover, a regulator or the operator documents the power
or the antenna; for a few, third-party reports give an estimate, and for two large broadcasters
they establish only the kind of site. Each such fact
is written by hand in two files, under the same id: `src/data/transmitter-facts.ts` holds what
the model uses, and `src/data/transmitter-evidence.ts` the evidence (kept out of the app, whose
bundle needs only the values). A test checks that the two agree. Terms:
[THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md), "Facts about individual transmitters".

- **Scope.** A fact names an EiBi site (country and code, only exact sites), a station-name
  pattern and optionally frequencies. It applies only to the entries that match all three, and
  only to what the schedule leaves open: a power only where the entry has no power (from HFCC or
  WRMI), an antenna only where it has no antenna code and no azimuth. HFCC's values always win.
- **What is recorded.** In the evidence, for each power value: the figure, what it is
  (`operating`, the power in use; `nominal`, the transmitter's rating; `authorised-maximum`, a
  licence's ceiling), which source gives it, and the reasoning. In the fact, the value the model
  uses and its uncertainty in dB, or only the kind of service when the sources establish no power
  for the transmissions (Voice of Korea, RTI). The value used must be one a source gives, or the
  middle (in dB) of a documented range. A
  fact is **documented** when a regulator or the operator gives it for these transmissions, and
  **estimated** otherwise; estimated powers are shown as assumptions ("no informada (el cálculo
  supone …)"). Every source has its URL, its date and the words that support the fact.
- **Reversible.** Each fact can be deleted on its own (with its evidence), and `TX_MODEL_PIECES.citedFacts` switches
  them all off. The updater warns when a fact matches no entry
  (`transmitter fact … matches no entry`), e.g. after EiBi drops or renames a station.
- **Possibly inactive stations.** A fact can say that a station may be off the air
  (`possiblyInactive`): its entries are then "Sin confirmar", hidden by default and explained in
  the details sheet. When a source reports the transmitter out of service, the station is a
  documented suspension instead (next section).

The facts in B26 (checked 22 December 2026):

| Station, frequency | Value used | Kind, basis | Sources |
|---|---|---|---|
| HCJB, Pichincha, 6050 kHz (12 entries) | 1 kW ±5 dB, non-directional | operating, estimated | HCJB's 2024 report and Reach Beyond (2017): 6050 kHz is HCJB's regional service for Ecuador; 1 kW only from Wikipedia; the antenna ("double dipole") is undocumented, so no pattern |
| Rádio Nacional da Amazônia, Brasília, 11780 kHz | 100 kW ±2 dB; beam 312° | operating, documented | EBC's technical director (2024): 100 kW, the transmitters' rating being 250 kW; EBC's engineering manager (2025): 312°, and 50 kW for a time in late 2025 |
| Rádio Nacional da Amazônia, Brasília, 6180 kHz | 100 kW ±2 dB; beam 239° **or** 344° | operating, documented; azimuth disputed | EBC (2025): normally 239°, 312° temporarily during COP30 (not used); a listener's list (2026): 344° |
| Voz Missionária, Camboriú, 11750 kHz | 7 kW ±2 dB (10 kW day, 5 kW night); CH1/1/0.4 at 20°, bidirectional | operating, documented | operator (2020); Brazil's MCom broadcasting register (SRD, extract of 28 August 2026: dipole 12.76 m at 10.21 m, 20°, 7.2 dBi) |
| Voz Missionária, Camboriú, 5940 kHz | 7 kW ±2 dB, non-directional | power documented, antenna estimated | operator (2020) |
| HJDH La Voz de tu Conciencia, Puerto Lleras, 5910 and 6010 kHz | 5 kW ±4 dB | authorised maximum, documented | MinTIC's broadcasting plan |
| Radio Educación (XEPPM), Mexico City, 6185 kHz | 1 kW ±3 dB | authorised maximum, documented | IFT resolution P/IFT/140716/398 (2016) |
| RealMix, 6005 kHz | 0.5 kW ±2 dB, non-directional | authorised maximum and operating, documented | Traficom licence BC2019584; the operator (2026) |
| Radio Ambience, 6095 kHz | 0.03 kW ±3 dB, non-directional | authorised maximum, documented | Traficom licence BC2019529 (also the days, see "Corrected schedule entries") |
| Radio Blacksmith Knoll, 6120 kHz | 0.1 kW ±2 dB, non-directional | authorised maximum and operating, documented | Traficom licence BC2019649; the operator |
| Bible Voice, Tashkent, 7590 / 9340 kHz | 100 / 200 kW | operating, documented | the operator's schedule (3 December 2026) |
| CFRX, Toronto, 6070 kHz | 1 kW ±3 dB | operating, estimated | Engineering Radio (2011), citing the Ontario DX Association |
| Radio Tarma, 4775 kHz | 1 kW ±3 dB | nominal, estimated | a listener's visit (2018, published 2019): a new 1 kW transmitter replacing a 500 W one |
| Rádio Inconfidência, Belo Horizonte, 6010 and 15190 kHz | 5 kW ±4 dB | operating, estimated | a forum post (2025): both at 5 kW |
| Voice of Korea, Kujang (141 entries) | no power: the international class assumption (100 kW ±5 dB) for every transmission, also to nearby targets | class only, estimated | Wikipedia and a DX blog (2026) give transmitters of 200 kW, without source: a rating, not a power in use; satellite images show a large site with directional arrays |
| Radio Taiwan International, Tamsui (22 entries) | no power: the international class assumption, as above; antenna by the generic rule | class only, estimated | Radio World (2013): four transmitters rated 300 kW and two curtain antennas for "the site near Taipei"; no azimuths |
| Roll FM, 7400 kHz | 15 W ±6 dB; **Sin confirmar** | operating, estimated | no shortwave licence in Traficom's register; BDXC (December 2026) |
| Radio Northern Star, 5895 kHz | 50 W ±6 dB, for when it returns; meanwhile **Fuera de servicio** (see "Documented suspensions") | nominal (old transmitter), estimated | BCL News (2017, quoting the operator): 50 W |

**Voice of Korea and Radio Taiwan International: why only a class.** A transmitter's rating says
what it can deliver, not what it runs at, nor which transmissions use it. Taken as the power in
use, the ratings would have raised these stations by 3 dB (Voice of Korea, beamed services) to
about 25 dB (RTI to nearby targets, where a curtain's gain was also applied without an elevation
pattern). They establish that the sites are high-power international ones, so the class
assumption for that kind of service replaces the regional one (10 kW ±10 dB, non-directional)
that the distance rule gives their transmissions to nearby targets: +10 dB for those, no change
for the others. ITU monitoring at Ócsa (summaries 391 and 392) measured three Voice of Korea
broadcasts beamed to Europe; against the model's prediction at 1 kW into its generic curtain they
imply 37, 138 and 1,293 kW, whose mean is uncertain by ±19 dB at 95 % and cannot tell 100 kW from
200 kW. It is recorded as a check and not used. Radio World does not name RTI's second site, so
Paochung and Kouhu keep the generic assumptions.

**Considered and not used.** Third-party powers that were older than ten years, could not be
traced to a page we could check, or did not differ from the class prior: Radio Mali (50 kW,
Radio World 2019, link not verified), Ethiopia (100 kW) and ELWA (1 kW, AWR Wavescan 2018),
Myanmar (50 kW, 2002), VOV Son Tay (100 kW, equal to the prior), Radio Mosoj Chaski (8–10 kW,
about the prior), Radio Huanta 2000 (a forum mention only), and Sound of Hope, Radio Habana Cuba
and Kouhu, for which no credible current figure was found.

**Discrepancies not changed.** Bible Voice's own schedule puts its CHINA 2 programme on 9335 kHz
Wednesday to Saturday, where EiBi lists 9340 kHz on Wednesday and Thursday, and has no 7620 kHz
from Tashkent, which EiBi lists. Radio Romania International frequencies that recent logs do not
confirm stay as EiBi lists them until there is evidence that they ended.
Aoki's (NDXC) schedule was compared but is not merged: in 89 % of its records, power and azimuth
coincide with HFCC's.

## Documented suspensions (transmitters out of service)

Two kinds of doubt about whether a listing is on the air are kept apart:

- **Sin confirmar**: nobody has shown the listing to be on the air lately. Either no listener
  has logged it for 24 months, or it looks like a registration, or a source gives a reason to
  doubt it (`possiblyInactive`, previous section). Such listings are hidden by default and shown,
  with their reception estimate, under "Mostrar también emisoras inciertas".
- **Fuera de servicio**: the operator, or a source quoting it, reports the shortwave transmitter
  out of service, and no reception has been reported since. `src/data/suspensions.ts` records
  these; the evidence is in `src/data/suspension-evidence.ts`, which stays out of the app bundle.

A suspended transmission is known to be off the air. The app generates no broadcast for it, now
or later, and no reception estimate: it never reaches the list of stations on the air (with or
without the uncertain ones), the forecast, language switches or the contradiction checks
(`isSuspended`). It is found only through the search of all stations, labelled "Fuera de
servicio" with the reason. The search shows its last known frequency, mode, language, site and
schedule, and the dates of that schedule (local times as they were on those dates).
EiBi's inactive entries (code 8, "Schedules" above) are a third case, labelled "Inactiva según
EiBi": EiBi's own view, with no documented outage behind it.

There are two forms:

- `SUSPENSIONS`: the station is still in EiBi, and its EiBi entries are suspended. The schedule
  shown is EiBi's, the last one known.
- `SUSPENDED_STATIONS`: the station is in no current schedule. The record carries its last
  schedule with that schedule's dates. It is not added to the schedule data, so nothing can
  generate a broadcast from it.

**Ending a suspension.** A suspension ends on its own for any entry that EiBi logs after the
suspension's `lastHeard`; that entry is then an ordinary listing. If EiBi lists a station of
`SUSPENDED_STATIONS` again, the record yields to EiBi's entries, which stay suspended until EiBi
logs them. Every case is a warning in the daily update (`src/data/suspension-check.ts`):

| Warning | Meaning |
|---|---|
| `EiBi logged … after the last report the suspension rests on` | A return is likely: the entries are listed again; end the suspension |
| `EiBi lists the station again` | A return may have been announced; the entries stay suspended until logged |
| `EiBi lists … under another name` | Another name on the suspended frequency at the same site: check whether it is the same station |
| `the HFCC registers …` | A registration of a watched frequency (`watchHfcc`): broadcasts may resume |
| `no EiBi entry matches` | EiBi dropped a station of `SUSPENSIONS`, which would no longer be findable: move it to `SUSPENDED_STATIONS` or remove it |
| `its sources were last checked on …` | More than 120 days since the last manual check: look again (`recheck` in the evidence) and update `checked` |

`meta.json` reports each suspension (`schedule.suspensions`): the entries suspended, those
logged since, and whether a station is listed from its record.

The suspensions (checked 22 December 2026):

| Station | Out of service since; last reported | Last known schedule | Sources |
|---|---|---|---|
| Radio Northern Star, Bergen, 5895 kHz | January 2026; December 2025 (EiBi's last log) | EiBi B26: daily, 0559–2305 (0459–2205 from late March) | The operator, 29 Oct 2026, via the British DX Club's "Europe on Shortwave" (updated 21 Dec 2026): transmitter damaged in January, a replacement acquired, return "soon". No report of its return found. The HFCC registers 5895 kHz for the whole season, through the outage, so a registration is no sign of a return (`watchHfcc: false`) |
| LRA36 Radio Nacional Arcángel San Gabriel, Base Esperanza (Antarctica), 15476 kHz USB, Spanish | July 2024; June 2024 | 1 May–17 Jul 2024: Tu 1300–1500, Th 1800–2000, Fr 1200–1500, Sa 1800–2100 UTC (the operator's announcement of 28 May 2024, and EiBi A24) | Radio Nacional (A. Korol): out of service, July 2024 (El Radioescucha); an unrepairable fault in Antarctica, the Collins HF-80 under repair in Pacheco, May 2025 (Hard-Core-DX). British DX Club, 21 Dec 2026: "not reported since June 2024". Not in EiBi since B24; no HFCC registration in B26 |

The app shows LRA36 as "LRA36 Radio Nacional Arcángel San Gabriel (Antártida Argentina)". EiBi
files it under Antarctica (ATA), so without the suffix a search for "Argentina" would not find
it. LRA36 has no power and no antenna in the data. No source gives the power of the transmitter that
would return: 10 kW belongs to the transmitter dismantled in 2022/23, or to a donated one never
confirmed in service. The rhombic antenna described by Marambio.aq has no dimensions and was
being replaced in 2024. [docs/reports/lra36-b26.md](reports/lra36-b26.md) has the full study,
including the station's EiBi history since B19.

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
  - records: name in Spanish, administrative division, country, coordinates, population, the
    GeoNames name when the Spanish name differs, and the English name when it differs from
    the GeoNames name (format version 3);
  - a sorted key list for prefix search. Each name is indexed from its start and from the start
    of every later word that is not a linking word, so "Bariloche" finds San Carlos de
    Bariloche and "Carlos Paz" finds Villa Carlos Paz. The alternate Latin names of large
    places (≥ 300,000 inhabitants) are indexed too.

  Results: exact names (Spanish, GeoNames or English: "Londres" and "London" both put London first),
  then by population. The largest shard ("sa") is about 270 KB
  gzipped, and only the shard for what the user types is loaded.
- `public/geo/near/<lat>_<lon>.json`: the same places by 5° square, named by its south-west
  corner (`45_5` is 45–50° N, 5–10° E), to name the device's position: name in Spanish,
  country, coordinates, and the English name when it differs. Sections of places (GeoNames PPLX, e.g. the districts of Berlin or the
  barrios of the city of Buenos Aires) are left out, so the position is named after the place
  they belong to. 863 squares, 7.9 MB in all; the largest (45_5) is about 63 KB gzipped. The
  app reads the square that holds the position, and a neighbouring one only when it may hold a
  nearer place (`src/geo/nearest-place.ts`). The nearest place within 15 km gives the label
  ("Heidelberg, Alemania"), within 50 km "Cerca de …", and beyond that the coordinates.
  The Argentine dump lists some barrios as populated places of their own (Playa Grande, Punta
  Mogotes in Mar del Plata), so they can be the nearest name.
- `public/geo/zones.json`: a place for each time zone, the approximate location used until the
  browser may give the device's position (`src/geo/zone-location.ts`). From the IANA time zone
  database (tzdb 2026f, public domain), `zone.tab` gives each zone's country and reference
  location, usually the centre of the city it is named after; the place is chosen among the
  places of that country within 30 km of it: the place the zone is named after, by any of its
  GeoNames names (San Juan for `America/Argentina/San_Juan`, not the larger Rawson department
  next to it); else the capital, for zones named after a country (`Asia/Kuwait`); else the most
  populous. 391 of the 418 zones get one; the others (Antarctic stations, a few small islands and
  US counties) fall back to Mar del Plata. The country condition matters: GeoNames puts Hanoi in
  `Asia/Bangkok`. `aliases` maps the older zone names of tzdb's `backward` file to current ones,
  because Chrome reports `America/Buenos_Aires` for `America/Argentina/Buenos_Aires`; a name that
  is a zone of its own in `zone.tab` is not mapped (`Europe/Oslo` is a link to `Europe/Berlin`,
  but Norway's place is Oslo). Each place has its Spanish name, and its English name when it
  differs (format version 2). About 9 KB gzipped, fetched once, the same file for everyone.
- `public/geo/index.json`: the list of shards and of nearest-place squares, and the names of
  first-level divisions in Spanish (`admin1`) and, where they differ, in English (`admin1En`,
  by number). Divisions are numbered by the pair of names, since one Spanish name can stand for
  several English ones ("Santa Cruz" is also Świętokrzyskie); the numbers follow the first use
  of each Spanish name, as before there were English names, and the other pairs come last
  (format version 3). About 38 KB gzipped.
- `public/geo/world.json`: Natural Earth 1:50m land as a single SVG path (0.1° precision, about
  130 KB gzipped), loaded only when a map is shown. world-atlas rings are spherical: an edge from
  179.8° to −180° is a short step across the antimeridian. On the flat map such rings (Russia,
  Wrangel Island) are cut at ±180°, and Antarctica, which encloses the pole, is closed along the
  map's bottom edge (`scripts/lib/flat-map.ts`); drawn as they were, they crossed the map as a
  band around 65–71° N and left the polar cap empty.
- `src/data/codes/country-centers.json`: the most populous place per country, used as an
  approximate location when a schedule gives no site.

Names are shown in the interface language. GeoNames names most places in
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
("Rumania").

The English version shows the GeoNames names (`scripts/lib/english-place-names.ts`), with three
exceptions: in Spanish-speaking countries the Spanish spelling when it is the same name, since
GeoNames often drops the accents or adds an English word for the kind of unit ("Cordoba",
"Tucuman", "Los Lagos Region", "Montevideo Department" → "Córdoba", "Tucumán", "Los Lagos",
"Montevideo"), while a different name stays English ("Mexico City", "Andalusia"); the places in
`SPANISH_NAME_IN_EVERY_LANGUAGE` (below); and the corrections in `PLACE_NAME_EN` and
`ADMIN1_NAME_EN` (GeoNames' "Gobernador Virasora" and "Buenos Aires F.D."). About 900 places and
1,400 of the 3,650 divisions have an English name other than the Spanish one. Country names
come from the browser's English data, with "&" and "St." written out and a few forms in
`ISO_NAME_EN` ("DR Congo", "Myanmar").

A saved location stores what its label names (`LocationName` in `src/config/app.ts`: the place in
both languages and its country, or the coordinates), so it is shown in the language of each
visit. A location saved before that has only a Spanish label; on the next visit it is named again
from the nearest-place squares when the label names the place there
(`src/geo/legacy-location-name.ts`), and otherwise keeps its label.

The islands Argentina claims in the South Atlantic are shown with their Argentine names and the
Argentine flag, also in the English version (the user's decision). The Falkland Islands are "Islas
Malvinas" (`ISO_NAME_ALL`), and Stanley is "Puerto Argentino" (`PLACE_NAME_ES` and
`SPANISH_NAME_IN_EVERY_LANGUAGE`). South Georgia and the South Sandwich Islands are "Islas
Georgias del Sur y Sandwich del Sur" (ITU codes: "Islas Georgias del Sur", "Islas Sandwich del
Sur" in `ITU_NAME_ALL`; and "Islas Orcadas del Sur" for the South Orkneys, which keep the flag of
Antarctica). The flag is set in `flagEmoji` (`FLAG_OF` in
`src/data/codes/countries.ts`). The places remain searchable by their other names: "Stanley",
"Falkland Islands", "Falklands", "Malvinas" and "Islas Malvinas" find Puerto Argentino; "South
Georgia", "South Sandwich Islands", "Georgias del Sur" and "Sandwich del Sur" find Grytviken
(`COUNTRY_SEARCH_WORDS` in `scripts/build-geodata.ts`).

Time zones come from `@photostructure/tz-lookup`, bundled with the location dialog. Oceanic
`Etc/GMT±N` results are treated as "no civil time zone". The user then picks a zone or uses UTC.

## Ionospheric coefficients

`scripts/build-iono-data.ts` packs DVOACAP's `CoeffMM.dat` and `FOF2CCIRMM.dat` for each month
into `public/iono/monthMM.bin` (46,400 bytes each, about 39 KB gzipped). The worker loads only
the month it needs. Layout and checksums: `src/propagation/voacap/ionodata.ts`,
`public/iono/manifest.json`, [PROPAGATION_ENGINE.md](PROPAGATION_ENGINE.md).

## Adding another schedule source

EiBi is the main source of entries; HFCC only adds parameters to them. For HFCC this is a
decision, not a gap: see
[reports/hfcc-only-transmissions-b26.md](reports/hfcc-only-transmissions-b26.md). The only
merge of entries is WRMI's schedule for WRMI's own site (above), where the operator's schedule
takes precedence. The data model is prepared for more: every entry has a `sources` list, optional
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

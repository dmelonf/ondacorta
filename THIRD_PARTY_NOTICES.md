# Third-party notices

Onda Corta's own source code is MIT-licensed (see `LICENSE`). **That license does not cover
the data, fonts and other third-party material listed here**, which are distributed under
their own terms. This file records what is used, where it comes from, under which terms, and
which sources were investigated but are *not* used.

Last reviewed: 2026-12-22.

## Material included in the repository and the published site

| Material | Where | Source | Terms |
|---|---|---|---|
| Shortwave schedules | `public/data/schedule.json` (processed) | EiBi, Eike Bierwirth — <http://www.eibispace.de/> | Free use and redistribution (see below) |
| Transmitter power, azimuth and antenna of transmissions also listed by EiBi | `public/data/schedule.json` (fields of matched entries only) | HFCC public operational schedule — <http://www.hfcc.org/data/> | © HFCC; used with the HFCC's express permission (see below) |
| Frequencies, times, days, languages and beams of transmissions from WRMI's Okeechobee site; its transmitters' power levels | `public/data/schedule.json` (entries at that site), `public/data/wrmi.json` (facts read from the schedule), `src/data/wrmi-facility.ts`, `src/data/wrmi-antennas.ts` (facts from the technical page) | WRMI – Radio Miami International, <https://wrmi.net/schedule/>, <https://wrmi.net/about-wrmi/technical-facilities/> | © WRMI; no terms of use published; facts only, with attribution (see below) |
| Power, antenna, days or possible inactivity of individual transmitters, each with its source, date and a short quotation | `src/data/transmitter-evidence.ts` (sources and quotations; repository only), `src/data/transmitter-facts.ts`, `src/data/schedule-corrections.ts`; one corrected entry in `public/data/schedule.json`, listed in `public/data/meta.json` | Regulators (Traficom, Finland; Ministério das Comunicações, Brazil; MinTIC, Colombia; IFT, Mexico), operators (EBC, HCJB and Reach Beyond, Rádio Voz Missionária, RealMix Radio, Radio Blacksmith Knoll, Bible Voice Broadcasting, Radio Northern Star) and third parties (ITU-R monitoring summaries, Radio World, SWLing Post, British DX Club, BCL News, Engineering Radio, HTForum, withnews, R. Wagner, Wikipedia), each cited in the file | Facts with attribution; Traficom's data CC BY 4.0 (see below) |
| Out-of-service status and last known schedule of two stations, each with its source, date and a short quotation | `src/data/suspension-evidence.ts` (sources and quotations; repository only), `src/data/suspensions.ts`; the state of each suspension in `public/data/meta.json` | Radio Nacional / RAE and Radio Northern Star, as quoted by Hard-Core-DX, El Radioescucha, Shortwave Central and the British DX Club; EiBi (season A24) | Facts with attribution |
| Solar and geomagnetic indices | `public/data/space-weather.json` | NOAA Space Weather Prediction Center — <https://www.swpc.noaa.gov/> | Public domain (U.S. Government work) |
| HF propagation engine | `src/propagation/voacap/` | DVOACAP by Alex Shovkoplyas, VE3NEA — <https://github.com/VE3NEA/DVOACAP> (commit `5acb7cea9a316a46f4576ec12516918afe900de5`) | MIT |
| Ionospheric and noise coefficient maps | `public/iono/month01.bin` … `month12.bin` | VOACAP coefficient files (NTIA/ITS), taken unchanged from DVOACAP `DVoaData` | U.S. Government work, under NTIA/ITS's terms ("VOACAP coefficient maps" below); not covered by DVOACAP's MIT licence |
| VOACAP reference values for tests | `tests/fixtures/voacap-sampleio.json` | DVOACAP `SampleIO` | MIT |
| VOACAP reference values for tests | `tests/fixtures/voacapl-reference.json` | Output of voacapl 0.7.5 (the VOACAP Fortran program for Linux/macOS, J. A. Watson — <https://github.com/jawatson/voacapl>, commit `c12a98b348c39f36f2659b8b3aa97b86284c8a1d`) for circuits defined in `scripts/voacapl-reference.ts`. The program itself is not included. | VOACAP: U.S. Government work, not subject to copyright in the U.S. (NTIA/ITS disclaimer below); voacapl changes: CC0 |
| Transmitting-antenna radiation patterns (method) and reference values for tests | `src/propagation/antenna-pattern.ts`, `tests/antenna-pattern.test.ts` | ITU-R BS.705-2 (11/2025) "HF transmitting and receiving antennas characteristics and diagrams" and ITU-R BS.80-3 "Transmitting antennas in HF broadcasting" — <https://www.itu.int/rec/R-REC-BS.705/en>, <https://www.itu.int/rec/R-REC-BS.80/en> | The equations are implemented from the Recommendations; no ITU text, figure or table is redistributed. The tests quote a few pattern values and stated gains as references, with the source named. |
| Place names for the location search and for naming the device's position | `public/geo/cities-*.json`, `public/geo/near/*.json`, `public/geo/zones.json`, `public/geo/index.json`, `src/data/codes/country-centers.json` (processed) | GeoNames — <https://www.geonames.org/> (`cities1000`, `admin1CodesASCII`, `alternateNamesV2`, country dump `AR`) | CC BY 4.0 |
| World land outlines | `public/geo/world.json` (processed) | Natural Earth 1:50m land, via the `world-atlas` package | Natural Earth: public domain; `world-atlas`: ISC (text below) |
| Time-zone boundaries | bundled from `@photostructure/tz-lookup` | tz-lookup, data from timezone-boundary-builder | Package: CC0-1.0; boundary data derived from OpenStreetMap (ODbL) |
| A place for each time zone (approximate location) | `public/geo/zones.json` (processed, with GeoNames place names) | IANA time zone database — <https://www.iana.org/time-zones> (`zone.tab`, `backward`) | Public domain |
| Country-flag font | bundled from `country-flag-emoji-polyfill` | Twemoji Country Flags | Code: MIT (© 2022 TalkJS); flag artwork: Twemoji © Twitter, CC BY 4.0 |
| Libraries | bundled in the site's scripts | React, React DOM and scheduler; country-flag-emoji-polyfill; Vite's module-preload helper | MIT (texts under "Libraries and data bundled in the site") |

Build-time tools (Vite, apart from the helper above; TypeScript, Vitest, tsx, topojson-client) are not distributed with the
site; their licenses are in `node_modules/` after `npm install`.

### EiBi

From the EiBi README, section "Conditions of use" (retrieved 2026-12-18):

> All my frequency lists are free of cost, and any person is absolutely free to download, use,
> copy, or distribute these files or to use them within third-party software.

Onda Corta downloads the current season file (`sked-<season>.csv`) and `README.TXT` from
eibispace.de, converts them to its own compact format, classifies entries and resolves
transmitter-site codes. It does not alter the schedule information itself. Attribution is shown
in the app ("Fuentes de datos y créditos") and recorded in every published file
(`sources` field). Raw downloads are kept out of Git (`data-raw/` is ignored).

**Residual point to be aware of.** EiBi's README lists the sources its author compiles from:
"HFCC public data", station schedules, DX mailing lists and bulletins, and his own
observations. Onda Corta relies on the EiBi author's explicit grant for *his lists*. Whether a
third party keeps any rights in facts that EiBi took from HFCC is not something this project
can determine. Individual schedule facts (frequency, time, station) are generally not protected
as such.

### HFCC

The HFCC (High Frequency Coordination Conference, a non-profit association and ITU-R sector
member) publishes each season's co-ordinated schedule at <http://www.hfcc.org/data/>
("Public Data Files", e.g. `b26allx2.zip`, in the ITU file format for HF broadcasting
requirements). What the HFCC says about these files (retrieved 2026-12-20):

> The HFCC will also provide listeners with free access to accurate frequency and schedule
> information. This is an important part of the promotion of shortwave listening among the
> public. — "About HFCC", <http://www.hfcc.org/about/HFCC-IBD_Basic_Information.phtml>

> It is therefore quite important that this group of media consumers should be provided with
> access to accurate programme and frequency schedules. — "Unlimited Availability of Global
> Frequency Databases", <http://www.hfcc.org/data/public_access_HFCC_database.phtml>

The site footer reads "© HFCC 1999-2026 All Rights Reserved". No terms of use, licence or
restriction on reuse were found on the data pages or in the files themselves.

What Onda Corta takes. The data updater downloads the season's ZIP file and reads three of its
files: the schedule, `site.txt` and `antenna.txt`. For each EiBi entry that describes the same
transmission (same frequency, overlapping time and dates, a common day, the same site; see
`src/data/hfcc-match.ts`), it copies four technical facts: transmitter power, azimuth of
maximum radiation, ITU antenna code and antenna design frequency. It also publishes the ITU
designation (e.g. "AHR(S)4/4/0.5") of each antenna code it uses. These are ITU reference codes,
also published by the ITU. Matched entries carry `technicalSource: "hfcc"` and list `hfcc` among
their sources. The file's `sources` field and the in-app credits name HFCC, with the processing
date of the file used.

What it does not take. HFCC records without an EiBi counterpart, target zones, broadcaster and
frequency-manager codes, languages, request numbers and the reference tables of broadcasters,
frequency managers (which contain contact details), languages and administrations are not read
or published. The HFCC files themselves are not committed or redistributed; the downloads stay
in the updater's memory. A one-off study of the HFCC records without an EiBi entry
([docs/reports/hfcc-only-transmissions-b26.md](docs/reports/hfcc-only-transmissions-b26.md))
read target zones, languages, broadcaster codes and the broadcaster-name table offline. It
publishes aggregate counts and a few example transmissions, not the records, and it did not open
the frequency managers' table.

**Permission.** The author of Onda Corta informed the HFCC of this use by email. On
21 December 2026 the HFCC Secretary replied: "Let me confirm that we are fine with the use of
the public HFCC data as you describe it, including the credit to the HFCC as a source." The
in-app credits say so ("Datos utilizados con autorización expresa de la HFCC"; in the English
version, "Data used with the express permission of the HFCC"). The permission
covers the use documented above. A wider use, such as importing HFCC records that EiBi does not
list, would be checked with the HFCC first. For the same reason, entries that come from WRMI's
schedule alone (transmissions EiBi does not list; see "WRMI") get no HFCC parameters, though
HFCC records match them; the updater gives HFCC's parameters only to entries with `eibi` among
their sources (`hfccEligible`, `scripts/lib/schedule-update.ts`). The updater keeps its
`--no-hfcc` option, which drops the parameters; the rest of the data does not depend on them.

### WRMI

WRMI (Radio Miami International) operates the shortwave station at Okeechobee, Florida, and
publishes on its website its transmission schedule, as a link to a spreadsheet ("WRMI's
official transmission schedule (full spreadsheet)", a Google Sheets document) from
<https://wrmi.net/schedule/>, and a description of its station at
<https://wrmi.net/about-wrmi/technical-facilities/>. The pages carry "© 2026 WRMI Radio Miami
International". No terms of use, licence or restriction on reuse were found on either page or
in the spreadsheet (checked 2026-12-22); the site's `robots.txt` excludes only `/wp-admin/`.
WRMI has since agreed to the use by email (see "Permission" below).

What Onda Corta takes. The data updater reads the link from the schedule page and downloads the
spreadsheet through Google's export, keeps it in memory and reads from its first worksheet:

- for each of WRMI's 13 transmitters, its frequency, beam (azimuth and target area as WRMI
  writes them, e.g. "44° ENA") and the UTC hours it is on the air;
- for the broadcasters EiBi already lists under these names (R.Argentina al Exterior, Radio
  Prague, Radio Slovakia Int., Radio Taiwan Int., Voice of Indonesia, Radio Africa Network, and
  WRMI itself), the frequency, start and end time (UTC), days, language and validity of each
  programme WRMI's tables give, with the date of the table, and the hours in which the grid names
  them;
- for the programmes of other time buyers, which EiBi lists as WRMI itself, whose labels name
  exactly one language: the same facts, recorded as WRMI's, without the programme's name.

These facts, and nothing else of the spreadsheet, are written to `public/data/wrmi.json`
(about 16 KB, with the season, the grid's effective date, the last day of the US time period
it is written for, and the time of reading). They
correct and complete the schedule's entries at WRMI's site (`public/data/schedule.json`;
corrected and added entries list `wrmi` among their sources, and an azimuth taken from WRMI has
`technicalSource: "wrmi"`). From the technical page, a few figures are kept, each as stated:
the site's coordinates, the number and power of the transmitters and the levels they can run at
(`src/data/wrmi-facility.ts`, part of the app), and the type,
orientation, frequency range, nominal gain, take-off angle, beamwidth and, for the double
rhomboids, dimensions of the 23 antennas (`src/data/wrmi-antennas.ts`, in the repository only,
not used for predictions; see docs/MODEL.md). From WRMI's reply by email, two facts are kept,
quoted in `src/data/wrmi-facility.ts` (`WRMI_EMAIL`): the nominal power of its transmissions,
100 kW on all frequencies, used as the power of WRMI's transmissions whose power no source
documents, and the azimuth of transmitter 7 (17790 kHz, 160°), which the spreadsheet does not
give. How they are used: [docs/DATA.md](docs/DATA.md), "WRMI's own schedule".

What it does not take. The spreadsheet itself, its layout, programme titles and descriptions,
the names of other time buyers and programmes, notes, the text and pictures of the technical
page and its antenna diagrams are not committed or redistributed. The spreadsheet's other
tables (a 2024 RAE table, WRMI's broadcasts from other sites) are not read.

**Permission.** The author of Onda Corta informed WRMI of this use by email and asked whether
it was acceptable. WRMI replied (reported on 23 December 2026): "You are very welcome to use
WRMI's schedule information for your Onda Corta web app." In the same reply it gave the two
facts above ("Our nominal power on all frequencies is 100 kw."; "I think Transmitter 7 (17790
kHz) may not have the azimuth indicated. It is 160 degrees.") and offered to send the beams and
antenna types of each frequency. The in-app credits say so ("Datos utilizados con autorización
expresa de WRMI"; in English, "Data used with the express permission of WRMI"). The permission
covers WRMI's schedule information as used here.

**Removing it.** `npm run data:schedules -- --no-wrmi` builds the schedule without WRMI's data
(EiBi's entries at Okeechobee as they are); deleting `public/data/wrmi.json` drops the fallback
copy. `TX_MODEL_PIECES.operatorPowerRange` (`src/propagation/model-pieces.ts`) switches off the
power WRMI gave, and `src/data/wrmi-*.ts` plus `src/data/sources/wrmi.ts`
are the only modules that read WRMI's material.

### Facts about individual transmitters

`src/data/transmitter-facts.ts` and `src/data/schedule-corrections.ts` record, one transmitter at
a time, facts that EiBi and HFCC lack: a power, an antenna, the days of a licence, or a report
that a station may be off the air. Each fact names its sources with title, URL, date and the
words that support it (a short quotation or a paraphrase), in `src/data/transmitter-evidence.ts`
for the transmitter facts and in the correction itself for the schedule. The quotations are in
the repository only; the app carries the values. No database, table or document is
reproduced; [docs/DATA.md](docs/DATA.md), "Facts about individual transmitters", lists the facts
and the evidence.

**Traficom (Finland).** Licence data for RealMix Radio, Radio Ambience and Radio Blacksmith
Knoll, and the absence of a shortwave licence for Roll FM, come from the Finnish Transport and
Communications Agency's open data, "Radioasematiedot" (radio stations),
<https://opendata.traficom.fi/>, retrieved 22 December 2026, licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Source: Traficom. Changes: only the
frequency, power, antenna type, height and days of four licences are used, translated into the
model's terms; licensees' names and other fields are not copied. The app credits Traficom with
the licence.

**Other regulators.** Brazil's Ministério das Comunicações publishes its register of
broadcasting stations as open data (dados abertos, <https://www.gov.br/mcom/>); the antenna of
one station (Rádio Voz Missionária, 11750 kHz) is taken from it, without the register's
personal fields. Colombia's MinTIC (national AM broadcasting plan) and Mexico's IFT (resolution
P/IFT/140716/398) are public administrative documents, cited for one licensed power each.

**Operators and complementary sources.** Operator statements (EBC, HCJB and Reach Beyond, Rádio
Voz Missionária, RealMix Radio, Radio Blacksmith Knoll, Bible Voice Broadcasting, Radio Northern
Star) and third-party reports are used only as facts, with attribution; quotations are a few
words long, and Wikipedia (CC BY-SA) is paraphrased, not copied. Values from third parties are
marked "estimated" in the file and shown as assumptions in the app. For Voice of Korea and Radio
Taiwan International the sources establish only that the site is a high-power international one,
and no power of theirs is used. The field strengths from the ITU-R International Monitoring
System's summaries 391 and 392 are recorded as a check, not used for any value; no ITU document
is reproduced.

**Documents cited** (each fact's exact words and dates are in `src/data/transmitter-evidence.ts`):
- Regulators: Traficom, "Radioasematiedot", <https://opendata.traficom.fi/> (CC BY 4.0, see
  above); Ministério das Comunicações, broadcasting stations (extract of 28 August 2026),
  <https://www.gov.br/mcom/pt-br/acesso-a-informacao/dados-abertos>; MinTIC, Plan Técnico
  Nacional de Radiodifusión Sonora en AM, <https://mintic.gov.co/portal/715/articles-77536_plan_am.pdf>;
  IFT, resolution P/IFT/140716/398,
  <https://www.ift.org.mx/sites/default/files/conocenos/pleno/sesiones/acuerdoliga/pift140716398completo.pdf>.
- Operators: EBC via Agência Brasil and Jornal do Brasil (2024),
  <https://www.jb.com.br/ciencia-e-tecnologia/2024/03/1049075-parque-de-transmissoes-criado-ha-50-anos-democratiza-a-comunicacao.html>;
  HCJB, "Rendición de cuentas 2024",
  <https://hcjb.org/wp-content/uploads/2025/07/Rendicion-de-cuentas-2024-Version-Narrativa.pdf>;
  Reach Beyond (2017),
  <https://reachbeyond.org/content/news/read/legendary-broadcaster-in-ecuador-now-quiet-on-am-dial>;
  Rádio Voz Missionária, interview with its coordinator (dxing.info, 2020),
  <https://www.dxing.info/profiles/Voz_Missionaria.pdf>; Bible Voice Broadcasting, programme
  schedule winter 2026–27, <https://www.hagcm.org/_files/ugd/22d1db_7c995d70d0a744c4816791791016444a.pdf>;
  RealMix Radio, <https://realmix.fi/>; Radio Blacksmith Knoll, <https://rbsk6120.radio.am/>.
- Complementary: Wikipedia, "HCJB" and "Voice of Korea", <https://en.wikipedia.org/wiki/HCJB>,
  <https://en.wikipedia.org/wiki/Voice_of_Korea>; Radio World (2013),
  <https://www.radioworld.com/?p=44820>; SWLing Post: EBC's statements (2025),
  <https://swling.com/blog/2025/11/problems-and-temporary-changes-at-the-shortwave-transmitter-park-near-brasilia>,
  P. Walker's update (2026),
  <https://swling.com/blog/2026/09/update-radio-nacional-da-amzonias-shortwave-service/>, and
  D. Moore's visit to Radio Tarma (2019),
  <https://swling.com/blog/2019/02/guest-post-a-visit-to-radio-tarma/>; British DX Club, "Europe
  on Shortwave" (December 2026), <https://mail.bdxc.org.uk/europeSW.pdf>; Engineering Radio
  (2011), <https://www.engineeringradio.us/blog/?p=2137>; HTForum (2025),
  <https://htforum.net/goto/post?id=241951>; Mount Evelyn DX Report (R. Wagner, 2026),
  <https://medxr.blogspot.com/2026/01/the-changing-korean-broadcasting.html>; BCL News (2017,
  quoting Radio Northern Star), <https://bclnews.blogspot.com/2017/10/radio-northern-star-sw-from-norway.html>;
  withnews, satellite images of the Kujang site,
  <https://car.withnews.kr/military/voice-of-korea-23-towers-satellite>; ITU-R summaries of
  monitoring information, <https://www.itu.int/en/ITU-R/terrestrial/monitoring/RegMon/PDFfiles/392.pdf>.

The app's credits link each name to its document, and Wikipedia and SWLing Post, which are cited
for several pages, to their main pages.

**Removing them.** Deleting an entry from either file removes that fact;
`TX_MODEL_PIECES.citedFacts` (`src/propagation/model-pieces.ts`) switches off all powers and
antennas from cited facts.

### Documented suspensions

`src/data/suspensions.ts` records two stations whose shortwave transmitter is reported out of
service: its reason (in Spanish and English, shown in the app), dates and last known schedule.
`src/data/suspension-evidence.ts` (repository only) gives the sources, with title, URL, date and
a short quotation or paraphrase. Only facts are taken: whether and since when a transmitter is
out of service, the last log, and LRA36's 2024 schedule (days, times, frequency, mode and
language). No text or database is reproduced.

- Radio Nacional / RAE (A. Korol), quoted in: Hard-Core-DX, "Glenn Hauser logs May 26-27, 2025",
  <https://www.mail-archive.com/hard-core-dx@hard-core-dx.com/msg65771.html>; El Radioescucha
  (18 Jul 2024),
  <https://elradioescucha.net/2024/07/18/lra-36-radio-nacional-arcangel-san-gabriel-se-encuentra-fuera-de-servicio/>;
  Shortwave Central (28 May 2024),
  <http://mt-shortwave.blogspot.com/2024/05/lra-36-radio-nacional-arcangel-san.html>.
- British DX Club, DX Guides, Winter 2026/27: "Latin America and the Caribbean on Shortwave (and
  Antarctica)", <https://bdxc.org.uk/americaS.pdf>, and "Europe on Shortwave" (quoting Radio
  Northern Star), <https://mail.bdxc.org.uk/europeSW.pdf>.
- EiBi, season A24 (archive), <http://www.eibispace.de/archive/sked-a24.csv>, under EiBi's terms
  above.

### NOAA SWPC

Products used: `observed-solar-cycle-indices.json`, `predicted-solar-cycle.json`,
`f107_cm_flux.json`, `noaa-planetary-k-index-forecast.json` (with `noaa-planetary-k-index.json`
as fallback) from <https://services.swpc.noaa.gov/>.
Information produced by NOAA is in the public domain in the United States; NOAA requests
acknowledgement, which the app gives.

### DVOACAP (MIT License)

```
MIT License

Copyright (c) 2025 Alex Shovkoplyas

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### VOACAP (NTIA/ITS) — required acknowledgment

VOACAP was developed by NTIA's Institute for Telecommunication Sciences; "VOACAP is IONCAP
modified by USIA/VOA for broadcasting" (<https://its.ntia.gov/software/high-frequency/>). The
port and the coefficient files distributed here derive from it, via DVOACAP. NTIA's terms ask for
the following text to be kept, exactly, in copied or derivative works (from
<https://its.ntia.gov/software/high-frequency/voacap-propagation-model/>, retrieved 2026-12-18):

> Disclaimer: The downloads made available through links on this page contain software developed by NTIA. NTIA does not make any warranty of any kind, express, implied or statutory, including, without limitation, the implied warranty of merchantability, fitness for a particular purpose, non-infringement and data accuracy. NTIA does not warrant or make any representations regarding the use of the software or the results thereof, including but not limited to the correctness, accuracy, reliability or usefulness of the software or the results. You can use, copy, modify, and redistribute the NTIA-developed software upon your acceptance of these terms and conditions and upon your express agreement to provide appropriate acknowledgments of NTIA's ownership of and development of the software by keeping this exact text present in any copied or derivative works.

### VOACAP coefficient maps (NTIA/ITS)

`public/iono/month01.bin` … `month12.bin` hold DVOACAP's `DVoaData` coefficient files byte for
byte. DVOACAP's MIT licence covers its code; these data are not its author's work. Their ASCII
versions in DVOACAP (`DVoaData/InData/COEFF01.ASC` … `COEFF12.ASC`, `FOF2CCIR.ASC`) are
identical to the `itshfbc/coeffs` files of voacapl, which come from NTIA/ITS's VOACAP
distribution. The download on the VOACAP page quoted above holds only the Fortran source. The
readme of NTIA/ITS's HF propagation package (ICEPAC, VOACAP, REC533) carries this notice, which
voacapl also reproduces as the notice "included within the VOACAP distribution"
(<https://its.ntia.gov/media/38719/PCHFreadme.txt>, retrieved 2026-12-22):

> The software contained within was developed by an agency of the U.S. Government. NTIA/ITS has no objection to the use of this software for any purpose since it is not subject to copyright protection in the U.S.
>
> No warranty, expressed or implied, is made by NTIA/ITS or the U.S. Government as to the accuracy, suitability and functioning of the program and related material, nor shall the fact of distribution constitute any endorsement by the U.S. Government.

ITS's policy on intellectual property and open access
(<https://its.ntia.gov/about/scientific-integrity-and-open-access/>) lets works of the U.S.
Government be copied freely, with credit to ITS, and distinguishes them from third-party
material it includes, which keeps its owners' rights. Origin of the maps, as checked on
2026-12-22:

- **foF2 and M(3000)F2** (`XF2COF`, `XFM3CF`): the numerical maps of the CCIR Atlas of
  Ionospheric Characteristics (Report 340, CCIR Plenary Assembly, Oslo 1966). They were made at
  the National Bureau of Standards' laboratory in Boulder (later ITSA, now ITS), whose revised
  methods "have been used to produce a provisional Atlas of Ionospheric Characteristics" for
  that Assembly: W. B. Jones, R. P. Graham and M. Leftin, NBS Technical Note 337 (1966),
  <https://nvlpubs.nist.gov/nistpubs/Legacy/TN/nbstechnicalnote337.pdf>.
- **Atmospheric noise at 1 MHz** (`FAKP`, `FAKABP`): the maps of A. D. Spaulding and
  J. S. Washburn, NTIA Report 85-173 (ITS, 1985), Tables 7–30,
  <https://its.ntia.gov/publications/download/85-173.pdf>. They revise the CCIR Report 322
  maps and keep the form of D. L. Lucas and J. D. Harper, NBS Technical Note 318 (1965). The
  values α and β of Tables 7–9 are those of the January file.
- **Not traced individually:** the noise frequency-dependence and variability tables (`DUD`,
  `FAM`), the foE, foEs, foF1, F2-thickness and land/sea maps, and the empirical tables (MUF
  deciles, excess system loss, prediction errors). They are part of IONCAP and VOACAP,
  developed at ITS, but their individual sources have not been checked.

ITU-R Study Group 3 distributes the same foF2, M(3000)F2, sporadic-E median and noise
coefficients with ITURHFProp (<https://github.com/ITU-R-Study-Group-3/ITU-R-HF>,
`ITURHFProp/Data/COEFF01W.txt` …); they are also the data of Recommendations ITU-R P.1239 and
P.372. This site does not use the ITU's files or publications.

### DVOACAP source headers

The source files carry the header "Copyright (C) 2013-2025 Alex Shovkoplyas, VE3NEA". The
TypeScript port in `src/propagation/voacap/` is a derivative work; changes from DVOACAP are
listed in `docs/PROPAGATION_ENGINE.md`. The coefficient files are described above, under
"VOACAP coefficient maps".

### GeoNames (CC BY 4.0)

Data from GeoNames (<https://www.geonames.org/>), licensed under the Creative Commons
Attribution 4.0 License (<https://creativecommons.org/licenses/by/4.0/>). **Changes made:**
places of at least 1000 inhabitants, plus all populated places of Argentina except abandoned,
historical and destroyed ones and sections of places; reduced to name, ASCII name, a few alternate Latin
names of large places, first-level administrative division, country, coordinates and
population; places and divisions shown under a Spanish name chosen from GeoNames' Spanish
alternate names by rule, with a short list of corrections (see `scripts/lib/spanish-place-names.ts`),
and in the English version under the GeoNames name, with the Spanish spelling in Spanish-speaking
countries and a few corrections (see `scripts/lib/english-place-names.ts`);
split into search shards, indexed by every word of the name; the most populous place of each country is used as an
approximate country location when a schedule gives no transmitter site; one place per time zone,
chosen near the IANA time zone database's reference location, is the approximate location before
the device's position may be used.

### OpenStreetMap / timezone-boundary-builder (ODbL)

The time-zone lookup embeds boundaries derived from timezone-boundary-builder, which contains
information from OpenStreetMap, made available under the Open Database License (ODbL)
(<https://opendatacommons.org/licenses/odbl/>). © OpenStreetMap contributors.

### Twemoji (CC BY 4.0)

Flag graphics: Twemoji, © Twitter, Inc. and other contributors, licensed under CC BY 4.0
(<https://creativecommons.org/licenses/by/4.0/>), via the "Twemoji Country Flags" font of
`country-flag-emoji-polyfill` (code MIT, © 2022 TalkJS). The font is loaded only on systems
that cannot display flag emoji themselves (mainly Windows).

### Libraries and data bundled in the site

The site's scripts contain the code below, minified without its licence comments, so the
notices its licences require are reproduced here.

- **React, React DOM and scheduler** (19.3.1): Copyright (c) Meta Platforms, Inc. and affiliates.
  MIT License.
- **country-flag-emoji-polyfill** (0.1.10), the code: Copyright (c) 2022 TalkJS. MIT License.
  Its "Twemoji Country Flags" font is under CC BY 4.0 (see "Twemoji" above).
- **Vite** (8.4.4), whose build adds a small module-preload helper to the page's script:
  Copyright (c) 2019-present, VoidZero Inc. and Vite contributors. MIT License.

The MIT License, for each of the three with its copyright line above:

```
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

**world-atlas** (2.0.2): `public/geo/world.json` is drawn from its 1:50m land outlines, which
are Natural Earth data (public domain); the package is under the ISC License:

```
Copyright 2013-2019 Michael Bostock

Permission to use, copy, modify, and/or distribute this software for any purpose
with or without fee is hereby granted, provided that the above copyright notice
and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
THIS SOFTWARE.
```

### Fonts

No fonts are bundled: text uses the fonts installed on the device. The interface design follows
Google's Material Design 3 guidelines (<https://m3.material.io/>); no Material code or assets
are included.

## Sources investigated and NOT used

| Source | Finding | Status |
|---|---|---|
| **AOKI / NDXC** (Nagoya DX Club) | No terms of use found (footer: "Copyright Nagoya DXers Circle"). | **Not used.** Nothing is copied or redistributed. In December 2026 its B26 file was read once, offline, to compare its powers and azimuths with HFCC's; only the aggregate result (they coincide in 89 % of its records) is reported, in docs/DATA.md. |
| **ITURHFProp / ITU-R P.533** | The ITU-R grant covers implementations of the Recommendation. It does not clearly cover redistributing the large ITU-R data files in a public web app. A WASM build would also need large ionospheric map files. | **Not used.** The VOACAP/DVOACAP engine was chosen instead. No ITURHFProp code, data files or P.533 equations are used. For validation only, `validation/p533-observations.ts` runs a separately built ITURHFProp offline, as `validation/` does with voacapl; nothing of it is included in this repository or bundled. |
| Other shortwave websites | Restricted by the project's rules: no scraping or reproduction of their databases. | **Not used.** |

No restricted dataset is committed to this repository. The workflows never download AOKI data.
HFCC data is used only as described under "HFCC" above, WRMI's only as described under
"WRMI", and the other cited facts only as described under "Facts about individual transmitters"
and "Documented suspensions".

## Fuentes de datos y créditos

Esta sección resume en castellano la información de arriba. La app la muestra en
«Fuentes de datos y créditos».

- **Horarios de emisoras:** EiBi (Eike Bierwirth), <http://www.eibispace.de/>. Su autor permite
  descargar, usar, copiar y distribuir las listas, también dentro de otros programas.
- **Potencia, rumbo y antena de los transmisores:** horario público de la HFCC (High Frequency
  Coordination Conference), <http://www.hfcc.org/data/>. Se toman solo esos datos técnicos, y solo
  para las emisiones que también figuran en EiBi, con autorización expresa de la HFCC (21 de
  diciembre de 2026).
- **Programación y transmisores de WRMI:** WRMI (Radio Miami International), <https://wrmi.net/>.
  Frecuencias, horarios, días de emisión, idiomas, potencia y rumbo de las transmisiones desde
  Okeechobee (Florida), con autorización expresa de WRMI (diciembre de 2026). No se reproduce su
  planilla ni sus textos.
- **Datos técnicos adicionales de los transmisores:** licencias y registros de Traficom
  (Finlandia, licencia CC BY 4.0), del Ministério das Comunicações (Brasil), del MinTIC
  (Colombia) y del IFT (México); información publicada por EBC, HCJB, Rádio Voz Missionária,
  Bible Voice Broadcasting, RealMix y Radio Blacksmith Knoll. Como fuentes complementarias se
  consultan Wikipedia, Radio World, SWLing Post, British DX Club, Engineering Radio, HTForum y
  Mount Evelyn DX Report. Los documentos concretos figuran arriba, en "Documents cited".
- **Emisoras fuera de servicio:** estado de LRA36 Radio Nacional Arcángel San Gabriel según
  Radio Nacional (publicado en Hard-Core-DX y El Radioescucha) y el British DX Club; su horario de
  2024 según EiBi y Radio Nacional (Shortwave Central). Estado de Radio Northern Star según la
  emisora, citada por el British DX Club.
- **Actividad solar y geomagnética:** NOAA Space Weather Prediction Center (dominio público,
  Gobierno de EE. UU.).
- **Modelo de propagación:** VOACAP (NTIA/ITS, EE. UU.), basado en la versión DVOACAP de Alex
  Shovkoplyas (VE3NEA), adaptada a TypeScript. Código de DVOACAP bajo licencia MIT.
- **Mapas ionosféricos y de ruido radioeléctrico:** coeficientes del CCIR y del NTIA/ITS
  incluidos en la distribución de VOACAP.
- **Diagramas de radiación de las antenas transmisoras:** UIT (Unión Internacional de
  Telecomunicaciones), Recomendación UIT-R BS.705-2, <https://www.itu.int/rec/R-REC-BS.705/es>.
  Se implementan sus ecuaciones; no se reproduce texto, figuras ni tablas de la UIT.
- **Lugares del buscador:** GeoNames, licencia CC BY 4.0 (datos filtrados y reducidos).
- **Mapa:** Natural Earth (dominio público), a través del paquete world-atlas.
- **Zonas horarias:** tz-lookup (CC0), con límites de timezone-boundary-builder (datos de ©
  colaboradores de OpenStreetMap, ODbL), y la base de datos de zonas horarias de la IANA
  (dominio público).
- **Banderas:** fuente Twemoji Country Flags (gráficos Twemoji © Twitter, CC BY 4.0).
- **Tipografías:** se usan las del propio dispositivo; no se descarga ninguna.
- **No se usan** los datos de AOKI: sus condiciones de uso no están claras.

El código de Onda Corta tiene licencia MIT. Los datos conservan sus propias licencias.

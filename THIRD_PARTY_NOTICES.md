# Third-party notices

Onda Corta's own source code is MIT-licensed (see `LICENSE`). **That license does not cover
the data, fonts and other third-party material listed here**, which are distributed under
their own terms. This file records what is used, where it comes from, under which terms, and
which sources were investigated but are *not* used.

Last reviewed: 2026-12-19.

## Material included in the repository and the published site

| Material | Where | Source | Terms |
|---|---|---|---|
| Shortwave schedules | `public/data/schedule.json` (processed) | EiBi, Eike Bierwirth — <http://www.eibispace.de/> | Free use and redistribution (see below) |
| Solar and geomagnetic indices | `public/data/space-weather.json` | NOAA Space Weather Prediction Center — <https://www.swpc.noaa.gov/> | Public domain (U.S. Government work) |
| HF propagation engine | `src/propagation/voacap/` | DVOACAP by Alex Shovkoplyas, VE3NEA — <https://github.com/VE3NEA/DVOACAP> (commit `5acb7cea9a316a46f4576ec12516918afe900de5`) | MIT |
| Ionospheric and noise coefficient maps | `public/iono/month01.bin` … `month12.bin` | VOACAP (NTIA/ITS) data as redistributed in DVOACAP `DVoaData` | MIT (DVOACAP); originally U.S. Government work and CCIR/ITU-R numerical maps |
| VOACAP reference values for tests | `tests/fixtures/voacap-sampleio.json` | DVOACAP `SampleIO` | MIT |
| VOACAP reference values for tests | `tests/fixtures/voacapl-reference.json` | Output of voacapl 0.7.5 (the VOACAP Fortran program for Linux/macOS, J. A. Watson — <https://github.com/jawatson/voacapl>, commit `c12a98b348c39f36f2659b8b3aa97b86284c8a1d`) for circuits defined in `scripts/voacapl-reference.ts`. The program itself is not included. | VOACAP: U.S. Government work, not subject to copyright in the U.S. (NTIA/ITS disclaimer below); voacapl changes: CC0 |
| Place names for the location search | `public/geo/cities-*.json`, `public/geo/index.json`, `src/data/codes/country-centers.json` (processed) | GeoNames — <https://www.geonames.org/> (`cities1000`, `admin1CodesASCII`, country dump `AR`) | CC BY 4.0 |
| World land outlines | `public/geo/world.json` (processed) | Natural Earth 1:50m land, via the `world-atlas` package | Natural Earth: public domain; `world-atlas`: ISC |
| Time-zone boundaries | bundled from `@photostructure/tz-lookup` | tz-lookup, data from timezone-boundary-builder | Package: CC0-1.0; boundary data derived from OpenStreetMap (ODbL) |
| Country-flag font | bundled from `country-flag-emoji-polyfill` | Twemoji Country Flags | Code: MIT (© 2022 TalkJS); flag artwork: Twemoji © Twitter, CC BY 4.0 |
| Libraries | bundled | React, React DOM | MIT |

Build-time tools (Vite, TypeScript, Vitest, tsx, topojson-client) are not distributed with the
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
observations. Onda Corta relies on the EiBi author's explicit grant for *his lists*. It does
not download, read or redistribute HFCC files. Whether a third party keeps any rights in facts
that EiBi took from HFCC is not something this project can determine. Individual schedule
facts (frequency, time, station) are generally not protected as such. If this matters for
your use, ask EiBi or HFCC directly.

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

### DVOACAP source headers

The source files carry the header "Copyright (C) 2013-2025 Alex Shovkoplyas, VE3NEA". The
TypeScript port in `src/propagation/voacap/` is a derivative work; changes from DVOACAP are
listed in `docs/PROPAGATION_ENGINE.md`. The coefficient files originate from VOACAP, developed
by NTIA/ITS for the Voice of America (a U.S. Government work), and contain the CCIR Report 340
(Oslo) foF2/M(3000)F2 numerical maps and the CCIR Report 322 atmospheric-noise maps.

### GeoNames (CC BY 4.0)

Data from GeoNames (<https://www.geonames.org/>), licensed under the Creative Commons
Attribution 4.0 License (<https://creativecommons.org/licenses/by/4.0/>). **Changes made:**
places of at least 1000 inhabitants, plus all populated places of Argentina except abandoned,
historical and destroyed ones and sections of places; reduced to name, ASCII name, a few alternate Latin
names of large places, first-level administrative division, country, coordinates and
population; split into search shards, indexed by every word of the name; the most populous place of each country is used as an
approximate country location when a schedule gives no transmitter site.

### OpenStreetMap / timezone-boundary-builder (ODbL)

The time-zone lookup embeds boundaries derived from timezone-boundary-builder, which contains
information from OpenStreetMap, made available under the Open Database License (ODbL)
(<https://opendatacommons.org/licenses/odbl/>). © OpenStreetMap contributors.

### Twemoji (CC BY 4.0)

Flag graphics: Twemoji, © Twitter, Inc. and other contributors, licensed under CC BY 4.0
(<https://creativecommons.org/licenses/by/4.0/>), via the "Twemoji Country Flags" font of
`country-flag-emoji-polyfill` (code MIT, © 2022 TalkJS). The font is loaded only on systems
that cannot display flag emoji themselves (mainly Windows).

### Fonts

No fonts are bundled: text uses the fonts installed on the device. The interface design follows
Google's Material Design 3 guidelines (<https://m3.material.io/>); no Material code or assets
are included.

## Sources investigated and NOT used

| Source | Finding | Status |
|---|---|---|
| **HFCC** public schedules (hfcc.org, e.g. B26 `b26allx2.zip`) | The data pages say the files are public, but the site states "© HFCC 1999-2026 All Rights Reserved" and gives no license for redistribution or reuse in third-party software. HFCC data would add transmitter power, azimuth and exact sites. | **Not used. Needs written permission from HFCC** before any HFCC-derived data can be committed or published. The owner's approval does not replace that permission. |
| **AOKI / NDXC** (Nagoya DX Club) | No terms of use found; pages are marked `noindex`. | **Not used, and not scraped.** |
| **ITURHFProp / ITU-R P.533** | The ITU-R grant covers implementations of the Recommendation. It does not clearly cover redistributing the large ITU-R data files in a public web app. A WASM build would also need large ionospheric map files. | **Engine and data not used.** The VOACAP/DVOACAP engine was chosen instead. Only two published equations of Recommendation ITU-R P.533-14 (eqs. 25–26, the "above-the-MUF" loss) are implemented, in `src/propagation/availability.ts`; no ITURHFProp code or data files are used. |
| Other shortwave websites | Restricted by the project's rules: no scraping or reproduction of their databases. | **Not used.** |

No restricted dataset is committed to this repository. The workflows never download HFCC or
AOKI data.

## Fuentes de datos y créditos

Esta sección resume en castellano la información de arriba. La app la muestra en
«Fuentes de datos y créditos».

- **Horarios de emisoras:** EiBi (Eike Bierwirth), <http://www.eibispace.de/>. Su autor permite
  descargar, usar, copiar y distribuir las listas, también dentro de otros programas.
- **Actividad solar y geomagnética:** NOAA Space Weather Prediction Center (dominio público,
  Gobierno de EE. UU.).
- **Modelo de propagación:** VOACAP (NTIA/ITS, Gobierno de EE. UU.), en la versión DVOACAP de
  Alex Shovkoplyas (VE3NEA), licencia MIT, adaptada a TypeScript. Incluye los mapas
  ionosféricos y de ruido numéricos del CCIR.
- **Lugares del buscador:** GeoNames, licencia CC BY 4.0 (datos filtrados y reducidos).
- **Mapa:** Natural Earth (dominio público), a través del paquete world-atlas.
- **Zonas horarias:** tz-lookup (CC0), con límites de timezone-boundary-builder (datos de ©
  colaboradores de OpenStreetMap, ODbL).
- **Banderas en Windows:** fuente Twemoji Country Flags (gráficos Twemoji © Twitter, CC BY 4.0).
- **Tipografías:** se usan las del propio dispositivo; no se descarga ninguna.
- **No se usan** los datos de HFCC ni de AOKI: sus condiciones de redistribución no están
  claras y haría falta el permiso de sus titulares.

El código de Onda Corta tiene licencia MIT. Los datos conservan sus propias licencias.

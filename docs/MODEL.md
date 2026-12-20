# Reception model

This document explains how Onda Corta estimates whether a transmission can be heard. It
covers the assumptions, thresholds and known limitations. The propagation engine itself (a
TypeScript port of VOACAP via DVOACAP) is documented in
[PROPAGATION_ENGINE.md](PROPAGATION_ENGINE.md).

## Pipeline

1. **Select** the transmissions on air at the chosen time, from the schedule (`src/ranking/rank.ts`):
   - 2–30 MHz only;
   - ordinary AM broadcasts by default, with other categories behind the advanced switch;
   - day and validity rules evaluated in UTC on the start day, including transmissions that
     cross midnight;
   - by default, only listings that are probably on air and whose transmitter location is
     known (next section). The others are shown on request.
2. **Propagate** (`src/worker/engine-host.ts`). For each transmitter site, run VOACAP method 30
   once per site at a reference of 1 kW with an isotropic antenna, for all frequencies on air
   from that site:
   - receiver: the user's location;
   - month and hour: the chosen time;
   - sunspot number: R12 as described below.

   Paths longer than 15,000 km are also evaluated by the long path.
3. **Adjust per transmission** (`src/propagation/reception.ts`). The VOACAP link budget is
   linear in dB, so each transmission's value is the reference result plus:
   - `10·log10(P / 1 kW)`;
   - the transmitting antenna's gain toward the receiver, along the path actually used.

   The better of short and long path is kept.
4. **Tonight's distribution** (`src/propagation/availability.ts`). The VOACAP result describes a
   night on which the ionosphere supports the path. It is combined with the probability that it
   does not (VOACAP's MUFday) and with the uncertainty of an assumed transmitter power (next
   sections), giving tonight's median SNR, deciles and reliability.
5. **Group and rank.** Simultaneous transmissions of the same station in the same language form
   one programme, and its best frequency is shown first. Programmes are sorted by tonight's
   predicted median SNR. **Distance is never a ranking criterion.**
6. **Language changes** (`src/ranking/languages.ts`). EiBi lists each time slot with its
   language, and many stations run several languages back to back on one frequency. If the
   station continues on the same frequency in another language when the current run ends (at
   once or within 5 minutes), the card says so ("Cambia a castellano a las 22:30") instead of
   "Hasta las 22:30". The following slot is taken on the actual date, so weekday-dependent
   schedules are respected; a slot from the same transmitter site is preferred; nothing is
   announced if the candidates disagree or if the following slot would itself be hidden
   (irregular, unconfirmed, unknown site). The details sheet lists the languages on the
   selected frequency for the next 24 hours, with uncertain slots labelled. With the
   "En castellano" filter, a programme in another language is listed too if one of its
   frequencies switches to Spanish within 60 minutes (`SWITCH_SOON_MIN`), shown on that frequency.
7. **24-hour forecast** (`EngineHost.forecast`). The details sheet shows one bar per hour for
   the selected frequency, evaluated at the middle of each hour. An hour counts as on air if any
   slot of the same station, frequency and language covers it, the same rule the card uses for
   "Hasta las …": EiBi often splits one broadcast into several slots, sometimes from different
   transmitter sites. That hour is predicted from the transmitter of the slot on air. Off-air
   hours (dark grey) show the prediction for the selected slot's transmitter, as if it were
   on air.

Everything runs in a Web Worker. Results are cached per site, location, month, R12, quarter
hour and noise setting. A full ranking of the ~8,000-entry schedule takes about 50–100 ms on
a laptop.

## On air, and where from: kept apart from reception

The reception estimate answers one question: *if this transmitter is on air, how well would it
be heard here?* Two questions come before it, and the schedule can answer them only in part
(`src/ranking/certainty.ts`):

| Question | Evidence in EiBi | Status |
|---|---|---|
| Is it on air? | Day field `irr`, `tent` or `test` | `irregular` |
| | Last confirmed log (`[MMYY]`) more than 24 months ago | `unconfirmed` |
| | One of more than 3 frequencies the station lists around the clock from one site, never confirmed | `unconfirmed` (looks like a registration) |
| Which station is it? | Another station listed on the same transmitter and frequency, overlapping for ≥ 1 h, neither inside the other's slot | `conflict` (shown, labelled "Sin confirmar") |
| Where is the transmitter? | Site code `xx` ("unknown site"), or a country with no listed sites | location unknown |
| | Only the country given, and its listed sites spread more than 500 km from their mean | location unknown |

- **By default only listings that pass both questions are shown.** The switch "Mostrar también
  emisoras inciertas" (Opciones avanzadas) adds the others. They are labelled on the card
  ("Horario irregular", "Sin confirmar", "Transmisor sin ubicar") and explained in the details.
- **No penalty is mixed into the SNR.** An irregular station keeps the reception estimate it
  would have if it were on air. A station whose transmitter location is unknown gets **no**
  estimate: a path from a guessed point (for instance the middle of a country) can be wrong by
  thousands of kilometres and, combined with a beam inferred from the target area, can point
  a full-gain antenna straight at the listener.
- **Contradictions inside the schedule.** One carrier can take only one programme, so two
  stations listed on the same transmitter, frequency and hours cannot both be right. In B26 this
  happens twice (5900 kHz at Kostinbrod: Iran International and Brother Stair; 6140 kHz at
  Junglinster). The frequency is in use, so both stay in the list with the "Sin confirmar" label
  and a note naming the other station. A short programme inside another station's longer slot
  is normal time-brokering (for example Mystery for Joy inside Channel 292) and is not flagged.
- **Registrations.** A station listed around the clock on more frequencies at once than any
  operator plausibly runs from one site (more than 3; a Dutch hobby station lists 19, while the
  largest real operator in the data, a former 14-transmitter international site, lists 3) is
  probably listing registered frequencies. Its unconfirmed entries are treated as unconfirmed;
  any entry a listener confirmed stays.
- The 24-month threshold is deliberately loose. EiBi does not refresh the marker for routine
  stations, so stations certainly on air (Radio Habana Cuba, KBS World Radio) carry markers 12
  to 23 months old. Entries older than 24 months are mostly closed services.

## Quantities (kept distinct)

| Quantity | Meaning | Where shown |
|---|---|---|
| `supportedSnrDb` | VOACAP monthly-median SNR in 5 kHz, adjusted for power and antenna: a night when the ionosphere supports the path | `diagnose-cli` |
| `snrDb` | Tonight's median SNR in the 5 kHz AM bandwidth (supported and unsupported nights, power uncertainty) | Ranking, categories, Datos técnicos |
| `snrDbHz` | The same in 1 Hz: `snrDb + 37.0` | Datos técnicos |
| deciles | Spread of tonight's SNR distribution | Datos técnicos |
| `reliability` | Probability that tonight's SNR reaches the "Regular" threshold | Datos técnicos |
| `signalDbw`, `fieldDbuV` | Received power and field strength on the median night | Datos técnicos |
| quality category | Label derived from `snrDb` (table below) | Cards and details |

The quality category is a heuristic label on top of a physical quantity. It is not a
probability.

## Tonight's distribution: path availability and unknown power

VOACAP describes each hour of the month by a median SNR, its day-to-day deciles (a two-piece
normal distribution) and, separately, **MUFday**: the fraction of days on which the working
frequency is below the path MUF. VOACAP's own reliability uses only the SNR deciles, and its
median turns the chance of an unsupported day into a modest extra loss (`−10·log10 P` per hop,
and up to 24 dB more only when MUFday < 10⁻⁴). That fits a link that is somewhat weaker on bad
days. It does not fit a short path at night, where on most days the frequency is above the MUF
and the receiver sits in the skip zone: HCJB on 3995 kHz, 433 km from Heidelberg at 21:30 UTC in
December, is supported on one night in three (MUFday 0.34), yet VOACAP's distribution gave a
reliability of 100 %.

`src/propagation/availability.ts` therefore treats tonight as one of two cases:

| Case | Probability | SNR distribution |
|---|---|---|
| The ionosphere supports the path | MUFday | VOACAP's (median and deciles) |
| The frequency is above tonight's MUF | 1 − MUFday | The same, lowered by the **above-the-MUF loss** of ITU-R P.533-14: `36·√(f/fb − 1)` dB for F2 modes (eq. 26, at most 62 dB) and `130·(f/fb − 1)²` dB for E modes (eq. 25, at most 81 dB) |

- `f/fb` is the median ratio of the frequency to the MUF over the nights on which the MUF is
  below it. The MUF is taken as normally distributed around VOACAP's median, with the spread
  that reproduces VOACAP's MUFday (15 % of the median when it cannot be recovered, the
  night-time value of ITU-R P.1239).
- The categories, the ranking and the reliability use the median, deciles and exceedance
  probability of this mixture.
- Nothing is fitted to observations: the weights are VOACAP's, the loss is P.533's. VOACAP's
  median is kept as the supported-night value although it already contains its own allowance
  for unsupported days, so the result is never more optimistic than VOACAP alone.
- Consistency check: with 20 dB of margin, the P.533 loss leaves a link usable up to
  `f/fb = 1 + (20/36)² ≈ 1.3`, which matches the night-time ratio of operational to basic MUF
  in ITU-R P.1240-2, Table 1 (1.30–1.35). A strong signal slightly above the median MUF can
  therefore still be heard (Radio Romania International on 7250 kHz at f/MUF 1.06 was).

**Unknown power.** When no source gives the transmitter power it is described as a range, not a
number (`POWER_PRIORS` in `src/propagation/antenna.ts`, below). Its standard deviation in dB is
added in quadrature to the day-to-day spread. The median is unchanged, but a marginal link
whose power is only guessed gets a less certain estimate.

## Quality categories

Median SNR in 5 kHz (`QUALITY_THRESHOLDS_DB`):

| Category | SNR (dB, 5 kHz) | Listening description |
|---|---|---|
| Excelente | ≥ 37 | ≈ 74 dB-Hz, at or above the ~73 dB-Hz planning value VOACAP/ITU use for AM broadcasting; like a strong regional station |
| Muy buena | 27 – 37 | Clean listening; noise only noticeable in pauses |
| Buena | 17 – 27 | Comfortable listening with some background noise |
| Regular | 9 – 17 | Speech understandable through noise and fading |
| Débil | 3 – 9 | Audible with effort; a better antenna or a quieter spot helps |
| Improbable | < 3, or no propagation mode | Hidden by default ("Mostrar también … improbable") |

These descriptions follow the usual subjective grading of AM reception (the SINPO "O" scale).
They are approximate. Values below −40 dB are displayed as "menos de −40 dB": VOACAP keeps
adding absorption for modes that are practically blocked, so such numbers have no further
meaning.

## Assumptions

### Receiver

- **Antenna:** a portable receiver such as the XHDATA D-808 on its telescopic whip, modelled as
  an isotropic antenna (0 dBi). At HF, reception is normally limited by **external** noise.
  A short whip lowers signal and external noise by about the same amount, so the SNR is
  roughly independent of antenna efficiency. This breaks down on the highest bands in very
  quiet places, where the receiver's own noise may dominate; there the model is optimistic.
- **Bandwidth:** 5 kHz (typical narrow AM filter).
- **Man-made noise** at 3 MHz (VOACAP/ITU-R P.372 categories; "Opciones avanzadas" → "Ruido eléctrico en tu zona"):

  | Setting | dBW/Hz at 3 MHz |
  |---|---|
  | Campo, muy tranquilo | −163.6 |
  | Rural | −150 |
  | Barrio residencial (default) | −145 |
  | Ciudad | −140.4 |

  Atmospheric noise (CCIR 322 maps, by season and local time) and galactic noise are added
  by VOACAP.

### Transmitter

Openly licensed schedules (EiBi) give the target area but not the antenna, azimuth or power.
The model uses source values when they exist. Otherwise:

- **Antenna** (`src/propagation/antenna.ts`):
  - With an azimuth from a source, or a compass target such as "NE": a directional curtain
    array of 17 dBi, 50° half-power beamwidth, gain `−12·(Δ/50°)²` dB off-axis, and a floor at
    −20 dB (typical front-to-back ratio, ITU-R BS.705).
  - With a target area farther than 1,500 km: the same directional pattern, aimed at a
    representative point of the area.
  - Domestic, worldwide, unknown or nearby targets: non-directional, 2 dBi.
  - **Stations beamed elsewhere are never excluded.** The −20 dB floor keeps them in the
    ranking, and they can rank high when the ionosphere favours them.
- **Power**, when unknown, is a log-normal range by kind of service (median, ±1σ):
  - international (directional antenna, or clandestine): 100 kW, ±5 dB (≈ 30–300 kW);
  - regional (non-directional, domestic or leased abroad): 10 kW, ±10 dB (1–100 kW);
  - pirate: 0.1 kW, ±10 dB (10 W–1 kW).

  The details show the median as "no informada (el cálculo supone …)". Leasing a transmitter
  abroad was formerly taken to mean 100 kW; it says nothing about size (HCJB's 1 kW site at
  Weenermoor and the 300 kW site at Woofferton both host foreign broadcasters), so only a
  directional antenna now implies an international-size transmitter.
  - EiBi has no power field, so this is the largest remaining uncertainty, in both directions:
    small private stations that rent no big transmitter (for example HCJB's site at Weenermoor,
    a few kW) are overestimated by 10–20 dB, and 250–500 kW broadcasters transmitting from home
    to a nearby region (Radio Romania International to Southern Europe) are underestimated by
    about 15 dB.
  - Proxies for power were tested on the B26 data and rejected: the number of frequencies a site
    uses at once, and the number of broadcasters it hosts, do not separate hobby sites from
    high-power ones (a Dutch hobby site lists 20 simultaneous frequencies; BBC's and VOA's
    250 kW relays in Oman and Botswana host one broadcaster each).
- **Site:**
  - When EiBi names one, its coordinates are used.
  - When EiBi gives only a country, the mean of that country's listed sites is used, with the
    largest distance to any of them recorded as its uncertainty. It is used for propagation
    only if that radius is at most 500 km (Taiwan 188 km, Kuwait 23 km, the Netherlands 137 km;
    not China, Russia, the USA or Chile). The details say "Ubicación aproximada, hasta … de
    error".
  - Site code `xx`, or a country with no listed sites: location unknown, no estimate (see
    above).

### Solar activity

The CCIR maps are parameterised by R12, the 12-month smoothed sunspot number on the original
(version 1) scale. Current SILSO/NOAA sunspot numbers use version 2, which runs about 40%
higher. To avoid mixing scales, R12 is derived from the 10.7 cm solar flux with the ITU-R P.371
relation `Φ12 = 63.7 + 0.728·R12 + 0.00089·R12²`, which was fitted on the version-1 scale.
Order of preference (`src/spaceweather/index.ts`):

1. measured 90-day mean F10.7, for dates within 45 days of the measurement;
2. NOAA SWPC predicted smoothed F10.7 for that month, or the nearest predicted month within 6 months;
3. mean of the last observed monthly F10.7 values;
4. if nothing is available: **R12 = 50**, labelled as an assumption.

The basis used is shown in "Datos técnicos". Kp is shown for information: the value for the
3-hour interval of the chosen time, measured, estimated or forecast by NOAA (forecasts are
marked "previsto"). Snapshots are refreshed once a day, and NOAA's forecast covers three days,
so a value exists for "now" and for later times. NOAA labels the rest of the current day
"estimated"; values for intervals that start after the download are treated as forecasts.

A storm notice is displayed from Kp 5− (4.67), which NOAA already counts as a G1 (minor) storm
(`STORM_MIN_KP`):

- for the current time: "Hay una tormenta geomagnética leve en curso (índice Kp 5,3); se
  pronostica que siga hasta las 22:00", or "Se pronostica una tormenta geomagnética leve hasta
  mañana a las 07:00" for a forecast;
- for a storm forecast to start within 24 hours (`STORM_LOOKAHEAD_H`): "Se pronostica una
  tormenta geomagnética leve desde las 19:00 hasta mañana a las 07:00 (índice Kp previsto:
  hasta 5,0)…".

The storm is qualified with NOAA's G scale (`geomagneticScale`): leve (G1, Kp 5), moderada (G2,
Kp 6), fuerte (G3, Kp 7), severa (G4, Kp 8 to 9−), extrema (G5, Kp 9), from the highest Kp
forecast, or from the current Kp for a storm under way. The end is where Kp drops below 5−; it
is left out when the storm lasts until the end of NOAA's forecast. The notice follows the actual time, also while a later time is shown ("Más tarde"),
and changes as the clock moves; the Kp in "Datos técnicos" is the one for the time shown.

Storms are **not** modelled: VOACAP predicts monthly medians, so the ranking and the estimates
do not change.

## Validation

- The engine reproduces DVOACAP's sample outputs and the original VOACAP 12.0722A output to
  the printed precision: 3 circuits × 240 predictions (see PROPAGATION_ENGINE.md).
- Physics sanity tests cover:
  - day/night behaviour, and frequencies above the MUF;
  - D-layer absorption falling with frequency;
  - +10 dB for 10× power;
  - noise ordering;
  - polar, all-sea, antipodal and NVIS paths.
- End-to-end tests (`tests/engine.test.ts`) check:
  - finite estimates at the poles, the antimeridian, open sea and the antipodes;
  - grouping that prefers a propagating frequency over one above the MUF;
  - entries with unknown sites;
  - operation without space-weather data.
- `scripts/diagnose-cli.ts` prints every step of the estimate for chosen stations (schedule
  status, site and its precision, antenna and power assumptions, the VOACAP reference result and
  the final SNR), including listings hidden by default.
- **Case study: Heidelberg, 18 December 2026, 21:23 UTC.** A listener reported that the two
  top-ranked stations, Indy Radio (6931 kHz) and Radio Europa (5835 kHz), could not be heard.
  The diagnosis found:
  - both listed in EiBi with site `xx` (unknown). The model had placed them at the centre of
    Spain and of Ukraine. Indy Radio actually transmits with about 15 W, probably from the
    Canary Islands (HFUnderground wiki), 1,500 km from the assumed point;
  - from those points, the target "Eu" lay just over 1,500 km away, so a 17 dBi beam was aimed
    straight at Heidelberg, and an assumed 100 kW was applied: together +37 dB over 1 kW
    isotropic, against roughly −18 dB for the real 15 W;
  - Indy Radio is also marked `irr` and was treated as on air all day;
  - power units, the dB arithmetic, the VOACAP path (1F2, MUF 7.2–7.4 MHz) and the ranking
    itself were correct; the two stations were not merged with others of similar names (Radio
    Europa from the Netherlands is a separate station).

  Fixes: the on-air and location rules above. A second, independent bug was found during the
  check: EiBi keeps both daylight-saving variants of some schedules in one file (persistence
  codes 4 = winter only, 5 = summer only), and the summer-only rows (345 in B26) were being
  shown in winter; see DATA.md. After the fixes the top of the list at that time is Voice of
  Turkey 5980, KBS World Radio via Woofferton 3955, Kostinbrod 5900, HCJB Weenermoor 3995,
  Radio Romania International 6030, China Radio International on 7 MHz and the German and
  Dutch 75 m stations, which agrees with common listening experience in Germany.
  It has not been compared with measurements from online receivers.
- **Case study, part 2: Heidelberg, 18 December 2026, 21:30–22:00 UTC**, XHDATA D-808 on its
  whip. Identities are the schedule's, not confirmed on air. MUFday and tonight's figures are
  for the time of listening, after the changes described in "Tonight's distribution".

  | kHz | Listing | Path | MUFday | Before (VOACAP only) | After | Heard |
  |---|---|---|---|---|---|---|
  | 3955 | KBS World Radio (French) via Woofferton | 861 km | 0.81 | Excelente, 100 % | Excelente, 95 % | yes |
  | 3965 | World Music Radio, Hvidovre | 741 km | 0.73 | Excelente, 99 % | Excelente, 96 % | yes |
  | 5900 | Iran International / Brother Stair, Kostinbrod (same carrier) | 1335 km | 0.85 | Excelente, 100 % | Excelente, labelled "Sin confirmar" | yes |
  | 7250 | Radio Romania International, Tiganesti | 1412 km | 0.40 | Excelente, 100 % | Excelente, 99 % | yes |
  | 7445 | China Radio International, Urumqi | 5712 km | 0.99 | Excelente, 100 % | Excelente, 100 % | yes |
  | 9600 | China Radio International, Kashi | 5266 km | 0.72 | Excelente, 94 % | Muy buena, 92 % | yes |
  | 3995 | HCJB, Weenermoor (about 1 kW) | 433 km | 0.34 | Excelente, 100 % | Buena, 83 % | no (twice) |
  | 3265 | SunDance Radio, Nijmegen (hobby station) | 338 km | 0.72 | Excelente, 99 % | Excelente, 97 % | no |
  | 11975 | China Radio International via Mali (Kati, near Bamako) | 4356 km | 0.77 | Excelente, 97 % | Excelente, 95 % | no |
  | 5835, 6931 | Radio Europa, Indy Radio (site unknown) | — | — | hidden | hidden | no |

  - The availability term moves the skip-zone case (HCJB) from the top of the list to "Buena".
    It is still predicted audible because P.533's above-the-MUF loss is gentle; its real power
    (reportedly about 1 kW, 10 dB below the regional median) is not in the data.
  - The other two misses are not propagation: CRI on 9600 kHz from Kashi had the same predicted
    margin as CRI on 11975 kHz from Mali and was heard; World Music Radio had the same path
    availability as SunDance Radio and was heard. The difference is on the transmitter side
    (power, or not on air: the Mali relay has a history of outages), which the schedule does
    not record. Only measured or published transmitter data would separate them.
  - One night is not a calibration. The changes above were derived from published methods and
    VOACAP's own outputs, not tuned to these observations.
- Plausibility checks with `scripts/rank-cli.ts` for Mar del Plata and Berlin give rankings that
  agree with common listening experience:
  - **Evening in Mar del Plata:** Brazilian and Cuban stations, REE Noblejas, and relays via
    WRMI and Cuba near the top.
  - **Midday in summer:** high absorption leaves few stations above "Débil".
  - **Evening in Berlin:** European 41/49 m stations dominate.

## Limitations

- **Monthly medians.** No real-time ionospheric data, sporadic E, storms or solar flares.
- **Missing transmitter data.** Without power and azimuth, absolute levels can be off by
  ±10 dB or more, e.g. 300–500 kW broadcasters are assumed to be 100 kW and 1 kW private
  stations 10 kW. The power ranges widen the estimate accordingly but cannot tell such stations
  apart.
- **Above-the-MUF loss is a median relation.** P.533's eq. 26 was derived largely from oblique
  paths; inside the skip zone of a short path the real loss on a closed night may be larger.
- **Interference is not modelled:** co-channel stations, adjacent channels and jamming.
  Two stations on the same frequency are ranked independently.
- **Schedules change without notice.** EiBi marks the month an entry was last confirmed; the
  details show it, and entries not confirmed for over 24 months are hidden by default. A
  station can still be off the air when the schedule says otherwise.
- **The receiving antenna and local noise vary a lot**, hence the disclaimer: "La recepción es
  estimada y puede variar según la antena, el entorno y las condiciones de propagación."

## Possible improvements

- **HFCC data** (power, azimuth, antenna type) would remove the largest uncertainty. It needs
  permission from HFCC (see THIRD_PARTY_NOTICES.md).
- **A small table of transmitter-site powers**, each value with a cited public source, for the
  sites EiBi uses most (Woofferton, Nauen, Issoudun, Tiganesti, Kostinbrod, Weenermoor …).
- **ITU-R P.533 (ITURHFProp)** as an alternative engine, if its data terms allow it.
- **Co-channel conflict notes** in the details view.

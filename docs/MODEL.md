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
4. **SNR distribution** (`snrDistribution` in `src/propagation/reception.ts`). VOACAP gives the
   monthly-median SNR and its day-to-day deciles, which already include VOACAP's allowance for
   days on which the frequency is above the MUF. The deciles are widened by the uncertainty of an
   assumed transmitter power (next sections), giving the median SNR, deciles and reliability.
5. **Group and rank.** Simultaneous transmissions of the same station in the same language form
   one programme, and its best frequency is shown first. Programmes are sorted by the predicted
   median SNR. **Distance is never a ranking criterion.**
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
   the selected frequency, its height evaluated at the middle of each hour. A bar is coloured
   across the minutes when the station is on that frequency, in any language (same station,
   frequency and category): what a listener tuned to it hears. This follows back-to-back slots
   (EiBi often splits one broadcast into several, sometimes from different transmitter sites)
   and language changes. A station that alternates two languages every 30 minutes (VOA Radio
   Ashna on 12140 kHz, Dari and Pashto) therefore fills its bars, where a single check at the
   middle of the hour had shown the selected language's half-hours as off air; a lone
   half-hour slot fills half of its bar. An hour is predicted from the transmitter of a slot on
   air during it, of the same programme if there is one. Off-air hours and minutes (dark grey)
   show the prediction for the selected slot's transmitter, as if it were on air.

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
| `snrDb` | VOACAP's monthly-median SNR in the 5 kHz AM bandwidth, adjusted for power and antenna | Ranking, categories, Datos técnicos |
| `snrDbHz` | The same in 1 Hz: `snrDb + 37.0` | Datos técnicos |
| deciles | VOACAP's day-to-day deciles, widened by the power uncertainty | Datos técnicos |
| `reliability` | Probability that the SNR reaches the "Regular" threshold, from the same distribution | Datos técnicos |
| `signalDbw`, `fieldDbuV` | Received power and field strength on the median night | Datos técnicos |
| quality category | Label derived from `snrDb` (table below) | Cards and details |

The quality category is a heuristic label on top of a physical quantity. It is not a
probability.

## SNR distribution: VOACAP's statistics and unknown power

VOACAP describes each hour of the month by a median SNR and its day-to-day deciles (a two-piece
normal distribution); the reliability is the probability that this distribution exceeds the
"Regular" threshold. **MUFday**, the fraction of days on which the frequency is below the MUF of
a mode, enters these statistics directly. For a mode of n hops whose ray meets the layer with
secant s:

- the median loss grows by `n·s·10·log10(1/MUFday)` dB, plus up to 24 dB more when
  MUFday < 10⁻⁴. With n·s = 1 this is exactly how much the mean power falls if the unsupported
  days carry no signal; because MUFday falls like the tail of a normal distribution, the penalty
  grows roughly with (f/MUF − 1)² far above the MUF;
- the lower decile grows by the difference between that term with the MUF at its lower decile
  and with the MUF at its median (the decile is capped at 25 dB), and the upper decile likewise
  with the MUF at its upper decile. This is VOACAP's representation of the night-to-night spread
  of the MUF.

The estimate uses this distribution as it is. Close to the MUF it describes a link that is
weaker and more variable rather than a night that is simply open or closed; at 1.3 × MUF VOACAP
gives 10–25 dB of loss on the circuits checked, and at 2–3 × MUF (where almost no day is
supported) 50–110 dB, so skip-zone frequencies come out as improbable.

**An extra above-the-MUF term was tried and removed.** From 18 to 20 December 2026 (`04eec34`)
the estimate mixed two cases: VOACAP's distribution with probability MUFday, and the same lowered
by the above-the-MUF loss of ITU-R P.533-14 (eq. 26, `36·√(f/fb − 1)` dB) otherwise. An audit
against VOACAP's own terms showed that this counted the unsupported days twice: VOACAP's median
and lower decile already contain them, and the P.533 loss is itself a monthly-median relation
(0 dB at the median MUF, although half the days are then unsupported). On the circuits checked
the mixture was 8–20 dB more pessimistic than VOACAP between 1.0 and 1.3 × MUF (at the median
MUF 11–14 dB below the supported level, against VOACAP's 3–6 dB and P.533's 0 dB). Without the
double counting, the two-case model came within about 3 dB of VOACAP's median wherever
MUFday > 10⁻³ (715 Heidelberg circuits), at the cost of extra assumptions, and was more
optimistic than VOACAP deep in the skip zone. No observation favoured it, so VOACAP's
distribution is used unchanged.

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

EiBi gives the target area but not the antenna, azimuth or power. For about 80 % of the
broadcasts (54 % including Sound of Hope's 1,620 entries), the HFCC public schedule gives them
(`technicalSource: "hfcc"`; matching in DATA.md, "Transmitter parameters"). The model uses
source values when they exist. Otherwise it falls back to the assumptions below.

- **Antenna** (`src/propagation/antenna.ts`):
  - With an ITU antenna code from the source, its type (`src/data/codes/antenna-codes.ts`,
    after the ITU antenna-code list based on ITU-R BS.705) decides the horizontal pattern:
    - curtains with reflector, log-periodic, rhombic and Yagi antennas: directional, along the
      source azimuth;
    - curtains without reflector (CH): the same lobe forwards and backwards, 3 dB lower
      (14 dBi), since each lobe carries half the power;
    - tropical arrays, quadrants, crossed dipoles and monopoles: non-directional, 2 dBi.

    A directional antenna whose source gives azimuth 0 (the format's value for
    "non-directional") is treated as having no documented direction.
    Only the type is used so far, not the size: the gain and beamwidth below are the same
    generic values for an HR 4/4 curtain and a single dipole (see Limitations).
  - With an azimuth from a source, or a compass target such as "NE": a directional curtain
    array of 17 dBi, 50° half-power beamwidth, gain `−12·(Δ/50°)²` dB off-axis, and a floor at
    −20 dB (typical front-to-back ratio, ITU-R BS.705).
  - With a target area farther than 1,500 km: the same directional pattern, aimed at a
    representative point of the area.
  - Domestic, worldwide, unknown or nearby targets: non-directional, 2 dBi.
  - **Stations beamed elsewhere are never excluded.** The −20 dB floor keeps them in the
    ranking, and they can rank high when the ionosphere favours them.
- **Power**, in this order (`powerFor`; the source is kept with the value as `source` and
  `documentedKw`):
  1. the schedule's value for the transmission (`schedule`, with `documentedBy: "hfcc"`): the
     transmitter power HFCC records for it. The ITU format asks for 1 kW when the power is
     below 1 kW, so a documented 1 kW means "at most 1 kW" (29 matched entries in B26). In
     B26, for the matched entries, this is a median 10 dB above the regional assumption below
     (10 kW → 100 kW), with 30 % off by more than 10 dB. It is 4 dB above the international
     one (100 kW → 250 kW);
  2. the nominal transmitter power written in EiBi's site name, e.g. "Tiganesti 300kW",
     "Aligarh (4x250kW)", "Guwahati (1x200kW, 1x50kW)" (`site-name`, `src/data/site-power.ts`).
     One value is used as it is, with no spread. Several values mean any of them may be in use:
     the middle of the range in dB, with the standard deviation of a uniform distribution over
     it, `(range in dB)/√12`. The values belong to the site, not to the transmission: a
     transmitter can run below its nominal power.
     - Some names tie a power to one broadcaster at the site: "Beijing-Matoucun (100 kW CNR1)",
       "Shijiazhuang (Hebei; Nanpozhuang CRI 500 kW; Huikou CNR 100 kW)", "Baoji-Xinjie
       (Shaanxi; CRI 150 kW; CNR2 9820)". A power is tied to a broadcaster when its abbreviation
       stands in the same part of the name (split at ";", "," and brackets). It is then used
       only for stations whose name has that abbreviation as the initials of consecutive words
       ("China Radio Int." → CRI; "China National Radio 1" and "CNR1 DIGITAL" → CNR1 and CNR,
       but "China National Radio 13" is not CNR1). The site's other broadcasters fall through to
       step 3, and the value is kept with the broadcaster as `documentedFor`.
     - An abbreviation in a part of its own, as in "Tinang-2/portable 50kW (VoA)", names the
       site's operator and does not restrict the power. "1x100kW = 2x50kW" describes one 100 kW
       transmitter twice; the first description is used.
     - 14 sites carry such values. In B26, 174 entries at 5 sites use one; at Beijing-Matoucun
       and Baoji-Xinjie, 112 entries of the other broadcasters do not;
  3. otherwise (`class-prior`), a log-normal range by kind of service (median, ±1σ):
     - international (directional antenna, or clandestine): 100 kW, ±5 dB (≈ 30–300 kW);
     - regional (non-directional, domestic or leased abroad): 10 kW, ±10 dB (1–100 kW);
     - pirate: 0.1 kW, ±10 dB (10 W–1 kW).

  The details show a single documented value as "… kW", and a range or a class median as
  "no informada (el cálculo supone …)". Leasing a transmitter
  abroad was formerly taken to mean 100 kW; it says nothing about size (HCJB's 1 kW site at
  Weenermoor and the 300 kW site at Woofferton both host foreign broadcasters), so only a
  directional antenna now implies an international-size transmitter.
  - For entries without HFCC parameters, the power remains the largest uncertainty, in both
    directions. Small private stations that rent no big transmitter are overestimated by
    10–20 dB. 250–500 kW broadcasters transmitting from home to a nearby region are
    underestimated by about 15 dB. In B26, 1,918 broadcasts use the regional assumption without
    HFCC data, 1,620 of them Sound of Hope.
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
  whip. Identities are the schedule's, not confirmed on air. MUFday is for the time of
  listening. "Before" is the model before `04eec34`; "P.533 mixture" adds the extra
  above-the-MUF term of `04eec34` and the power ranges; "Now" keeps the power ranges and uses
  VOACAP's distribution unchanged (see "SNR distribution").

  | kHz | Listing | Path | MUFday | Before | P.533 mixture | Now | Heard |
  |---|---|---|---|---|---|---|---|
  | 3955 | KBS World Radio (French) via Woofferton | 861 km | 0.81 | Excelente, 100 % | Excelente, 95 % | Excelente, 97 % | yes |
  | 3965 | World Music Radio, Hvidovre | 741 km | 0.73 | Excelente, 99 % | Excelente, 96 % | Excelente, 97 % | yes |
  | 5900 | Iran International / Brother Stair, Kostinbrod (same carrier) | 1335 km | 0.85 | Excelente, 100 % | Excelente, "Sin confirmar" | Excelente, "Sin confirmar" | yes |
  | 7250 | Radio Romania International, Tiganesti | 1412 km | 0.40 | Excelente, 100 % | Excelente, 99 % | Excelente, 100 % | yes |
  | 7445 | China Radio International, Urumqi | 5712 km | 0.99 | Excelente, 100 % | Excelente, 100 % | Excelente, 100 % | yes |
  | 9600 | China Radio International, Kashi | 5266 km | 0.72 | Excelente, 94 % | Muy buena, 92 % | Excelente, 92 % | yes |
  | 3995 | HCJB, Weenermoor | 433 km | 0.34 | Excelente, 100 % | Buena, 83 % | Excelente, 96 % | no (twice) |
  | 3265 | SunDance Radio, Nijmegen (hobby station) | 338 km | 0.72 | Excelente, 99 % | Excelente, 97 % | Excelente, 98 % | no |
  | 11975 | China Radio International via Mali (Kati, near Bamako) | 4356 km | 0.77 | Excelente, 97 % | Excelente, 95 % | Excelente, 97 % | no |
  | 5835, 6931 | Radio Europa, Indy Radio (site unknown) | — | — | hidden | hidden | hidden | no |

  - HCJB is a short path near the MUF at night. The P.533 mixture moved it to "Buena", but that
    term double-counted VOACAP's own statistics and was removed. The model assumes 10 kW
    (regional range, ±10 dB); a published figure of 1.5 kW would lower the median by 8 dB, which
    still predicts it audible. Power alone does not explain the miss.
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
- **Missing transmitter data.** Without power and azimuth (entries HFCC does not list),
  absolute levels can be off by ±10 dB or more, e.g. 300–500 kW broadcasters are assumed to be
  100 kW and 1 kW private stations 10 kW. The power ranges widen the estimate accordingly but
  cannot tell such stations apart.
- **Generic antenna gain.** Every directional antenna is modelled as a 17 dBi, 50° curtain at
  every elevation, whatever its size and VOACAP's take-off angle. For the large curtains most
  HFCC entries use (AHR 4/n: 1,560 matched broadcasts), the peak is about right but the
  pattern ignores elevation: an HR 4/4/0.5 radiates ≥ 13 dB below its maximum above about 21°
  (ITU-R BS.80-3), the take-off angles of short paths. For small antennas the generic pattern is
  wrong in azimuth as well. KBS via Woofferton on 3955 kHz uses an AHR 1/1/0.3, about 10 dBi
  with a maximum at 44°. HCJB at Weenermoor uses a single dipole without reflector (CH 1/1/0.3,
  1 kW). The generic model gives it −6 dBi toward Heidelberg; a dipole at 0.3 λ gives about
  +5 dBi at the 60° take-off angle in almost every direction. About 70 matched broadcasts use
  single-dipole antennas.
- **Unimodal day-to-day statistics.** On a short path near the MUF at night, real nights are
  closer to open or closed than VOACAP's two-piece normal suggests; VOACAP represents this by a
  lower median and a wider lower decile. An explicit two-case model was tried and removed (see
  "SNR distribution").
- **Interference is not modelled:** co-channel stations, adjacent channels and jamming.
  Two stations on the same frequency are ranked independently.
- **Schedules change without notice.** EiBi marks the month an entry was last confirmed; the
  details show it, and entries not confirmed for over 24 months are hidden by default. A
  station can still be off the air when the schedule says otherwise.
- **The receiving antenna and local noise vary a lot**, hence the disclaimer: "La recepción es
  estimada y puede variar según la antena, el entorno y las condiciones de propagación."

## Possible improvements

- **Antenna patterns by ITU type**: gain as a function of azimuth and VOACAP's take-off angle,
  computed from the antenna designation (array factor over ground, as in ITU-R BS.705) instead
  of the generic 17 dBi.
- **Transmitter-site powers for entries HFCC does not list**, each value with a cited public
  source.
- **ITU-R P.533 (ITURHFProp)** as an alternative engine, if its data terms allow it.
- **Co-channel conflict notes** in the details view.

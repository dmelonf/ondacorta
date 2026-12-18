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
4. **Group and rank.** Simultaneous transmissions of the same station in the same language form
   one programme, and its best frequency is shown first. Programmes are sorted by the predicted
   median SNR. **Distance is never a ranking criterion.**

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
- The 24-month threshold is deliberately loose. EiBi does not refresh the marker for routine
  stations, so stations certainly on air (Radio Habana Cuba, KBS World Radio) carry markers 12
  to 23 months old. Entries older than 24 months are mostly closed services.

## Quantities (kept distinct)

| Quantity | Meaning | Where shown |
|---|---|---|
| `snrDbHz` | Monthly-median SNR in 1 Hz (VOACAP output, adjusted) | Datos técnicos |
| `snrDb` | Median SNR in the 5 kHz AM bandwidth: `snrDbHz − 37.0` | Ranking, categories, Datos técnicos |
| deciles | Day-to-day spread of the SNR within the month (VOACAP) | Datos técnicos |
| `reliability` | Probability that the SNR reaches the "Regular" threshold, from the VOACAP decile distribution (`snrExceedanceProbability`) | Datos técnicos |
| `signalDbw`, `fieldDbuV` | Received power and field strength | Datos técnicos |
| quality category | Label derived from `snrDb` (table below) | Cards and details |

The quality category is a heuristic label on top of a physical quantity. It is not a
probability.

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
- **Power**, when unknown: 100 kW for international services (directional antenna, relay
  abroad or clandestine), 10 kW for domestic services, 0.1 kW for pirates. Assumed values are
  labelled "no informada (el cálculo supone …)" in the details.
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

The basis used is shown in "Datos técnicos". Kp is shown for information. When a recent Kp is
at least 5 (NOAA G1), a storm notice is displayed. Storms are **not** modelled: VOACAP
predicts monthly medians.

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
- Plausibility checks with `scripts/rank-cli.ts` for Mar del Plata and Berlin give rankings that
  agree with common listening experience:
  - **Evening in Mar del Plata:** Brazilian and Cuban stations, REE Noblejas, and relays via
    WRMI and Cuba near the top.
  - **Midday in summer:** high absorption leaves few stations above "Débil".
  - **Evening in Berlin:** European 41/49 m stations dominate.

## Limitations

- **Monthly medians.** No real-time ionospheric data, sporadic E, storms or solar flares.
- **Missing transmitter data.** Without power and azimuth, absolute levels can be off by
  ±10 dB or more, e.g. 300–500 kW broadcasters are assumed to be 100 kW.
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
- **ITU-R P.533 (ITURHFProp)** as an alternative engine, if its data terms allow it.
- **Co-channel conflict notes** in the details view.

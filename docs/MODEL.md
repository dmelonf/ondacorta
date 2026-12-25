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
   at a reference of 1 kW for all frequencies on air from that site:
   - receiver: the user's location;
   - month and hour: the chosen time;
   - sunspot number: R12 as described below;
   - transmitting antenna: for a transmission whose antenna is documented (HFCC), its own
     radiation pattern at the operating frequency, so that VOACAP evaluates the gain of each
     propagation mode at that mode's take-off angle and chooses among modes with it
     ("Transmitting-antenna patterns" below). Otherwise an isotropic antenna. When several
     antennas share a site and frequency, each gets its own run.

   Paths longer than 15,000 km are also evaluated by the long path.
3. **Adjust per transmission** (`src/propagation/reception.ts`). The VOACAP link budget is
   linear in dB, so each transmission's value is the reference result plus:
   - `10·log10(P / 1 kW)`;
   - for an undocumented antenna, the generic antenna's gain toward the receiver along the path
     actually used. This gain does not depend on elevation, so adding it afterwards is the same
     as running it inside VOACAP (a constant shifts every mode alike; tested in
     `tests/reception.test.ts`), and the isotropic run is shared by all such transmissions.

   The better of short and long path is kept.
4. **SNR distribution** (`snrDistribution` in `src/propagation/reception.ts`). VOACAP gives the
   monthly-median SNR and its day-to-day deciles, which already include VOACAP's allowance for
   days on which the frequency is above the MUF. The deciles are widened by the uncertainty of an
   assumed transmitter power and by the documented uncertainty of the antenna gain (next
   sections), giving the median SNR, deciles and reliability.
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

8. **All stations** (`src/ranking/directory.ts`, `EngineHost.slots`). "Todas las emisoras"
   ignores the chosen time and the predicted reception: every station in alphabetical order, or
   those the search finds. A station's
   schedule is shown as rows (frequency, local start and end, language, local weekdays), built
   from the actual dates of the coming week, so that UTC days become the listener's days and a
   clock change shows as it happens. Each row's quality is that of its next broadcast: every
   clock hour the broadcast covers is predicted at the middle of the part it covers (quarter-hour
   resolution, as a ranking at that time), up to 24 hours; one level is shown when the hours
   agree, otherwise the range ("Débil a buena"); likewise the probability (`reliabilityVoacap`),
   a single value or its range over the hours ("30–62 %"). A broadcast of a quarter hour or less
   gets exactly the estimate the list of stations on the air gives at that time (tested).
   Inactive (EiBi code 8) and suspended rows get none; neither do unknown sites. Each broadcast
   opens the same details as the listing (`EngineHost.programme`): the station's transmissions on
   air at that time (now, if the broadcast is on; else its start), irregular, unconfirmed and
   unknown-site ones included as the search lists them, grouped as the listing groups them; the
   details then show the 24-hour forecast and the coverage map from that time (tested against
   the ranking).
9. **Coverage map** (`src/propagation/coverage.ts`, `src/ui/coverage/`). The details' "Mapa de
   cobertura" predicts the selected transmission at a grid of receiving points over a region,
   one hour of the day at a time, with the point prediction of the listing and an isotropic
   receiving antenna. It opens on the smallest predefined region (1° grid) that shows both the
   listener and the transmitter, else on the whole world (2° grid), where both always show
   (`smallestRegionContaining`). The region, the electrical noise (starting from the setting,
   "Barrio residencial" by default) and, when the transmitter's power is assumed, the power
   (1–500 kW, the assumption marked "supuesta") can be changed on the map. A chosen power is
   taken as given (σ = 0) and is noted in the CSV.

Everything runs in a Web Worker. Results are cached per site, location, month, R12, quarter
hour, noise setting and antenna pattern. On an Apple-silicon laptop, a full ranking of the
~7,700-entry B26 schedule with HFCC parameters takes 15–90 ms, and the first one after loading
225 ms, which includes computing the patterns of the documented antennas on air (0.1–1 ms
each, then cached; two more for curtains with a narrow screen, for the uncertainty of their
front-to-back ratio).
With the generic antenna for every transmission the same rankings took 10–61 ms. A 24-hour
forecast takes about 2 ms. The full schedule of the largest station (China Radio International,
697 rows) gets its estimates in about 0.6 s in the browser.

## On air, and where from: kept apart from reception

The reception estimate answers one question: *if this transmitter is on air, how well would it
be heard here?* Two questions come before it, and the schedule can answer them only in part
(`src/ranking/certainty.ts`):

| Question | Evidence in EiBi | Status |
|---|---|---|
| Is it on air? | Day field `irr`, `tent` or `test` | `irregular` |
| | Last confirmed log (`[MMYY]`) more than 24 months ago | `unconfirmed` |
| | Never confirmed, from a station that lists more than 3 frequencies around the clock at the same site (any of its listings there, around the clock or not) | `unconfirmed` (looks like a registration) |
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
  - The station's other listings at that site, for part of the day or on some days only, are
    no better documented, so unconfirmed ones are treated the same way. Logged entries and
    entries from an operator's own schedule stay. The threshold and the grouping by station
    and site are unchanged.
  - In B26 this adds one entry: SunDance 7220 kHz, 0600–1700 UTC. SunDance's 3265 kHz (logged
    September 2026) and 7355 kHz (logged December 2026) stay.
  - Counting simultaneous part-day frequencies as well was considered and not adopted. Large
    international sites legitimately run many transmitters at once: with the same limit of 3,
    about 2,000 entries at 42 sites would be flagged, including CRI Kashi, VOA Tinang and RFI
    Issoudun.
  - The card's note reads "La emisora figura en muchas frecuencias. No está confirmado que use
    esta frecuencia en el horario indicado."
- The 24-month threshold is deliberately loose. EiBi does not refresh the marker for routine
  stations, so stations certainly on air (Radio Habana Cuba, KBS World Radio) carry markers 12
  to 23 months old. Entries older than 24 months are mostly closed services.
- **The operator's own schedule.** An entry that a transmitter operator's current schedule
  lists (`sources` includes one of `OPERATOR_SCHEDULES`: only `wrmi`, WRMI's schedule for its
  Okeechobee site; DATA.md, "WRMI's own schedule") is on the air as scheduled however long ago a
  listener last logged it, and is never taken for a registration. WRMI runs the transmitters
  and publishes the schedule they follow; a missing log says only that nobody reported it. In
  B26 this shows 3 entries hidden so far: WRMI's 15770 kHz around the clock (last logged July
  2024), Radio Slovakia International's Spanish at 0630 UTC on 15770 kHz and Radio Prague's
  French at 2300 UTC on 5850 kHz (both 2023). Irregular entries and conflicts are unaffected.

## Quantities (kept distinct)

| Quantity | Meaning | Where shown |
|---|---|---|
| `snrDb` | VOACAP's monthly-median SNR in the 5 kHz AM bandwidth, adjusted for power and antenna | Ranking, categories, Datos técnicos |
| `snrDbHz` | The same in 1 Hz: `snrDb + 37.0` | Datos técnicos |
| `voacapLowerDecileDb`, `voacapUpperDecileDb` | VOACAP's own day-to-day deciles | Datos técnicos |
| `reliabilityVoacap` | Probability that the SNR reaches the "Regular" threshold, from VOACAP's own deciles: the fraction of days of the month on which it does, for the transmitter as assumed | Listing cards ("70 %", captioned "probabilidad"), the search of all stations (its range over a broadcast, "30–62 %"), the programme's frequencies ("Probabilidad 70 %"), Datos técnicos ("about 7 days in 10"), coverage map, its CSV (`reliability_voacap`) |
| `snrLowerDecileDb`, `snrUpperDecileDb` | VOACAP's deciles widened by the power and antenna-gain uncertainties | Not shown; for analysis |
| `reliability` | The same probability from the widened deciles | Coverage-map CSV (`reliability_app`); for analysis |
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

**Antenna-gain uncertainty.** A documented antenna's gain has an uncertainty only where one is
documented ("Transmitting-antenna patterns", below): 2.9 dB behind an aperiodic screen, and the
spread over azimuth when the antenna's orientation is unknown. It is added in quadrature like
the power's (`hypot(σ_power, σ_antenna)`, times 1.28 for a decile). The day-to-day variation
of the gain as the take-off angle changes from night to night is not added: VOACAP's deciles
were measured with real antennas and already contain it.

**Two kinds of spread, kept apart.** VOACAP's deciles describe *intrinsic* variability: the SNR
of a given transmission changes from day to day within the month, with the ionosphere. The power
and antenna-gain uncertainties are *epistemic*: the transmitter runs every day at one power with
one antenna, which we do not know exactly; they do not change from day to day. Adding them in
quadrature to the deciles folds both into one distribution, so the app's `reliability` is a
degree of belief that the SNR reaches the threshold on a given day, given what is known about
the transmitter. It is not a fraction of days: for the real transmitter that fraction is a
single number, higher or lower than `reliability` depending on whether the true power and gain
lie above or below the assumed ones. The estimate therefore also keeps VOACAP's own deciles
(`voacapLowerDecileDb`, `voacapUpperDecileDb`) and the probability computed from them around the
same median (`reliabilityVoacap`): VOACAP's REL at the app's threshold, the fraction of days for
a transmitter exactly as assumed. The two coincide when nothing is uncertain (σ = 0). The app
shows `reliabilityVoacap` under the quality on each card of the listing ("70 %", captioned
"probabilidad"), on each broadcast in the search of all stations (its range over the broadcast
when it changes with the hour) and on each of the programme's frequencies in the details, and with VOACAP's own
deciles in the technical details and on the coverage map: "according to the model, reception at
this hour would be fair or better on about 7 days out of 10 in the month, assuming the station
is on air". Rounded to 0 or 100 %, it is shown as "< 1 %" or
"> 99 %": the model does not rule reception in or out. `reliability` stays in the coverage map's
CSV (`reliability_app`) and is kept for analysis. The ranking orders by the median
SNR, which neither probability enters. Over the whole schedule the two probabilities differ by
1.7 percentage points on average (absolute), by 10 or more in 4 % of the transmissions, almost
all of them stations whose power is assumed (docs/VALIDATION.md, `validation/reliability-compare.ts`).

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
- **Man-made noise** at 3 MHz (VOACAP/ITU-R P.372 categories; "Opciones avanzadas" → "Ruido eléctrico en tu zona"; the coverage map has its own choice, starting from this one):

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
(`technicalSource: "hfcc"`; matching in DATA.md, "Transmitter parameters"). At WRMI's
Okeechobee site, for the entries HFCC does not match (the 13 that only WRMI's schedule lists and
one EiBi entry; `technicalSource: "wrmi"`), WRMI's schedule gives the beam, and WRMI's reply
by email the power (100 kW nominal on all frequencies).
For some transmitters that neither covers, a regulator, the operator or, failing those, a third
party documents the power or the antenna; these facts are cited one by one in
`src/data/transmitter-facts.ts`, with their evidence in `src/data/transmitter-evidence.ts`
(DATA.md, "Facts about individual transmitters").
The model uses source values when they exist. Otherwise it falls back to the assumptions below.

- **Antenna** (`src/propagation/antenna.ts`):
  - **Documented antenna.** With an ITU antenna code from the source whose type is modelled
    (all types in B26's HFCC data: curtains with aperiodic screen, tuned reflector or none,
    tropical arrays, quadrants, crossed dipoles, log-periodic, rhombic and monopole antennas),
    the antenna's own radiation pattern at the operating frequency is used, computed from its
    designation (e.g. AHR(S)4/4/0.5) and design frequency ("Transmitting-antenna patterns"
    below). The type, after the ITU antenna-code list (`src/data/codes/antenna-codes.ts`),
    decides how it is pointed:
    - curtains with reflector, log-periodic and rhombic antennas: along the source azimuth,
      with the notified slew;
    - curtains without reflector (CH): along the source azimuth; the pattern itself radiates
      forwards and backwards;
    - tropical arrays, quadrants, crossed dipoles and monopoles: HFCC gives no orientation
      (azimuth 0 in all their records), so the pattern is averaged over azimuth.

    A directional antenna whose source gives azimuth 0 (the format's value for
    "non-directional") is treated as having no documented direction: the direction is inferred
    as for an undocumented antenna (below) and the antenna's own pattern is pointed there, or
    averaged over azimuth when no direction can be inferred. Whether the gain comes from a
    documented pattern is recorded in the assumptions (`AntennaModel.pattern` is present only
    then).
  - **Antenna from a cited fact** (`src/data/transmitter-facts.ts`), only for transmissions whose
    schedule names no antenna and gives no azimuth:
    - non-directional: the generic 2 dBi antenna, with no pattern (HCJB 6050, Voz Missionária
      5940, the three Finnish hobby stations, whose licences say "ND");
    - a documented beam: the generic curtain along the azimuth the source gives (Rádio Nacional
      da Amazônia 11780, 312°), or the BS.705-2 pattern when the source gives the antenna's
      dimensions (Voz Missionária 11750: the register's half-wave dipole, 12.76 m long, 10.21 m
      high, azimuth 20°, i.e. CH1/1/0.4 at 11.75 MHz);
    - **disputed azimuths** (Rádio Nacional da Amazônia 6180: 239° from EBC's engineer, 344° from
      a later listener's list): every azimuth the sources give is kept, as equally likely. The
      gain towards a bearing is the average of the gains for each azimuth, in power, and the
      spread of those gains (standard deviation in dB) is an uncertainty added to the spread of
      the signal, as for a documented antenna of unknown orientation. Towards Mar del Plata
      (199°) the two give about 9.6 and −3 dBi: 6.4 dBi ± 6.1 dB. The details sheet shows
      "rumbo 239° o 344° (las fuentes no coinciden)".
  - **Undocumented antenna** (no code, or a type that is not modelled), the generic model:
    - with an azimuth from a source, or a compass target such as "NE": a directional curtain
      array of 17 dBi, 50° half-power beamwidth, gain `−12·(Δ/50°)²` dB off-axis, and a floor at
      −20 dB (typical front-to-back ratio, ITU-R BS.705); with a type whose beam goes both ways
      (CH), 14 dBi in each direction;
    - with a target area farther than 1,500 km: the same directional pattern, aimed at a
      representative point of the area;
    - domestic, worldwide, unknown or nearby targets, or a non-directional type: 2 dBi.

    These gains do not depend on elevation, and no uncertainty is attached to them (see
    Possible improvements).
  - **Stations beamed elsewhere are never excluded.** The floor of the pattern (25 dB below its
    maximum, BS.705-2) or of the generic model (−20 dB) keeps them in the ranking, and they can
    rank high when the ionosphere favours them.
- **Power**, in this order (`powerFor`; the source is kept with the value as `source` and
  `documentedKw`):
  1. the schedule's value for the transmission (`schedule`, with `documentedBy: "hfcc"`): the
     transmitter power HFCC records for it. The ITU format asks for 1 kW when the power is
     below 1 kW, so a documented 1 kW means "at most 1 kW" (29 matched entries in B26). In
     B26, for the matched entries, this is a median 10 dB above the regional assumption below
     (10 kW → 100 kW), with 30 % off by more than 10 dB. It is 4 dB above the international
     one (100 kW → 250 kW);
  2. a cited fact about the transmitter (`cited`, with the fact's id as `documentedBy`;
     `src/data/transmitter-facts.ts`): the power a regulator, the operator or a third party gives,
     each value recorded with what it is (the power in use, the transmitter's rating, or a
     licence's maximum) and the reasoning (`src/data/transmitter-evidence.ts`), and the value
     the model uses with its own uncertainty.
     It is "documented" when a regulator or the operator gives it for these transmissions, and
     "estimated" otherwise; an estimated power is shown and treated as an assumption. Examples:
     Rádio Nacional da Amazônia 100 kW ±2 dB (EBC's technical director; 250 kW is only the
     rating), Radio Educación 1 kW ±3 dB (licence), Voz Missionária 10 kW by day and 5 kW at
     night (operator; the model does not follow the time of day, so 7 kW ±2 dB), HCJB 6050 about
     1 kW ±5 dB (estimated). Switch: `TX_MODEL_PIECES.citedFacts` (powers and antennas);
  3. at a site whose operator documents the power its transmitters run at (`operator`, with
     `documentedBy`; only WRMI, `src/data/wrmi-facility.ts`): WRMI wrote, in reply to the author
     of Onda Corta (reported 23 December 2026), "Our nominal power on all frequencies is 100
     kw". A transmission without a power of its own is taken at 100 kW, as a documented value
     with no spread. In B26, 14 entries use it (the 13 that only WRMI lists and NDR's Christmas
     Eve broadcast); the 63 others have HFCC's 100 kW, which agrees. Before that reply these 14
     used the levels of WRMI's technical page, whose 100 kW transmitters "can also be operated
     at 50 kilowatts": the middle of 50–100 kW in dB (71 kW), with a spread of 0.87 dB. They
     are now 1.5 dB stronger; over 21–27 December, at Heidelberg and Mar del Plata, 16 of their
     122 ratings rise one level (Radio Prague 9395 kHz at 02–03 UTC, RAE 15770 kHz at 12 UTC,
     NDR's broadcast at Heidelberg) and no other estimate changes. A site with several documented
     levels would still get the middle of their range in dB, with the spread of a uniform
     distribution over it, as for several powers in a site's name (step 4). Switch:
     `TX_MODEL_PIECES.operatorPowerRange`;
  4. the nominal transmitter power written in EiBi's site name, e.g. "Tiganesti 300kW",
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
       step 5, and the value is kept with the broadcaster as `documentedFor`.
     - An abbreviation in a part of its own, as in "Tinang-2/portable 50kW (VoA)", names the
       site's operator and does not restrict the power. "1x100kW = 2x50kW" describes one 100 kW
       transmitter twice; the first description is used.
     - 14 sites carry such values. In B26, 174 entries at 5 sites use one; at Beijing-Matoucun
       and Baoji-Xinjie, 112 entries of the other broadcasters do not;
  5. the powers HFCC documents for the same broadcaster's other transmissions from the same
     site (`same-broadcaster-site`, `siblingPowerIndex`): their median in dB, marked as an
     assumption. Broadcasters usually run a site's transmitters at the same power: in B26,
     predicting each of 2,858 documented entries (186 broadcaster-site groups) from the median
     of the others gives the exact power for 87 % and an r.m.s. error of 1.76 dB; the largest
     spread within a group is 8.8 dB. The uncertainty is the larger of that measured error
     (recomputed for each dataset; 1.8 dB when it has fewer than 20 groups) and the spread of
     the group's values, `(range in dB)/√12`. Only directly documented powers are used, never
     other assumptions. In B26, 149 entries (143 AM broadcasts) use it;
  6. otherwise (`class-prior`), a log-normal range by kind of service (median, ±1σ):
     - international (directional antenna, or clandestine): 100 kW, ±5 dB (≈ 30–300 kW);
     - regional (non-directional, domestic or leased abroad): 10 kW, ±10 dB (1–100 kW);
     - pirate: 0.1 kW, ±10 dB (10 W–1 kW).

     A cited fact can set the kind of service when its sources establish only that a site is a
     high-power international one, without a power for its transmissions (`classFrom`: Voice of
     Korea at Kujang, Radio Taiwan International at Tamsui, whose transmitters are rated 200 and
     300 kW). Their transmissions to nearby targets then get the international range rather than
     the regional one; the antenna is still the generic one (non-directional below 1,500 km). A
     rating is a ceiling, not the power in use, so it is not used as the median.

     These ranges are not derived from HFCC's powers: HFCC lists mainly the large
     international broadcasters, so its values would bias the ranges upwards for the stations
     that fall through to this step.

  The details show a single documented value as "… kW", the operator's levels or a documented
  range from a cited fact as "entre 50 y 100 kW (el cálculo supone 71 kW)", and an estimated
  value, a range from a site's name or a class median as "no informada (el cálculo supone …)". Leasing a transmitter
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

### Transmitting-antenna patterns

`src/propagation/antenna-pattern.ts` computes the gain of a documented antenna from its ITU
designation at the operating frequency, after ITU-R BS.705-2 (11/2025), Annex 1:

- thin wires carrying sinusoidal currents, over average ground (εr = 4, σ = 0.01 S/m, § 3.1),
  with the Fresnel reflection coefficients for horizontal and vertical polarisation;
- curtains (H, HR, AHR, CHR, EHR): dipole factor × horizontal and vertical array factors. The
  aperiodic screen is BS.705-2's reference screen (§ 4.7.4.1: 3 mm wires, 40 per design
  wavelength, 0.25 λd behind the dipoles); the tuned reflector follows § 4.7.4.2. A slewed
  curtain's phase gradient is solved so that the maximum lies at the notified slew, which
  HFCC gives as the azimuth of maximum radiation minus the physical orientation;
- tropical arrays (CT), quadrants (HQ, a bent dipole), crossed dipoles (HX, fed in phase),
  log-periodic arrays (LPH, the § 5.3.2.1 approximation), rhombics (RH, four travelling-wave
  wires) and monopoles (VM, eq. 19);
- gain normalised with the power radiated over perfect ground, as in BS.705-2's figures, and
  never below the planning floor: 25 dB under the maximum, or 0 dBi when the maximum exceeds
  25 dBi (BS.705-2 Part 2, § 5.3). Real antennas do not reach the calculated depth of nulls.

The design frequency is HFCC's (`antennaDesignKhz`), or the operating frequency when HFCC gives
none. A pattern takes 0.1–1 ms to compute and is cached per antenna and frequency.

**Gain for each propagation mode** (`src/propagation/tx-gain.ts`). VOACAP evaluates the
pattern at each mode's take-off angle, the single monthly-median angle it computes for the mode
(the long-path model uses one average angle). The deciles are not widened for the night-to-night
change of that angle: VOACAP's decile tables are empirical, measured with real antennas, and
CCIR Report 252-2 (Supplement, Kyoto 1978, § 8.8) names the change of ray direction, "thereby
affecting the antenna gain", among the day-to-day effects they contain. Adding it again would
count it twice.

**A smoothing over the take-off angle was tried and removed.** In `9e79772` the gain handed to
VOACAP was the median of the pattern's gain over a normal distribution of the take-off angle,
whose spread came from the day-to-day spread of the F2-peak height (12.5 km by day, 32.5 km at
night; Wright 1962, NBS Technical Note 40-13, Fig. 28, quiet days along 75° W in 1959–60),
joined across twilight by a linear ramp in the solar zenith angle. It rested on those two
assumptions and changed almost nothing: of 1,814 listed programmes (Heidelberg and Mar del
Plata, every 3 hours), it moved 2 by more than 1 dB and changed no level. VOACAP already chooses
among modes with the antenna gain, and the BS.705-2 floor already bounds the nulls. It was
removed.

**Documented uncertainty of the gain**, added to the deciles like the power's:

- **behind an aperiodic screen** (more than 90° from the physical orientation): 2.9 dB.
  BS.705-2 Part 2, Fig. 54, compares measured and calculated front-to-back ratios of an
  HR 4/4/1.0 curtain: 26 measurements between 0.67 and 1.28 times the design frequency lie about
  the calculation with a mean difference of 0.1 dB and an r.m.s. difference of 2.9 dB (read
  from the figure). No such comparison exists for the main lobe, side lobes, tuned reflectors
  or other types, so no uncertainty is added there. The step at 90° is a simplification still
  to be revisited; curtains with one or two dipoles per row are treated differently (next
  section);
- **unknown orientation** (non-directional types, whose orientation HFCC does not give): the
  pattern averaged over azimuth in power, with the standard deviation over azimuth of the gain
  in dB as the uncertainty (0.4–0.6 dB for quadrants and crossed dipoles at low angles);
- **undocumented antennas**: none (see Possible improvements).

**Front-to-back ratio of narrow screens: an empirical correction outside BS.705-2.**
BS.705-2 (Part 1, after eq. (1), "Diffraction") states that diffraction round the edges of a
finite screen "in most cases can be expected to reduce the front-to-back ratio", that the effect
"appears to be related to the proximity of the radiating elements to the edge of the screen",
and that its model leaves it out. Part 2, Fig. 55, gives measured front-to-back ratios (FTBR,
maximum forward over maximum backward field) of five curtains, one antenna of each type, with a
calculated curve for their screens (0.3 λ from the dipoles, 2.7 mm wires, 47–50 per λ). The
figure was digitised (34 points). The model, given that screen, reproduces the curve to 0.2 dB
for a design frequency of 19.5 MHz, so any gap is the measurements', not the implementation's.
Measured minus this model with its reference screen (40 wires per λ, 3 mm, 0.25 λ):

| Antenna (dipoles per row m) | Points | Mean (dB) | Points below |
|---|---|---|---|
| HR 4/4/1.0 (m = 4) | 9 | +0.8 | 3 |
| HR 4/3/0.55 (m = 4) | 7 | −1.9 | 6 |
| HR 2/4/1.0 (m = 2) | 3 | −3.6 | 3 |
| HR 2/3/0.6 (m = 2) | 11 | −7.2 | 11 |
| HR 2/2/0.4 (m = 2) | 4 | −6.8 | 4 |

For m = 4 the mean, −0.5 dB, is within the 2.9 dB uncertainty above: no correction. For m = 2
all 18 points lie below, systematically. Curtains with m ≤ 2 therefore get an FTBR 6 dB lower
than BS.705-2 calculates (`NARROW_SCREEN` in `src/propagation/tx-gain.ts`, switch
`narrowScreenFtbr`). In B26 that is 690 of the 2,454 entries whose HFCC antenna is an
aperiodic curtain (672 with m = 2, 18 with m = 1).

- **Size.** Random-effects estimate over the three antennas: −6.2 ± 1.1 dB (unweighted mean of
  the antenna means −5.9, of the 18 points −6.5). The measured antennas' design frequency is
  not given; for 12 or 26 MHz instead of 19.5 the estimate would be −5.0 or −6.9 dB. Rounded
  to 6 dB, the precision the data support.
- **Uncertainty**, for one antenna of the class at one frequency, 3.5 dB (1σ), from a
  random-effects model `residual = μ + aᵢ + eᵢⱼ` with three independent parts added in
  quadrature, as for predicting a new member of the class:
  - within an antenna (frequency to frequency, and measurement): 2.9 dB, pooled over all five
    antennas (29 degrees of freedom);
  - between antennas: 1.4 dB. The antenna means scatter by 1.9 dB, but 1.4 dB of that is what
    the within-antenna scatter alone gives means of 3–11 points; adding the 1.9 dB to the
    2.9 dB would count that part twice. With three antennas this term is poorly determined
    (a 95 % range of roughly 0–12 dB);
  - of the mean: 1.4 dB, i.e. 1.1 dB statistical and about 0.9 dB for the unknown design
    frequency.

  The normal shape is an approximation: with three antennas the tails are heavier.
- **Applied throughout the rear hemisphere, without a step.** The measurements give one number
  per frequency, the ratio of the two maxima. They do not give the shape of the back
  radiation. The correction keeps BS.705-2's shape (the mirror image of the front array) and
  raises its level: the screen's reflection coefficient q, at each elevation and frequency, is
  replaced by the q′ for which eq. (1) gives an FTBR 6 dB lower,
  `(1 + q′)/(1 − q′) = 10^(−6/20)·(1 + q)/(1 − q)` (`screenFtbrReductionDb` in
  `antenna-pattern.ts`; zero there is BS.705-2 unchanged). Behind the screen, where the field
  is `(1 − q′)·F_D`, the gain rises by 5.6–5.8 dB. In front, BS.705-2's factor
  `[1 + q′² − 2q′ cos(2kDr cos θ cos φ)]^½` makes the change fade out through the sides
  (AHR(S) 2/2/0.5): +3.4 dB at 85° from the orientation, +1.5 dB at 80°, +0.3 dB at 70°, and
  from 60° inwards only the −0.2 dB of the renormalisation. Raising only the gain behind
  the screen would instead put a 6.0 dB step at 90°. Real diffraction may also fill the rear
  nulls and spread to the sides, which nothing measured here describes; the BS.705-2 floor
  (25 dB below the maximum) still bounds the nulls, and in most of the side and rear
  directions it is the floor, not the raised field, that sets the gain.
- **Normalisation.** The pattern is renormalised with the corrected field. The power moved to
  the back lowers the maximum gain by 0.15–0.4 dB (AHR(S) 1/1, 2/1, 2/2 and 2/4 at 0.8–1.25
  times the design frequency); the full-pattern FTBR then falls by 5.9–6.0 dB.
- **Uncertainty in each direction.** It is the uncertainty of the FTBR propagated through the
  pattern: the change of the planning gain for an FTBR 1 dB lower, times 3.5 dB. About 3.3 dB
  straight behind, 0.2–0.3 dB in the main lobe and where the floor sets the gain (through the
  renormalisation), continuous everywhere. It replaces, for these curtains, the 2.9 dB step behind the screen.
- **One dipole per row is an extrapolation**, unsupported by any measurement: no such curtain
  is in Fig. 55. These 18 entries get the m = 2 correction provisionally, because the
  documented mechanism makes their edges nearer still, and BS.705-2 alone would give them a
  better ratio than the measured two-dipole screens.
- **Limitations.** Three antennas, one of each type, from one unnamed source, measured at
  0.76–1.25 times the design frequency; nothing is known about their screens beyond the
  figure's caption, or about how representative they are of curtains in service. The deficit
  also seems to depend on the height and number of rows (HR 2/4/1.0, the tallest, −3.6 dB);
  that is not modelled. The residuals of all five antennas grow with frequency, by about
  10 dB per unit of frequency ratio (t = 3.1 for m = 2, 2.7 for m = 4): measured FTBRs fall
  more slowly with frequency than calculated, consistent with diffraction weighing more where
  the screen is electrically smaller. A constant 6 dB is thus about 2 dB too small near 0.8
  times the design frequency and 2–3 dB too large near 1.25; that trend makes up about 1.7 dB of the 2.9 dB
  within-antenna scatter, and is not corrected, because a frequency-dependent correction
  would apply to every aperiodic screen and rests on these same 34 points.
- **Effect** (16 cases, 1,814 listed programmes, the narrow-screen switch alone): 39 move by
  more than 1 dB and 31 by more than 3 dB; 9 change level, 8 up (programmes heard from behind
  a two-dipole screen, e.g. China National Radio 6, 11775 kHz, in Heidelberg at 15 UTC: Débil →
  Regular, and BBC 21565 kHz in Mar del Plata at 12 UTC: Regular → Buena) and 1 down (the
  renormalisation, 0.3 dB, at a level boundary). One of the 9 is a one-dipole curtain (All India
  Radio, 11865 kHz, Heidelberg, 12 UTC: Débil → Regular).

**WRMI's antennas from its technical page: investigated, not used.** (WRMI has since supplied
which antenna each transmitter uses: "Operator antennas", below.) WRMI's technical page
describes its 23 antennas:
nine TCI 516-6 log periodics (stated 14.5 dBi, take-off 14°, half-power width 68°), two TCI
527-6-100 and one TCI 515-3 log periodics, a TCI 611 curtain (2/4/1, 11.65–21.9 MHz) and five
double rhomboids in two types, with their orientations and, for the double rhomboids, their
geometry (legs, angles, feed height). They are kept as stated in `src/data/wrmi-antennas.ts`
and compared with the patterns the model uses for WRMI's transmissions by
`scripts/wrmi-antennas.ts`. The model keeps the antenna HFCC records for each transmission:

- **Which antenna is not published.** WRMI names the antennas of each orientation, but not
  which one a transmission uses. At 44° there are a curtain and two double rhomboids
  (15770 kHz could use any of them), at 160° a log periodic and a double rhomboid, and the
  pairs of log periodics at 355°, 222°, 285° and 315° are not said to be identical. HFCC's
  records name a type per transmission: a log periodic ("805", LPH18/36.5/32.2/16.7/1.4/13.2/200)
  for the 7 transmitters on the log periodics' bearings, a rhombic ("902", RH155/68/40) for the
  6 on the double rhomboids' bearings. Each agrees with the kind of antenna WRMI has there.
- **Stated figures are nominal and not consistent.** HFCC's log periodic gives 8.0–12.2 dBi
  at 17–44° elevation and 72–104° half-power width at WRMI's frequencies; WRMI states 14.5 dBi
  at 14° and 68° for the 516-6, a TCI listing found by web search gives about 21° take-off for
  the same model (not checked against the data sheet). None of these is a measurement, and
  replacing one nominal pattern by another would be tuning.
- **The double rhomboids computed from WRMI's geometry** (Laport's double rhomboid: two
  mirror-image rhomboids fed in parallel, notation `DRH s/βs/l/βl/h` in
  `antenna-pattern.ts`, calculated like the rhombic of BS.705-2 § 6.3; with equal legs it
  reproduces the rhombic exactly) give main lobes like the stated ones (Type 1 at 7730 kHz:
  20.8 dBi at 9.6° elevation, against about 20 dBi and 8° stated; Type 2 at 5050 kHz: 16.4 dBi
  at 14.6°, against 18 dBi and 10°), but often split or off the axis (Type 1 at 7730 kHz: 11.6°
  off; Type 2 at 17790 kHz: 26.8° off), and very sensitive to the geometry. Changing the lengths by ±5 %,
  the angles by ±1° and the height by ±5 m, the gain toward Heidelberg on 15770 kHz ranges from
  −10.9 to 20.3 dBi (HFCC's rhombic: 22.0), toward Mar del Plata on 9955 kHz from 7.5 to
  16.0 dBi (22.5) and on 17790 kHz from −37.9 to 2.9 dBi (18.8); on 5050 kHz it is stable,
  15.8–16.9 dBi (17.9). WRMI gives the geometry as nominal, once per type and not for each
  antenna of a nested pair, and describes the Type 1 beam as about 10° wide with fill, which a
  bare travelling-wave model of the stated geometry does not represent. Used for prediction, the computed pattern would
  replace one uncertainty by a larger one.
- **What would change that:** which antenna each transmission uses, and a measured or
  manufacturer's pattern for it.

**Departures from the ITU text, both checked against BS.705-2's own figures:**

- **Slew.** BS.705-2 § 4.7.3 writes the horizontal array factor of a slewed curtain as
  `Σ exp(j·k·yᵢ·cosθ·(sin φ − sin s))`, which multiplies the feed phase by cos θ, although the
  feed phases are fixed. The model uses `Σ exp(j·k·yᵢ·(cosθ·sin φ − sin s))`. The two agree at
  the elevation of maximum radiation and give identical results for BS.80-3 Table 4. They
  differ at high elevations in slewed patterns, 13 dB or more below the maximum: with the ITU
  formula the model reproduces the vertical cut of BS.705-2 Fig. 80 to 0.5 dB, with the
  physical one 30 of 66 points differ by more than 10 dB. `VALIDATION.slewLaw` switches to
  the ITU formula for such comparisons.
- **Quadrant (HQ).** The § 4.7.5.1 formula combines terms for in-phase currents (in θ) with
  terms for a bent dipole (in φ). Taken as written, it puts the maximum at 72° elevation and
  does not reproduce BS.705-2's own Fig. 87. A bent dipole, its bisector at azimuth 0, does:
  maximum at 0° and 180° azimuth and 51° elevation, 5.1 dBi against 5.3 dBi.

### Operator antennas

*On in the app (`TX_MODEL_PIECES.operatorAntennas`) since the model choices below were settled
(December 2026); the validation is in docs/VALIDATION.md.*

**Assignments.** WRMI supplied, and its engineers verified (December 2026), the antenna and
azimuth each of its 13 transmitters at Okeechobee uses in season B26
(`src/data/operator-antennas.ts`; the correspondence itself is not published). All run at
100 kW nominal.

| TX | kHz | Azimuth | Antenna |
|---|---|---|---|
| 2 | 7730 | 44° | WYFR rhombic (double rhomboid), type 1 |
| 3 | 5800 | 160° | TCI 527 log periodic |
| 4 | 5050 | 160° | TCI 527 log periodic |
| 5 | 7570 | 285° | TCI 516 log periodic |
| 6 | 9395 | 355° | TCI 516 log periodic |
| 7 | 17790 | 142° | WYFR rhombic, type 2 (142° supersedes the 160° first reported) |
| 8 | 5950 | 355° | TCI 516 log periodic |
| 9 | 15770 | 44° | TCI 611 curtain, 2 × 4 |
| 10 | 9955 | 160° | TCI 527 log periodic |
| 11 | 9455 | 315° | TCI 516 log periodic |
| 12 | 5850 | 315° | TCI 516 log periodic |
| 13 | 7780 | 222° | TCI 516 log periodic |
| 14 | 5010 | 181° | TCI 515 log periodic |

The assignment goes with the physical transmission, not with the station: every scheduled entry
at the site (within 2 km, `WRMI_SITE_KM`) on an assigned frequency, whatever programme it
carries, takes the assigned antenna and azimuth in place of the schedule's (HFCC's designation,
or the generic antenna for the 12 of the 87 B26 entries that HFCC does not document). The
schedule logic (which entries are on air) is unchanged. In other seasons the schedule's antennas
apply again.

**Sources, in order of precedence.** For each figure: what WRMI states for its installation (its
technical page; for the rhombics, its engineers), then the manufacturer's data sheet for what
WRMI does not state (half-power elevations, front-to-back ratio, the change with frequency), then
an assumption of ours. Each model records the source of every figure (`sources`, `notes` in
`src/propagation/antenna-models.ts`). TCI's data sheets are used only for scalar specifications,
with attribution; no plotted pattern is digitised or reproduced, and the sheets themselves are
not redistributed.

**Log periodics (TCI 515-3, 516-6, 527-6)** (`src/propagation/spec-pattern.ts`). They have no ITU
designation with dimensions, so BS.705-2 cannot compute them. The model starts from a horizontal
half-wave dipole at an equivalent height over BS.705-2's average ground (Fresnel coefficients, as
in `antenna-pattern.ts`), times an end-fire factor along the boom. Three parameters are fixed by
three figures, solved exactly at the take-off angle: the height by the take-off angle, the
end-fire exponent q by the azimuth half-power beamwidth, and the back fraction b by the
front-to-back ratio.

*Elevation: single-lobed.* Below the take-off angle the ground reflection alone sets the pattern,
and the equivalent height reproduces TCI's lower half-power elevations to within 1.5° for the 516
and 527 at the data sheet's take-off angles (and 20.7° against 20° for the 515). Above it, a
single equivalent height also has further lobes of nearly the same strength: for the 516-6 at
14°, a null near 29° and a second lobe near 47° only 2 dB down (12.5 dBi for TX 12 at
5850 kHz). These are the image of one point source, not of the antenna. TCI's 515/516 data sheet
states "negligible side and back lobes" and side lobes below −13 dB, and its plotted 516
elevation patterns (to 40°) are single-lobed. So the pattern is the product of an elevation
profile and an azimuth factor:

- **Elevation profile E(θ).** Below the take-off angle θ0 it is the ground factor, relative to its
  maximum. Above θ0 it is a Gaussian, exp(−ln 2 · ((θ − θ0)/(θu − θ0))²), with the upper half-power
  elevation θu the data sheet gives. Where the take-off angle comes from WRMI (516-6: 14°), it is
  the data sheet's upper half-width (33° − 21° = 12°) above it, so θu = 26°.
- **Azimuth factor.** At each elevation, the end-fire factor times the dipole's free-space
  pattern, relative to the boresight at that elevation.

The full ground form (every lobe) is kept as a sensitivity case (`ANTENNA_MODEL_CHOICES.elevation
= 'ground'`).

*Back radiation: a back lobe.* The end-fire factor is
`T = (1 − b)·((1 + cos ψ)/2)^q + b·((1 − cos ψ)/2)^q` (ψ the angle from the boom). This is a back
lobe mirroring the front one, at the front-to-back ratio, because the data sheets state the back
radiation (front-to-back ratio) apart from the side lobes. The earlier form, `+ b`, puts the
back level in every direction off the beam, sides and high angles included. It is kept as a
sensitivity case (`back = 'floor'`). It lowers the 527's directivity by about 1 dB and the 516's
by 0.01 dB.

*Frequency.* The 527-6 figures are TCI's table (16.5–18.2 dBi, 20°–12° from 5.95 to 30 MHz),
interpolated in log f. Below its lowest frequency, 5.95 MHz, where WRMI uses it (TX 3, 5800 kHz;
TX 4, 5050 kHz), the 5.95 MHz figures are held and flagged as an extrapolation.

**The 516-6 take-off angle.** WRMI states 14°. TCI's data sheet covers the 516-2, -3 and -3A,
not the -6, and gives 21° with half-power elevations of 10° and 33°. A lower take-off angle does
not by itself imply a narrower elevation beam or a higher directivity. So the variants are kept
(`ANTENNA_MODEL_CHOICES.tci516`; figures at 5850 kHz with the default front-to-back ratio of 20 dB,
the gain as the paragraph after next limits it):

| Variant | Take-off | Half-power elevations | Directivity | Gain used | Basis |
|---|---|---|---|---|---|
| `operator` (default) | 14° | 6.8°–26.1° | 14.62 dBi | 14.5 dBi | WRMI's angle; the ground below it, TCI's upper half-width above |
| `datasheet` | 21° | 10.2°–33.1° | 14.05 dBi | 14.05 dBi | TCI's 516 figures |
| `warped` | 14° | 3.1°–26.1° | 14.02 dBi | 14.02 dBi | TCI's pattern moved to WRMI's angle |
| ground form (sensitivity) | 14° | 6.8°–21.6° | 13.09 dBi | 13.09 dBi | every lobe of one equivalent height |

The lower half-power elevation of the `warped` variant, 3°, is below what the ground reflection
allows a horizontal radiator with its maximum at 14° (about 7°). It is kept as a bound.

**The front-to-back ratio of the 515-3 and 516-6.** TCI's data sheets give "14 dB minimum" for
both. A minimum bounds the back radiation; taken as the value, it gives the most radiation behind
the beam that the sheet allows, and it is not a measured or typical value for WRMI's
installations. The default is 20 dB (`ANTENNA_MODEL_CHOICES.minimumSheetFtbr`): an assumption of
ours, above the stated minimum, with no statistical weight. 14 dB (the minimum) and 25 dB are
sensitivity cases. For the 515 (TX 14), whose beam is wide (90°) and high (45°), the front term
alone already radiates 17.0 dB below the peak towards the back at the take-off angle; the model
adds no back lobe above that (b = 0), so 20 and 25 dB give the same pattern, at 17.0 dB, and only
14 dB differs. Behind the 516s, which point away from South America for TX 8 and TX 12 (355° and
315°), the ratio sets the signal there; the effect on the predictions is in docs/VALIDATION.md.

**Gain: no more power out than in.** The stated gains are kept where the modelled shape can
radiate them, and otherwise lowered to its directivity (`ANTENNA_MODEL_CHOICES.gain =
'admissible'`). The directivity is integrated over the upper hemisphere above the real ground,
without the planning floor: it is the gain the shape would have with no loss at all, ground
absorption included. A stated gain above it implies more power radiated than fed in. With the
single-lobe shape:

| Antenna | Stated | Directivity of the shape | Used |
|---|---|---|---|
| 516-6, WRMI's 14° | 14.5 dBi | 14.62 dBi | stated |
| 527-6 (5.95, 12, 25 MHz) | 16.5, 17.5, 18.2 dBi | 16.6, 17.4, 18.7 dBi | stated, or 0.13 dB lower at 12 MHz |
| 515-3 | 12.0 dBi | 10.55 dBi | 10.55 dBi |
| 516 data sheet (21°, 10°–33°) | 14.5 dBi | 14.05 dBi | 14.05 dBi (variant) |

- **The 515.** Its stated 12 dBi is 1.45 dB above the directivity of the modelled shape, which
  is fixed by the take-off angle, the half-power elevations, the azimuth beamwidth and the
  front-to-back ratio. For comparison, a Gaussian beam of 54° in elevation and 90° in azimuth at
  45° elevation, with no back or side radiation, has a directivity of about 10.3 dBi. Half-power
  widths alone do not bound the directivity: a beam with a sharper peak and steeper skirts can
  exceed this. So 12 dBi is not impossible for an antenna of these widths, but it needs a shape
  that the published figures do not describe, and the model uses the directivity of its own.
- **The 516 at TCI's 21°.** Likewise, a Gaussian beam of those widths reaches about 14.0 dBi,
  against 14.5 stated.
- **What it is not.** A Gaussian beam with no back or side radiation falls short as well, so the
  shortfall does not come from the model's back and side radiation.
- **Earlier result superseded.** With the ground form and the back floor (the checkpoint model),
  the directivities were 1.2–2.5 dB below the stated gains. The second lobe and the floor caused
  most of that.
- **Sensitivity case.** The stated gain kept regardless is `gain = 'stated'`.

**TCI 611 curtain (TX 9).** A 2 × 4 horizontal curtain with an aperiodic screen is a BS.705-2
type, so its BS.705-2 pattern is used: AHR 2/4/1.0. WRMI gives its range, 11.65–21.9 MHz, not
its design frequency. The geometric centre, 15.97 MHz, is assumed, with 14.94 and 17.95 MHz as
sensitivity cases. At 15770 kHz the model gives 19.1 dBi at 7.3° and 47.8° azimuth beamwidth,
against TCI's 19.7 dBi, 7° and 49° over perfect ground. With two dipoles per row it is a narrow
screen ("Front-to-back ratio of narrow screens", above). For that class the measured correction
lowers the front-to-back ratio, from BS.705-2's 19.7 dB to 13.7 dB. It does so by raising the
radiation behind the screen, which is diffraction round the screen's edges as BS.705-2 describes
it. TCI states "20 dB typical" for the 611, so BS.705-2's own ratio is used by default
(`tci611Ftbr = 'bs705'`). The correction is a sensitivity case (`'narrow-screen'`).

**WYFR rhombics (TX 2, type 1; TX 7, type 2).** Main lobe as WRMI's engineers give it: about
18 dBi at about 10°, azimuth half-power beamwidth about 15°.

*Main lobe.* It is modelled with the same aperture as a travelling-wave radiator (end-fire factor
along the azimuth, no element factor), single-lobed in elevation as for the log periodics. No
upper half-power elevation is stated, so the ground's own first lobe is used: 4.9°–15.2°.

*Secondary lobes.* WRMI's engineers describe considerable secondary lobes, without figures.
Their directions and levels are taken from the nominal geometry on WRMI's technical page: type 1
`DRH168/36/223/29.6/55`, type 2 `DRH94/52.2/160/37.7/43`. These lobes are very sensitive to the
geometry ("WRMI's antennas from its technical page", above). So the secondary-lobe pattern is the
power average over 32 perturbed geometries, each relative to its own maximum. The geometries
follow a Halton sequence, with legs ±5 %, angles ±1° and height ±5 m (an assumed spread). Lobes
that move with small errors average out; those that persist remain.

*Composite.* The pattern is the larger of the main lobe and that average, the average taken
outside the main lobe's basin, both anchored at the gain (`ANTENNA_MODEL_CHOICES.rhombic =
'composite'`). The spread over the ensemble is a sensitivity, not added as a σ.

*Strongest secondary lobes.* In the checkpoint model they were 17.3–17.6 dBi at 31.5–32° and
16.7–17.3 dBi at 61–62° elevation along the beam, within 1 dB of the main lobe. They came from
the main-lobe model, not from the geometry: they were the further lobes of the single equivalent
height, which the single-lobe form removes. The geometry's own strongest secondary lobes are
now the strongest in the composite:

- **Type 1 at 7730 kHz:** 11.8 dBi at 32° along the beam (6.2 dB down), then about 8 dB down at
  23–25° off the beam.
- **Type 2 at 17790 kHz:** 14.9 dBi at 15.5° elevation 27° off the beam (3.1 dB down), and
  13–13.5 dBi at 5°–18.5°.

At 17790 kHz the published type 2 geometry has its maximum 27° off the long diagonal, at 5.4°
elevation, with a null on the diagonal at 10°. That disagrees with the main lobe WRMI's engineers
give. The geometry's main-lobe basin, the off-axis lobe, is left out, but the lobes beside it
remain. For TX 7 they are the least certain part of the model.

*Gain.* Both composites can radiate the stated 18 dBi: their directivities are 21.2 dBi
(type 1, 7730 kHz) and 18.65 dBi (type 2, 17790 kHz), so 18 dBi is kept. That bounds the
efficiency at 48 % and 86 %. A terminated rhombic dissipates part of its power in the
termination, which BS.705-2's directivity does not count. For type 2 the bound leaves little
room for that.

*Variants.*
- `main-lobe`: no secondary lobes; directivity 24.0 dBi.
- `page-figures`: the main lobe of WRMI's technical page per type (type 1: 20 dBi, 8°, 10°).
- `geometry`: the ensemble alone, scaled to the gain.
- The ground form of the main lobe: its lobes at 31.5° and 61° return, and the type 2 composite's
  directivity falls to 17.1 dBi.

At 17790 kHz the type 2 geometry, 43 m high, also puts the first ground-reflection lobe near
5.6°, not at the 10° stated: the nominal height and the stated take-off angle do not agree at
that frequency. The stated take-off angle is used, and WRMI was not asked further.

**Counted once.** The operator pattern goes into VOACAP like a documented one (the gain at each
mode's take-off angle). The generic antenna's gain is not added on top, and the power is
unchanged; a test checks both (`tests/operator-antennas.test.ts`).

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
- **Antenna patterns** (`tests/antenna-pattern.test.ts`; full comparison with scripts kept
  outside the repository), against the ITU reference patterns, not only their peak gains:
  - ITU-R BS.80-3, numeric tables for HR(S) 4/4/0.5 and 2/4/0.5 at 0.6–1.4 times the design
    frequency (directivity over real ground, screen of 50 wires per wavelength, which gives
    BS.80-3's 21 dB front-to-back ratio). Vertical pattern (Table 2): mean difference 0.02 dB
    and at most 0.1 dB within 10 dB of the maximum, at most 0.1 dB from 10 to 30 dB below it.
    Azimuthal patterns (Tables 3a and 3b): 0.02 dB in the main lobe, at most 0.6 dB in the side
    and back lobes. Slewed patterns (Table 4, slews 5–30°): 0.16 dB mean, 0.6 dB at most in the
    main lobe; 0.3 dB mean in the side lobes. Points ITU gives as 30 dB or more below the
    maximum are at least 25 dB below it in the model.
  - BS.80-3 Table 1 (maximum gain and elevation of 24 curtains): within 0.1 dB and 1° for
    aperiodic screens, curtains without reflector and one-bay tuned reflectors. For tuned
    reflectors two or four bays wide, BS.80-3 gives 0.3–2.3 dB more than the model (CHR 2/1/0.3:
    13.4 against 11.1 dBi). BS.705-2's figures of the same antennas (Fig. 69, CHR 2/1/0.5,
    12.6 dBi; Fig. 70, CHR 2/2/0.5, 15.5 dBi) agree with the model to 0.05 dB, while BS.80-3
    gives 14.5 and 16.5 dBi for them, more than the difference in normalisation explains. The two
    Recommendations disagree there; the model follows BS.705-2. 106 B26 entries use such
    antennas (EHR and CHR, two or more bays).
  - BS.705-2 Attachment 1, 21 pattern figures (curtains, slewed curtains, tropical, log-periodic,
    quadrant, crossed-dipole, rhombic and monopole antennas), digitised: 2,258 points within
    10 dB of the maximum differ by 0.43 dB on average (90 % within 1.2 dB; 9 digitising
    outliers above 10 dB excluded). The stated gains agree within 0.1 dB and the elevations of
    maximum within 1°, except: quadrant 5.1 against 5.3 dBi and crossed dipoles 5.4 against
    5.8 dBi (horizontal cut 1.7 dB off on average); the rhombic's maximum, 15.0 dBi, lies on its
    two lobes 20° either side of the axis at 26° elevation, where the figure states 14.4 dBi
    along the axis at 15°; for the log-periodic array the cuts agree to 0.2–0.4 dB, but the
    stated 17.3 dBi does not match the figure's own pattern (11.4 dBi in the model).
  - The normalisation does not depend on the integration step (2° × 4° against 1° × 2°: within
    0.01 dB for every type).
- **What each piece changes** (`scripts/compare-pieces.ts`). The pieces of the transmitter
  model can be switched off one by one (`TX_MODEL_PIECES` in `src/propagation/model-pieces.ts`):
  documented patterns, the azimuth average for unknown orientations, the uncertainty behind
  aperiodic screens, the narrow-screen FTBR correction, and borrowed powers. With all of
  them off, the model gives exactly the estimates it gave before (all 5,256 compared). Switched
  on one after the other, on the B26 schedule with HFCC parameters (20 December 2026, every
  3 hours, Heidelberg and Mar del Plata; 1,814 listed programmes, best frequency of each):
  - 278 programmes (15 %) change level, 241 down and 37 up. Most are in Heidelberg (187 of
    907, against 91 of 907 in Mar del Plata), where more of the listed stations have HFCC data.
    Among the 864 listings not "Improbable" before and after, the median SNR changes by
    −0.8 dB (10th–90th percentile −9.3 to +2.4 dB).
  - The patterns move 982 listings by more than 1 dB and 714 by more than 3 dB. The azimuth
    average moves 73 and 30 (against pointing at HFCC's azimuth 0), the narrow-screen
    correction 39 and 31, borrowed powers 39 and 39. The screen uncertainty changes
    reliabilities by at most 3 percentage points. (A smoothing over the take-off angle,
    measured in the same way, moved 2 and was removed; see above.)
  - Of the 189 changes of 6 dB or more (or two levels) in listings that are not "Improbable"
    both times, the pattern causes 184, the narrow-screen correction 3 and borrowed powers 2;
    176 are reductions. The generic
    beam (50°, −3 dB at 25° off-axis) is about twice as wide as a four-bay curtain's, which is
    3 dB down at about 13° (BS.80-3 Table 3a); long paths leave at 3–8°, below the maximum of
    most curtains; back and side lobes lie below the generic −3 dBi floor; and quadrants and
    single dipoles radiate little at low angles. Increases come from large curtains (HR 8/4,
    up to 22 dBi) near their beam and from tropical arrays on short paths.
  - **WRMI's antennas** (the last step, `operatorAntennas`; rerun on 25 December 2026 with the
    same date and hours, 1,786 listings): 32 listings change, all on WRMI frequencies, 30 by
    more than 1 dB and 18 by more than 3 dB. The median change is −2.7 dB. The extremes are
    +11.1 dB (7780 kHz at Heidelberg, 09 UTC, behind the 516 at 222°) and −9.0 dB (9955 kHz at
    Mar del Plata, 00 UTC, where the 527 at 17.2 dBi replaces a 22.5 dBi rhombic).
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
- **Antennas without HFCC data** keep the generic gain: a 17 dBi, 50° curtain or 2 dBi at every
  elevation, with no uncertainty. For small antennas this is wrong in azimuth and elevation
  alike.
- **Calculated, not measured, patterns.** The patterns assume ideal wires over average ground.
  Measured front-to-back ratios scatter by 2.9 dB about the calculation for an HR 4/4/1.0
  (included as an uncertainty). Curtains with one or two dipoles per row get an empirical 6 dB
  lower ratio, from three measured antennas (one-dipole curtains by extrapolation); its shape
  behind the screen, its dependence on frequency and on the number of rows are not measured
  (see "Front-to-back ratio of narrow screens"). The slew law and the quadrant formula depart
  from the ITU text (see "Transmitting-antenna patterns"), and BS.80-3 and BS.705-2 disagree on
  the gain of wide tuned-reflector curtains.
- **One take-off angle per mode.** VOACAP evaluates the gain at one monthly-median angle per
  mode (the long-path model at one average angle). On a night when the angle differs, a mode
  near a sharp lobe edge or null can be stronger or weaker than predicted; VOACAP's empirical
  deciles cover this only on average. Sporadic-E angles are not represented.
- **Unimodal day-to-day statistics.** On a short path near the MUF at night, real nights are
  closer to open or closed than VOACAP's two-piece normal suggests; VOACAP represents this by a
  lower median and a wider lower decile. An explicit two-case model was tried and removed (see
  "SNR distribution").
- **Interference is not modelled:** co-channel stations, adjacent channels and jamming.
  Two stations on the same frequency are ranked independently.
- **Schedules change without notice.** EiBi marks the month an entry was last confirmed; the
  details show it, and entries not confirmed for over 24 months are hidden by default. A
  station can still be off the air when the schedule says otherwise.
- **WRMI.** Its schedule is applied for its own site only, and only where its tables, grid and
  labels agree (DATA.md, "WRMI's own schedule"). Several system tables are older than the grid
  (Systems B, C, D and H "effective March 10, 2024"). A table does not override an EiBi entry
  logged after its date (Voice of Indonesia on 7780 kHz and Radio Prague at 2230 UTC stay as
  EiBi lists them), but where EiBi has no later log the days still come from an old table, and
  may be out of date; the grid confirms only the hour and the language. WRMI's own programmes
  (time buyers EiBi lists as WRMI) take a language from the tables only where the label names
  it, and then rest on the table alone; the others keep EiBi's language for WRMI (English on
  9955 kHz in the evening, though some programmes there have Spanish titles). Relays
  from tables in Eastern Time are converted for standard time and end on 13 March 2027, when the
  US changes to daylight time; from then until EiBi's season ends on 28 March they are not shown,
  the EiBi entries they changed are EiBi's again (split by date), and the grid's standard-time
  hours cut no entries. The update log warns about both, from two
  weeks before (DATA.md, "US clock changes"). The power at WRMI is
  as HFCC files it (100 kW); for the entries only WRMI lists, it is WRMI's nominal power on all
  frequencies (100 kW, by email), with the generic directional antenna along WRMI's beam, since
  HFCC's parameters are used only for entries EiBi lists (DATA.md, "WRMI's own schedule"). The
  transmitters can also run at 50 kW (technical page); a broadcast at reduced power is not
  modelled. Antennas are HFCC's filed types (see "WRMI's antennas" above); WRMI has offered to
  send the beam and antenna type of each frequency.
- **The receiving antenna and local noise vary a lot**, hence the disclaimer: "La recepción es
  estimada y puede variar según la antena, el entorno y las condiciones de propagación."

## Possible improvements

- **Gain uncertainty for assumed antennas** (postponed): a range for undocumented antennas, as
  for unknown powers, correlated with the power assumption. It needs priors that HFCC alone
  cannot give, since it lists mainly large broadcasters.
- **The uncertainty behind other aperiodic screens** as a propagated FTBR uncertainty, like
  the narrow screens', instead of a step at 90° (the 2.9 dB value unchanged).
- **The frequency dependence of measured front-to-back ratios** (about 10 dB per unit of
  frequency ratio in BS.705-2 Fig. 55, for two- and four-dipole screens alike), if more
  measurements than those 34 points can be found.
- **Transmitter-site powers for entries HFCC does not list**, each value with a cited public
  source.
- **ITU-R P.533 (ITURHFProp)** as an alternative engine, if its data terms allow it.
- **Co-channel conflict notes** in the details view.

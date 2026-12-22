# Onda Corta compared with other "what can I hear?" websites (December 2026)

Study of 22 December 2026. The question: do other websites that predict which shortwave broadcasts
can be heard at a given place and time agree with Onda Corta, and where they differ, is their model
or their data more reliable?

Short answer:
- **Data.** No site tested has transmitter data as complete as Onda Corta's. Nothing in their
  data is worth taking.
- **Models.** Two sites use rule-based heuristics and one a simplified physical model. Each
  disagreement traced to an assumption that established models contradict (beam rules, a 100 kW
  default, a ground-wave reach, a low MUF).
- **One real weakness of Onda Corta.** An independent engine, ITU-R P.533 (run by Proppy), points
  to it: VOACAP predicts far weaker signals than P.533 on long daytime paths under a high sun. A
  2026 validation study finds VOACAP's field strengths too low on average, most of all on
  long-distance, high-frequency and low-latitude circuits. This matters most at Onda Corta's
  default location, Mar del Plata, around noon in summer.

## Sites examined

| Site | What it predicts | Model | Schedule and transmitter data (as served on 22 Dec 2026) |
|---|---|---|---|
| [ShortwaveHQ](https://hqshortwaveradio.com/) ("What Can I Hear?", "Tonight") | Likely / Possible / Unlikely per broadcast, for one of 7 regions or a device location | Rules: a band score by local time (fixed day and night values per band, adjusted for solar flux and K), times day or night along the great circle at nine points (bands closed or marked down by rule), times whether the target area is the listener's region, times a bonus for ≥ 250 kW. A broadcast not aimed at the region is never "Likely". Paths under 1,200 km are not penalised. ([how it works](https://hqshortwaveradio.com/how-it-works/)) | EiBi B26: 4,732 rows, no weekdays. **No transmitter coordinates** in the file the model uses, power in 26 rows, relay country in 759. A transmitter is placed at its relay country's centroid, else at the station's country, or at the target area when that country is more than 3,500 km from it |
| [SWL Band Finder](https://swl-2tpf.onrender.com/) | SNR per broadcast and a verdict (clear, dominant, mixed with or under a co-channel station, not expected) | Simplified physics along the path: foF2 from the daily solar flux (5 + 0.05·SSN MHz by day, 2.5 + 0.025·SSN at night, with crest and season terms), hop MUF, P(open) = Φ((MUF − f)/0.14·MUF), D-layer absorption 200(1 + 0.0037·SSN)·cos^0.75χ·sec/(f + 1)², free-space loss + 12 dB, P.372-like noise. Ground wave assumed to reach 190·√P/f km. 100 kW when no power is listed. 16 dBi within ±15° of the azimuth, falling 0.5 dB per degree to −5 dBi | Shortwave.am and Shortwave.live merged (15,701 records). In its AM rows: coordinates 100 %, power 7 %, azimuth 6 % |
| [Shortwave.am](https://shortwave.am/) | Excellent / good / fair / poor | Points: day/night band (5), beam within 21° (10), distance class (10), power class (5), out of 30. "Unknown" without an azimuth | EiBi and AOKI. Only **3 %** of on-air broadcasts get a rating |
| [Proppy SWL](https://soundbytes.asia/proppy/swl) | MUF and LUF over 24 h for a transmitter site; no estimate per broadcast | ITU-R P.533-14 (ITURHFProp) | HFCC |

Not tested:
- FMSCAN needs an FMLIST account.
- short-wave.info gives only a generic day/night table, not a prediction for a place.
- VOACAP Online for SWL is point-to-point VOACAP, the method Onda Corta already uses.

Proppy's point-to-point tool was used as an **independent engine** (P.533 instead of VOACAP), not as
a list.

## Method

- **Scenarios.** 13 place-and-time pairs:
  - Heidelberg: your two listening sessions (18 Dec 21:30 UTC = 22:30 local; 19 Dec 12:40 UTC =
    13:40 local), 22 Dec 08:00 local and 22 Dec 20:00 local;
  - Mar del Plata: noon, 20:00 and 06:00 local;
  - New York, Tokyo and Sydney: noon and 20:00 local.
- **How each site was run.**
  - Each site's own model code ran in headless Chrome on the site's own live data, with the
    scenario's place, time and that day's solar flux (84–88) and K.
  - Every site computes its verdicts in the browser, so no location was sent to any site. Only
    times were sent: 13 schedule queries each to Band Finder and Shortwave.am.
  - Shortwave.am's "on now" flag follows the real clock, so on-air rows were selected from their
    start and end times.
  - Band Finder ran with its default antenna (an active loop) and "residential" noise.
- **Onda Corta** ran through `EngineHost.rank`, the app's code path, with the uncertain listings
  included and labelled.
- **Comparison.**
  - Matched by frequency (±1 kHz), using each site's best verdict per frequency.
  - "Audible" means:
    - Onda Corta: shown and not "Improbable" (≥ 3 dB);
    - ShortwaveHQ: Likely or Possible;
    - Band Finder: clear, dominant or mixed.
- **Engine cross-check.** 14 circuits, 24 hours × 2–30 MHz each, 1 kW, isotropic antennas,
  residential noise, 5 kHz, SSN 62 (Proppy's value for December 2026):
  - P.533-14 through Proppy's point-to-point tool;
  - Onda Corta's VOACAP port on the same grid.
- **Not done.**
  - Live measurements on public KiwiSDR receivers near each place: the session's permission check
    blocked the scan.
  - An ionosonde check of the two listening sessions: the GIRO database API returned 404 and then
    429 (rate limit).
- **Data handling.** Nothing from these sites was added to Onda Corta. Raw outputs stayed in the
  session's scratch directory.

## Results

### 1. Agreement between the lists

Frequencies called audible / frequencies on air in each site's data, and agreement with Onda Corta
on the frequencies both list:

| Scenario | Onda Corta | ShortwaveHQ | Band Finder | vs ShortwaveHQ: both / OC only / HQ only / neither | vs Band Finder: both / OC only / BF only / neither |
|---|---|---|---|---|---|
| Heidelberg 18 Dec 22:30 | 90/243 | 237/327 | 206/368 | 79 / 5 / 49 / 34 | 67 / 11 / 19 / 32 |
| Heidelberg 19 Dec 13:40 | 182/334 | 262/450 | 295/461 | 124 / 30 / 32 / 71 | 93 / 42 / 63 / 20 |
| Heidelberg 22 Dec 08:00 | 103/302 | 256/400 | 195/367 | 74 / 22 / 59 / 47 | 51 / 26 / 37 / 37 |
| Heidelberg 22 Dec 20:00 | 110/161 | 214/293 | 161/347 | 92 / 8 / 22 / 17 | 66 / 30 / 5 / 33 |
| Mar del Plata 12:00 | 3/294 | 144/398 | 84/439 | 2 / 0 / 75 / 147 | 3 / 0 / 31 / 167 |
| Mar del Plata 20:00 | 67/328 | 274/394 | 219/408 | 39 / 12 / 121 / 52 | 32 / 24 / 77 / 41 |
| Mar del Plata 06:00 | 98/333 | 88/434 | 151/421 | 25 / 49 / 24 / 137 | 21 / 42 / 21 / 97 |
| New York 12:00 | 53/194 | 141/336 | 257/396 | 43 / 7 / 29 / 92 | 30 / 20 / 90 / 27 |
| New York 20:00 | 83/329 | 223/402 | 217/424 | 68 / 7 / 65 / 98 | 46 / 30 / 49 / 70 |
| Tokyo 12:00 | 217/339 | 234/402 | 290/415 | 130 / 3 / 31 / 72 | 86 / 4 / 75 / 26 |
| Tokyo 20:00 | 304/371 | 329/449 | 231/455 | 186 / 19 / 25 / 36 | 94 / 67 / 21 / 35 |
| Sydney 12:00 | 22/330 | 163/402 | 119/425 | 17 / 3 / 82 / 137 | 16 / 1 / 55 / 124 |
| Sydney 20:00 | 218/335 | 175/434 | 203/408 | 50 / 85 / 43 / 59 | 57 / 41 / 39 / 41 |

Pooled:
- **ShortwaveHQ:** agreement 68 %, Cohen's κ 0.37 (n = 2,835).
- **Band Finder:** agreement 61 %, κ 0.22 (n = 2,332).
- Both call more frequencies audible than Onda Corta (657 and 582 against 250 and 338). The gap
  is largest at noon in the southern summer.

Causes of disagreement:

| Onda Corta vs | Count | Cause |
|---|---|---|
| ShortwaveHQ | 352 | HQ audible; Onda Corta weak but propagating (−20 to 3 dB): power and antenna decide |
| | 219 | Onda Corta audible; HQ "not aimed at your region", so never "Likely" (Possible only with a high band score) |
| | 183 | HQ audible; Onda Corta deep daytime absorption (SNR < −20 dB with the MUF open) |
| | 92 | HQ audible; Onda Corta above the MUF or in the skip zone (MUFday < 0.5) |
| | 30 | HQ audible; Onda Corta documented power ≤ 10 kW |
| | 31 | Onda Corta audible; HQ daylight rule or low band score |
| Band Finder | 317 | BF audible; Onda Corta weak but propagating (−20 to 3 dB). In 265 of 300 checked, BF assumed 100 kW; in 245, Onda Corta had a documented power |
| | 278 | Onda Corta audible; BF's MUF closes the path |
| | 215 | BF audible; Onda Corta deep daytime absorption |
| | 59 | Onda Corta audible; BF's SNR too low |
| | 50 | other (low documented power, skip zone; BF's ground-wave rule in 7) |

Two systematic offsets, comparing Band Finder with Onda Corta for the same transmitter:
- **MUF:** Band Finder's is a median **0.73** times VOACAP's (quartiles 0.62–0.86). Its live input
  is the daily flux, 84 ≈ SSN 24, against the R12 of 57 that monthly-median models are
  calibrated for. P.533's operational MUF is usually *higher* than VOACAP's (table in section 3).
- **SNR:** where Onda Corta's estimate is above −40 dB, Band Finder's is a median **18.6 dB
  higher** (quartiles +7.4 to +30.8).

### 2. Your listening observations

Heidelberg, XHDATA D-808 on its whip. Onda Corta values are for the city coordinates, so they
differ slightly from the case study in MODEL.md.

| kHz | Listing (schedule) | Heard | Onda Corta | ShortwaveHQ | Band Finder | Shortwave.am |
|---|---|---|---|---|---|---|
| 3955 | KBS World Radio via Woofferton | yes | Excelente, 64 dB | Likely | mixed (it also lists Channel 292, Rohrbach, on 3955) | good |
| 3965 | World Music Radio, Hvidovre | yes | Muy buena, 37 dB | Likely | clear | unknown |
| 5900 | Kostinbrod (Brother Stair / Iran International) | yes | Excelente, 58 dB | Likely | dominant | unknown |
| 7250 | Radio Romania Int., Tiganesti | yes | Excelente, 50 dB | **Possible** (its target, E. North America, moves the transmitter to the eastern USA) | clear | unknown |
| 7445 | CRI, Urumqi | yes | Excelente, 46 dB | Likely | clear | unknown |
| 9600 | CRI, Kashi | yes | Excelente, 51 dB | Likely | clear | unknown |
| 3265 | SunDance Radio, Nijmegen | no | Excelente, 49 dB | Likely | clear (ground-wave rule: 100 kW assumed, 338 km) | unknown |
| 3995 | HCJB, Weenermoor (1 kW) | no | Muy buena, 31 dB | Likely | clear (ground-wave rule: 100 kW assumed, 432 km) | unknown |
| 11975 | CRI via Mali | no | Excelente, 50 dB | Possible | not in its schedule then | unknown |
| 5835 | Radio Europa | no | hidden (site unknown) | Likely | not listed | not listed |
| 6931 | Indy Radio | no | hidden (irregular, site unknown) | Likely | not listed | unknown |
| 15460 | Radio Romania Int., Galbeni (19 Dec, 13:40 local) | no | Excelente, 69 dB | Likely | not expected (its MUF 12.2 MHz, P(open) 0.03) | unknown |

**Tallies:**
- **Heard (6):** all three models call them audible. ShortwaveHQ rates RRI 7250 only "Possible".
- **Not heard (6):**
  - Onda Corta: 2 right, both hidden listings.
  - ShortwaveHQ: none right.
  - Band Finder: 4 right. Three are listings its merged schedule does not carry at that hour, and
    the fourth is its MUF call on 15460.

The scorecard does not show that another site is more reliable:
- **Band Finder's 3 absent listings** are a schedule difference: absent, not predicted silent.
  Whether CRI's Mali relay was on air is not known.
- **Its 15460 call goes against both standard engines.**
  - VOACAP gives a median MUF of 18.7 MHz at 12 UTC (SSN 62), P.533 an operational MUF of
    23.7 MHz.
  - Both put a 1 kW isotropic signal at 22–24 dB at 15 MHz.
  - It agrees with the low daily flux (86) of that day, already noted as an open question
    (VOACAP with R12 from the daily flux gives MUF 15.5 MHz, MUFday 0.52).
  - Without ionosonde data it cannot be said which was right.
- **Its SunDance and HCJB verdicts come from its 100 kW default and its ground-wave rule.** That
  rule has 100 kW at 4 MHz reach 475 km.
- **Twelve observations** from one place over two sessions cannot rank the models.

### 3. VOACAP against P.533 (independent engine)

The two engines' noise agrees within 0.5 dB on every circuit (both ITU-R P.372), so every
difference is in the signal. Median SNR, 1 kW isotropic, 5 kHz:

| Circuit, time (UTC) | f (MHz) | VOACAP (Onda Corta) | P.533 (Proppy) | VOACAP MUF / P.533 OPMUF (MHz) |
|---|---|---|---|---|
| Bauta → Mar del Plata, 23 (night) | 9 / 12 / 15 / 18 | −8.1 / −0.1 / 4.8 / 6.9 | −8.1 / 1.0 / 5.7 / 5.8 | 24.2 / 23.4 |
| Taiwan → Tokyo, 11 (evening) | 6 / 9 / 12 / 15 | 15.9 / 19.3 / 20.2 / 21.7 | 18.9 / 21.0 / 20.5 / 22.2 | 16.9 / 21.6 |
| Galbeni → Mannheim, 12 (winter noon) | 9 / 12 / 15 / 18 | 20.4 / 22.0 / 24.1 / 25.5 | 15.3 / 21.1 / 22.1 / 24.5 | 18.7 / 23.7 |
| **Brasília → Mar del Plata, 15 (summer noon)** | 9 / 12 / 15 / 18 | **−50.5 / −15.0 / −4.1 / 10.8** | **0.8 / 10.9 / 17.1 / 19.8** | 24.6 / 27.6 |
| **Greenville NC → Mar del Plata, 15** | 12 / 15 / 18 / 21 | **−65.6 / −42.0 / −24.6 / −9.8** | **−29.6 / −16.7 / −9.5 / −6.1** | 31.5 / 26.4 |
| **Tinang → Sydney, 01 (summer noon)** | 9 / 12 / 15 / 18 | **−70.5 / −35.5 / −14.8 / −6.6** | **−7.8 / −1.9 / 1.6 / 3.1** | 22.5 / 25.8 |
| **Kunming → Tokyo, 03 (noon)** | 9 / 12 / 15 / 18 | **−31.3 / −21.5 / −4.2 / 6.7** | **−13.7 / 0.5 / 8.4 / 12.2** | 25.1 / 33.8 |
| Weenermoor → Mannheim, 21 (night, 433 km) | 3 / 4 / 6 | 32.3 / 27.8 / 6.7 | 23.1 / 9.8 / −7.0 | 3.7 / 4.9 |
| Woofferton → Mannheim, 21 | 3 / 4 / 6 | 27.5 / 28.6 / 17.9 | 20.2 / 20.5 / −0.7 | 4.7 / 6.2 |
| Kati (Mali) → Mannheim, 21 | 9 / 12 / 15 | 8.2 / 10.3 / −6.4 | 11.5 / −1.0 / −18.7 | 14.5 / 14.3 |

- **Where the two agree:** at night and on mid-latitude daytime paths, typically within a few dB.
- **Daytime under a high sun on multi-hop paths:** VOACAP is **20–35 dB more pessimistic** at
  6–15 MHz. VOACAP picks E or F1 modes with heavy absorption there, and its MUF is lower.
- **Short night paths at 4 MHz:** P.533 is 8–18 dB lower.
- **Overall:** over all 6,583 grid points where at least one engine is above −20 dB, VOACAP −
  P.533 has a median of −4.1 dB (quartiles −12.5 and +0.8).
- **The port is not the cause.** The VOACAP Fortran program gives the same daytime losses
  (`tests/fixtures/voacapl-reference.json`, Brasília → Mar del Plata, January, SSN 120,
  15 UTC):
  - 9.6 MHz: loss 210 dB, mode 2E, SNR −26 dB-Hz;
  - 11.98 MHz: 177 dB, SNR 9 dB-Hz.

**Measurements in the literature.** Zhu et al. (2026) scored REC533 (P.533), ICEPAC and VOACAP
against the CCIR measurement data set with the ITU's standardized procedure:
- REC533: bias 0.28 dB(µV/m), error standard deviation 9.81 dB.
- ICEPAC and VOACAP: "systematic underestimation of approximately 4 dB(μV/m), with substantially
  larger dispersion exceeding 15 dB(μV/m), particularly for long-distance circuits, at high
  frequencies, and in low-latitude regions".

This study's −4.1 dB median offset has the same sign and size. One caveat: the CCIR measurements
are also the data P.533 was developed and tested against, so its advantage on them may be partly
home ground.

**What it means for Onda Corta.** At Mar del Plata, 12:00 local on 22 December:
- Onda Corta has only **2** frequencies at "Regular" or better.
- A uniform +10 dB (where MUFday ≥ 0.5) would give 9; +20 dB would give 24. This is a crude
  sensitivity check, not a prediction.
- Example: Rádio Nacional da Amazônia, 11780 kHz (Brasília, 2,655 km, 100 kW, −3 dBi toward Mar
  del Plata):
  - Onda Corta: 1.6 dB, "Improbable".
  - The same power and gain on P.533's path gives about 28 dB, "Muy buena".
- Example: Radio Martí, 15160 kHz (Greenville NC, rhombic pointing at 164°, the bearing of Mar del
  Plata, 250 kW):
  - Onda Corta: −0.8 dB.
  - With P.533's path: about 28 dB.

## Data quality compared

Pooled over the 13 scenarios, rows on air:

| | Transmitter location | Power | Antenna / azimuth |
|---|---|---|---|
| Onda Corta | site known for 98 % (EiBi site codes) | from a source for 51 % (HFCC) | HFCC antenna patterns (BS.705-2) where documented |
| ShortwaveHQ | none in its data; country or target centroids. Against EiBi/HFCC sites: median error 302 km, 45 % > 500 km, 16 % > 2,000 km | 0.5 % of rows | target area only |
| Band Finder | coordinates for 100 % | 7 % (else 100 kW assumed) | azimuth 6 % |
| Shortwave.am | coordinates | 6 % | azimuth 3 % (the rest unrated) |

ShortwaveHQ's methods page says HFCC supplies coordinates and power where available. The data file
its model loads (`/data/schedule.json`, 22 Dec 2026) contains neither.

## Conclusions

1. **Data.** Onda Corta's transmitter data is the most complete of the group. None of the other
   sites has data that would improve it.
2. **Models.** ShortwaveHQ and Shortwave.am are rule-based. They cannot represent:
   - the skip zone: paths under 1,200 km are never penalised, so SunDance and HCJB come out
     "Likely";
   - power, beyond a bonus at ≥ 250 kW;
   - the MUF.

   ShortwaveHQ never calls a station beamed elsewhere "Likely". That made Radio Romania's 7250 kHz,
   which you heard, only "Possible".

   Band Finder's physics is simplified, and three of its assumptions lie outside established
   models:
   - a 100 kW default;
   - a ground-wave reach of hundreds of kilometres;
   - a MUF about a quarter below VOACAP's.

   Its SNRs run a median 19 dB above Onda Corta's. It has one good idea: a co-channel verdict
   ("mixed with", "under").
3. **One credible weakness in Onda Corta, found through P.533 rather than through any site's
   list.** VOACAP's daytime signal on long, high-sun paths is 20–35 dB below P.533's. A published
   validation finds VOACAP's field strengths too low on average, especially on long, low-latitude,
   high-frequency circuits.

   The other sites' longer midday lists point the same way, but they get there through their own
   simplifications, not a better method. Whether real midday signals in the southern summer are
   nearer VOACAP or P.533 has not been measured here.
4. **Your observations.** On these 12 the four sites differ, but not in a way that ranks them. Onda
   Corta's misses (SunDance, HCJB, CRI via Mali, RRI 15460) are the open cases already in MODEL.md.
   None of the other sites explains them with better data.

## Proposals (none implemented)

- **A. Measure the daytime question before changing anything.** Use public receivers near
  Buenos Aires around 12:00 local on a weekday, for example the Radio Club Argentino KiwiSDR. The
  engines disagree by 25 dB or more on:
  - Rádio Nacional da Amazônia 11780: Onda Corta "Improbable", P.533 about "Muy buena";
  - Radio Martí 15160 and 13570 kHz;
  - Radio Habana Cuba 15140 kHz.

  A strong signal would favour P.533, nothing would favour VOACAP. A browser is enough.
- **B. If A favours P.533:** P.533-14 as a second engine, or as a cross-check for daytime high-sun
  paths. Two points:
  - Implementing the published ITU-R equations is covered by the ITU-R grant (see the licensing
    notes).
  - It is a substantial piece of work: P.1239 maps, P.533's field-strength methods for under
    7,000 km and over 9,000 km, and the interpolation between them.
- **C. Ionosonde data** for the two listening sessions, when the GIRO API is reachable again: it
  would separate the skip zone from the transmitter for HCJB 3995, SunDance 3265 and RRI 15460.
- **D. Co-channel notes,** already listed under "Possible improvements" in MODEL.md. Band Finder
  shows a simple form (a station within 1 kHz and 10 dB is "mixed").

## Follow-up (22–23 December 2026)

- **A:** to be done by listening in Argentina.
- **Outside audit.** A comparison prepared outside this study set predictions against
  spectral peaks from public receivers in Itajaí (Brazil), Southampton and near Stuttgart, 16–22
  December. It had no demodulation or station identification, and its measurements were not
  rechecked here.
  - Its Onda Corta values match this engine exactly.
  - At Itajaí by day, frequencies P.533 rates at least 17 dB but VOACAP below 3 dB were detected
    8 % of the time. Those both rate below 3 dB: 3 %. Those both rate at least 17 dB: 42 %.
  - Itajaí is one hop from Brasília, where VOACAP is not pessimistic, so the Argentine
    question (A) is still open.
  - B is on hold.
- **Implemented from that audit's findings:**
  - **Alternative frequencies.** EiBi `alt` entries are shown in a programme's details as
    "Frecuencias alternativas", with the reception they would have if on air (`dc89c5b`). This
    includes an AM alternative of a DRM broadcast when the main station has no programme of its
    own then, for example RRI's 9770 kHz for 9570 kHz DRM (`d41d58f`).
  - **Registrations.** The rule now also covers a station's part-day listings at a site where it
    lists more than 3 frequencies around the clock (`d41d58f`).
  - Both are described in DATA.md and MODEL.md.

## Sources

- ShortwaveHQ, [How it works](https://hqshortwaveradio.com/how-it-works/), and its page code
  (`swHere`, `tnPlan`, `tnPath`, `tnTxLoc`), read 22 Dec 2026.
- SWL Band Finder, `static/js/model.js` and `static/js/stationmodel.js`, read 22 Dec 2026.
- Shortwave.am, `js/main.js` (`getSignalStrength`), read 22 Dec 2026.
- Proppy (J. Watson), [About](https://soundbytes.asia/proppy/help/about): ITURHFProp,
  P.533-14; point-to-point predictions run 22 Dec 2026.
- Zhu, Z.-F., Yu, Q., Shi, Y.-F., Yang, C., Fan, J.-Q., Wang, J. (2026). Exploring the
  applicability of three popular models for predicting the received field strength of HF sky-wave
  propagation and communication. *Space Weather* 24. doi:10.1029/2025SW004907 (abstract via
  Crossref).

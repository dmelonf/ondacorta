# Validation of the WRMI antenna models and coverage maps

How the operator antenna models (docs/MODEL.md, "Operator antennas") and the coverage maps are
checked before they are used. Three questions are kept apart:

1. **Verification:** does the TypeScript engine compute what VOACAP computes, given identical
   inputs? (Section 8.1 of the plan; `validation/verify-engine.ts`.)
2. **Sensitivity:** how much do the predictions depend on the antenna figures, on the open
   model choices, and on the program (Section 8.2: standard VOACAP with its own antennas against
   Onda Corta; `validation/configurations.ts` and `validation/impact.ts`.)
3. **Validation against observations:** do the predictions agree with what receivers record?
   (Section 8.3; `validation/observations.ts`.)

Agreement with VOACAP shows that the port is faithful. It does not show that the predictions
are right, and nothing here is tuned to make them agree.

The scripts, their inputs and their outputs stay outside the website: `validation/` is not part of
the build, and its outputs (`validation/out/`) are not committed.

## Reference program

voacapl 0.7.5 (VOACAP 16.1207, Linux port), built from source. The version letter selects code
paths (docs/PROPAGATION_ENGINE.md, "Which VOACAP"): `W` on paths up to 2000.01 km (one control
point), `A` above. A diagnostic build changes one line of `curmuf.for`, so that on paths of up to
4000 km (three control points) the F2 variability is read at the midpoint, as DVOACAP and this
port do. It is used only to separate that indexing difference from any other.

Three details of running voacapl that otherwise produce spurious differences are handled by
`validation/lib/voacapl.ts` (docs/PROPAGATION_ENGINE.md): `north_pole.txt` copied into the run
directory, the long path selected by `NPSL`, and the man-made noise as an integer (−145 dBW).

## Cases

`validation/lib/cases.ts`:

- transmitter: WRMI, 27.46° N 80.93° W (two decimals, as on VOACAP's CIRCUIT card), 100 kW;
- receivers: 13 cities (Mar del Plata, Buenos Aires, São Paulo, Brasília, Havana, Mexico City,
  New York, Chicago, Los Angeles, Vancouver, London, Heidelberg, Madrid) and the points 1500,
  3000, 6000 and 9000 km along each of WRMI's 8 beam azimuths: 45 receivers;
- epochs: March, June, September and December at SSN 60, and December at SSN 10 and 150;
- 24 hours; minimum take-off angle 3°; required SNR 73 dB-Hz and reliability 0.9 for VOACAP's
  own outputs (the app's thresholds are applied separately);
- schedule: season B26 as generated on 23 December 2026 (`public/data/schedule.json`; the
  refresh of 25 December has the same entries).

## 8.1 Numerical verification (`validation/verify-engine.ts`)

Each circuit is run in voacapl and in the engine with the same inputs, and every printed
quantity is compared hour by hour: take-off and arrival angles, delay, virtual height, MUFday,
loss, field strength, signal power and its deciles, noise, SNR and its deciles, required power,
reliability, the mode, the transmitter and receiver gains, and the MUF column. A value agrees if
it lies within 0.55 units of the last digit VOACAP prints; anything else is listed and
diagnosed.

1. **Isotropic antennas** at the 13 WRMI frequencies.
2. **Identical directional patterns.** Each transmitter's pattern, as the app computes it, is
   written as a VOACAP type-13 table (360 azimuths × 91 elevations, whole degrees) for both
   configurations: the schedule's (HFCC) antennas and the operator's. The engine then evaluates
   (a) the same table as VOACAP does (`gain.for`: linear between whole degrees of azimuth, then
   of elevation), which must agree within print rounding; and (b) the pattern itself, exactly.
   The difference between (a) and (b) is the effect of VOACAP's tabulation, which only the
   reference has. It is reported separately and is not a disagreement of the engine.

### Results (24 December 2026)

6,480 circuit-hours with isotropic antennas (45 receivers × 6 epochs × 24 h, 13 frequencies and
the MUF column: 90,208 frequency cells) and 84,240 with each configuration's patterns (one
frequency per transmitter and the MUF column: 161,824 cells). Share of cells within print
rounding:

| Comparison | Reference build | Mode | SNR | Reliability | Circuit-hours with any cell outside |
|---|---|---|---|---|---|
| Isotropic | official (`W` ≤ 2000 km, `A` above) | 99.96 % | 99.32 % | 99.33 % | 278 |
| Isotropic | diagnostic | 99.96 % | 99.84 % | 99.96 % | 90 (72 with an F1 layer) |
| Schedule patterns, as tabulated | diagnostic | 99.93 % | 99.82 % | 99.87 % | 759 |
| Operator patterns, as tabulated | diagnostic | 99.94 % | 99.81 % | 99.84 % | 757 |

The MUF agrees within rounding at every circuit-hour (6,480).

What remains, with the diagnostic build:

- **F1 layer.** Apart from the MUF column (next item), all residuals larger than about 1.2 dB in
  SNR are at hours with an F1 layer at a
  control point, where VOACAP runs LECDEN twice and the engine once (docs/PROPAGATION_ENGINE.md,
  "Differences from VOACAP 16.1207", item 2): up to 21 dB in SNR at isolated hours (e.g. the
  355° beam, 9000 km, June 23 UT, 7.57 MHz), mostly on 1500–3000 km daytime paths at SSN 10.
- **MUF column.** At the MUF itself VOACAP's result depends on whether the mode is just
  supported, and small differences in the reflection height (395.64 km against 395) change it:
  4 isotropic cells and 53 cells with the operator patterns, up to 8 dB in SNR.
- **Mode labels.** 68 cells with the operator patterns print 3F2 against 2F2 (or 4F2 against
  3F2) while every other printed quantity, including the take-off angle and the delay, agrees:
  two modes tie, and the label of the tie differs.
- **Single cases** near the rounding limit (one 1.15 dB SNR difference at 9000 km on the 160°
  beam in December, SSN 60, 11 UT; a reliability of 0.0071 against 0).
- **Transmitter gain printed.** In about 1 % of the cells with patterns, on 7000–10000 km paths,
  VOACAP's printed TGAIN differs (by up to 21 dB) while the take-off angle, the signal power and
  the SNR agree: VOACAP prints there the gain of another mode than the one it uses.
- **No signal.** Cells where VOACAP prints a signal of −300 to −477 dBW give the "maximum"
  differences of 160 dB in the statistics; they are cells without a usable mode in both programs.

The official build differs from the diagnostic only on 2000–4000 km paths where the second
sample area controls the MUF: there version `A` reads the F2 variability at the control point
1000 km from the receiver, DVOACAP and the engine at the midpoint (docs/PROPAGATION_ENGINE.md,
"Which VOACAP"). That accounts for the difference between 278 and 90 circuit-hours.

**VOACAP's tabulation of the patterns** (engine with the exact pattern against the same engine
with the type-13 table): transmitter gain at the mode's take-off angle r.m.s. 0.11–0.17 dB, 99th
percentile 0.25–0.29 dB; SNR r.m.s. 0.08 dB, 99th percentile 0.18–0.23 dB; reliability 99th
percentile 0.002–0.003. The maxima (13 and 9 dB in gain, 11 and 17 dB in SNR) are in the nulls
of the patterns and at the 15 (schedule) and 26 (operator) circuit-hours where the tabulation
changes the mode. Comparing the app's exact patterns with VOACAP therefore needs the table;
beyond that, the tabulation itself matters only near nulls.

**Conclusion.** With identical inputs and identical patterns the engine reproduces voacapl within
print rounding except for the two documented differences (F1 profile, CURMUF indexing) and
isolated edge cases. Nothing was changed in the engine.

The operator tables of this comparison are those of the checkpoint model (before the
single-lobe elevation form); the verification concerns the engine, whatever pattern it is given.

## 8.2 Configurations A–D (`validation/configurations.ts`)

Four configurations, at the receivers and epochs of 8.1, to tell differences of engine from
differences of information:

| | Program | Antennas |
|---|---|---|
| **A** | voacapl (official build) | VOACAP's own models of the schedule's (HFCC) designations |
| **B** | Onda Corta | the schedule's designations, with the app's BS.705-2 code (the previous assumptions) |
| **C** | Onda Corta | WRMI's assignments, with the operator antenna models (the current model) |
| **D** | voacapl | C's patterns, as type-13 tables |
| Bt | voacapl | B's patterns, as type-13 tables |

Bt is added so that each step can be isolated: C − A = (C − D) + (D − Bt) + (Bt − A), that is
engine and tabulation, then information, then antenna code.

**VOACAP's own antennas (A).** The schedule gives two designations for WRMI's 13 transmitters:
LPH18/36.5/32.2/16.7/1.4/13.2/200 for seven and RH155/68/40 for six (docs/MODEL.md). VOACAP models
them with its HFBC84 types 5 (horizontal log periodic) and 7 (horizontal rhombic), with the same
ground as the app (relative permittivity 4, 0.01 S/m). Three details:

- **Maximum gains.** For these types voacapl reads the maximum gain at each MHz from the antenna
  file. VOACAP's Windows antenna editor computes these values; voacapl cannot.
  `validation/voacap-antennas/dgains.for` computes them with voacapl's own routines (`antinit2`,
  `dirgain`). It reproduces the values in voacapl's sample files: `sample.07` exactly and
  `sample.05` within 0.01 dB.
- **Element lengths.** BS.705-2's LPH designation gives the half-lengths of the shortest and
  longest elements (as `antenna-pattern.ts` reads them). VOACAP's type 5 takes full lengths.
- **Standard behaviour.** Point to point, VOACAP computes these types at whole MHz (2–30) and
  interpolates linearly in frequency. Its floor is 30 dB below the maximum; the app uses
  BS.705-2's 25 dB (Part 2, § 5.3). Both are kept as they are, since A is meant to be standard
  VOACAP.

**The two antenna codes compared directly.** These are the gain tables voacapl writes, at whole
MHz:

- **RH155/68/40.** Along the beam, VOACAP's type 7 and `antenna-pattern.ts` agree within 0.05 dB
  in the main lobe (6–18 MHz, 3–20° elevation). They differ only in the nulls, where the floors
  differ.
- **LPH18/36.5/32.2/16.7/1.4/13.2/200.** Along the beam the elevation profiles have the same
  shape, but VOACAP's is lower by a nearly constant 0.9–2.0 dB (6–22 MHz). Off the beam VOACAP
  radiates more at high elevations and towards the rear. At 10 MHz, 180° off the beam and 10°
  elevation, it gives −8.9 dBi against −13.1 dBi (the app's floor). Its front-to-back ratio there
  is about 17 dB, against more than 23 dB in the app. So, after normalisation, its peak gain is
  lower.
- **The boom slope matters.** The record has the shortest element higher (32.2 m against
  16.7 m), and there the two codes' peak gains differ by 0.9–2.0 dB. With the slope reversed
  (longest element higher) they agree within 0.4 dB; with a level boom, within 0.4–0.7 dB. Both
  implement BS.705-2 § 5.3.2.1. The cause of the difference was not traced, and neither code was
  changed.

**Results.** The comparison covers 84,240 cell-hours: 13 transmitters, each on its own frequency,
× 45 receivers × 6 epochs × 24 hours. Conventions:

- SNR is in 5 kHz, floored at −40 dB.
- Our engine's values are rounded as VOACAP prints them (whole dB-Hz; reliability to 0.01), so
  print rounding does not move cells across the level thresholds.
- "Useful" cells are those where either configuration is at least "fair" (9 dB).
- Medians come in whole decibels because VOACAP prints whole decibels.

| Difference | What it isolates | ΔSNR useful: median (5–95 %) | RMS | Level up / down | Two or more up / down |
|---|---|---|---|---|---|
| Bt − B | engine and tabulation, schedule patterns | 0 (0, 0) dB | 0.5 dB | 0.2 / 0.3 % | 0 / 0 % |
| D − C | engine and tabulation, operator patterns | 0 (0, 0) dB | 0.4 dB | 0.2 / 0.2 % | 0 / 0 % |
| A − Bt | antenna code (VOACAP's against the app's, same designations) | −1 (−5, +6) dB | 3.4 dB | 7.6 / 19.6 % | 0.6 / 0.1 % |
| A − B | standard VOACAP against Onda Corta before | −1 (−5, +6) dB | 3.4 dB | 7.6 / 19.7 % | 0.6 / 0.1 % |
| C − B | information, in Onda Corta | +2 (−7, +10) dB | 5.4 dB | 28.0 / 15.0 % | 2.4 / 0.7 % |
| D − Bt | information, in voacapl | +2 (−7, +10) dB | 5.3 dB | 28.0 / 14.9 % | 2.4 / 0.6 % |
| D − A | information and antenna code, in voacapl | +3 (−7, +10) dB | 5.5 dB | 34.2 / 9.5 % | 2.2 / 0.5 % |
| C − A | Onda Corta now against standard VOACAP | +3 (−7, +10) dB | 5.5 dB | 34.2 / 9.5 % | 2.3 / 0.6 % |

Per transmitter (median ΔSNR, useful cells; "beam": receivers within 30° of either
configuration's azimuth):

| TX | kHz | B (schedule) | C (operator) | A − Bt, beam / outside | C − B, beam / outside | C − A (5–95 %) |
|---|---|---|---|---|---|---|
| 2 | 7730 | RH155/68/40, 44° | double rhomboid type 1, 44° | 0 / −4 | −2 / −3 | +1 (−5, +3) |
| 3 | 5800 | RH155/68/40, 160° | TCI 527-6, 160° | 0 / −4 | +6 / −2 | +3 (−8, +12) |
| 4 | 5050 | RH155/68/40, 160° | TCI 527-6, 160° | 0 / −4 | +5 / −1 | +4 (−12, +13) |
| 5 | 7570 | LPH18, 285° | TCI 516-6, 285° | −2 / +1 | +4 / +4 | +2 (−5, +7) |
| 6 | 9395 | LPH18, 355° | TCI 516-6, 355° | −1 / −1 | +4 / +3 | +4 (+3, +7) |
| 7 | 17790 | RH155/68/40, 160° | double rhomboid type 2, 142° | 0 / −6 | 0 / −1 | +3 (−6, +14) |
| 8 | 5950 | LPH18, 355° | TCI 516-6, 355° | −2 / 0 | +7 / +7 | +7 (−2, +11) |
| 9 | 15770 | RH155/68/40, 44° | AHR 2/4/1.0, 44° | 0 / −5 | −1 / −3 | +2 (−4, +7) |
| 10 | 9955 | RH155/68/40, 160° | TCI 527-6, 160° | 0 / −5 | +3 / −5 | 0 (−10, +9) |
| 11 | 9455 | LPH18, 315° | TCI 516-6, 315° | −1 / −2 | +4 / +3 | +5 (+3, +7) |
| 12 | 5850 | LPH18, 315° | TCI 516-6, 315° | −2 / +1 | +8 / +6 | +7 (−7, +11) |
| 13 | 7780 | LPH18, 222° | TCI 516-6, 222° | −2 / +1 | +3 / +4 | +2 (−4, +6) |
| 14 | 5010 | LPH18, 181° | TCI 515-3, 181° | −1 / 0 | +2 / −5 | −1 (−8, +3) |

What the table shows:

1. **Engine.** Bt − B and D − C are zero from the 5th to the 95th percentile, and move 0.2–0.3 %
   of useful cells by one level. The RMS is largest on 2000–4000 km paths (0.7 dB), where the
   official build reads the F2 variability at another control point (8.1). By distance band,
   D − C has RMS 0.27 dB up to 2000 km, 0.71 dB at 2000–4000 km, 0.14 dB at 4000–7000 km and
   0.17 dB at 7000–10000 km, where the short and long models are blended. No receiver of the set
   is beyond 10,000 km. The information effect is therefore the same in both programs: C − B and
   D − Bt agree within 0.1 dB or 0.1 percentage point in every column of the table above.
2. **Antenna code.** Within the beams, VOACAP's rhombic agrees with the app's (median 0 dB), and
   VOACAP's log periodic is 1–2 dB lower, as its gain tables show. Outside the beams, VOACAP's
   rhombic is 4–6 dB lower because of the floor: 30 dB below the maximum against 25 dB. Its log
   periodic is between −2 and +1 dB at the median, and up to 7–12 dB higher at the 95th
   percentile, from its larger rear and high-angle radiation.
3. **Onda Corta now against standard VOACAP.** With the schedule's designations, standard
   VOACAP is 1 dB below Onda Corta's previous model at the median (A − B). Onda Corta's current
   model is 3 dB above standard VOACAP at the median (C − A); 34 % of useful cells are one level
   higher and 9.5 % one level lower. Of the median 3 dB, 2 dB are information (C − B: the
   operator's antennas in place of the schedule's) and 1 dB is the antenna code (B − A: the
   floor and the log-periodic normalisation). Information dominates for the six 516s, where the
   antenna gain and its 14 dB front-to-back ratio give C − B of +3 to +8 dB in the beams.

A comparison between two programs cannot say which configuration is closer to reality. That
needs observations (section 8.3).

**17790 kHz (TX 7).** The two configurations point it differently: 160° with RH155/68/40 in B,
142° with the double rhomboid type 2 in C. C − B is 0 dB at the median within the beams
(5–95 %: −6 to +11 dB) and −1 dB outside; C − A is +3 dB (−6 to +14 dB), with 41 % of useful
cells one level up and 8 % down. On the maps (sensitivity, below), 35.3 % of the useful
area-hours go up a level from B to C and 19.7 % down.

**Not done.** A and D are compared at the 45 receivers, not as maps. VOACAP's area mode was not
run. Since the engine terms are negligible, maps of D − Bt would repeat the maps of C − B
(sensitivity, below). Maps of the antenna-code term (A − Bt) were not computed; at the
receivers, it follows the pattern described above.

## Sensitivity (`validation/impact.ts`)

The app's own engine computes world maps at 2° (16,020 nodes): every transmitter, every hour,
December and March at SSN 60, residential noise, B and C, and each variant of the open
choices. Statistics are weighted by area (cos latitude) and taken over the hours each
transmitter is on air. "Useful" nodes are those where either configuration is at least "fair".
These numbers show how much the predictions depend on each choice. They are not a calibrated
uncertainty.

**B → C, December, on-air hours, useful nodes:** SNR +2.1 dB on average; 36.8 % of the area-hours
one level up, 14.5 % down. The entries that had no HFCC antenna (the generic antenna in B) go
down on average (−1.9 dB).

| TX | kHz | B → C | ΔSNR mean | Δ reliability mean | Up / down |
|---|---|---|---|---|---|
| 2 | 7730 | RH155/68/40 20.7 dBi → double rhomboid type 1, 18.0 dBi | −1.3 dB | −2.7 pp | 12.0 / 24.6 % |
| 3 | 5800 | RH155/68/40 18.7 → TCI 527-6 16.5 | −1.9 | −4.5 | 16.6 / 37.4 % |
| 4 | 5050 | RH155/68/40 17.9 → TCI 527-6 16.5 | −1.5 | −4.4 | 19.0 / 32.6 % |
| 5 | 7570 | LPH18 12.1 → TCI 516-6 14.5 | +5.1 | +12.1 | 57.6 / 1.0 % |
| 6 | 9395 | LPH18 11.1 → TCI 516-6 14.5 | +3.3 | +6.9 | 39.3 / 0.8 % |
| 7 | 17790 | RH155/68/40 at 160°, 21.4 → double rhomboid type 2 at 142°, 18.0 | +1.7 | +3.8 | 35.3 / 19.7 % |
| 8 | 5950 | LPH18 10.6 → TCI 516-6 14.5 | +7.6 | +22.2 | 79.2 / 0.9 % |
| 9 | 15770 | RH155/68/40 22.0 → AHR 2/4/1.0 19.2 | 0.0 | −0.6 | 18.5 / 26.3 % |
| 10 | 9955 | RH155/68/40 22.5 → TCI 527-6 17.2 | −3.7 | −8.5 | 11.0 / 48.8 % |
| 11 | 9455 | LPH18 11.0 → TCI 516-6 14.5 | +3.3 | +7.2 | 40.1 / 0.7 % |
| 12 | 5850 | LPH18 10.5 → TCI 516-6 14.5 | +7.7 | +21.8 | 79.7 / 0.8 % |
| 13 | 7780 | LPH18 12.2 → TCI 516-6 14.5 | +5.1 | +11.9 | 55.6 / 0.9 % |
| 14 | 5010 | LPH18 8.0 → TCI 515-3 10.5 | −2.1 | −6.9 | 6.4 / 32.4 % |

The gains are the maxima at the transmitter's frequency.

**Variants against C** (all transmitters, December, on-air hours, useful nodes; a variant that
concerns some antennas is diluted by the others):

| Variant | ΔSNR mean | Up / down |
|---|---|---|
| C0, the checkpoint model (ground elevation form, back floor, stated gains, narrow-screen 611) | +0.4 dB | 6.5 / 2.5 % |
| 516: ground elevation form | −1.1 | 0.6 / 15.0 % |
| 516: front-to-back 20 dB | −1.2 | 0 / 15.4 % |
| 516: front-to-back 25 dB | −1.7 | 0 / 19.8 % |
| 516: data-sheet elevation (21°) | −2.3 | 0.7 / 28.6 % |
| 516: warped elevation | +0.5 | 8.5 / 2.6 % |
| log periodics: back floor instead of back lobe | +0.2 | 4.1 / 1.3 % |
| 611: narrow-screen front-to-back (13.7 dB) | +1.2 | 16.0 / 1.5 % |
| 611: design frequency 14.94 MHz | +0.1 | 5.3 / 3.5 % |
| 611: design frequency 17.95 MHz | −0.2 | 4.7 / 8.2 % |
| rhombics: main lobe only | −6.1 | 0 / 50.1 % |
| rhombics: the operator page's figures | +0.7 | 11.5 / 3.3 % |
| rhombics: one geometry | +0.2 | 9.2 / 6.1 % |
| stated gains (no admissibility limit) | 0.0 | 0.4 / 0 % |

**The 516's front-to-back ratio over South America** (behind the 355° and 315° beams; December,
on-air hours, useful nodes):

| TX | kHz | B → C | C → FTBR 20 dB | C → FTBR 25 dB |
|---|---|---|---|---|
| 8 | 5950 | +9.9 dB; 90.9 % up, 37.4 % two or more | −3.9 dB; 49.2 % down | −5.7 dB; 66.4 % down, 10.9 % two or more |
| 12 | 5850 | +11.3 dB; 97.4 % up, 53.5 % two or more | −4.9 dB; 63.5 % down | −7.2 dB; 86.5 % down, 9.3 % two or more |
| 6 | 9395 | +3.9 dB; 46.9 % up | −4.2 dB; 48.6 % down | −5.9 dB; 63.4 % down |
| 11 | 9455 | +4.0 dB; 43.1 % up | −4.8 dB; 48.1 % down | −6.7 dB; 66.7 % down |

Over South America, for TX 8 and TX 12, the increase from B to C is larger than what a 25 dB
front-to-back ratio would remove (9.9 against 5.7 dB; 11.3 against 7.2 dB). For TX 6 and TX 11
it is smaller (3.9 against 5.9 dB; 4.0 against 6.7 dB). The comparisons have different useful
masks, so these differences are approximate. Behind TX 13 (222°), Europe moves by −5.6 dB at
20 dB and by −8.3 dB at 25 dB.

The front-to-back ratio of the 516 is the largest open choice behind its beam. WRMI's figure,
14 dB, is kept. Section 8.3 finds nothing in the observations that decides it.

## Map resolution (`validation/coverage-interpolation.ts`)

The map shows each grid point as a cell, without interpolation. How much detail does a 2° grid
lose? The check computes three hard cases on a 2° grid and on a 0.5° grid at the same hour
(18 December 2026, the app's current model, residential noise), and compares the two, weighted
by area:

- 17790 kHz at 18:30 UTC, over the skip zone and the beam edge between the Caribbean and South
  America;
- 15770 kHz at 14:30 UTC, over the beam towards Europe;
- 5850 kHz at 04:30 UTC, over the skip zone and first hop in North America.

Two comparisons are made: over a box around each feature, and over the whole world map.

| Case | Area | SNR error, 95th percentile | Level one step off | Two steps | Three or more |
|---|---|---|---|---|---|
| 17790 kHz | box | 8.4 dB | 12.6 % | 1.3 % | 0.3 % |
| 17790 kHz | world | 4.5 dB | 6.5 % | 0.3 % | 0.0 % |
| 15770 kHz | box | 1.2 dB | 4.2 % | 0.2 % | 0.0 % |
| 15770 kHz | world | 3.9 dB | 4.5 % | 0.2 % | 0.1 % |
| 5850 kHz | box | 1.9 dB | 4.5 % | 0.0 % | 0.0 % |
| 5850 kHz | world | 1.5 dB | 2.6 % | 0.0 % | 0.0 % |

The largest differences are at the edges of skip zones, where the SNR changes by tens of
decibels within a degree. A cell there shows the value at its centre. Bilinear interpolation
would halve the share of cells off by one level (17790 kHz box: 9.1 % against 12.6 %), but it
would invent values between points, so the map keeps the cells. The regional maps use a 1° grid.

## 8.3 Observations (`validation/observations.ts`)

**Data.** An audit of public web receivers compiled for the maintainer (16–22 December 2026; not
in the repository): spectral contrast in dB of the peak at each scheduled frequency over the
local background.

- **Itajaí, Brazil** (PP5RCA, UberSDR): the first 20 minutes of 00–03 and 13–18 UTC each day;
  7.32 kHz bins, so neighbouring channels can contaminate.
- **Southampton, UK** (hf-spectrum.net, loop): every 30 minutes.
- **Near Stuttgart, Germany** (DH8MR, UberSDR): 15 minutes around each sample.

There is no demodulation and no programme identification. A peak at a WRMI frequency need not
be WRMI's, and an absent peak need not mean poor propagation. The archive's detection convention
is a contrast of 10 dB.

The plan admits only observations whose station identification, frequency, time and receiving
location are sufficiently reliable. Without identification, none of these qualifies. They are
analysed below as a consistency check only, and no conclusion is drawn from them about which
configuration, or which program, is more accurate.

**Matching.** 1287 observations of the 13 WRMI frequencies, each at a time when a scheduled
entry at WRMI on that frequency is on air. For each, the median SNR at the receiver is
recomputed under B (the schedule's antennas), C (WRMI's assignments, default choices) and the
variants, with residential noise. Two measures are used:

- Spearman's ρ between predicted SNR and observed contrast.
- The area under the ROC curve (AUC) of predicted SNR for detection.

A block bootstrap over whole days gives 95 % intervals, which reflect day-to-day resampling
only. With five to thirteen transmitters per receiver, the effective sample is much smaller than
the number of observations.

**Rank agreement, C against B:**

| Receiver | n | Detected | ρ B | ρ C | Δρ (95 %) | AUC B | AUC C |
|---|---|---|---|---|---|---|---|
| Itajaí | 483 | 61 | 0.257 | 0.296 | +0.039 (0.034, 0.047) | 0.771 | 0.806 |
| Southampton | 633 | 127 | 0.506 | 0.491 | −0.015 (−0.027, −0.001) | 0.812 | 0.803 |
| Near Stuttgart | 171 | 44 | 0.190 | 0.235 | +0.045 (0.035, 0.055) | 0.476 | 0.523 |

The differences are small and their sign depends on the receiver. Against C, the variants of the
516 change ρ by at most ±0.14:

- **Front-to-back ratio, 25 dB:** +0.004 at Itajaí, +0.025 at Southampton, −0.005 near
  Stuttgart. At Itajaí it lowers the AUC by 0.056.
- **Elevation patterns at Southampton:** the data-sheet (21°) and warped variants raise ρ there
  (+0.064, +0.083), and the ground form lowers it (−0.064).

None of these is evidence that one configuration is right. None is evidence that the app is
better or worse than standard VOACAP either.

**The 516s seen from behind (Itajaí, 137°–167° off the beam), hour by hour:**

| TX | kHz | Off the beam | Observed contrast (median by hour, 7 days) | Predicted SNR, B / C / FTBR 20 / FTBR 25 |
|---|---|---|---|---|
| 11 | 9455 | 167° | 00 UTC 31 dB (7 of 7 detected), 01 UTC 27 dB (7/7), 02 UTC 1 dB (0/7), 03 UTC 12 dB (5/7) | 10–12 / 16–17 / 10–11 / 8–9 dB, flat over 00–03 UTC |
| 8 | 5950 | 153° | 00 UTC 30 dB (7/7), 01–03 UTC mostly below 2 dB (detected on 4 of 21) | −8 / 1–3 / −3 / −4 dB |
| 12 | 5850 | 167° | 00–03 UTC between −3 and +1 dB (0/28) | −9 to 4 / 2–4 / −4 to −2 / −5 to −4 dB |
| 5 | 7570 | 137° | 01–02 UTC 5–11 dB (1/14), 03 UTC 0 dB (0/7) | 1 / 8 / 5 / 4 dB |

Each frequency is on or off at the same hours on all seven days, while every configuration
predicts nearly the same value from 00 to 03 UTC. A pattern repeated day after day at fixed hours
is what a transmission schedule produces, not propagation. It suggests that transmitter status
(leased hours, programme-dependent use, or another station on or next to the channel) dominates
these observations. The same holds in Europe:

- **TX 8 (5950 kHz, 00–02 UTC):** 20–21 dB at Southampton, 2–4 dB near Stuttgart.
- **TX 11 (9455 kHz):** detected near Stuttgart, never at Southampton.
- **7570 kHz:** "detected" near Stuttgart at 09–11 UTC, when the WRMI path is predicted closed.
  The Voice of Korea is scheduled on that channel.

**What the observations show about the 516s.** Two observations:

- **Strong peaks from behind.** If the 9455 and 5950 kHz peaks at Itajaí are WRMI's, strong
  signals were received from directly behind 516s on some hours. That is consistent with
  substantial back radiation, as C's 14 dB front-to-back ratio implies.
- **No peak at 5850.** Under every configuration its predicted median there (at most 4 dB) is
  below what a 10 dB contrast needs.

The contrast is not calibrated to SNR in 5 kHz, and the observations do not identify the
programmes. So they neither confirm nor contradict the predicted increases behind the 516s, and
they do not discriminate between front-to-back ratios of 14, 20 and 25 dB. A discriminating test
would need identified programmes received at the same time in front of and behind one 516. It
would also need receivers whose contrast can be related to SNR.


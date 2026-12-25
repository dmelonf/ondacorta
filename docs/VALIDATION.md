# Validation of the WRMI antenna models and coverage maps

How the operator antenna models (docs/MODEL.md, "Operator antennas") and the coverage maps are
checked before they are used. Three questions are kept apart:

1. **Verification:** does the TypeScript engine compute what VOACAP computes, given identical
   inputs? (Section 8.1 of the plan; `validation/verify-engine.ts`.)
2. **Sensitivity:** how much do the predictions depend on the antenna figures, on the open
   model choices, and on the program (Section 8.2: standard VOACAP with its own antennas against
   Onda Corta, at receivers and on the map grid; `validation/configurations.ts`,
   `validation/coverage-vs-voacap.ts` and `validation/impact.ts`.)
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

### Results (rerun 25 December 2026, current model)

6,480 circuit-hours with isotropic antennas (45 receivers × 6 epochs × 24 h, 13 frequencies and
the MUF column: 90,208 frequency cells) and 84,240 with each configuration's patterns (one
frequency per transmitter and the MUF column: 161,824 cells). Share of cells within print
rounding, first with the official build, which is standard VOACAP:

| Comparison | Reference build | Mode | SNR | Reliability | Circuit-hours with any cell outside (with an F1 layer) |
|---|---|---|---|---|---|
| Isotropic | official (`W` ≤ 2000 km, `A` above) | 99.96 % | 99.32 % | 99.33 % | 278 (134) |
| Schedule patterns, as tabulated | official | 99.93 % | 99.48 % | 99.13 % | 946 (485) |
| Operator patterns, as tabulated | official | 99.96 % | 99.49 % | 99.13 % | 868 (480) |
| Isotropic | diagnostic | 99.96 % | 99.84 % | 99.96 % | 90 (72) |
| Schedule patterns, as tabulated | diagnostic | 99.93 % | 99.82 % | 99.87 % | 759 (424) |
| Operator patterns, as tabulated | diagnostic | 99.96 % | 99.81 % | 99.86 % | 686 (419) |

The directional comparisons use the patterns as type-13 tables in both programs. With the exact
patterns in the engine (and the tables in voacapl), the official build gives 98.83 % (schedule)
and 99.13 % (operator) of SNR cells within rounding; the difference from the rows above is
VOACAP's tabulation (below). The MUF agrees within rounding at every circuit-hour (6,480) in both
builds.

What remains, with the diagnostic build:

- **F1 layer.** Apart from the MUF column (next item), all residuals larger than about 1.2 dB in
  SNR but one are at hours with an F1 layer at a control point, where VOACAP runs LECDEN twice
  and the engine once (docs/PROPAGATION_ENGINE.md, "Differences from VOACAP 16.1207", item 2):
  up to 21 dB in SNR at isolated hours, mostly on 1500–3000 km daytime paths at SSN 10.
- **MUF column.** At the MUF itself VOACAP's result depends on whether the mode is just
  supported, and small differences in the reflection height (395.64 km against 395) change it:
  9 isotropic cells and 122 cells with the operator patterns (95 of them at F1 hours), up to
  6 dB in SNR outside the F1 hours.
- **Mode labels.** 61 cells with the operator patterns and 107 with the schedule's print 3F2
  against 2F2 (or 4F2 against 3F2) while the take-off angle and the delay agree: two modes tie,
  and the label of the tie differs.
- **Single cases** near the rounding limit, such as one 1.5 dB SNR difference at 9000 km on the
  160° beam in December, SSN 60, 11 UT.
- **Transmitter gain printed.** In about 1 % of the cells with patterns, on 7000–10000 km paths,
  VOACAP's printed TGAIN differs (by up to 21 dB) while the take-off angle, the signal power and
  the SNR agree: VOACAP prints there the gain of another mode than the one it uses.
- **No signal.** Cells where VOACAP prints a signal of −300 to −477 dBW give the "maximum"
  differences of 160–170 dB in the statistics; they are cells without a usable mode in both programs.

The official build differs from the diagnostic only on 2000–4000 km paths where the second
sample area controls the MUF: there version `A` reads the F2 variability at the control point
1000 km from the receiver, DVOACAP and the engine at the midpoint (docs/PROPAGATION_ENGINE.md,
"Which VOACAP"). That accounts for the difference between 278 and 90 circuit-hours with
isotropic antennas, and between 868 and 686 with the operator patterns.

**VOACAP's tabulation of the patterns** (engine with the exact pattern against the same engine
with the type-13 table), schedule / operator patterns: transmitter gain at the mode's take-off
angle r.m.s. 0.17 / 0.07 dB, 99th percentile 0.29 / 0.15 dB; SNR r.m.s. 0.08 / 0.05 dB, 99th
percentile 0.23 / 0.13 dB; reliability 99th percentile 0.003 / 0.002. The maxima (13 and 9 dB
in gain, 11 and 5 dB in SNR) are in the nulls of the patterns and at the 15 circuit-hours of
each configuration where the tabulation changes the mode. Comparing the app's exact patterns
with VOACAP therefore needs the table; beyond that, the tabulation itself matters only near
nulls.

**Conclusion.** With identical inputs and identical patterns the engine reproduces voacapl within
print rounding except for the two documented differences (F1 profile, CURMUF indexing) and
isolated edge cases. Nothing was changed in the engine.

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
MHz, for the schedule's two designations. They are not WRMI's antennas: VOACAP has no type for
the WYFR rhombics or the TCI log periodics, which enter voacapl only as tables (D).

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
- "Useful" cells are those where either configuration of the pair is at least "fair" (9 dB).
- Means and medians are both given. Medians come in whole decibels, because VOACAP prints whole
  decibels, and medians do not add from one difference to the next.
- A level change is counted in either direction: "changed" is the share of useful cells whose
  level differs, up plus down.

| Difference | What it isolates | ΔSNR useful: mean; median (5–95 %) | RMS | Level up / down; changed | Two or more up / down | Δ reliability mean |
|---|---|---|---|---|---|---|
| Bt − B | engine and tabulation, schedule patterns | −0.01; 0 (0, 0) dB | 0.5 dB | 0.2 / 0.3; 0.5 % | 0 / 0 % | 0.0 pp |
| D − C | engine and tabulation, operator patterns | −0.01; 0 (0, 0) dB | 0.4 dB | 0.2 / 0.2; 0.3 % | 0 / 0 % | 0.0 pp |
| Bt − A | antenna code (the app's against VOACAP's, same designations) | +1.08; +1 (−6, +5) dB | 3.4 dB | 19.6 / 7.6; 27.2 % | 0.1 / 0.6 % | +2.1 pp |
| B − A | Onda Corta before against standard VOACAP | +1.09; +1 (−6, +5) dB | 3.4 dB | 19.7 / 7.6; 27.4 % | 0.1 / 0.6 % | +2.1 pp |
| C − B | information, in Onda Corta | +0.81; +2 (−8, +8) dB | 4.9 dB | 23.1 / 16.7; 39.9 % | 0.8 / 0.8 % | +1.5 pp |
| D − Bt | information, in voacapl | +0.81; +2 (−8, +8) dB | 4.9 dB | 23.2 / 16.7; 39.8 % | 0.8 / 0.8 % | +1.5 pp |
| D − A | information and antenna code, in voacapl | +1.93; +2 (−8, +10) dB | 5.4 dB | 29.2 / 11.9; 41.2 % | 2.0 / 0.8 % | +3.5 pp |
| C − A | Onda Corta now against standard VOACAP | +1.94; +2 (−8, +10) dB | 5.4 dB | 29.2 / 12.0; 41.2 % | 2.0 / 0.8 % | +3.5 pp |

The shares are rounded separately, so up and down need not add to "changed" in the last digit.
Reliability is VOACAP's (REL), in percentage points.

**Decomposition.** C − A = (C − D) + (D − Bt) + (Bt − A) holds cell by cell, so it holds for
means taken over one set of cells. Over the 45,318 cells where any of A, B, C, D or Bt is at
least "fair":

| Cells | C − A | C − D (engine) | D − Bt (information) | Bt − A (antenna code) |
|---|---|---|---|---|
| all (45,318) | +1.91 dB | +0.01 | +0.82 | +1.08 |
| within 30° of either beam (12,163) | +3.29 | +0.02 | +2.58 | +0.69 |
| outside (33,155) | +1.41 | 0.00 | +0.18 | +1.22 |

Per transmitter (means over the same set of cells; "beam": receivers within 30° of either
configuration's azimuth):

| TX | kHz | B (schedule) | C (operator) | Bt − A, beam / outside | D − Bt, beam / outside | C − A, mean (5–95 %) |
|---|---|---|---|---|---|---|
| 2 | 7730 | RH155/68/40, 44° | double rhomboid type 1, 44° | +0.2 / +3.6 | −2.3 / −3.0 | 0.0 (−5, +3) |
| 3 | 5800 | RH155/68/40, 160° | TCI 527-6, 160° | −0.3 / +3.1 | +5.0 / −1.4 | +2.9 (−8, +12) |
| 4 | 5050 | RH155/68/40, 160° | TCI 527-6, 160° | −0.3 / +3.1 | +3.9 / −1.3 | +2.5 (−12, +13) |
| 5 | 7570 | LPH18, 285° | TCI 516-6, 285° | +1.6 / −2.5 | +3.5 / +2.5 | +1.0 (−7, +7) |
| 6 | 9395 | LPH18, 355° | TCI 516-6, 355° | +0.9 / +1.5 | +3.9 / +0.8 | +2.7 (−1, +6) |
| 7 | 17790 | RH155/68/40, 160° | double rhomboid type 2, 142° | +1.0 / +4.7 | +1.2 / −0.1 | +3.4 (−6, +14) |
| 8 | 5950 | LPH18, 355° | TCI 516-6, 355° | +1.8 / −1.3 | +6.3 / +5.2 | +4.8 (−5, +11) |
| 9 | 15770 | RH155/68/40, 44° | AHR 2/4/1.0, 44° | +0.2 / +4.0 | −0.5 / −2.1 | +1.5 (−4, +7) |
| 10 | 9955 | RH155/68/40, 160° | TCI 527-6, 160° | +0.2 / +4.2 | +0.9 / −4.0 | +0.5 (−10, +9) |
| 11 | 9455 | LPH18, 315° | TCI 516-6, 315° | +0.9 / +1.7 | +4.0 / +1.1 | +3.2 (−1, +6) |
| 12 | 5850 | LPH18, 315° | TCI 516-6, 315° | +1.9 / −1.4 | +7.2 / +4.1 | +4.3 (−8, +11) |
| 13 | 7780 | LPH18, 222° | TCI 516-6, 222° | +1.8 / −3.2 | +0.6 / +3.3 | +0.6 (−7, +6) |
| 14 | 5010 | LPH18, 181° | TCI 515-3, 181° | +1.0 / +0.2 | +2.2 / −4.5 | −2.4 (−11, +4) |

What the tables show:

1. **Engine.** Bt − B and D − C are zero from the 5th to the 95th percentile and change the level
   of 0.3–0.5 % of useful cells. The RMS is largest on 2000–4000 km paths, where the official
   build reads the F2 variability at another control point (8.1). By distance band, D − C has RMS
   0.27 dB up to 2000 km, 0.71 dB at 2000–4000 km, 0.14 dB at 4000–7000 km and 0.18 dB at
   7000–10000 km, where the short and long models are blended. No receiver of the set is beyond
   10,000 km. The information effect is therefore the same in both programs: C − B and D − Bt
   agree within 0.01 dB in the mean and 0.1 percentage point in the level shares.
2. **Antenna code.** Within the beams, the app's rhombic agrees with VOACAP's on average (−0.3 to
   +1.0 dB), and the app's log periodic is 0.9–1.9 dB higher, as the gain tables show. Outside
   the beams, the app's rhombic is 3–5 dB higher on average because of the floor: VOACAP's is
   30 dB below the maximum, the app's 25 dB. For the log periodic the outside mean lies between
   −3.2 and +1.7 dB, depending on where the receivers fall: VOACAP radiates more towards the rear
   and at high angles.
3. **Onda Corta now against standard VOACAP.** With the schedule's designations, Onda Corta's
   previous model is 1.1 dB above standard VOACAP on average (B − A). Its current model is
   1.9 dB above on average, +2 dB at the median (C − A); 29.2 % of useful cells are one level or
   more higher and 12.0 % lower, 41.2 % in all. Over a common set of cells, the mean 1.91 dB
   splits into 0.01 dB of engine, 0.82 dB of information (WRMI's antennas in place of the
   schedule's) and 1.08 dB of antenna code (the floor and the log-periodic normalisation).
   Within the beams information dominates (2.58 of 3.29 dB); outside them the antenna code does
   (1.22 of 1.41 dB). Information is largest for the six 516s in their beams (+3.5 to +7.2 dB
   except TX 13, +0.6 dB) and for the 527s at 5–6 MHz (+3.9 to +5.0 dB).

A comparison between two programs cannot say which configuration is closer to reality. That
needs observations (section 8.3).

**17790 kHz (TX 7).** The two configurations point it differently: 160° with RH155/68/40 in B,
142° with the double rhomboid type 2 in C. Over the common cells, C − A is +3.4 dB on average
(5–95 %: −6 to +14 dB), of which +1.2 dB is information within the beams and −0.1 dB outside.
On the maps (sensitivity, below), 35.2 % of the useful area-hours go up a level from B to C and
19.9 % down.

The same comparison over the map grid, with VOACAP's own antennas for the schedule's
designations, is in the next section.

## Standard VOACAP against Onda Corta on the map grid (`validation/coverage-vs-voacap.ts`)

The comparison of A and C, repeated at every node of the app's world map grid (2°, 16,020
nodes) for each of the 13 transmitters, at every hour of a December day:

- **A:** the official voacapl build, with VOACAP's own models of the schedule's designations
  (types 5 and 7, as in 8.2): standard VOACAP as a user of it would run it.
- **C:** the engine with WRMI's antenna assignments: the current model, as the app's coverage map
  computes it.
- **Same inputs on both sides:** month 12, SSN 57 (the app's value for mid-December 2026, as a
  whole number for VOACAP's card), 100 kW, man-made noise −145 dBW at 3 MHz, minimum take-off
  angle 3°, short path, node coordinates to two decimals, reliability at "fair" (9 dB in 5 kHz =
  46 dB-Hz) from VOACAP's deciles alone. The engine's values are rounded as VOACAP prints them.
- **Statistics:** weighted by area (cos latitude), over each transmitter's December on-air hours,
  over nodes where A or C is at least "fair". The app's on-air hour H (H:00–H+1:00) is compared
  at VOACAP's whole hour H:00.

208,273 voacapl runs. Figures (not committed): `cvv-tx{2,7,8,9,10,12,14}.png` (A and C side by
side, in quality levels and in reliability, with their differences in dB and in percentage
points, on the same scales), `cvv-summary.png` and `cvv-mar-del-plata.png`.

**All 13 transmitters, on-air hours, useful nodes (C − A):**

| Region | ΔSNR mean; median (5–95 %) | Δ reliability mean | Level up / down; changed | Two or more up / down |
|---|---|---|---|---|
| world | +2.6; +3 (−7, +11) dB | +6.1 pp | 38.6 / 11.5; 50.1 % | 4.3 / 1.1 % |
| South America | +1.1; +2 (−7, +8) | +3.7 | 26.1 / 11.1; 37.2 % | 1.6 / 1.1 % |
| Central America and the Caribbean | +1.3; +2 (−8, +8) | +1.6 | 21.9 / 10.5; 32.4 % | 0.4 / 0.9 % |
| North America | +3.0; +4 (−6, +11) | +4.7 | 36.9 / 7.6; 44.5 % | 1.6 / 0.4 % |
| Europe | +1.8; +3 (−5, +10) | +4.9 | 33.7 / 15.3; 49.0 % | 3.0 / 0.6 % |
| Africa | +1.9; +2 (−8, +14) | +4.2 | 37.7 / 22.2; 59.9 % | 9.5 / 2.8 % |

**Per transmitter (world):**

| TX | kHz | A (schedule, VOACAP) → C (WRMI, Onda Corta) | ΔSNR mean; median (5–95 %) | Δ reliability mean | Up / down; changed |
|---|---|---|---|---|---|
| 2 | 7730 | RH155/68/40 → double rhomboid type 1 | +0.8; +2 (−6, +7) dB | +3.1 pp | 24.4 / 12.0; 36.4 % |
| 3 | 5800 | RH155/68/40 → TCI 527-6 | +0.1; 0 (−12, +12) | +1.2 | 26.8 / 25.6; 52.4 % |
| 4 | 5050 | RH155/68/40 → TCI 527-6 | +0.4; +2 (−12, +12) | +1.8 | 34.1 / 27.3; 61.5 % |
| 5 | 7570 | LPH18 → TCI 516-6 | +1.8; +3 (−6, +7) | +3.3 | 34.5 / 16.5; 51.0 % |
| 6 | 9395 | LPH18 → TCI 516-6 | +3.8; +4 (0, +6) | +7.7 | 43.3 / 1.1; 44.3 % |
| 7 | 17790 | RH155/68/40 at 160° → double rhomboid type 2 at 142° | +4.5; +4 (−7, +16) | +10.2 | 51.3 / 11.2; 62.4 % |
| 8 | 5950 | LPH18 → TCI 516-6 | +6.8; +8 (+1, +12) | +19.7 | 71.4 / 1.4; 72.8 % |
| 9 | 15770 | RH155/68/40 → AHR 2/4/1.0 | +2.5; +2 (−6, +12) | +4.9 | 35.5 / 10.5; 46.1 % |
| 10 | 9955 | RH155/68/40 → TCI 527-6 | −1.3; −1 (−12, +9) | −3.1 | 20.2 / 30.4; 50.6 % |
| 11 | 9455 | LPH18 → TCI 516-6 | +3.3; +4 (0, +6) | +6.9 | 41.1 / 1.1; 42.2 % |
| 12 | 5850 | LPH18 → TCI 516-6 | +6.7; +8 (0, +12) | +18.8 | 68.6 / 1.7; 70.3 % |
| 13 | 7780 | LPH18 → TCI 516-6 | +1.3; +3 (−6, +6) | +2.1 | 28.8 / 19.1; 47.8 % |
| 14 | 5010 | LPH18 → TCI 515-3 | −2.4; −2 (−10, +3) | −7.9 | 10.3 / 36.5; 46.8 % |

What the maps show:

- **Rhombics in A (TX 2, 3, 4, 7, 9, 10).** VOACAP's type 7 has narrow side lobes and nulls in
  azimuth, down to 30 dB below the maximum. The 2° grid samples them, which gives A its radial
  streaks; the difference maps inherit them.
- **TX 7 (17790 kHz).** A's beam points at 160°, C's at 142°. Over South America the mean is
  +0.1 dB with the widest spread of the fleet (5–95 %: −16 to +15 dB; 56.2 % of the area-hours
  change level); in the 17 UTC map C is lower along A's beam and higher beside it. Over Europe
  and Africa C is 8–10 dB higher on average (81–83 % of the area-hours one level up).
- **TX 8 and TX 12 (516s at 355° and 315°, 5.9 MHz).** C is higher almost everywhere (1.4 and
  1.7 % of the area-hours down), by 6.7–6.8 dB on average and up to 8.7 dB over Europe: the 516's
  14.5 dBi against 10.5–10.6 dBi for LPH18 in the app's code, which is itself 0.9–2.0 dB above
  VOACAP's along the beam (8.2).
- **527s (TX 3, 4 and 10, at 160°).** Within 0.4 dB of A on average over the world for TX 3 and
  4; TX 10 is the one 527 where C is lower on average (−1.3 dB): at 9955 kHz the 527 has 17.2 dBi
  against 22.5 dBi for RH155/68/40. Towards Africa, off the side of the beams, C is 6–9 dB lower
  for all three.
- **TX 14 (515-3 at 181°, 5010 kHz).** C is lower on average (−2.4 dB): behind the beam by 4.5 dB
  over North America and 6.8 dB over Europe, and in front of it higher, +2.0 dB over South
  America.

**Mar del Plata, hour by hour** (on-air hours; median SNR in dB in 5 kHz; hours at "fair" or
better; VOACAP reliability as a mean over the on-air hours):

| TX | kHz | On-air hours (UTC, hour starting) | A, standard VOACAP | B, published app | C, current model | Fair or better, A / B / C | Reliability, A / C |
|---|---|---|---|---|---|---|---|
| 2 | 7730 | 24 h | median −6 | −1 | −4 | 0 / 9 / 6 of 24 h | 13 / 20 % |
| 3 | 5800 | 01–03 | 18 to 19 | 19 | 17 | 3 / 3 / 3 of 3 | 85 / 81 % |
| 4 | 5050 | 00–04 | 10 to 12 | 11 | 11 to 13 | 5 / 5 / 5 of 5 | 59 / 63 % |
| 5 | 7570 | 01–11 | median 5 | 2 | 5 | 0 / 0 / 0 of 11 | 19 / 21 % |
| 6 | 9395 | 24 h | median −6 | −4 | −4 | 4 / 6 / 7 of 24 | 17 / 22 % |
| 7 | 17790 | 15–01 | 13 to 44, median 34 | 34 | −5 to 38, median 27 | 11 / 11 / 9 of 11 | 84 / 72 % |
| 8 | 5950 | 00–04 | −9 to −7 | −6 | −2 to −1 | 0 / 0 / 0 of 5 | 0 / 2 % |
| 9 | 15770 | 24 h | median −2 | 3 | 0 | 6 / 11 / 10 of 24 | 27 / 30 % |
| 10 | 9955 | 00, 03–04, 12–15, 22–23 | median 25 | 25 | 16 | 6 / 6 / 5 of 9 | 63 / 56 % |
| 11 | 9455 | 23–03 | 2 to 9 | 10 | 5 to 11 | 2 / 4 / 4 of 5 | 38 / 49 % |
| 12 | 5850 | 22–12 | median −9 | −7 | −2 | 0 / 0 / 0 of 15 | 0 / 2 % |
| 13 | 7780 | 00–11 | median 10 | 10 | 14 | 8 / 8 / 10 of 12 | 43 / 58 % |
| 14 | 5010 | 23–02 | −22 to −3 | −4 | −20 to 0 | 0 / 0 / 0 of 4 | 1 / 2 % |

Mar del Plata lies at 160° from WRMI: on A's 160° beams (TX 3, 4, 7, 10) and 18° off C's 142°
beam for TX 7. There, C is 6.9 dB below A on average over the on-air hours of TX 7 and of TX 10,
and the hours at "fair" or better go from 11 to 9 (TX 7) and from 6 to 5 (TX 10). For the 516s
except TX 5 (0.0 dB), and for TX 2, 9 and 14, C is 1.4–6.8 dB above A on average. Neither program
has been checked against reception at Mar del Plata.

## Sensitivity (`validation/impact.ts`)

The app's own engine computes world maps at 2° (16,020 nodes): every transmitter, every hour,
December and March at SSN 60, residential noise, B and C, and each variant of the open
choices. Statistics are weighted by area (cos latitude) and taken over the hours each
transmitter is on air. "Useful" nodes are those where either configuration is at least "fair".
Level changes are counted up plus down. These numbers show how much the predictions depend on
each choice. They are not a calibrated uncertainty.

**B → C, December, on-air hours, useful nodes:** SNR +1.5 dB on average, +2.6 dB at the median
(5–95 %: −6.9 to +9.1 dB); VOACAP reliability +3.3 percentage points on average; 31.8 % of the
area-hours one level or more up, 15.8 % down, 47.6 % changed. March: +1.3 dB on average, 29.9 %
up and 16.2 % down. The entries that had no HFCC antenna (the generic antenna in B) go down on
average (−2.8 dB; 5.1 % up, 36.5 % down).

| TX | kHz | B → C | ΔSNR mean; median | Δ reliability mean | Up / down |
|---|---|---|---|---|---|
| 2 | 7730 | RH155/68/40 20.7 dBi → double rhomboid type 1, 18.0 dBi | −1.3; −2.7 dB | −2.7 pp | 12.1 / 24.6 % |
| 3 | 5800 | RH155/68/40 18.7 → TCI 527-6 16.5 | −1.9; −2.2 | −4.5 | 16.6 / 37.4 % |
| 4 | 5050 | RH155/68/40 17.9 → TCI 527-6 16.5 | −1.5; −1.4 | −4.4 | 19.1 / 32.6 % |
| 5 | 7570 | LPH18 12.1 → TCI 516-6 14.5 | +3.9; +4.2 | +8.5 | 48.2 / 1.2 % |
| 6 | 9395 | LPH18 11.1 → TCI 516-6 14.5 | +2.4; +3.1 | +4.3 | 30.9 / 4.7 % |
| 7 | 17790 | RH155/68/40 at 160°, 21.4 → double rhomboid type 2 at 142°, 18.0 | +1.7; +0.9 | +3.7 | 35.2 / 19.9 % |
| 8 | 5950 | LPH18 10.6 → TCI 516-6 14.5 | +6.6; +6.8 | +18.6 | 73.9 / 1.0 % |
| 9 | 15770 | RH155/68/40 22.0 → AHR 2/4/1.0 19.2 | 0.0; −2.5 | −0.4 | 18.5 / 26.2 % |
| 10 | 9955 | RH155/68/40 22.5 → TCI 527-6 17.2 | −3.7; −5.3 | −8.5 | 11.1 / 48.9 % |
| 11 | 9455 | LPH18 11.0 → TCI 516-6 14.5 | +1.7; +2.8 | +2.7 | 25.9 / 5.9 % |
| 12 | 5850 | LPH18 10.5 → TCI 516-6 14.5 | +6.7; +7.3 | +18.4 | 74.5 / 0.9 % |
| 13 | 7780 | LPH18 12.2 → TCI 516-6 14.5 | +3.7; +4.0 | +7.8 | 43.7 / 1.0 % |
| 14 | 5010 | LPH18 8.0 → TCI 515-3 10.6 | −2.5; −1.6 | −8.1 | 6.8 / 35.4 % |

The gains are the maxima at the transmitter's frequency. Reliability is VOACAP's, the quantity
the app shows.

**Variants against C** (December, on-air hours, useful nodes). Each variant is summarised over
the transmitters it concerns ("affected") and over all 13 ("fleet"), where it is diluted by the
others:

| Variant | Transmitters | Affected: ΔSNR mean; median; up / down | Fleet: ΔSNR mean; up / down |
|---|---|---|---|
| C0, the checkpoint model (ground elevation form, back floor, stated gains, narrow-screen 611, FTBR 14 dB) | all 13 | +1.0; 0.0 dB; 14.3 / 2.2 % | same |
| log periodics and rhombics: ground elevation form (every lobe of one equivalent height) | 12 (all but 9) | −1.0; −1.2; 0.6 / 13.6 | −0.9; 0.5 / 11.8 |
| 515 and 516: front-to-back 14 dB (the data sheets' minimum) | 5, 6, 8, 11, 12, 13, 14 | +1.2; 0.0; 15.2 / 0.1 | +0.6; 8.3 / 0.0 |
| 515 and 516: front-to-back 25 dB | 5, 6, 8, 11, 12, 13, 14 | −0.4; 0.0; 0 / 5.1 | −0.2; 0 / 2.7 |
| 516: data-sheet elevation (21°) | 5, 6, 8, 11, 12, 13 | −2.1; −2.3; 0.7 / 26.1 | −1.1; 0.3 / 13.5 |
| 516: warped elevation | 5, 6, 8, 11, 12, 13 | +0.5; +0.3; 8.7 / 3.3 | +0.2; 4.6 / 1.7 |
| log periodics: back floor instead of back lobe | 10 (3–6, 8, 10–14) | +0.2; 0.0; 3.2 / 1.1 | +0.1; 2.0 / 0.7 |
| 611: narrow-screen front-to-back (13.7 dB) | 9 | +1.2; −0.2; 16.2 / 1.5 | +0.2; 2.4 / 0.2 |
| 611: design frequency 14.94 MHz | 9 | +0.1; +0.4; 5.2 / 3.5 | 0.0; 0.7 / 0.5 |
| 611: design frequency 17.95 MHz | 9 | −0.2; −0.7; 4.6 / 8.3 | 0.0; 0.7 / 1.2 |
| rhombics: main lobe only | 2, 7 | −6.1; −4.3; 0 / 50.1 | −1.4; 0 / 11.9 |
| rhombics: the operator page's figures | 2, 7 | +0.7; +1.3; 11.5 / 3.4 | +0.2; 2.8 / 0.8 |
| rhombics: one geometry | 2, 7 | +0.2; +0.1; 9.2 / 6.1 | 0.0; 2.2 / 1.5 |
| log periodics and rhombics: stated gains (no admissibility limit) | 12 (all but 9) | 0.0; 0.0; 0.3 / 0 | 0.0; 0.3 / 0 |

The main-lobe-only rhombic is the largest single choice for the two transmitters it concerns
(−6.1 dB on average, half of their useful area-hours one level down). Across the fleet it and the
516's data-sheet elevation are comparable (−1.4 and −1.1 dB on average; 11.9 and 13.5 % of the
area-hours one level down).

### The front-to-back ratio of the 515-3 and 516-6

TCI's sheets for the related 516 models and for the 515-3 give a front-to-back ratio of "14 dB
minimum". A minimum bounds the back radiation from above; it is not a typical value. The model
takes 20 dB, an assumption of ours with no statistical weight, and keeps 14 dB and 25 dB as
sensitivity cases (docs/MODEL.md, "Front-to-back ratio"). For the 515-3 the shaped pattern alone
gives 17.0 dB at its 45° take-off angle, so 20 and 25 dB give the same pattern there.

Behind the beams (December, on-air hours, useful nodes; means, with the share of area-hours one
level up or down):

| TX | kHz | Beam | Region behind | B → C | C → FTBR 14 dB | C → FTBR 25 dB |
|---|---|---|---|---|---|---|
| 8 | 5950 | 355° | South America | +5.9 dB; 71.8 % up | +3.9 dB; 49.1 % up | −1.6 dB; 26.5 % down |
| 12 | 5850 | 315° | South America | +6.6 dB; 80.1 % up | +4.9 dB; 63.6 % up | −2.6 dB; 36.3 % down |
| 6 | 9395 | 355° | South America | −0.3 dB; 5.7 % up, 7.8 % down | +4.2 dB; 48.7 % up | −1.5 dB; 20.8 % down |
| 11 | 9455 | 315° | South America | −0.8 dB; 1.8 % up, 7.5 % down | +4.8 dB; 47.9 % up | −1.9 dB; 28.1 % down |
| 5 | 7570 | 285° | Africa | +4.5 dB; 74.3 % up | +4.8 dB; 73.9 % up | −1.9 dB; 31.2 % down |
| 13 | 7780 | 222° | Europe | +4.8 dB; 76.0 % up | +5.6 dB; 70.2 % up | −2.5 dB; 44.5 % down |
| 14 | 5010 | 181° | North America | −4.4 dB; 49.5 % down | +0.7 dB; 10.7 % up | 0.0 dB |

The comparisons have different useful masks, so the columns do not add exactly. Between 14 and
25 dB, the regions behind the 516s move by 5–8 dB on average; this is the largest open choice
there. Section 8.3 finds nothing in the observations that decides it.

## Map resolution (`validation/coverage-interpolation.ts`)

The map shows each grid point as a cell, without interpolation. How much detail does a 2° grid
lose? The check computes three hard cases on a 2° grid and on a 0.5° grid at the same hour
(18 December 2026, the app's current model as of 25 December, residential noise), and compares
the two, weighted by area:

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
| 5850 kHz | box | 1.9 dB | 3.8 % | 0.0 % | 0.0 % |
| 5850 kHz | world | 1.5 dB | 2.4 % | 0.0 % | 0.0 % |

The largest differences are at the edges of skip zones, where the SNR changes by tens of
decibels within a degree. A cell there shows the value at its centre. Bilinear interpolation
would halve the share of cells off by one level (17790 kHz box: 9.1 % against 12.6 %), but it
would invent values between points, so the map keeps the cells. The regional maps use a 1° grid.

## Reliability shown in the app (`validation/reliability-compare.ts`)

The app shows VOACAP's reliability: the share of days of the month on which the SNR reaches
"fair" (9 dB in 5 kHz), from VOACAP's deciles, for the stated power and antenna. In the details
sheet it reads, for 70 %: "Según el modelo, a esta hora la recepción sería regular o mejor
aproximadamente 7 de cada 10 días del mes, suponiendo que la emisora esté transmitiendo" ("According
to the model, reception at this hour would be fair or better on about 7 days out of 10 in the
month, assuming the station is on air"). The coverage map shows the same quantity. The app's
second probability, which also widens the deciles by the power and antenna uncertainties
(docs/MODEL.md, "Two kinds of spread"), stays in the CSV (`reliability_app`) and in the code.
Neither enters the ranking, which is by median SNR.

Before the change, the two were compared at 8 receivers (Heidelberg, Madrid, Mar del Plata,
Buenos Aires, São Paulo, New York, Nairobi, Tokyo) at 00, 03, …, 21 UTC on 16 December 2026,
residential noise, over every transmission in the list with other and uncertain stations
included (75,528) and in the default list (20,512). Differences are the app's probability minus
VOACAP's, in percentage points:

| Set | n | Mean | 5–95 % | Mean of the absolute difference | ≥ 10 pp | "N of 10 days" changes |
|---|---|---|---|---|---|---|
| all stations | 75,528 | +0.9 | −2.7 to +8.8 | 1.7 (max 22.7) | 4.2 % | 15.1 % |
| default list | 20,512 | +0.9 | −1.6 to +9.1 | 1.4 (max 20.3) | 4.5 % | 11.8 % |
| best frequency of each programme | 6,872 | +0.4 | −0.8 to +3.0 | 0.7 (max 18.8) | 1.7 % | 6.2 % |
| the 10 best-ranked of each receiver and hour | 640 | −0.3 | −2.3 to 0 | 0.4 (max 14.2) | 0.3 % | 3.6 % |

By station group (all stations):

| Group | n | Mean of the absolute difference | 95th percentile | ≥ 10 pp | Median power σ |
|---|---|---|---|---|---|
| WRMI | 456 | 0.0 (max 0.9) | 0.0 | 0 % | 0 dB |
| power and antenna documented | 14,328 | 0.2 (max 12.7) | 1.2 | 0.1 % | 0 dB |
| power documented, generic antenna | 32 | 0.0 | 0.0 | 0 % | 0 dB |
| power uncertain or assumed, documented antenna | 64 | 0.2 (max 1.3) | 0.5 | 0 % | 2 dB |
| power uncertain or assumed, generic antenna | 60,648 | 2.0 (max 22.7) | 10.3 | 5.2 % | 10 dB |

The differences come almost entirely from stations whose power is uncertain or assumed. They
depend on VOACAP's value: where VOACAP gives 10–30 %, the app's probability is 4.7 pp higher on
average (16.8 % of cases by 10 pp or more); above 70 % it is about 2 pp lower. Widening the
deciles pulls both tails towards 50 %.

**Ranking.** Ranking the 64 receiver-hours by either probability instead of by median SNR keeps
on average 8.2 (VOACAP's) or 8.3 (the app's) of the 10 best-ranked programmes, at least 6;
Spearman's ρ between either probability and the SNR has a median of 0.97. Many programmes tie
near 100 % (a median of 5 per receiver-hour at 99 % or more), so a ranking by probability would
need the SNR to break ties. The ranking stays by median SNR.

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

**Rank agreement, C against B** (rerun 25 December 2026 with the current model):

| Receiver | n | Detected | ρ B | ρ C | Δρ (95 %) | AUC B | AUC C |
|---|---|---|---|---|---|---|---|
| Itajaí | 483 | 61 | 0.245 | 0.285 | +0.040 (0.017, 0.065) | 0.758 | 0.754 |
| Southampton | 633 | 127 | 0.513 | 0.519 | +0.005 (−0.006, 0.019) | 0.815 | 0.816 |
| Near Stuttgart | 171 | 44 | 0.193 | 0.233 | +0.040 (0.031, 0.054) | 0.475 | 0.519 |

B's figures differ from the previous run (24 December: ρ 0.257, 0.506 and 0.190) although its
antennas did not change; the app's schedule and space-weather files, which the run reads, were
refreshed in between. Near Stuttgart there are two days of data.

The differences are small and their sign depends on the receiver. Against C, the variants change
ρ by at most ±0.11:

- **Front-to-back ratio, 14 dB:** +0.005 at Itajaí, −0.021 at Southampton, +0.006 near
  Stuttgart. At Itajaí it raises the AUC by 0.044 (to 0.798).
- **Front-to-back ratio, 25 dB:** +0.007, +0.006 and −0.002. At Itajaí it lowers the AUC by
  0.015 (to 0.739).
- **Elevation patterns at Southampton:** the warped and data-sheet (21°) variants raise ρ there
  (+0.113, +0.052), and the ground form and the checkpoint model lower it (−0.086, −0.089).

None of these is evidence that one configuration is right. None is evidence that the app is
better or worse than standard VOACAP either.

**The 516s seen from behind (Itajaí, 137°–167° off the beam), hour by hour:**

| TX | kHz | Off the beam | Observed contrast (median by hour, 7 days) | Predicted SNR, B / C (FTBR 20 dB) / FTBR 14 / FTBR 25 |
|---|---|---|---|---|
| 11 | 9455 | 167° | 00 UTC 31 dB (7 of 7 detected), 01 UTC 27 dB (7/7), 02 UTC 1 dB (0/7), 03 UTC 12 dB (5/7) | 10.0–11.6 / 9.5–11.1 / 15.5–17.1 / 8.2–9.0 dB, within 2 dB over 00–03 UTC |
| 8 | 5950 | 153° | 00 UTC 30 dB (7/7); 01–03 UTC mostly below 2 dB, detected on 4 of 21 hours, then at 32–36 dB | −8.2 to −7.2 / −3.5 to −2.3 / 1.3–3.1 / −4.4 to −3.3 dB |
| 12 | 5850 | 167° | 00–03 UTC between −3 and +1 dB (0/28) | −8.9 to +3.7 / −3.7 to −2.1 / 2.2–3.9 / −4.9 to −3.8 dB |
| 5 | 7570 | 137° | 01–02 UTC 5–11 dB (1/14), 03 UTC 0 dB (0/7) | 0.9–1.5 / 4.3–5.0 / 7.7–8.5 / 3.8–4.5 dB |

Some frequencies are on or off at the same hours on most days (TX 11 at 02 UTC: 0 of 7 days,
while the hours either side are detected on 5–7 of 7), while every configuration predicts nearly
the same median from 00 to 03 UTC. A pattern repeated at fixed hours is what a transmission
schedule would produce (leased hours, programme-dependent use, or another station on or next to
the channel). A regular change of propagation at those hours that a monthly-median model does
not reproduce cannot be excluded with these data. In Europe:

- **TX 8 (5950 kHz, 00–02 UTC):** 20–21 dB at Southampton, 2–4 dB near Stuttgart.
- **TX 11 (9455 kHz):** detected near Stuttgart, never at Southampton.
- **7570 kHz:** "detected" near Stuttgart at 09–11 UTC, when the WRMI path is predicted closed.
  The Voice of Korea is scheduled on that channel.

**What the observations show about the 516s.** Two observations:

- **Strong peaks from behind.** If the 9455 and 5950 kHz peaks at Itajaí are WRMI's, signals with
  26–36 dB of contrast were received from 153°–167° behind 516s at some hours. Under C the
  predicted medians there are 9.5–11.1 dB (TX 11) and −3.5 to −2.3 dB (TX 8).
- **No peak at 5850.** Under every configuration its predicted median there (at most 4 dB) is
  below what a 10 dB contrast needs.

The contrast is not calibrated to SNR in 5 kHz, and the observations do not identify the
programmes. So they neither confirm nor contradict the predicted increases behind the 516s, and
they do not discriminate between front-to-back ratios of 14, 20 and 25 dB. A discriminating test
would need identified programmes received at the same time in front of and behind one 516. It
would also need receivers whose contrast can be related to SNR.

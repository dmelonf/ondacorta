# HF propagation engine (VOACAP method 30, TypeScript port of DVOACAP)

The app predicts HF propagation with a TypeScript port of
[DVOACAP](https://github.com/VE3NEA/DVOACAP) by Alex Shovkoplyas, VE3NEA (MIT License).
DVOACAP is a re-implementation of the VOACAP prediction algorithms (method 30) in Delphi;
its author validated it against the original VOACAP Fortran program. This port keeps
DVOACAP's numerical behaviour and reproduces its sample outputs to the printed precision. On
16 further circuits it reproduces VOACAP 16.1207 itself, with three documented exceptions
(see [Validation](#validation)). Where the two differ above 10,000 km, the engine follows
VOACAP 16.1207 (see [Deviations from DVOACAP](#deviations-from-dvoacap)).

- Engine: `src/propagation/voacap/` (no runtime dependencies, no DOM or Node APIs; runs in a
  Web Worker, in the browser main thread and in Node).
- Coefficient data: `public/iono/month01.bin` … `month12.bin` (+ `manifest.json`), built by
  `npm run data:iono` (`scripts/build-iono-data.ts`).
- Tests: `tests/propagation/voacap.test.ts` (fixture `tests/fixtures/voacap-sampleio.json`) and
  `tests/propagation/voacapl.test.ts` (fixture `tests/fixtures/voacapl-reference.json`, made by
  `scripts/voacapl-reference.ts`).

## What was ported

DVOACAP source pinned at commit `5acb7cea9a316a46f4576ec12516918afe900de5`. Each Pascal
unit of `DVoaClass/` maps to one TypeScript module; every module carries the DVOACAP MIT
attribution header.

| DVOACAP unit | TypeScript module | Content |
|---|---|---|
| `VoaTypes.pas` | `types.ts` | constants, records (as interfaces + copy helpers), utilities |
| `SinCos.pas` | `sincos.ts` | sin/cos harmonic tables for the Fourier maps |
| `Sun.pas` | `sun.ts` | solar zenith angle, local time |
| `MagFld.pas` | `magfld.ts` | geomagnetic field model (dip, gyrofrequency, magnetic latitude) |
| `PathGeom.pas` | `pathgeom.ts` | great-circle geometry, short and long path, hop geometry |
| `FrMaps.pas` | `frmaps.ts` | CCIR Fourier maps (foF2, M(3000)F2, foE, foEs, noise, land/sea, …) |
| `LayrParm.pas` | `layrparm.ts` | E, F1, F2 layer parameters at a control point |
| `IonoProf.pas` | `ionoprof.ts` | electron-density profile, ionogram, oblique frequencies, deviative loss |
| `MufCalc.pas` | `mufcalc.ts` | circuit MUF, FOT, HPF per layer, MUF-day probability |
| `Reflx.pas` | `reflx.ts` | reflectrix and mode search (including over-the-MUF and vertical modes) |
| `NoiseMdl.pas` | `noise.ts` | atmospheric (CCIR 322), galactic and man-made noise, combined distribution |
| `AntGain.pas` | `antenna.ts` | antenna gain callback type (isotropic default) |
| `VoaCapEng.pas` | `engine.ts` | the prediction engine: short model, long model, smoothing, reliability |
| `FrMaps.pas` (file loading) | `ionodata.ts` | binary data format, `parseIonoMonth` |
| — | `index.ts` | public API (degrees, kW, UTC hours in; plain objects out) |

Not ported: the DLL/JSON wrapper (`DVoaDll`), the demo programs, `superobject.pas`.

Translation rules that matter for numerical fidelity: Pascal records are value types, so
every record assignment became an explicit copy; 1-based arrays keep their indices;
Delphi `Round` is banker's rounding (`roundHalfEven`); `VoaTypes.Sign(0) = 1` whereas
`Math.Sign(0) = 0` (used in `PathGeom.pas`, which imports `Math` last); `Trunc`/`Frac`
semantics are preserved. The port computes in double precision (DVOACAP uses `Single` in
many places); the differences stay far below the printed precision.

## Data

### Provenance

`scripts/build-iono-data.ts` reads DVOACAP's `DVoaData/Coeff01.dat … Coeff12.dat` and
`FOF2CCIR01.dat … FOF2CCIR12.dat`. Without an argument it downloads them from the pinned
DVOACAP commit into `data-raw/dvoacap/DVoaData/` (git-ignored); with an argument it reads a
local copy. These are the monthly coefficient files of VOACAP (developed by NTIA/ITS for the
Voice of America; U.S. Government work), which DVOACAP copies unchanged. DVOACAP's MIT license
covers its code, not these data; their origin and NTIA/ITS's terms are in
[THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) ("VOACAP coefficient maps"). They contain the
CCIR (Report 340, "Oslo") foF2 and M(3000)F2 maps, the foE/foEs maps, the atmospheric-noise maps
(CCIR 322 as revised in NTIA Report 85-173) and VOACAP's empirical tables (MUF deciles, excess
system loss, prediction errors).

`public/iono/manifest.json` records the source URL, commit, license note and SHA-256 of
every generated file.

### Binary layout

One file per month, `public/iono/monthMM.bin`, 46,400 bytes (≈ 39 KB gzipped; all twelve:
557 KB raw, ≈ 465 KB gzipped). All little-endian:

| offset | size | content |
|---|---|---|
| 0 | 4 | magic `DVOA` |
| 4 | 2 | uint16 format version (1) |
| 6 | 2 | uint16 month (1–12) |
| 8 | 4 | uint32 COEFF block size (38,480) |
| 12 | 4 | uint32 FOF2CCIR block size (7,904) |
| 16 | 38,480 | byte-for-byte copy of `CoeffMM.dat` |
| 38,496 | 7,904 | byte-for-byte copy of `FOF2CCIRMM.dat` |

The COEFF block is the sequence of row-major arrays read by DVOACAP's
`TFourierMaps.LoadCoeffResource` (int32 `IKIM[6][10]`, then float32 `DUD`, `FAM`, `SYS`,
`FAKP`, `FAKABP`, `XFM3CF`, `ANEW`, `BNEW`, `ACHI`, `BCHI`, `FAKMAP`, `ABMAP`, `F2D`,
`PERR`, `XESMCF`, `XPMAP`, `XESLCF`, `XESUCF`, `XERCOF`); the FOF2CCIR block is float32
`XF2COF[2][76][13]`. The full table with dimensions is in `src/propagation/voacap/ionodata.ts`.
Keeping the original bytes makes the files verifiable against DVOACAP and avoids any
precision change. `parseIonoMonth(buffer)` validates the header and returns typed arrays
(`IonoMonthData`); the engine never touches files or the network.

## Public API

Exported from `src/propagation/voacap/index.ts`:

```ts
const predictor = new VoacapPredictor();          // one per worker; reuse it
const buf = await (await fetch(`${import.meta.env.BASE_URL}iono/${ionoMonthFileName(month)}`)).arrayBuffer();
predictor.addMonthData(parseIonoMonth(buf));
const out = predictor.predict({
  tx: { lat: 52.5, lon: 13.4 }, rx: { lat: 40.4, lon: -3.7 },
  month, ssn: 80, utcHour: 20,
  frequenciesMHz: [5.9, 7.3, 9.5, 11.8], txPowerKw: 100,
});
out.path.circuitMufMHz; out.results[0].snrDb; out.results[0].reliability;
```

Inputs: degrees (north/east positive), kW, UTC hour 0–24 (0 ≡ 24; fractional hours allowed),
frequencies in MHz. Optional: antenna gain callbacks `(azimuthDeg, elevationDeg, freqMHz) =>
dBi` (default isotropic), man-made noise at 3 MHz (default −145 dBW/Hz, VOACAP
"residential"; −140 business, −150 rural, −164 remote), minimum take-off angle (default 3°),
required SNR (default 73 dB-Hz) and reliability (0.9), multipath tolerances, `longPath`,
`includeMuf`. Outputs per frequency: mode, take-off/arrival angle, virtual height, delay,
MUF-day probability, loss, field strength, signal power and deciles, noise (total and per
component), SNR and deciles, reliability, required power gain, multipath and service
probability, SNRxx. Path output: distance, azimuths, circuit MUF/FOT/HPF, per-layer MUFs and
the ionospheric parameters at each control point.

Conventions worth knowing:

- **SNR is in a 1 Hz bandwidth** (VOACAP convention). For a receiver bandwidth *B* Hz subtract
  10·log10(*B*): AM broadcast (≈ 5 kHz) −37 dB, SSB (≈ 2.7 kHz) −34 dB. The default required
  SNR of 73 dB-Hz is VOACAP's broadcast default (≈ 36 dB in 5 kHz).
  `snrExceedanceProbability(result, threshold)` evaluates other thresholds without rerunning
  the engine (same two-piece normal model as the reliability figure).
- **Sunspot number.** The CCIR maps were fitted to the original (version 1) sunspot number.
  SILSO's 2015 recalibration (version 2, also used by NOAA SWPC) dropped the 0.6 Zurich
  scale factor, so version-2 values are substantially higher (by up to 1/0.6 ≈ 1.67).
  The engine uses the number as given; whether to rescale is a calibration choice for the
  caller. DVOACAP (and this port) interpolate the maps linearly in SSN and extrapolate above
  the map anchors without saturation.
- **Results are monthly medians.** "Reliability" is the fraction of days in the month on which
  SNR ≥ required SNR at that hour, not the probability of hearing a station right now.

`VoacapPredictor` holds one engine; per-month data are added once. The engine caches the
month/SSN interpolation and the UT-dependent map coefficients, and computes the ionospheric
profiles, the circuit MUF and the 1 MHz atmospheric noise once per call for all frequencies. It is not
re-entrant: use one instance per worker.

## What VOACAP models

For one circuit, month, SSN and hour (method 30):

1. **Geometry.** Great-circle path; control points at the midpoint (≤ 2000 km), at 1000 km
   from each end and the midpoint (2000–4000 km), or at 1000 km and 2000 km from each end and
   the midpoint (> 4000 km).
2. **Ionosphere.** At each control point the E, F1 and F2 critical frequencies and heights
   from the CCIR maps (Fourier series in UT and geographic/magnetic coordinates, interpolated
   in SSN), the solar zenith angle and the geomagnetic field; a parabolic/linear electron
   density profile and its ionogram.
3. **MUF.** Circuit MUF/FOT/HPF per layer with the CCIR day-to-day variability tables, giving
   the "MUFday" probability that the frequency is supported.
4. **Modes.** Reflectrix (frequency vs. elevation vs. ground range) per profile; modes per
   hop count, including over-the-MUF and vertical-incidence modes; Martyn's theorem correction.
5. **Losses.** Free-space spreading, non-deviative (D/E-region) absorption (IONCAP form: an
   absorption index derived from foE, i.e. from the solar zenith angle and SSN, divided by
   (f + f_H)^1.98 and scaled by the secant of the incidence angle), deviative loss near the
   reflection height, ground reflection loss (Fresnel, land/sea from the map), E-layer
   obscuration of F modes, excess system loss (auroral/other, by geomagnetic latitude and
   local time), and the over-the-MUF contribution.
6. **Long-distance model** (> 7000 km): VOACAP's long model takes the optimum mode at the
   first and last control points (1000 km from each end), averages their elevation and
   height, adds absorption per km along the path and an antipodal focusing (convergence)
   term, and is combined with the short model: below 7000 km the short model only; 7000–10000 km
   the short model if its lower-decile power is higher, otherwise a power-sum blend (VOA memo,
   January 1991); above 10000 km the long model alone, as in VOACAP 16.1207 (DVOACAP keeps the
   short model there when its lower decile is higher; see
   [Deviations from DVOACAP](#deviations-from-dvoacap)).
7. **Noise.** Atmospheric noise (CCIR 322 maps by local-time block, frequency dependence and
   deciles), galactic noise (blocked below the F2 critical frequency), man-made noise; combined
   with its decile distribution.
8. **Statistics.** Signal and SNR distributions as two-piece normal distributions (upper/lower
   deciles) combining day-to-day MUF variability, absorption and system-loss prediction
   errors; reliability, required power gain, SNRxx, multipath and service probability.

## Long path

`longPath: true` is handled natively by DVOACAP's path geometry: the longitude difference is
shifted by 2π, the distance becomes 2π·R − d (R = 6370 km, so short + long = 40,024 km) and
both azimuths turn by 180°. Control points are placed along the long great circle, and the
long model is used (the long path is always > 20,000 km). Mode labels for paths ≥ 7000 km
are VOACAP's "tx-end layer + rx-end layer" form (e.g. `F2F2`), not a hop count.

Long-path predictions inherit VOACAP's limited validation at those distances; treat them as
indicative.

## Validation

`tests/propagation/voacap.test.ts` (run `npx vitest run tests/propagation`). Reference
numbers are in `tests/fixtures/voacap-sampleio.json`, taken from DVOACAP's MIT-licensed
`SampleIO` folder. Each case covers 24 hours × (MUF + listed frequencies) = 240 predictions,
18 numeric columns plus the mode label.

| Case | Reference | Mode labels | Max deviation |
|---|---|---|---|
| Tangier → Belgrade, June, SSN 100, 500 kW, 9 broadcast frequencies (`input.json`) | DVOACAP `output.json` | 240/240 equal | within print rounding |
| same circuit | original VOACAP 12.0722A Fortran `voacapx.out` (isotropic antennas) | 240/240 equal (VOACAP prints `2 E` for `2E`) | within print rounding |
| Riyadh → Bangkok, 2–10 MHz | DVOACAP `output.txt` | 240/240 equal | within print rounding |

"Within print rounding" means at most half a unit of the last printed digit, with the
largest single excess being 0.003 dB (LOSS 0.503 dB for an integer-printed value): take-off
angle and delay ≤ 0.05, virtual height ≤ 0.495 km, loss/field strength/signal/noise/SNR/
RPWRG/SNRxx ≤ 0.503 dB, MUFday/REL/MPROB/S PRB ≤ 0.005, signal and SNR deciles ≤ 0.051 dB,
circuit MUF ≤ 0.05 MHz. The test tolerance is 0.55 units of the last digit.

Note on the second case: SampleIO's readme says `output.txt` corresponds to `input.json`, but
it is a different circuit and its parameters are not published. They were recovered by a
parameter search: month 11, SSN 59, 400 W, minimum angle 0.1°, other parameters as in
`input.json`. With these, every printed value is reproduced.

Sanity tests cover: a 1000 km mid-latitude path (day MUF > night MUF, 1F2 near the MUF), an
all-sea path (all control points over sea), a polar path, an antipodal path (~20,000 km,
finite results everywhere), a 100 km NVIS path (high take-off angles), long-path geometry,
+10 dB signal and SNR for 10× power, antenna gain callbacks, frequencies far above the MUF
(MUFday and reliability < 0.01), stronger daytime loss increase at low frequencies
(D-layer absorption), man-made noise level, `utcHour` 0 ≡ 24, input validation, and the data
files (all months parse, round trip, corrupt files rejected).

### Validation against VOACAP (voacapl)

`tests/propagation/voacapl.test.ts` compares the engine with the original VOACAP Fortran
program, run locally as voacapl 0.7.5 (VOACAP 16.1207; <https://github.com/jawatson/voacapl>,
commit `c12a98b`, built with gfortran on macOS). `scripts/voacapl-reference.ts` writes the input
decks, runs voacapl and stores the printed tables in `tests/fixtures/voacapl-reference.json`.
voacapl is needed only to regenerate that file; the build steps are at the top of the script.

Sixteen circuits: the SampleIO circuit, and 15 circuits the app computes, with receivers in
Heidelberg and Mar del Plata. They use the app's reference settings: 1 kW, isotropic antennas,
3° minimum angle, 73 dB-Hz required SNR. Each runs 24 hours, at the circuit MUF and up to 10
broadcast frequencies. Together they cover every distance regime, a polar and a
trans-equatorial path, the long path, SSN 0 to 200, all seasons and three noise levels.

| Circuit | km | Control points / model | Month, SSN | VOACAP | Compared |
|---|---|---|---|---|---|
| Rohrbach → Heidelberg | 228 | 1 | Dec, 80 | 16.1207W | 264 |
| Gen. Pacheco → Mar del Plata | 406 | 1 | Jul, 80 | 16.1207W | 253 (15 UT skipped: difference 2) |
| Woofferton → Heidelberg, noise −164 dBW | 861 | 1 | Dec, 80 | 16.1207W | 264 |
| Tiganesti → Heidelberg | 1413 | 1 | Mar, 30 | 16.1207W | 264 |
| Tangier → Belgrade (SampleIO; 500 kW, 0.1°) | 2441 | 3 | Jun, 100 | 16.1207A | 240 |
| Brasília → Mar del Plata, noise −140 dBW | 2667 | 3 | Jan, 120 | 16.1207A | 262 (2 MUF columns NA: difference 3) |
| Kati → Heidelberg | 4354 | 5 | Dec, 80 | 16.1207A | 264 |
| Kashi → Heidelberg | 5265 | 5 | Jun, 200 | 16.1207A | 264 |
| Okeechobee → Mar del Plata | 7676 | blend | Jun, 0 | 16.1207A | 264 |
| Okeechobee → Heidelberg | 7700 | blend | Sep, 120 | 16.1207A | 264 |
| Anchor Point → Heidelberg (polar) | 7748 | blend | Mar, 100 | 16.1207A | 264 |
| Meyerton → Heidelberg (trans-equatorial) | 8665 | blend | Apr, 50 | 16.1207A | 259 (5 MUF columns NA: difference 3) |
| Noblejas → Mar del Plata | 10270 | long | Dec, 80 | 16.1207A | 262 (2 MUF columns NA: difference 3) |
| Shepparton → Heidelberg | 16261 | long | Sep, 60 | 16.1207A | 264 |
| Kashi → Mar del Plata | 16002 | long | Dec, 80 | 16.1207A | 264 |
| Kashi → Mar del Plata, long path | 24022 | long | Dec, 80 | 16.1207A | 264 |

**Result.** All 4,180 compared predictions agree within print rounding in all 18 numeric
columns, and all mode labels are equal. The largest deviations are: take-off angle 0.052°,
virtual height 0.501 km, loss/field strength/signal/noise/SNR/RPWRG/SNRxx 0.505 dB,
probabilities 0.005, deciles 0.05 dB. The circuit MUF agrees within 0.05 MHz at all 384 hours,
including the skipped ones.

**Which VOACAP.** The last letter of VOACAP's version string selects code paths. `A` contains
A. Shovkoplyas's corrections to CURMUF, SELTXR, SETTXR and SIGDIS, the corrections DVOACAP
contains. `W` is the standard program and voacapl's default. The reference is `A`, except on
paths up to 2000 km. There VOACAP has a single control point, and the `A` version of CURMUF
reads the F2-variability latitude and local time from a second control point (`CLAT(LX(KS))`,
`LX = 2,3,4`) that is never set on such paths. DVOACAP uses the control point itself, as `W`
does. The other three corrections change nothing on these paths, so `W` equals a correctly
indexed `A`. On 2000–4000 km paths the F2 layer of both sample areas is taken at the midpoint;
the `A` index is right when the first sample area controls the MUF, but points to the control
point 1000 km from the receiver when the second does. Both such circuits here agree with `A` at
every hour. The WRMI validation (docs/VALIDATION.md, 8.1) has paths where the second sample area
controls: there the engine disagrees with `A` and agrees with a diagnostic build of voacapl whose
CURMUF reads the midpoint for three control points. With that build the circuit-hours with any
isotropic value outside print rounding fall from 278 to 90 of 6,480, 72 of them the F1 case
below. For reference, the standard program (`W`) differs from `A` on the
circuits above 2000 km by a median of 0–1 dB in SNR (90th percentile up to 10 dB, single cases
far more) and by up to ±0.2 in MUFday.

**Running voacapl for a comparison.** Three details produce spurious differences if missed:

- voacapl builds the path of `database/north_pole.txt` without a separator, never finds the file
  and falls back to the 1960 geomagnetic pole, 78.5° N 69° W. VOACAP for Windows and DVOACAP use
  79.5° N 69° W, the value in that file. The 1° shift moves geomagnetic latitudes across bins of
  the excess-system-loss table, which changed lower deciles by up to 1.5 dB and the 7000–10000 km
  blend by up to 24 dB. The script copies the file into the run directory, which voacapl reads
  first.
- On the CIRCUIT card the long path is selected by the integer after the S/L letter (`NPSL`);
  the letter only turns the antennas.
- VOACAP keeps the man-made noise in an integer variable: −140.4 dBW is read as −140.

### Differences from VOACAP 16.1207

1. **Printed loss.** Since a change of 13 Nov 2014 (`relbil.for`), VOACAP prints LOSS =
   transmitter power − S DBW, the loss of the power sum of the modes. DVOACAP reports the loss
   of the most reliable mode in `totalLossDb`, as VOACAP 12.0722 did in the SampleIO comparison.
   The test compares VOACAP's LOSS with transmitter power − `signalPowerDbw`. The signal is the
   same; only the printed definition changed.
2. **F1 layer when LECDEN runs twice.** VOACAP calls LECDEN twice per hour (CURMUF, then LUFFY),
   and LECDEN changes the F1 height and semi-thickness in place. Suppose the raw F1 peak lies
   above the height at which F2 reaches foF1, and the F1 base ends up on the F2 base. Then the
   first call keeps a parabolic F1, and the second, starting from the changed values, makes it a
   linear F1 that never exceeds F2; the ionogram uses the second. DVOACAP builds the profile
   once, which gives the first. On the circuits above this happened at one hour of one short
   daytime path (Gen. Pacheco, 15 UT): F1 reflection heights differ by up to 7 km, and at 5.9 MHz
   VOACAP reports 1F1 (MUFday 0.43) where the engine reports 1F2. The test skips that hour.
3. **MUF above 30 MHz.** VOACAP does not evaluate the MUF column when the circuit MUF exceeds
   30 MHz and prints NA; the engine does. The circuit MUF itself agrees.

## Performance

Node 26, Apple M4, one thread, 5 frequencies per call, months and hours varied on every call
(so the map interpolation is recomputed each time):

| Path | Time per `predict` | Predictions/s |
|---|---|---|
| Madrid → Buenos Aires, 10,043 km (short + long model) | 0.17 ms | ≈ 6,000 |
| Madrid → Tokyo, 10,761 km | 0.14 ms | ≈ 7,100 |
| Madrid → Havana, 7,460 km (smoothing zone) | 0.18 ms | ≈ 5,700 |
| Madrid → Paris, 1,057 km | 0.07 ms | ≈ 15,000 |

Parsing all twelve month files takes ≈ 3.5 ms. A 24-hour × 100-station table with 5
frequencies each is therefore ≈ 0.4 s of computation in one worker.

## Deviations from DVOACAP

1. **Antenna gains in the long model.** DVOACAP assigns the antenna gains after computing the
   long-model transmission loss (so they had no effect) and evaluates the transmit gain at the
   receive-end angle and vice versa. The port includes the gains in the loss and evaluates each
   at its own end's elevation. No effect with isotropic antennas (all reference cases).
2. **Vertical mode layer.** DVOACAP leaves the layer of a vertical-incidence mode
   uninitialised if no layer peak lies above the reflection height; the port uses F2 in that
   (practically unreachable) case.
3. **`hasModes` flag.** Added to the result so callers can tell "no propagation mode found"
   (all signal values 0, as in DVOACAP) from a real prediction.
4. **Double precision** throughout (DVOACAP mixes `Single` and `Double`).
5. **Short or long model above 10,000 km.** VOACAP 16.1207 uses the long model alone beyond
   10,000 km (`luffy.for`: `IF(gcdkm.gt.10000.) go to 999  !!  why was this commented out?`).
   DVOACAP follows older VOACAP code in which that line was commented out: it keeps the short
   model when that model's lower-decile power is higher. The port follows VOACAP 16.1207, and
   all four circuits above 10,000 km in the voacapl test then match within print rounding at
   every hour. Where DVOACAP's rule picks the short model, its lower-decile signal is higher by
   construction; its median signal was higher in 96–99 % of those cases and lower in the rest
   (by up to 14 dB, when the short model's distribution is narrower). Over 4 months × 3 SSN
   levels × 24 hours × 9 broadcast frequencies:

   | Path | km | DVOACAP rule picks the short model (audible predictions) | Its median signal minus VOACAP 16.1207's then: median / 90 % / max |
   |---|---|---|---|
   | Noblejas → Mar del Plata | 10,270 | 53 % | 3.0 / 6.0 / 14.9 dB |
   | Issoudun → Mar del Plata | 11,141 | 57 % | 5.4 / 8.1 / 24.9 dB |
   | Woofferton → Mar del Plata | 11,352 | 47 % | 4.4 / 7.2 / 12.4 dB |
   | Nauen → Mar del Plata | 12,145 | 49 % | 7.2 / 10.8 / 17.6 dB |
   | Kostinbrod → Mar del Plata | 12,118 | 53 % | 5.1 / 9.1 / 16.5 dB |
   | Tinang → Heidelberg | 10,219 | 29 % | 2.0 / 7.5 / 10.9 dB |
   | Shepparton → Heidelberg | 16,261 | 22 % | 6.0 / 9.4 / 16.0 dB |

   "Audible" means an SNR of at least 0 dB-Hz at 1 kW isotropic under the VOACAP 16.1207 rule.
6. Kept on purpose for fidelity: the swapped foEs decile maps (`XESLCF`/`XESUCF`, noted as a
   data bug in DVOACAP; foEs is not used in method 30 anyway), and the accumulation of the
   lower error decile into the upper one in the average-loss computation, both as in DVOACAP.

DVOACAP itself differs from VOACAP in a few fixed bugs (see its `VOACAP_bug_fixes.zip`) and
in not modelling sporadic E (VOACAP has Es disabled by default).

## Limitations

- **Monthly median model.** No day-to-day ionospheric weather: geomagnetic storms, Kp/Ap,
  sudden ionospheric disturbances (solar flares), polar cap absorption and aurora are not
  modelled beyond VOACAP's climatological excess-loss tables. Current solar flux only enters
  through the SSN.
- **No sporadic E**, no ducting/chordal hops, no trans-equatorial spread-F propagation, no
  ground wave (short distances at low frequencies are under-predicted).
- **Antennas.** Isotropic by default; realistic broadcast antennas (curtain arrays with
  10–20 dBi and narrow beams) change results by tens of dB. Gains are supplied by callback;
  slewing and beam direction are the caller's business.
- **Noise** is VOACAP's 1960s–70s CCIR climatology plus a fixed man-made level; local
  interference at the listener is not known.
- **Frequency range** 2–30 MHz (VOACAP's validity). The API accepts up to 60 MHz but results
  above 30 MHz are extrapolations.
- **Long paths** beyond ~20,000 km and polar paths are less well validated in VOACAP itself.
- Results are statistical: a "reliability" of 0.5 means "on about half of the days of this
  month at this hour".

## Regenerating the data

```sh
npm run data:iono                       # downloads DVOACAP data at the pinned commit into data-raw/
npx tsx scripts/build-iono-data.ts DIR  # or use a local copy of DVoaData
```

The script writes `public/iono/monthMM.bin` and `manifest.json`, parses each file back and
checks it against the source bytes.

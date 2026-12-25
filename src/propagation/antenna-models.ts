/**
 * Antennas known by the figures their operator or manufacturer publishes (gain, take-off angle,
 * azimuth beamwidth, front-to-back ratio) rather than by an ITU designation with dimensions, and
 * the patterns modelled from those figures (spec-pattern.ts). An operator's assignment of these
 * antennas to its transmitters (src/data/operator-antennas.ts) brings them into the predictions.
 *
 * Where the figures come from, in order of precedence: what the operator states for its own
 * installation (the WRMI technical page; for the rhombics, WRMI's engineers), then the
 * manufacturer's data sheet for what the operator does not state (half-power elevations,
 * front-to-back ratio, the change with frequency), then our assumptions, each named in `notes`.
 * The data sheets' figures are scalar specifications, used with attribution; no plotted pattern
 * is digitised or reproduced.
 *
 * Models:
 *  - TCI 515-3, 516-6 and 527-6 log periodics: the single-lobe model of spec-pattern.ts (the
 *    ground's first lobe below the take-off angle, a Gaussian flank above it with the data sheet's
 *    upper half-width, a half-wave dipole and an end-fire factor) fitted to the take-off angle,
 *    azimuth beamwidth and front-to-back ratio, with the stated gain unless the shape cannot
 *    radiate it (then the largest gain it can: its directivity);
 *  - TCI 611 curtain, 2 × 4 (HR 2/4/1.0): its geometry is a BS.705-2 type, so the BS.705-2
 *    pattern of AHR2/4/1.0 is used (tx-gain.ts), with an assumed design frequency;
 *  - WYFR rhombics: the main lobe WRMI's engineers give (spec-pattern.ts, single-lobed, a
 *    travelling-wave radiator) and the secondary lobes of the published double-rhomboid geometry,
 *    averaged over an ensemble of perturbed geometries (rhombicEnsemble), with the same limit on
 *    the gain.
 *
 * Several choices are open until the figures are confirmed; ANTENNA_MODEL_CHOICES selects them so
 * that their effect can be measured (validation/), and docs/MODEL.md ("Operator antennas") gives
 * the reasons for each default.
 */
import {
  FLOOR_BELOW_MAX_DB,
  computePattern,
  parseAntennaDesignation,
  type AntennaGeometry,
  type AntennaPatternAtFrequency,
} from './antenna-pattern';
import {
  apertureField2,
  fitAperture,
  groundHalfPowerDeg,
  hemisphereIntegral,
  singleLobe,
  singleLobeField2,
  summarizeAperture,
  summarizeSingleLobe,
  type ApertureElement,
  type ApertureParameters,
  type BackForm,
  type EndFireAxis,
  type MainSummary,
  type SingleLobe,
} from './spec-pattern';

const D2R = Math.PI / 180;

/** Who states a figure. */
export type FigureSource = 'operator' | 'operator-engineers' | 'manufacturer' | 'assumption';

/** The figures at one frequency. */
export interface FigureRow {
  fMHz: number;
  gainDbi: number;
  takeoffDeg: number;
  /**
   * Half-power elevations (deg). The lower one is for comparison only (the ground sets the lower
   * flank); the upper one sets the upper flank of the single-lobe elevation pattern, which
   * otherwise is the ground's own first lobe.
   */
  lowerHalfPowerDeg?: number;
  upperHalfPowerDeg?: number;
}

export interface FigureModel {
  kind: 'figures';
  id: string;
  name: string;
  structure: 'log-periodic' | 'rhombic';
  /** Frequency range the source gives (MHz); outside it the nearest figures are kept, flagged as extrapolated. */
  rangeMHz?: readonly [number, number];
  /** Figures by frequency, interpolated linearly in log f; one row: the same at every frequency. */
  rows: readonly FigureRow[];
  azimuthBeamwidthDeg: number;
  /** Front-to-back ratio at the take-off angle (dB); undefined: no back radiation beyond the planning floor. */
  frontToBackDb?: number;
  element: ApertureElement;
  endFire: EndFireAxis;
  /**
   * Shifts the elevation pattern without changing its widths: the gain at elevation θ is that of
   * the fitted pattern at w(θ), w piecewise linear through these knots (θ, w(θ)). Used for a
   * take-off angle that the source states without half-power elevations, when its widths are
   * kept from another source (the 516-6, ANTENNA_MODEL_CHOICES.tci516).
   */
  elevationWarp?: readonly (readonly [number, number])[];
  /** Geometry (BS.705-style designation) whose secondary lobes are added (rhombics). */
  secondaryLobes?: string;
  /** Where each figure comes from, and the assumptions made. */
  sources: Readonly<Record<string, FigureSource>>;
  notes: readonly string[];
}

export interface DesignationModel {
  kind: 'designation';
  id: string;
  name: string;
  /** BS.705-2 designation (antenna-pattern.ts) and design frequency (MHz). */
  designation: string;
  designMHz: number;
  rangeMHz?: readonly [number, number];
  /** Whether the narrow-screen front-to-back correction of tx-gain.ts applies (undefined: as TX_MODEL_PIECES says). */
  narrowScreenFtbr?: boolean;
  sources: Readonly<Record<string, FigureSource>>;
  notes: readonly string[];
}

export type OperatorAntennaModel = FigureModel | DesignationModel;

export type Tci516Variant = 'operator' | 'datasheet' | 'warped';
export type ElevationForm = 'single-lobe' | 'ground';
export type GainChoice = 'admissible' | 'stated';
export type { BackForm };
export type RhombicVariant = 'composite' | 'main-lobe' | 'page-figures' | 'geometry';

/**
 * The open choices of the operator antenna models (docs/MODEL.md, "Operator antennas"):
 *  - elevation: 'single-lobe' (default) keeps the ground's first lobe below the take-off angle and
 *    a Gaussian flank above it, with no further lobe (spec-pattern.ts); 'ground' keeps every lobe
 *    of the ground factor of one equivalent height (for the 516 at 14°, a second lobe at 47° only
 *    2 dB down), the earlier model, kept as a sensitivity case;
 *  - tci516: the 516-6 take-off angle. 'operator': WRMI's 14°, with the data sheet's upper
 *    half-width (12°) above it; 'datasheet': TCI's 21° with 10°–33° half-power elevations
 *    (516-2/3/3A; the 516-6 is not on the data sheet); 'warped': TCI's elevation pattern moved to
 *    WRMI's 14° with its widths (3°–26°);
 *  - minimumSheetFtbr: the front-to-back ratio (dB) of the 515-3 and 516-6, whose data sheet
 *    gives only a minimum, 14 dB. A minimum bounds the back radiation; taken as the value it gives
 *    the most radiation behind the beam that the sheet allows. 20 dB by default, an assumption of
 *    ours with no statistical weight; 14 dB (the minimum) and 25 dB as sensitivity cases;
 *  - tci611DesignMHz: design frequency of the curtain (WRMI gives its range, 11.65–21.9 MHz; the
 *    geometric centre is assumed);
 *  - tci611Ftbr: 'bs705' (default) keeps BS.705-2's ratio (19.6 dB at 15.77 MHz, close to TCI's
 *    "20 dB typical"); 'narrow-screen' applies the measured correction for curtains with two
 *    dipoles per row (tx-gain.ts, about 14 dB), a sensitivity case;
 *  - rhombic: 'composite' (WRMI engineers' main lobe and the geometry's secondary lobes),
 *    'main-lobe' (the main lobe alone), 'page-figures' (the main lobe of WRMI's technical page for
 *    the type, with the secondary lobes), 'geometry' (the ensemble of the published geometry alone,
 *    scaled to the stated gain);
 *  - gain: 'admissible' (default) keeps the operator's or manufacturer's gain unless it exceeds the
 *    directivity of the modelled shape (the gain it would have with no loss at all), and then uses
 *    that directivity: a pattern may not radiate more power than is fed to it; 'stated' keeps the
 *    stated gain regardless, a sensitivity case (docs/MODEL.md);
 *  - back: how the back radiation of the log periodics is spread. 'lobe' (default): a back lobe
 *    mirroring the front one, at the front-to-back ratio, as the data sheets state the back
 *    radiation (front-to-back ratio) apart from the side lobes; 'floor': the same level in every
 *    direction off the beam, sides included, a sensitivity case (it lowers the directivity of
 *    the 527 by about 1 dB);
 *  - ensembleSize: geometries in the rhombic ensemble.
 */
export const ANTENNA_MODEL_CHOICES = {
  elevation: 'single-lobe' as ElevationForm,
  tci516: 'operator' as Tci516Variant,
  minimumSheetFtbr: 20,
  tci611DesignMHz: 15.97,
  tci611Ftbr: 'bs705' as 'narrow-screen' | 'bs705',
  rhombic: 'composite' as RhombicVariant,
  gain: 'admissible' as GainChoice,
  back: 'lobe' as BackForm,
  ensembleSize: 32,
};

/** Identifies the current choices, for cache keys. */
export function choicesKey(): string {
  const c = ANTENNA_MODEL_CHOICES;
  return [c.elevation, c.tci516, c.minimumSheetFtbr, c.tci611DesignMHz, c.tci611Ftbr, c.rhombic, c.gain, c.back, c.ensembleSize].join(',');
}

const TCI_516_SHEET: FigureRow = { fMHz: 10, gainDbi: 14.5, takeoffDeg: 21, lowerHalfPowerDeg: 10, upperHalfPowerDeg: 33 };

/** WYFR rhombics: the main lobe as WRMI's engineers give it, for every one of them. */
const RHOMBIC_MAIN = { gainDbi: 18, takeoffDeg: 10, azimuthBeamwidthDeg: 15 } as const;
/** WRMI's technical page, per type (src/data/wrmi-antennas.ts). */
const RHOMBIC_PAGE = {
  1: { gainDbi: 20, takeoffDeg: 8, azimuthBeamwidthDeg: 10, geometry: 'DRH168/36/223/29.6/55' },
  2: { gainDbi: 18, takeoffDeg: 10, azimuthBeamwidthDeg: 15, geometry: 'DRH94/52.2/160/37.7/43' },
} as const;

/** How the front-to-back ratio of the 515-3 and 516-6 is chosen (ANTENNA_MODEL_CHOICES.minimumSheetFtbr). */
function minimumSheetFtbrNote(): string {
  const r = ANTENNA_MODEL_CHOICES.minimumSheetFtbr;
  return r === 14
    ? 'Front-to-back ratio 14 dB: the data sheet\'s minimum, taken as the value (a sensitivity case).'
    : `Front-to-back ratio ${r} dB: an assumption of ours above the data sheet\'s minimum of 14 dB, which bounds the back radiation but is not a typical value.`;
}

function tci516(): FigureModel {
  const v = ANTENNA_MODEL_CHOICES.tci516;
  const base = {
    kind: 'figures' as const,
    id: 'TCI 516-6',
    name: 'TCI 516-6 log periodic',
    structure: 'log-periodic' as const,
    rangeMHz: [5.8, 17.9] as const,
    azimuthBeamwidthDeg: 68,
    frontToBackDb: ANTENNA_MODEL_CHOICES.minimumSheetFtbr,
    element: 'half-wave-dipole' as const,
    endFire: 'axial' as const,
  };
  const sources: Record<string, FigureSource> = {
    gain: 'operator',
    takeoff: v === 'datasheet' ? 'manufacturer' : 'operator',
    beamwidth: 'operator',
    range: 'operator',
    frontToBack: ANTENNA_MODEL_CHOICES.minimumSheetFtbr === 14 ? 'manufacturer' : 'assumption',
    elevationWidths: v === 'operator' ? 'assumption' : 'manufacturer',
  };
  const notes = [
    'WRMI technical page: TCI 516-6, 5.8–17.9 MHz, 14.5 dBi, take-off angle 14°, azimuth beamwidth 68°.',
    'TCI data sheet (516-2, 516-3, 516-3A): 14.5 dBi, half-power elevations 10°/21°/33°, 68°, front-to-back ratio 14 dB minimum, side lobes below −13 dB.',
    minimumSheetFtbrNote(),
  ];
  if (v === 'datasheet') return { ...base, rows: [TCI_516_SHEET], sources, notes };
  if (v === 'warped')
    return {
      ...base,
      rows: [TCI_516_SHEET],
      elevationWarp: [[0, 0], [3, 10], [14, 21], [26, 33], [90, 90]],
      sources,
      notes: [...notes, 'The data sheet\'s elevation pattern, moved so that its maximum is at WRMI\'s 14° with the same half-power widths.'],
    };
  return {
    ...base,
    rows: [{ fMHz: 10, gainDbi: 14.5, takeoffDeg: 14, upperHalfPowerDeg: 14 + (TCI_516_SHEET.upperHalfPowerDeg! - TCI_516_SHEET.takeoffDeg) }],
    sources,
    notes: [
      ...notes,
      'WRMI\'s 14° take-off angle with the data sheet\'s upper half-width (12°) above it; below it the ground\'s first lobe (lower half-power elevation about 7°).',
    ],
  };
}

function tci515(): FigureModel {
  return {
    kind: 'figures',
    id: 'TCI 515-3',
    name: 'TCI 515-3 log periodic',
    structure: 'log-periodic',
    rangeMHz: [3.9, 18],
    rows: [{ fMHz: 10, gainDbi: 12, takeoffDeg: 45, lowerHalfPowerDeg: 20, upperHalfPowerDeg: 74 }],
    azimuthBeamwidthDeg: 90,
    frontToBackDb: ANTENNA_MODEL_CHOICES.minimumSheetFtbr,
    element: 'half-wave-dipole',
    endFire: 'axial',
    sources: {
      gain: 'operator',
      takeoff: 'operator',
      beamwidth: 'operator',
      range: 'operator',
      frontToBack: ANTENNA_MODEL_CHOICES.minimumSheetFtbr === 14 ? 'manufacturer' : 'assumption',
    },
    notes: [
      'WRMI technical page: TCI 515-3, 3.9–18 MHz, 12 dBi, take-off angle 45°, azimuth beamwidth 90°.',
      'TCI data sheet: 12 dBi, half-power elevations 20°/45°/74°, azimuth beamwidth 86°, front-to-back ratio 14 dB minimum.',
      minimumSheetFtbrNote(),
    ],
  };
}

function tci527(): FigureModel {
  return {
    kind: 'figures',
    id: 'TCI 527-6',
    name: 'TCI 527-6 log periodic',
    structure: 'log-periodic',
    rangeMHz: [5.95, 26.1],
    // TCI's table; f0 is the lowest frequency of the 527-6 (5.95 MHz).
    rows: [
      { fMHz: 5.95, gainDbi: 16.5, takeoffDeg: 20, lowerHalfPowerDeg: 10, upperHalfPowerDeg: 33 },
      { fMHz: 12, gainDbi: 17.5, takeoffDeg: 18, lowerHalfPowerDeg: 9, upperHalfPowerDeg: 28 },
      { fMHz: 25, gainDbi: 18.2, takeoffDeg: 13, lowerHalfPowerDeg: 6, upperHalfPowerDeg: 20 },
      { fMHz: 30, gainDbi: 18.2, takeoffDeg: 12, lowerHalfPowerDeg: 6, upperHalfPowerDeg: 19 },
    ],
    azimuthBeamwidthDeg: 36,
    frontToBackDb: 13,
    element: 'half-wave-dipole',
    endFire: 'axial',
    sources: { gain: 'manufacturer', takeoff: 'manufacturer', beamwidth: 'operator', range: 'operator', frontToBack: 'manufacturer' },
    notes: [
      'WRMI technical page: TCI 527-6-100, 5.95–26.1 MHz, 16.5–18.2 dBi, take-off angle 20°–13°, azimuth beamwidth 36°.',
      'TCI data sheet (527): gain and half-power elevations at f0, 12, 25 and 30 MHz; azimuth beamwidth 38° nominal; front-to-back ratio and side lobes 13 dB nominal.',
      'Below 5.95 MHz (WRMI uses it at 5.05 and 5.8 MHz) the figures at f0 are kept: an extrapolation, provisional.',
    ],
  };
}

function tci611(): DesignationModel {
  const c = ANTENNA_MODEL_CHOICES;
  return {
    kind: 'designation',
    id: 'TCI 611 HR 2/4/1',
    name: 'TCI 611 curtain, HR 2/4/1.0',
    designation: 'AHR2/4/1.0',
    designMHz: c.tci611DesignMHz,
    rangeMHz: [11.65, 21.9],
    narrowScreenFtbr: c.tci611Ftbr === 'narrow-screen' ? undefined : false,
    sources: { geometry: 'operator', range: 'operator', designFrequency: 'assumption', frontToBack: c.tci611Ftbr === 'bs705' ? 'manufacturer' : 'assumption' },
    notes: [
      'WRMI technical page: TCI 611, 2×4 (2/4/1), 11.65–21.9 MHz, 19.5 dBi, take-off angle 7°, azimuth beamwidth 45°.',
      'TCI data sheet (611): HR 2/4/1 over perfect ground 19.7 dBi, 7°, 49°; front-to-back ratio 20 dB typical.',
      'The pattern is BS.705-2\'s for AHR2/4/1.0; the design frequency is the geometric centre of WRMI\'s range (assumed).',
      c.tci611Ftbr === 'bs705'
        ? 'Front-to-back ratio: BS.705-2\'s (about 20 dB), as TCI\'s typical figure.'
        : 'Front-to-back ratio: lowered by the narrow-screen correction (about 14 dB), a sensitivity case.',
    ],
  };
}

function rhombic(type: 1 | 2): FigureModel {
  const v = ANTENNA_MODEL_CHOICES.rhombic;
  const main = v === 'page-figures' ? RHOMBIC_PAGE[type] : RHOMBIC_MAIN;
  return {
    kind: 'figures',
    id: `WYFR rhombic type ${type}`,
    name: `WYFR double rhomboid, type ${type}`,
    structure: 'rhombic',
    rows: [{ fMHz: 10, gainDbi: main.gainDbi, takeoffDeg: main.takeoffDeg }],
    azimuthBeamwidthDeg: main.azimuthBeamwidthDeg,
    element: 'none',
    endFire: 'azimuthal',
    ...(v === 'main-lobe' ? {} : { secondaryLobes: RHOMBIC_PAGE[type].geometry }),
    sources: {
      gain: v === 'page-figures' ? 'operator' : 'operator-engineers',
      takeoff: v === 'page-figures' ? 'operator' : 'operator-engineers',
      beamwidth: v === 'page-figures' ? 'operator' : 'operator-engineers',
      secondaryLobes: 'operator',
      perturbation: 'assumption',
    },
    notes: [
      'WRMI\'s engineers (December 2026): take-off angle about 10°, gain about 18 dBi, azimuth half-power beamwidth about 15°, considerable secondary lobes.',
      `WRMI technical page, type ${type}: ${RHOMBIC_PAGE[type].gainDbi} dBi, ${RHOMBIC_PAGE[type].takeoffDeg}°, ${RHOMBIC_PAGE[type].azimuthBeamwidthDeg}°, geometry ${RHOMBIC_PAGE[type].geometry} (nominal).`,
      'Main lobe: single-lobed in elevation, the ground\'s first lobe (its upper half-power elevation about 15°); the further lobes of a single equivalent height are not the antenna\'s.',
      'Secondary lobes: the published geometry with legs ±5 %, leg angles ±1° and height ±5 m (an assumed spread), averaged in power, each pattern relative to its own maximum.',
    ],
  };
}

/** The model of an operator antenna with the current choices, or undefined for an unknown id. */
export function operatorAntennaModel(id: string): OperatorAntennaModel | undefined {
  switch (id) {
    case 'TCI 515-3':
      return tci515();
    case 'TCI 516-6':
      return tci516();
    case 'TCI 527-6':
      return tci527();
    case 'TCI 611 HR 2/4/1':
      return tci611();
    case 'WYFR rhombic type 1':
      return rhombic(1);
    case 'WYFR rhombic type 2':
      return rhombic(2);
  }
  return undefined;
}

export const OPERATOR_ANTENNA_IDS = [
  'TCI 515-3',
  'TCI 516-6',
  'TCI 527-6',
  'TCI 611 HR 2/4/1',
  'WYFR rhombic type 1',
  'WYFR rhombic type 2',
] as const;

// --- Figures at a frequency -------------------------------------------------------------------

/** The figures at fMHz, interpolated linearly in log f between rows and held beyond the ends. */
export function figuresAt(m: FigureModel, fMHz: number): FigureRow & { extrapolated: boolean } {
  const rows = m.rows;
  const extrapolated = !!m.rangeMHz && (fMHz < m.rangeMHz[0] - 1e-9 || fMHz > m.rangeMHz[1] + 1e-9);
  if (rows.length === 1 || fMHz <= rows[0].fMHz) return { ...rows[0], fMHz, extrapolated };
  const last = rows[rows.length - 1];
  if (fMHz >= last.fMHz) return { ...last, fMHz, extrapolated };
  let i = 0;
  while (rows[i + 1].fMHz < fMHz) i++;
  const a = rows[i], b = rows[i + 1];
  const t = Math.log(fMHz / a.fMHz) / Math.log(b.fMHz / a.fMHz);
  const lerp = (x: number | undefined, y: number | undefined) => (x === undefined || y === undefined ? undefined : x + t * (y - x));
  return {
    fMHz,
    gainDbi: a.gainDbi + t * (b.gainDbi - a.gainDbi),
    takeoffDeg: a.takeoffDeg + t * (b.takeoffDeg - a.takeoffDeg),
    lowerHalfPowerDeg: lerp(a.lowerHalfPowerDeg, b.lowerHalfPowerDeg),
    upperHalfPowerDeg: lerp(a.upperHalfPowerDeg, b.upperHalfPowerDeg),
    extrapolated,
  };
}

function warpFn(knots: readonly (readonly [number, number])[]): (el: number) => number {
  return (el) => {
    if (el <= knots[0][0]) return knots[0][1];
    for (let i = 1; i < knots.length; i++) {
      const [x1, y1] = knots[i];
      if (el <= x1) {
        const [x0, y0] = knots[i - 1];
        return y0 + ((el - x0) / (x1 - x0)) * (y1 - y0);
      }
    }
    return knots[knots.length - 1][1];
  };
}

// --- Rhombic secondary lobes ------------------------------------------------------------------

/** Radical inverse in base b (Halton sequence). */
function halton(i: number, b: number): number {
  let f = 1, r = 0;
  while (i > 0) {
    f /= b;
    r += f * (i % b);
    i = Math.floor(i / b);
  }
  return r;
}

/** The perturbation spread of the ensemble (an assumption, docs/MODEL.md). */
export const RHOMBIC_PERTURBATION = { legFraction: 0.05, angleDeg: 1, heightM: 5 } as const;

/** Sample i (1-based) of the perturbed geometries: legs, angles and height uniform within the spread. */
export function perturbedGeometry(g: AntennaGeometry, i: number): AntennaGeometry {
  const P = RHOMBIC_PERTURBATION;
  const u = (b: number) => 2 * halton(i, b) - 1;
  if (g.kind === 'double-rhomboid')
    return {
      ...g,
      shortM: g.shortM * (1 + P.legFraction * u(2)),
      shortDeg: g.shortDeg + P.angleDeg * u(3),
      longM: g.longM * (1 + P.legFraction * u(5)),
      longDeg: g.longDeg + P.angleDeg * u(7),
      heightM: g.heightM + P.heightM * u(11),
    };
  if (g.kind === 'rhombic')
    return {
      ...g,
      legM: g.legM * (1 + P.legFraction * u(2)),
      halfObtuseDeg: g.halfObtuseDeg + P.angleDeg * u(3),
      heightM: g.heightM + P.heightM * u(5),
    };
  return g;
}

/** Grid of the ensemble table: elevation 0–90° and azimuth offset 0–180° (the patterns are symmetric). */
const ENS_EL_STEP = 0.5;
const ENS_OFF_STEP = 1;
const ENS_N_EL = Math.round(90 / ENS_EL_STEP) + 1;
const ENS_N_OFF = Math.round(180 / ENS_OFF_STEP) + 1;

export interface RhombicEnsemble {
  /** Mean of the members' power patterns, each relative to its own maximum (linear), on the grid. */
  mean: Float64Array;
  /**
   * Cells of the main lobe: those from which steepest ascent over the grid leads to the mean's
   * maximum (its basin; no threshold).
   */
  mainLobe: Uint8Array;
  /** Maximum of the mean (≤ 1: the members' maxima do not all coincide), its elevation and offset (deg). */
  peak: number;
  peakElevationDeg: number;
  peakOffsetDeg: number;
  /** Mean (dBi) and spread (dB, standard deviation) of the members' maximum gains on the grid, BS.705-2's normalisation. */
  memberGainMeanDbi: number;
  memberGainSigmaDb: number;
}

const ensembleCache = new Map<string, RhombicEnsemble | null>();

/** The ensemble of perturbed geometries at an operating frequency (cached; about 10 ms per member). */
export function rhombicEnsemble(designation: string, fMHz: number, size: number): RhombicEnsemble | null {
  const key = [designation, fMHz, size].join('|');
  if (ensembleCache.has(key)) return ensembleCache.get(key)!;
  const g0 = parseAntennaDesignation(designation);
  let out: RhombicEnsemble | null = null;
  if (g0 && (g0.kind === 'double-rhomboid' || g0.kind === 'rhombic')) {
    const mean = new Float64Array(ENS_N_EL * ENS_N_OFF);
    const member = new Float64Array(ENS_N_EL * ENS_N_OFF);
    const gains: number[] = [];
    for (let i = 1; i <= size; i++) {
      const p = computePattern(perturbedGeometry(g0, i), { fMHz });
      if (!p) continue;
      // Each member relative to its own maximum over the grid (the pattern's own search for its
      // maximum can stop on a lower lobe of these many-lobed patterns).
      let max = 0;
      for (let ie = 0; ie < ENS_N_EL; ie++)
        for (let ia = 0; ia < ENS_N_OFF; ia++) {
          const g = p.rawGainDbi(ia * ENS_OFF_STEP, ie * ENS_EL_STEP);
          const v = Number.isFinite(g) ? 10 ** (g / 10) : 0;
          member[ie * ENS_N_OFF + ia] = v;
          if (v > max) max = v;
        }
      if (!(max > 0)) continue;
      gains.push(10 * Math.log10(max));
      for (let j = 0; j < member.length; j++) mean[j] += member[j] / max;
    }
    if (gains.length) {
      for (let i = 0; i < mean.length; i++) mean[i] /= gains.length;
      let peakIx = 0;
      for (let i = 1; i < mean.length; i++) if (mean[i] > mean[peakIx]) peakIx = i;
      const mg = gains.reduce((s, x) => s + x, 0) / gains.length;
      out = {
        mean,
        mainLobe: basinOf(mean, peakIx),
        peak: mean[peakIx],
        peakElevationDeg: Math.floor(peakIx / ENS_N_OFF) * ENS_EL_STEP,
        peakOffsetDeg: (peakIx % ENS_N_OFF) * ENS_OFF_STEP,
        memberGainMeanDbi: mg,
        memberGainSigmaDb: Math.sqrt(gains.reduce((s, x) => s + (x - mg) ** 2, 0) / gains.length),
      };
    }
  }
  if (ensembleCache.size > 64) ensembleCache.clear();
  ensembleCache.set(key, out);
  return out;
}

/** Cells whose steepest-ascent path over the grid (8 neighbours, mirrored at offsets 0° and 180°) ends at `peakIx`. */
function basinOf(v: Float64Array, peakIx: number): Uint8Array {
  const n = v.length;
  const next = new Int32Array(n);
  for (let ie = 0; ie < ENS_N_EL; ie++)
    for (let ia = 0; ia < ENS_N_OFF; ia++) {
      const i = ie * ENS_N_OFF + ia;
      let best = i;
      for (let de = -1; de <= 1; de++) {
        const e = ie + de;
        if (e < 0 || e >= ENS_N_EL) continue;
        for (let da = -1; da <= 1; da++) {
          if (!de && !da) continue;
          let a = ia + da;
          if (a < 0) a = -a;
          if (a >= ENS_N_OFF) a = 2 * (ENS_N_OFF - 1) - a;
          const j = e * ENS_N_OFF + a;
          if (v[j] > v[best]) best = j;
        }
      }
      next[i] = best;
    }
  const root = new Int32Array(n).fill(-1);
  const find = (i: number): number => {
    const path: number[] = [];
    while (root[i] < 0 && next[i] !== i) {
      path.push(i);
      i = next[i];
    }
    const r = root[i] >= 0 ? root[i] : i;
    root[i] = r;
    for (const p of path) root[p] = r;
    return r;
  };
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = find(i) === peakIx ? 1 : 0;
  return out;
}

/** Bilinear interpolation of a grid quantity at an offset (folded into 0–180°) and an elevation (deg). */
function onGrid(values: (i: number) => number, offsetDeg: number, elevationDeg: number): number {
  let off = Math.abs(((((offsetDeg + 180) % 360) + 360) % 360) - 180);
  off = Math.min(180, off);
  const el = Math.max(0, Math.min(90, elevationDeg));
  const x = off / ENS_OFF_STEP, y = el / ENS_EL_STEP;
  const ia = Math.min(ENS_N_OFF - 2, Math.floor(x)), ie = Math.min(ENS_N_EL - 2, Math.floor(y));
  const tx = x - ia, ty = y - ie;
  const at = (e: number, a: number) => values(e * ENS_N_OFF + a);
  return (
    (1 - ty) * ((1 - tx) * at(ie, ia) + tx * at(ie, ia + 1)) + ty * ((1 - tx) * at(ie + 1, ia) + tx * at(ie + 1, ia + 1))
  );
}

// --- Patterns ---------------------------------------------------------------------------------

export interface ModelledPattern {
  /** The pattern, by azimuth offset from the beam azimuth and elevation (deg). */
  pattern: AntennaPatternAtFrequency;
  /** The figures used at this frequency. */
  figures: FigureRow & { extrapolated: boolean };
  /** The fitted main radiator and its figures (for checking against the stated ones). */
  fit: ApertureParameters;
  /** The single-lobe form of the main radiator, when that elevation form is chosen. */
  lobe?: SingleLobe;
  beamwidthReached: boolean;
  /** The rhombic ensemble, when the model has secondary lobes. */
  ensemble?: RhombicEnsemble;
  /** Directivity of the modelled shape over the real ground (dBi): the gain it would have with no loss. */
  directivityDbi: number;
  /** The gain used (dBi): the stated one (figures.gainDbi), or the directivity when that is lower and the choice is 'admissible'. */
  gainDbi: number;
}

const patternCache = new Map<string, ModelledPattern | null>();

/** Planning gain function with the BS.705-2 floor, in the form the rest of the model uses. */
function asPattern(raw: (off: number, el: number) => number, gainDbi: number, maxElevationDeg: number, integral: number): AntennaPatternAtFrequency {
  const floorDbi = gainDbi >= FLOOR_BELOW_MAX_DB ? 0 : gainDbi - FLOOR_BELOW_MAX_DB;
  return {
    gainDbi: (o, e) => Math.max(floorDbi, raw(o, e)),
    rawGainDbi: raw,
    maxGainDbi: gainDbi,
    maxElevationDeg,
    maxOffsetDeg: 0,
    floorDbi,
    nominalSlewDeg: 0,
    hemisphereIntegral: integral,
  };
}

/**
 * The pattern of a figure model at an operating frequency, relative to the beam azimuth. Cached
 * with the current choices.
 */
export function figureModelPattern(m: FigureModel, fMHz: number): ModelledPattern | null {
  const key = [m.id, fMHz, choicesKey()].join('|');
  if (patternCache.has(key)) return patternCache.get(key)!;
  const c = ANTENNA_MODEL_CHOICES;
  const figures = figuresAt(m, fMHz);
  const theta0 = figures.takeoffDeg;
  const { params, beamwidthReached } = fitAperture(
    {
      fMHz,
      takeoffDeg: theta0,
      azimuthBeamwidthDeg: m.azimuthBeamwidthDeg,
      ...(m.frontToBackDb !== undefined ? { frontToBackDb: m.frontToBackDb } : {}),
      back: c.back,
      element: m.element,
      endFire: m.endFire,
    },
    c.elevation === 'single-lobe' ? 'separable' : 'aperture',
  );
  // The main radiator's field², 1 at the take-off angle on the boresight (radians).
  let lobe: SingleLobe | undefined;
  let shape: (el: number, off: number) => number;
  if (c.elevation === 'single-lobe') {
    // Upper flank: the stated upper half-power elevation, or else the ground's own first lobe's.
    const upper = figures.upperHalfPowerDeg ?? groundHalfPowerDeg(params, theta0, 1) ?? 90;
    const s = singleLobe(params, theta0, upper);
    lobe = s;
    shape = (el, off) => singleLobeField2(s, el, off);
  } else {
    const peakField = apertureField2(params, theta0 * D2R, 0);
    shape = (el, off) => apertureField2(params, el, off) / peakField;
  }
  const warp = m.elevationWarp ? warpFn(m.elevationWarp) : null;
  // The pattern relative to its maximum (dB), by offset and elevation (deg).
  const mainRel = (off: number, el: number) => {
    const e = warp ? warp(el) : el;
    const v = shape(Math.max(0, Math.min(90, e)) * D2R, off * D2R);
    return v > 0 ? 10 * Math.log10(v) : -Infinity;
  };
  const maxElevationDeg = warp ? invertWarp(m.elevationWarp!, theta0) : theta0;
  let rel = mainRel;
  let ensemble: RhombicEnsemble | undefined;
  if (m.secondaryLobes) {
    const ens = rhombicEnsemble(m.secondaryLobes, fMHz, c.ensembleSize);
    if (ens) {
      ensemble = ens;
      const mean = ens.mean, mask = ens.mainLobe;
      if (c.rhombic === 'geometry') {
        // The ensemble alone, its maximum at the gain.
        rel = (off, el) => {
          const v = onGrid((i) => mean[i], off, el);
          return v > 0 ? 10 * Math.log10(v / ens.peak) : -Infinity;
        };
      } else {
        // The stated main lobe; outside the ensemble's main lobe, the larger of it and the
        // ensemble's secondary lobes, each member relative to its own maximum at the gain.
        rel = (off, el) => {
          const side = onGrid((i) => (mask[i] ? 0 : mean[i]), off, el);
          return Math.max(mainRel(off, el), side > 0 ? 10 * Math.log10(side) : -Infinity);
        };
      }
    }
  }
  const pkEl = ensemble && c.rhombic === 'geometry' ? ensemble.peakElevationDeg : maxElevationDeg;
  const integral = hemisphereIntegral((el, off) => 10 ** (rel(off / D2R, el / D2R) / 10), true);
  const directivityDbi = 10 * Math.log10((4 * Math.PI) / integral);
  // No more power radiated than fed in: a stated gain above the shape's directivity is lowered to it.
  const gainDbi = c.gain === 'admissible' ? Math.min(figures.gainDbi, directivityDbi) : figures.gainDbi;
  const raw = (off: number, el: number) => gainDbi + rel(off, el);
  const out: ModelledPattern = {
    pattern: asPattern(raw, gainDbi, pkEl, integral),
    figures,
    fit: params,
    ...(lobe ? { lobe } : {}),
    beamwidthReached,
    ...(ensemble ? { ensemble } : {}),
    directivityDbi,
    gainDbi,
  };
  if (ensemble && c.rhombic === 'geometry') out.pattern.maxOffsetDeg = ensemble.peakOffsetDeg;
  if (patternCache.size > 400) patternCache.clear();
  patternCache.set(key, out);
  return out;
}

/** The elevation whose warped value is `target` (the take-off angle of a warped pattern). */
function invertWarp(knots: readonly (readonly [number, number])[], target: number): number {
  for (let i = 1; i < knots.length; i++) {
    const [x0, y0] = knots[i - 1], [x1, y1] = knots[i];
    if (target >= y0 && target <= y1) return x0 + ((target - y0) / (y1 - y0)) * (x1 - x0);
  }
  return target;
}

export interface PatternCheck {
  /** Directivity of the modelled pattern: relative to the power radiated into the upper half-space over the real ground (dBi). */
  directivityDbi: number;
  /** Stated gain minus that directivity (dB): above 0, the stated gain implies more power radiated than fed in. */
  gainExcessDb: number;
  /** The gain used (dBi). */
  gainDbi: number;
  /** Figures of the fitted main radiator alone (take-off angle, half-power elevations and width, front-to-back ratio, directivity). */
  main: MainSummary;
}

/** Consistency of a modelled pattern with its stated gain (docs/MODEL.md, "Operator antennas"). */
export function checkPattern(mp: ModelledPattern): PatternCheck {
  return {
    directivityDbi: mp.directivityDbi,
    gainExcessDb: mp.figures.gainDbi - mp.directivityDbi,
    gainDbi: mp.gainDbi,
    main: mp.lobe ? summarizeSingleLobe(mp.lobe) : summarizeAperture(mp.fit),
  };
}

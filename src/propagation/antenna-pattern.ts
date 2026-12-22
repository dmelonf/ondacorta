/**
 * Radiation patterns of HF broadcasting antennas from their ITU designations, following the
 * calculation method of Recommendation ITU-R BS.705-2 ("HF transmitting and receiving antennas
 * characteristics and diagrams", 11/2025), Annex 1, Part 1.
 *
 * The HFCC schedule gives, for each transmission, the ITU reference antenna code (e.g. 216 =
 * "AHR(S)4/4/0.5"), the design frequency of the antenna and the slew angle. From these, the gain
 * in any direction (azimuth and elevation) at the operating frequency is calculated as BS.705-2
 * does:
 *
 *  - thin wires with sinusoidal current distributions, on flat homogeneous ground of average
 *    conductivity (relative permittivity 4, conductivity 0.01 S/m), with the Fresnel reflection
 *    coefficients for horizontal and vertical polarisation (§ 3.1, § 3.4);
 *  - the pattern as the product of an element pattern and array factors (§ 4.7), with all
 *    electrical dimensions of curtain, tropical, quadrant and crossed-dipole antennas scaled by
 *    the frequency ratio FR = f / f_design (§ 4.7.1);
 *  - directivity normalised over the upper hemisphere (§ 3.3), i.e. 100 % efficiency, as in the
 *    ITU reference patterns;
 *  - a floor of 25 dB below the maximum gain (0 dBi for antennas of 25 dBi or more), the lowest
 *    gain ITU-R recommends for planning because real antennas never reach the calculated minima
 *    (Part 2, § 5.3).
 *
 * Antenna types (ITU antenna codes, "Transmitting Antennas for HF Broadcasting", ITU-R BR):
 *  - AHR(S) m/n/h (100–299): curtain of half-wave dipoles, m per row, n rows λ/2 apart, lowest
 *    row h wavelengths above ground, aperiodic screen reflector (reference screen of § 4.7.4.1:
 *    wires of 3 mm, λd/40 apart, 0.25 λd behind the dipoles);
 *  - CHR(S) / EHR(S) m/n/h (300–699): the same with a tuned dipole reflector (§ 4.7.4.2: current
 *    ratio 0.7, phase 90°, spacing λd/4), centre-fed or end-fed (pairs of half-wave dipoles fed
 *    at their junction, i.e. full-wave elements);
 *  - CH m/n/h (700–749): curtain without reflector (bidirectional);
 *  - CT m/n/h (750–799): tropical antenna, m dipoles per row, n rows λ/2 apart side by side, at
 *    height h;
 *  - LPH N/L/h1/hN/l1/lN/Z (800–849): horizontal log-periodic dipole array, with the approximate
 *    solution of the interior problem of § 5.3.2.1 (the general current distribution of Fig. 35);
 *  - RH l/γ/h (875–924): horizontal rhombic (§ 6.3); its directivity ignores the power dissipated
 *    in the terminating resistance, as BS.705-2 notes;
 *  - DRH s/βs/l/βl/h (not an ITU type; Onda Corta's notation for a double rhomboid documented by
 *    its operator, see src/data/wrmi-antennas.ts): Laport's double rhomboid, two mirror-image
 *    rhomboids fed in parallel, each with short legs s and long legs l at angles βs and βl to the
 *    major axis, at height h; calculated with the travelling-wave method of the rhombic (§ 6.3),
 *    with the same simplification;
 *  - HQ n/h (925–949): quadrant antenna, two end-fed half-wave dipoles at right angles (§ 4.7.5.1),
 *    n stacked λ/2 apart;
 *  - HX h (950–974): crossed dipoles (§ 4.7.5.2);
 *  - VM h/… (975–990): vertical monopole of height h metres, without earth system (§ 7.3).
 * Vertical log-periodic and Yagi-Uda antennas, and codes "to be defined", are not modelled
 * (parseAntennaDesignation returns null) and keep the generic assumptions of antenna.ts.
 *
 * Coordinates: the boresight (physical orientation, the direction of maximum radiation of the
 * unslewed antenna) is the x axis; azimuth offsets are clockwise from it, elevations above the
 * horizon. The slew angle of an HFCC record is "the difference between the azimuth of maximum
 * radiation and the physical orientation of the antenna" (ITU-R BR file format for HFBC
 * requirements); the phase gradient that achieves it is found numerically, since the array
 * factor's nominal slew points the beam slightly less far than the nominal value (BS.705-2 § 4.3,
 * BS.80-3 Table 4).
 */

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;
const TWO_PI = 2 * Math.PI;

/** Average ground of BS.705-2 § 3.1. */
export const GROUND = { permittivity: 4, conductivitySm: 0.01 } as const;
/** An aperiodic screen: wire diameter (m), wires per design wavelength, distance from the dipoles (λd). */
export interface ScreenParameters {
  readonly wireDiameterM: number;
  readonly wiresPerWavelength: number;
  readonly distanceWavelengths: number;
}
/** Reference aperiodic screen of BS.705-2 § 4.7.4.1. */
export const REFERENCE_SCREEN: ScreenParameters = { wireDiameterM: 0.003, wiresPerWavelength: 40, distanceWavelengths: 0.25 };
/** Tuned dipole reflector of BS.705-2 § 4.7.4.2: current ratio, phase (rad) and spacing (rad at the design frequency). */
export const TUNED_REFLECTOR = { currentRatio: 0.7, phaseRad: Math.PI / 2, spacingRad: Math.PI / 2 } as const;
/** Floor below the maximum gain (dB) of BS.705-2 Part 2 § 5.3. */
export const FLOOR_BELOW_MAX_DB = 25;

export type AntennaGeometry =
  | {
      kind: 'curtain';
      m: number;
      n: number;
      /** Height of the lowest row, design wavelengths. */
      h: number;
      reflector: 'aperiodic' | 'tuned' | 'none';
      endFed: boolean;
    }
  | { kind: 'tropical'; m: number; n: number; h: number }
  | { kind: 'quadrant'; n: number; h: number }
  | { kind: 'crossed-dipole'; h: number }
  | {
      kind: 'log-periodic';
      elements: number;
      /** Distance between the centres of the shortest and the longest element (m). */
      boomM: number;
      h1M: number;
      hNM: number;
      /** Half-lengths of the shortest and the longest element (m). */
      l1M: number;
      lNM: number;
      feederOhm: number;
    }
  | { kind: 'rhombic'; legM: number; halfObtuseDeg: number; heightM: number }
  | {
      kind: 'double-rhomboid';
      /** Short and long legs (m) and their angles to the major axis (deg). */
      shortM: number;
      shortDeg: number;
      longM: number;
      longDeg: number;
      heightM: number;
    }
  | { kind: 'monopole'; heightM: number };

const NUM = String.raw`(\d+(?:\.\d+)?)`;
const num = (s: string) => Number(s);

/**
 * The geometry of an antenna from its ITU designation (as in the HFCC antenna table), or null
 * when the type is not modelled or the designation is not understood.
 */
export function parseAntennaDesignation(designation: string): AntennaGeometry | null {
  const d = designation.replace(/\s+/g, '').toUpperCase();
  let m: RegExpExecArray | null;
  if ((m = new RegExp(`^([ACE])HR(?:\\(S\\)|S)?${NUM}/${NUM}/${NUM}$`).exec(d))) {
    const g = { m: num(m[2]), n: num(m[3]), h: num(m[4]) };
    if (!(g.m >= 1 && g.n >= 1 && g.h > 0)) return null;
    const endFed = m[1] === 'E';
    if (endFed && g.m % 2 !== 0) return null; // end-fed elements are pairs of half-wave dipoles
    return { kind: 'curtain', ...g, reflector: m[1] === 'A' ? 'aperiodic' : 'tuned', endFed };
  }
  if ((m = new RegExp(`^CH${NUM}/${NUM}/${NUM}$`).exec(d))) {
    const g = { m: num(m[1]), n: num(m[2]), h: num(m[3]) };
    return g.m >= 1 && g.n >= 1 && g.h > 0 ? { kind: 'curtain', ...g, reflector: 'none', endFed: false } : null;
  }
  if ((m = new RegExp(`^CT${NUM}/${NUM}/${NUM}$`).exec(d))) {
    const g = { m: num(m[1]), n: num(m[2]), h: num(m[3]) };
    return g.m >= 1 && g.n >= 1 && g.h > 0 ? { kind: 'tropical', ...g } : null;
  }
  if ((m = new RegExp(`^HQ${NUM}/${NUM}$`).exec(d))) {
    const g = { n: num(m[1]), h: num(m[2]) };
    return g.n >= 1 && g.h > 0 ? { kind: 'quadrant', ...g } : null;
  }
  if ((m = new RegExp(`^HX${NUM}$`).exec(d))) return num(m[1]) > 0 ? { kind: 'crossed-dipole', h: num(m[1]) } : null;
  if ((m = new RegExp(`^LPH${NUM}/${NUM}/${NUM}/${NUM}/${NUM}/${NUM}/${NUM}$`).exec(d))) {
    const [elements, boomM, h1M, hNM, l1M, lNM, feederOhm] = m.slice(1, 8).map(num);
    const ok =
      Number.isInteger(elements) && elements >= 3 && boomM > 0 && h1M > 0 && hNM > 0 && l1M > 0 && lNM > l1M &&
      feederOhm > 0 && Math.abs(hNM - h1M) < boomM;
    return ok ? { kind: 'log-periodic', elements, boomM, h1M, hNM, l1M, lNM, feederOhm } : null;
  }
  if ((m = new RegExp(`^RH${NUM}/${NUM}/${NUM}$`).exec(d))) {
    const g = { legM: num(m[1]), halfObtuseDeg: num(m[2]), heightM: num(m[3]) };
    return g.legM > 0 && g.halfObtuseDeg > 0 && g.halfObtuseDeg < 90 && g.heightM > 0 ? { kind: 'rhombic', ...g } : null;
  }
  if ((m = new RegExp(`^DRH${NUM}/${NUM}/${NUM}/${NUM}/${NUM}$`).exec(d))) {
    const [shortM, shortDeg, longM, longDeg, heightM] = m.slice(1, 6).map(num);
    const ok = shortM > 0 && longM > 0 && heightM > 0 && shortDeg > 0 && shortDeg < 90 && longDeg > 0 && longDeg < 90;
    return ok ? { kind: 'double-rhomboid', shortM, shortDeg, longM, longDeg, heightM } : null;
  }
  if ((m = new RegExp(`^VM${NUM}(?:/[\\d.]+)*$`).exec(d))) return num(m[1]) > 0 ? { kind: 'monopole', heightM: num(m[1]) } : null;
  return null;
}

/** Whether a geometry radiates with a direction (a beam azimuth matters). */
export function isDirectionalGeometry(g: AntennaGeometry): boolean {
  return g.kind === 'curtain' || g.kind === 'log-periodic' || g.kind === 'rhombic' || g.kind === 'double-rhomboid';
}

// --- Complex helpers -------------------------------------------------------------------------

interface Cx {
  re: number;
  im: number;
}
function csqrt(re: number, im: number): Cx {
  const r = Math.hypot(re, im);
  const sr = Math.sqrt(Math.max(0, (r + re) / 2));
  const si = Math.sqrt(Math.max(0, (r - re) / 2));
  return { re: sr, im: im < 0 ? -si : si };
}
function cdiv(ar: number, ai: number, br: number, bi: number): Cx {
  const d = br * br + bi * bi;
  return { re: (ar * br + ai * bi) / d, im: (ai * br - ar * bi) / d };
}

/** For validation only: replace the ground by free space ('none') or a perfect conductor ('perfect'). */
export const VALIDATION = {
  ground: null as null | 'none' | 'perfect',
  /** 'bs705': the slew phase multiplied by cos θ, as in the Sy formula of BS.705-2 § 4.7.3. */
  slewLaw: 'physical' as 'physical' | 'bs705',
};
/** Set while the reference power is integrated over perfectly conducting ground (see build). */
let perfectGround = false;
const PERFECT = { rh: { re: -1, im: 0 }, rv: { re: 1, im: 0 } };

/** Fresnel reflection coefficients of flat ground for horizontal (Rh) and vertical (Rv) polarisation, BS.705-2 § 3.4. */
export function groundReflection(elevRad: number, fMHz: number): { rh: Cx; rv: Cx } {
  if (VALIDATION.ground === 'none') return { rh: { re: 0, im: 0 }, rv: { re: 0, im: 0 } };
  if (perfectGround || VALIDATION.ground === 'perfect') return PERFECT;
  const s = Math.sin(elevRad);
  const c2 = Math.cos(elevRad) ** 2;
  const er = GROUND.permittivity;
  const x = (18000 * GROUND.conductivitySm) / fMHz; // εc = εr − j·x
  const q = csqrt(er - c2, -x); // √(εc − cos²θ)
  const rh = cdiv(s - q.re, -q.im, s + q.re, q.im);
  const ers = er * s;
  const xs = -x * s;
  const rv = cdiv(ers - q.re, xs - q.im, ers + q.re, xs + q.im);
  return { rh, rv };
}

/**
 * Field factors of horizontal currents at heights z (radians of phase, k·z) over ground, for the
 * θ (vertically polarised) and φ (horizontally polarised) components: Σ w_i e^{jkz_i sinθ}
 * (1 ∓ R e^{−2jkz_i sinθ}) (BS.705-2 § 4.7.2), returned as squared magnitudes when all rows have
 * the same weight.
 */
function stackFactors(kz: readonly number[], elevRad: number, g: { rh: Cx; rv: Cx }): { t2: number; p2: number } {
  const s = Math.sin(elevRad);
  let tr = 0, ti = 0, pr = 0, pi = 0;
  for (const z of kz) {
    const a = z * s;
    const ca = Math.cos(a), sa = Math.sin(a);
    // e^{ja} − Rv e^{−ja}
    tr += ca - (g.rv.re * ca + g.rv.im * sa);
    ti += sa - (g.rv.im * ca - g.rv.re * sa);
    // e^{ja} + Rh e^{−ja}
    pr += ca + (g.rh.re * ca + g.rh.im * sa);
    pi += sa + (g.rh.im * ca - g.rh.re * sa);
  }
  return { t2: tr * tr + ti * ti, p2: pr * pr + pi * pi };
}

/** Element factor of a thin dipole of electrical half-length kl along an axis with direction cosine cosPsi. */
function dipoleFactor(kl: number, cosPsi: number): number {
  const den = 1 - cosPsi * cosPsi;
  if (den < 1e-10) return 0;
  return (Math.cos(kl * cosPsi) - Math.cos(kl)) / den;
}

/** |sin(M x/2) / sin(x/2)|: array factor of M equal, equally spaced, progressively phased sources. */
function dirichlet(M: number, x: number): number {
  const d = Math.sin(x / 2);
  if (Math.abs(d) < 1e-9) return M;
  return Math.abs(Math.sin((M * x) / 2) / d);
}

// --- Field models (relative |E|², unnormalised) ---------------------------------------------

/** A field model at one operating frequency: |E(θ, δ)|² with δ the clockwise offset from boresight. */
interface FieldModel {
  /** Per-elevation quantities that do not depend on azimuth, computed once per row. */
  row(elevRad: number): unknown;
  field2(row: unknown, elevRad: number, offsetRad: number): number;
  /** Whether the pattern is symmetric about the boresight (δ ↔ −δ). */
  symmetric: boolean;
}

interface CurtainRow {
  t2: number;
  p2: number;
  qr: number;
}

function curtainModel(
  g: Extract<AntennaGeometry, { kind: 'curtain' }>,
  fMHz: number,
  fdMHz: number,
  slewNominalRad: number,
  screen = REFERENCE_SCREEN,
  ftbrReductionDb = 0,
): FieldModel {
  const fr = fMHz / fdMHz;
  const ftbrFactor = 10 ** (-ftbrReductionDb / 20);
  // Elements and their spacing along a row: half-wave dipoles λd/2 apart (centre-fed), or
  // full-wave pairs λd apart (end-fed).
  const kl = g.endFed ? fr * Math.PI : (fr * Math.PI) / 2;
  const count = g.endFed ? g.m / 2 : g.m;
  const kdy = g.endFed ? TWO_PI * fr : Math.PI * fr;
  const sinS = Math.sin(slewNominalRad);
  const bs705Slew = VALIDATION.slewLaw === 'bs705';
  const kz = Array.from({ length: g.n }, (_, i) => TWO_PI * fr * (g.h + i / 2));
  const lambda = 300 / fMHz;
  const lambdaD = 300 / fdMHz;
  const a = lambdaD / screen.wiresPerWavelength;
  const lnTerm = Math.log(a / (Math.PI * screen.wireDiameterM)) * ((2 * a) / lambda);
  const kDr2 = 2 * TWO_PI * screen.distanceWavelengths * fr; // 2 k Dr
  const { currentRatio: q, phaseRad: A, spacingRad } = TUNED_REFLECTOR;
  const kx2 = spacingRad * fr;
  return {
    symmetric: slewNominalRad === 0,
    row(el) {
      const st = stackFactors(kz, el, groundReflection(el, fMHz));
      const xq = lnTerm * Math.cos(el);
      let qr = g.reflector === 'aperiodic' ? 1 - 1 / Math.sqrt(1 + 1 / (xq * xq)) : 0;
      if (qr > 0 && ftbrReductionDb > 0) {
        // Equivalent reflection coefficient q′ whose front-to-back ratio by eq. (1),
        // ((1 + q′)/(1 − q′))², is ftbrReductionDb lower than that of q (see PatternOptions).
        const r = Math.max(1, ((1 + qr) / (1 - qr)) * ftbrFactor);
        qr = (r - 1) / (r + 1);
      }
      return { t2: st.t2, p2: st.p2, qr } satisfies CurtainRow;
    },
    field2(r, el, off) {
      const row = r as CurtainRow;
      const ce = Math.cos(el), se = Math.sin(el);
      const cd = Math.cos(off), sd = Math.sin(off);
      const uy = ce * sd; // direction cosine along the dipoles
      const ux = ce * cd; // direction cosine along the boresight
      const c = dipoleFactor(kl, uy);
      const sy = dirichlet(count, kdy * (bs705Slew ? ce * (sd - sinS) : uy - sinS));
      let sx2: number;
      if (g.reflector === 'aperiodic')
        sx2 = cd > 0 ? 1 + row.qr * row.qr - 2 * row.qr * Math.cos(kDr2 * ux) : (1 - row.qr) ** 2;
      else if (g.reflector === 'tuned') sx2 = 1 + q * q + 2 * q * Math.cos(A - kx2 * ux);
      else sx2 = 1;
      const pt = se * sd, pp = cd;
      return sx2 * sy * sy * c * c * (pt * pt * row.t2 + pp * pp * row.p2);
    },
  };
}

function tropicalModel(g: Extract<AntennaGeometry, { kind: 'tropical' }>, fMHz: number, fdMHz: number): FieldModel {
  const fr = fMHz / fdMHz;
  const kl = (fr * Math.PI) / 2;
  const kz = [TWO_PI * fr * g.h];
  return {
    symmetric: true,
    row(el) {
      return stackFactors(kz, el, groundReflection(el, fMHz));
    },
    field2(r, el, off) {
      const row = r as { t2: number; p2: number };
      const ce = Math.cos(el), se = Math.sin(el);
      const cd = Math.cos(off), sd = Math.sin(off);
      const uy = ce * sd, ux = ce * cd;
      const c = dipoleFactor(kl, uy);
      const sy = dirichlet(g.m, Math.PI * fr * uy);
      const sx = dirichlet(g.n, Math.PI * fr * ux);
      const pt = se * sd, pp = cd;
      return sx * sx * sy * sy * c * c * (pt * pt * row.t2 + pp * pp * row.p2);
    },
  };
}

/**
 * Horizontal dipoles with individual positions, lengths and currents (quadrant, crossed-dipole
 * and log-periodic antennas): Eθ = Σ I C (û·θ̂) e^{jk ρ·r̂} (e^{jkz s} − Rv e^{−jkz s}) and
 * likewise Eφ with + Rh (BS.705-2 § 4.7.5, § 5.3.1).
 */
interface DipoleElement {
  /** Unit vector of the dipole axis in the horizontal plane (x = boresight, y = clockwise). */
  ux: number;
  uy: number;
  /** Centre position, radians of phase at the operating frequency (k·x, k·y, k·z). */
  kx: number;
  ky: number;
  kz: number;
  /** Electrical half-length k·l. */
  kl: number;
  /** Complex (loop) current. */
  ire: number;
  iim: number;
}

function dipoleArrayModel(elements: readonly DipoleElement[], fMHz: number, symmetric: boolean): FieldModel {
  return {
    symmetric,
    row(el) {
      return groundReflection(el, fMHz);
    },
    field2(r, el, off) {
      const gr = r as { rh: Cx; rv: Cx };
      const ce = Math.cos(el), se = Math.sin(el);
      const cd = Math.cos(off), sd = Math.sin(off);
      const rx = ce * cd, ry = ce * sd;
      let tr = 0, ti = 0, pr = 0, pi = 0;
      for (const e of elements) {
        const cosPsi = e.ux * rx + e.uy * ry;
        const c = dipoleFactor(e.kl, cosPsi);
        if (c === 0) continue;
        // polarisation: θ component (pointing down, as BS.705-2) and φ component
        const pt = se * (e.ux * cd + e.uy * sd);
        const pp = -e.ux * sd + e.uy * cd;
        const ph = e.kx * rx + e.ky * ry;
        const a = e.kz * se;
        const cp = Math.cos(ph), sp = Math.sin(ph), ca = Math.cos(a), sa = Math.sin(a);
        // ground factors
        const gtr = ca - (gr.rv.re * ca + gr.rv.im * sa);
        const gti = sa - (gr.rv.im * ca - gr.rv.re * sa);
        const gpr = ca + (gr.rh.re * ca + gr.rh.im * sa);
        const gpi = sa + (gr.rh.im * ca - gr.rh.re * sa);
        // I · e^{jph} · C
        const wr = c * (e.ire * cp - e.iim * sp);
        const wi = c * (e.ire * sp + e.iim * cp);
        tr += pt * (wr * gtr - wi * gti);
        ti += pt * (wr * gti + wi * gtr);
        pr += pp * (wr * gpr - wi * gpi);
        pi += pp * (wr * gpi + wi * gpr);
      }
      return tr * tr + ti * ti + pr * pr + pi * pi;
    },
  };
}

function quadrantElements(g: Extract<AntennaGeometry, { kind: 'quadrant' }>, fMHz: number, fdMHz: number): DipoleElement[] {
  const fr = fMHz / fdMHz;
  const kl = (fr * Math.PI) / 2; // each leg a half-wave at the design frequency
  const out: DipoleElement[] = [];
  for (let i = 0; i < g.n; i++) {
    const kz = TWO_PI * fr * (g.h + i / 2);
    // Two end-fed half-wave legs from a common corner along x and y, fed in anti-phase by the
    // open-wire line: equivalent to a dipole bent through 90° (currents −x̂ and +ŷ).
    out.push({ ux: 1, uy: 0, kx: kl, ky: 0, kz, kl, ire: -1, iim: 0 });
    out.push({ ux: 0, uy: 1, kx: 0, ky: kl, kz, kl, ire: 1, iim: 0 });
  }
  return out;
}

function crossedDipoleElements(g: Extract<AntennaGeometry, { kind: 'crossed-dipole' }>, fMHz: number, fdMHz: number): DipoleElement[] {
  const fr = fMHz / fdMHz;
  const kl = (fr * Math.PI) / 2;
  const kz = TWO_PI * fr * g.h;
  // Two centre-fed half-wave dipoles crossing at their mid-points, fed in phase (BS.705-2 § 4.7.5.2).
  return [
    { ux: 1, uy: 0, kx: 0, ky: 0, kz, kl, ire: 1, iim: 0 },
    { ux: 0, uy: 1, kx: 0, ky: 0, kz, kl, ire: 1, iim: 0 },
  ];
}

/**
 * Shortening factor Sh of a log-periodic array as a function of the feeder impedance, for an
 * element length-to-diameter ratio l/a = 500, the default of BS.705-2 § 5.3.2.1 (dashed curve of
 * Fig. 36, digitised; constant beyond the plotted range).
 */
const SH_500: readonly [number, number][] = [
  [0, 1.1], [50, 1.054], [100, 1.02], [150, 0.993], [200, 0.975], [250, 0.961], [300, 0.949],
  [350, 0.938], [400, 0.927], [450, 0.917], [500, 0.908], [540, 0.901],
];
function interp(table: readonly [number, number][], x: number): number {
  if (x <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    const [x1, y1] = table[i];
    if (x <= x1) {
      const [x0, y0] = table[i - 1];
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return table[table.length - 1][1];
}
export function lpShorteningFactor(feederOhm: number): number {
  return interp(SH_500, feederOhm);
}

/**
 * General base-current distribution of a log-periodic array (BS.705-2 Fig. 35, digitised): normalised
 * amplitude against element half-length, between the figure's own reference lengths l_low = 0.1364,
 * l_0 = 0.2016, l_c = 0.2325 and l_high = 0.2517 wavelengths; the phase is linear in the half-length.
 */
const FIG35_REF = [0.1364, 0.2016, 0.2325, 0.2517] as const;
const FIG35_AMPLITUDE: readonly [number, number][] = [
  [0.1364, 0.33], [0.14, 0.48], [0.15, 0.7], [0.16, 0.83], [0.17, 0.91], [0.18, 0.97], [0.19, 0.995],
  [0.196, 1.0], [0.2016, 0.996], [0.21, 0.965], [0.22, 0.893], [0.2325, 0.707], [0.24, 0.576],
  [0.2517, 0.31],
];
/** Phase (degrees) at l_low and its slope (degrees per wavelength of half-length) in Fig. 35. */
const FIG35_PHASE = { atLow: -151, slopePerLambda: 2528 } as const;

/** Map a half-length (λ) of a given antenna onto the abscissa of Fig. 35 by its four reference lengths. */
function toFig35(l: number, ref: readonly number[]): number {
  for (let i = 1; i < 4; i++) {
    if (l <= ref[i] || i === 3) {
      const t = (l - ref[i - 1]) / (ref[i] - ref[i - 1]);
      return FIG35_REF[i - 1] + t * (FIG35_REF[i] - FIG35_REF[i - 1]);
    }
  }
  return l;
}

export function logPeriodicElements(g: Extract<AntennaGeometry, { kind: 'log-periodic' }>, fMHz: number): DipoleElement[] {
  const lambda = 300 / fMHz;
  const k = TWO_PI / lambda;
  const N = g.elements;
  const tau = (g.l1M / g.lNM) ** (1 / (N - 1));
  const tanAlpha = (g.lNM - g.l1M) / g.boomM; // half-apex angle
  const sigma = (0.25 * (1 - tau)) / tanAlpha; // spacing factor, eq. (3)
  // Active region, eqs. (14)–(16), half-lengths in wavelengths.
  const lc = 0.25 * lpShorteningFactor(g.feederOhm);
  const bar = 1.1 + 30.7 * sigma * (1 - tau);
  const lLow = lc / bar;
  const lHigh = 1.1 * lc;
  const l0 = lLow + 0.7166 * (lc - lLow);
  const ref = [lLow, l0, lc, lHigh];
  const rise = g.hNM - g.h1M;
  const run = Math.sqrt(g.boomM * g.boomM - rise * rise);
  const raw: { kx: number; kz: number; kl: number; amp: number; ph: number }[] = [];
  for (let i = 0; i < N; i++) {
    const li = g.l1M / tau ** i;
    const lw = li / lambda;
    if (lw < lLow || lw > lHigh) continue;
    const p = (li - g.l1M) / (g.lNM - g.l1M); // fraction along the boom from the shortest element
    const x = toFig35(lw, ref);
    const amp = interp(FIG35_AMPLITUDE, x);
    // Fig. 35 gives the phase advancing with element length; with the e^{jωt} convention of BS.705-2
    // the longer elements, farther from the feed, then lead, and the array radiates towards its
    // apex (the short end, the boresight), as log-periodic arrays do.
    const ph = (FIG35_PHASE.atLow + FIG35_PHASE.slopePerLambda * (x - FIG35_REF[0])) * D2R;
    raw.push({ kx: -k * p * run, kz: k * (g.h1M + p * rise), kl: k * li, amp, ph });
  }
  if (!raw.length) return [];
  const maxAmp = Math.max(...raw.map((r) => r.amp));
  return raw.map((r) => {
    const im = r.amp / maxAmp / Math.sin(r.kl); // loop current from base current, I_m = I_b / sin(kl)
    return { ux: 0, uy: 1, kx: r.kx, ky: 0, kz: r.kz, kl: r.kl, ire: im * Math.cos(r.ph), iim: im * Math.sin(r.ph) };
  });
}

/**
 * Horizontal rhombic (BS.705-2 § 6.3) from its physical model: four straight wires of length l at
 * height h carrying a travelling wave of constant amplitude from the feed to the terminating
 * resistance. Each side of the rhombus is one conductor of a spread two-wire line, so the two sides
 * carry opposite currents in the direction of travel. With the long diagonal (the direction of the
 * main lobe) along the boresight, each wire makes the angle β = 90° − γ with it, γ being half the
 * obtuse interior angle. A wire from P with direction û and current I e^{−jks} radiates
 * I e^{jk r̂·P} (1 − e^{−jkl(1−cosψ)}) / (jk(1 − cosψ)) with cosψ = r̂·û, polarised along the
 * component of û normal to r̂; the ground acts on the θ and φ components as for the dipole arrays.
 */
function rhombicModel(g: Extract<AntennaGeometry, { kind: 'rhombic' }>, fMHz: number): FieldModel {
  const k = (TWO_PI * fMHz) / 300;
  const kl = k * g.legM;
  const kh = k * g.heightM;
  const beta = (90 - g.halfObtuseDeg) * D2R;
  const cb = Math.cos(beta), sb = Math.sin(beta);
  // wires: start (in units of l), direction, phase at start (multiples of kl), sign
  const wires = [
    { px: 0, py: 0, ux: cb, uy: sb, ph: 0, sign: 1 }, // feed → side vertex 1
    { px: cb, py: sb, ux: cb, uy: -sb, ph: 1, sign: 1 }, // side vertex 1 → termination
    { px: 0, py: 0, ux: cb, uy: -sb, ph: 0, sign: -1 }, // feed → side vertex 2
    { px: cb, py: -sb, ux: cb, uy: sb, ph: 1, sign: -1 }, // side vertex 2 → termination
  ];
  return {
    symmetric: true,
    row(el) {
      const gr = groundReflection(el, fMHz);
      const a = 2 * kh * Math.sin(el);
      const ca = Math.cos(a), sa = Math.sin(a);
      // |1 − Rv e^{−ja}|² and |1 + Rh e^{−ja}|²
      const tr = 1 - (gr.rv.re * ca + gr.rv.im * sa), ti = -(gr.rv.im * ca - gr.rv.re * sa);
      const pr = 1 + (gr.rh.re * ca + gr.rh.im * sa), pi = gr.rh.im * ca - gr.rh.re * sa;
      return { t2: tr * tr + ti * ti, p2: pr * pr + pi * pi };
    },
    field2(r, el, off) {
      const row = r as { t2: number; p2: number };
      const ce = Math.cos(el), se = Math.sin(el);
      const cd = Math.cos(off), sd = Math.sin(off);
      const rx = ce * cd, ry = ce * sd;
      let tr = 0, ti = 0, pr = 0, pi = 0;
      for (const w of wires) {
        const cosPsi = w.ux * rx + w.uy * ry;
        const d = 1 - cosPsi;
        // (1 − e^{−j kl d}) / (j k d), in units of l: → kl/k = l as d → 0
        let fr: number, fi: number;
        if (d < 1e-9) {
          fr = 1;
          fi = 0;
        } else {
          const x = kl * d;
          // (1 − cos x + j sin x) / (j x) = sin x / x − j (1 − cos x) / x
          fr = Math.sin(x) / x;
          fi = -(1 - Math.cos(x)) / x;
        }
        const ph = kl * (w.px * rx + w.py * ry) - w.ph * kl;
        const cp = Math.cos(ph), sp = Math.sin(ph);
        const vr = w.sign * (fr * cp - fi * sp);
        const vi = w.sign * (fr * sp + fi * cp);
        const pt = se * (w.ux * cd + w.uy * sd);
        const pp = -w.ux * sd + w.uy * cd;
        tr += pt * vr;
        ti += pt * vi;
        pr += pp * vr;
        pi += pp * vi;
      }
      return (tr * tr + ti * ti) * row.t2 + (pr * pr + pi * pi) * row.p2;
    },
  };
}

/** A straight wire of a travelling-wave antenna, in metres: start, unit direction, length, path length from the feed to its start, and the sign of its conductor. */
interface TravellingWire {
  px: number;
  py: number;
  ux: number;
  uy: number;
  len: number;
  s0: number;
  sign: 1 | -1;
}

/**
 * Horizontal wires at one height carrying travelling waves of constant amplitude from the feed,
 * radiating as in the rhombic model above (BS.705-2 § 6.3): a wire from P with direction û,
 * length L and current I e^{−jk(s0 + s)} radiates I e^{jk(r̂·P − s0)} (1 − e^{−jkL(1−cosψ)}) /
 * (jk(1 − cosψ)), cosψ = r̂·û, polarised along the component of û normal to r̂.
 */
function travellingWaveModel(wires: readonly TravellingWire[], heightM: number, fMHz: number, symmetric: boolean): FieldModel {
  const k = (TWO_PI * fMHz) / 300;
  const kh = k * heightM;
  return {
    symmetric,
    row(el) {
      const gr = groundReflection(el, fMHz);
      const a = 2 * kh * Math.sin(el);
      const ca = Math.cos(a), sa = Math.sin(a);
      const tr = 1 - (gr.rv.re * ca + gr.rv.im * sa), ti = -(gr.rv.im * ca - gr.rv.re * sa);
      const pr = 1 + (gr.rh.re * ca + gr.rh.im * sa), pi = gr.rh.im * ca - gr.rh.re * sa;
      return { t2: tr * tr + ti * ti, p2: pr * pr + pi * pi };
    },
    field2(r, el, off) {
      const row = r as { t2: number; p2: number };
      const ce = Math.cos(el), se = Math.sin(el);
      const cd = Math.cos(off), sd = Math.sin(off);
      const rx = ce * cd, ry = ce * sd;
      let tr = 0, ti = 0, pr = 0, pi = 0;
      for (const w of wires) {
        const d = 1 - (w.ux * rx + w.uy * ry);
        let fr: number, fi: number;
        if (d < 1e-9) {
          fr = w.len;
          fi = 0;
        } else {
          const x = k * w.len * d;
          fr = (w.len * Math.sin(x)) / x;
          fi = (-w.len * (1 - Math.cos(x))) / x;
        }
        const ph = k * (w.px * rx + w.py * ry - w.s0);
        const cp = Math.cos(ph), sp = Math.sin(ph);
        const vr = w.sign * (fr * cp - fi * sp);
        const vi = w.sign * (fr * sp + fi * cp);
        const pt = se * (w.ux * cd + w.uy * sd);
        const pp = -w.ux * sd + w.uy * cd;
        tr += pt * vr;
        ti += pt * vi;
        pr += pp * vr;
        pi += pp * vi;
      }
      return (tr * tr + ti * ti) * row.t2 + (pr * pr + pi * pi) * row.p2;
    },
  };
}

/**
 * The wires of a double rhomboid (Laport): two rhomboids (parallelograms) share the feed and are
 * fed in parallel. In the first, the conductor that leaves the feed towards +y runs along a long
 * leg at βl to the major axis and then a short leg at −βs; the conductor towards −y runs along a
 * short leg at −βs and then a long leg at +βl, so both reach the same termination after the same
 * length. The second rhomboid is the mirror image (y → −y). As in a rhombic, the two conductors of
 * each rhomboid are the two wires of a spread line: the one leaving the feed towards +y carries
 * the current I, the other −I. Each rhomboid ends at its own terminating resistance, slightly off
 * the axis when the two kinds of leg do not close it exactly.
 */
export function doubleRhomboidWires(g: Extract<AntennaGeometry, { kind: 'double-rhomboid' }>): TravellingWire[] {
  const cl = Math.cos(g.longDeg * D2R), sl = Math.sin(g.longDeg * D2R);
  const cs = Math.cos(g.shortDeg * D2R), ss = Math.sin(g.shortDeg * D2R);
  const out: TravellingWire[] = [];
  for (const m of [1, -1] as const) {
    // conductor leaving towards m·y along a long leg, then a short leg
    out.push({ px: 0, py: 0, ux: cl, uy: m * sl, len: g.longM, s0: 0, sign: m });
    out.push({ px: g.longM * cl, py: m * g.longM * sl, ux: cs, uy: -m * ss, len: g.shortM, s0: g.longM, sign: m });
    // conductor leaving towards −m·y along a short leg, then a long leg
    out.push({ px: 0, py: 0, ux: cs, uy: -m * ss, len: g.shortM, s0: 0, sign: -m as 1 | -1 });
    out.push({ px: g.shortM * cs, py: -m * g.shortM * ss, ux: cl, uy: m * sl, len: g.longM, s0: g.shortM, sign: -m as 1 | -1 });
  }
  return out;
}

function monopoleModel(g: Extract<AntennaGeometry, { kind: 'monopole' }>, fMHz: number): FieldModel {
  const kh = ((TWO_PI * fMHz) / 300) * g.heightM;
  return {
    symmetric: true,
    row(el) {
      const se = Math.sin(el), ce = Math.cos(el);
      if (ce < 1e-9) return { e2: 0 };
      const { rv } = groundReflection(el, fMHz);
      const a2 = Math.cos(kh * se) - Math.cos(kh);
      const b2 = Math.sin(kh * se) - se * Math.sin(kh);
      // (A2 + jB2 + Rv (A2 − jB2)) / cosθ, eq. (19)
      const re = a2 + rv.re * a2 + rv.im * b2;
      const im = b2 + rv.im * a2 - rv.re * b2;
      return { e2: (re * re + im * im) / (ce * ce) };
    },
    field2(r) {
      return (r as { e2: number }).e2;
    },
  };
}

// --- Patterns: normalisation, floor, slew ----------------------------------------------------

/**
 * For validation: 'hemisphere' normalises by the power radiated over the real ground, i.e. the
 * directivity of BS.705-2 § 3.3 used by the tables of BS.80-3.
 */
export const NORMALISATION = { mode: 'perfect-ground' as 'perfect-ground' | 'hemisphere' };

/** Elevation and azimuth steps (degrees) of the directivity integral; see tests for the accuracy. */
export const INTEGRATION = { stepElDeg: 2, stepAzDeg: 4 };

export interface AntennaPatternAtFrequency {
  /** Gain (dBi) towards a clockwise azimuth offset from the azimuth of maximum radiation (deg) and an elevation (deg). */
  gainDbi(offsetDeg: number, elevationDeg: number): number;
  /** Gain without the planning floor (dBi), for validation. */
  rawGainDbi(offsetDeg: number, elevationDeg: number): number;
  maxGainDbi: number;
  /** Elevation of maximum radiation (deg). */
  maxElevationDeg: number;
  /**
   * Azimuth offset of the maximum from the beam azimuth (deg): 0 for curtains and log-periodic
   * arrays; ±20° or so for a rhombic, whose two main lobes flank its long diagonal.
   */
  maxOffsetDeg: number;
  /** Lowest gain used (dBi), BS.705-2 Part 2 § 5.3. */
  floorDbi: number;
  /** Phase-gradient slew used in the array factor to point the beam at the notified slew (deg). */
  nominalSlewDeg: number;
  /** ∫∫ |E|² cosθ dθ dφ over the upper hemisphere with the real ground, in the model's field units (for validation). */
  hemisphereIntegral: number;
}

function build(model: (slewNominalRad: number) => FieldModel, slewDeg: number): AntennaPatternAtFrequency {
  const at = (f: FieldModel, el: number, off: number) => f.field2(f.row(el), el, off);

  // The phase gradient that puts the maximum at the notified slew (fixed-point iteration on the
  // azimuth of the maximum).
  let nominal = slewDeg * D2R;
  let fm = model(nominal);
  const peakElevation = (f: FieldModel, off: number) => {
    let best = 0, bestEl = 1;
    for (let e = 0.5; e < 90; e += 0.5) {
      const v = at(f, e * D2R, off);
      if (v > best) {
        best = v;
        bestEl = e;
      }
    }
    return bestEl * D2R;
  };
  const peakOffset = (f: FieldModel, el: number, around: number) => {
    let lo = around - 25 * D2R, hi = around + 25 * D2R;
    // coarse scan, then golden-section refinement
    let best = -1, bestOff = around;
    for (let o = lo; o <= hi; o += 0.5 * D2R) {
      const v = at(f, el, o);
      if (v > best) {
        best = v;
        bestOff = o;
      }
    }
    lo = bestOff - 0.5 * D2R;
    hi = bestOff + 0.5 * D2R;
    const gr = (Math.sqrt(5) - 1) / 2;
    for (let i = 0; i < 30; i++) {
      const a = hi - gr * (hi - lo), b = lo + gr * (hi - lo);
      if (at(f, el, a) > at(f, el, b)) hi = b;
      else lo = a;
    }
    return (lo + hi) / 2;
  };
  if (slewDeg !== 0) {
    const target = slewDeg * D2R;
    for (let it = 0; it < 6; it++) {
      const el = peakElevation(fm, nominal);
      const achieved = peakOffset(fm, el, target);
      const err = target - achieved;
      if (Math.abs(err) < 0.05 * D2R) break;
      nominal = Math.max(-60 * D2R, Math.min(60 * D2R, nominal + err));
      fm = model(nominal);
    }
  }

  // Gain: the field over the real ground relative to the power the antenna radiates over a
  // perfectly conducting ground, ∫∫ |E|² cosθ dθ dφ over the upper hemisphere (midpoint rule). The
  // power the real ground absorbs is thereby counted as a loss; this is the normalisation of the
  // BS.705-2 reference patterns (Attachment 1), whose gains it reproduces to 0.1 dB.
  const hemisphere = () => {
    let total = 0;
    const INT_STEP_EL = INTEGRATION.stepElDeg, INT_STEP_AZ = INTEGRATION.stepAzDeg;
    const dEl = INT_STEP_EL * D2R, dAz = INT_STEP_AZ * D2R;
    for (let e = INT_STEP_EL / 2; e < 90; e += INT_STEP_EL) {
      const el = e * D2R;
      const row = fm.row(el);
      let sum = 0;
      if (fm.symmetric) {
        for (let a = INT_STEP_AZ / 2; a < 180; a += INT_STEP_AZ) sum += 2 * fm.field2(row, el, a * D2R);
      } else {
        for (let a = -180 + INT_STEP_AZ / 2; a < 180; a += INT_STEP_AZ) sum += fm.field2(row, el, a * D2R);
      }
      total += sum * Math.cos(el) * dEl * dAz;
    }
    return total;
  };
  const integral = hemisphere();
  perfectGround = true;
  let reference: number;
  try {
    reference = hemisphere();
  } finally {
    perfectGround = false;
  }

  // Maximum: a coarse search over the hemisphere (2° in elevation, 5° in azimuth, plus the
  // azimuth of the slewed beam), refined by a compass search down to 0.02°.
  let maxField = 0, maxEl = 1, maxOff = slewDeg;
  const azFrom = fm.symmetric ? 0 : -180;
  for (let e = 1; e < 90; e += 2) {
    const el = e * D2R;
    const row = fm.row(el);
    const consider = (a: number) => {
      const v = fm.field2(row, el, a * D2R);
      if (v > maxField) {
        maxField = v;
        maxEl = e;
        maxOff = a;
      }
    };
    consider(slewDeg);
    for (let a = azFrom; a <= 180; a += 5) consider(a);
  }
  for (let de = 1, da = 2.5; de >= 0.02; ) {
    let moved = false;
    for (const [e, a] of [[maxEl + de, maxOff], [maxEl - de, maxOff], [maxEl, maxOff + da], [maxEl, maxOff - da]]) {
      if (e <= 0 || e > 90) continue;
      const v = at(fm, e * D2R, a * D2R);
      if (v > maxField) {
        maxField = v;
        maxEl = e;
        maxOff = a;
        moved = true;
      }
    }
    if (!moved) {
      de /= 2;
      da /= 2;
    }
  }
  const norm = (4 * Math.PI) / (NORMALISATION.mode === 'hemisphere' ? integral : reference);
  const maxGainDbi = 10 * Math.log10(norm * maxField);
  const floorDbi = maxGainDbi >= FLOOR_BELOW_MAX_DB ? 0 : maxGainDbi - FLOOR_BELOW_MAX_DB;
  const raw = (offsetDeg: number, elevationDeg: number) => {
    const el = Math.max(0, Math.min(90, elevationDeg)) * D2R;
    const v = at(fm, el, (offsetDeg + slewDeg) * D2R);
    return v > 0 ? 10 * Math.log10(norm * v) : -Infinity;
  };
  return {
    gainDbi: (o, e) => Math.max(floorDbi, raw(o, e)),
    rawGainDbi: raw,
    maxGainDbi,
    maxElevationDeg: maxEl,
    maxOffsetDeg: maxOff - slewDeg,
    floorDbi,
    nominalSlewDeg: nominal * R2D,
    hemisphereIntegral: integral,
  };
}

export interface PatternOptions {
  fMHz: number;
  /** Design frequency (MHz); the operating frequency when not given. */
  designMHz?: number;
  /** Slew angle (deg, clockwise positive): azimuth of maximum radiation minus physical orientation. */
  slewDeg?: number;
  /** For validation: screen parameters other than the BS.705-2 reference screen. */
  screen?: ScreenParameters;
  /**
   * Not part of BS.705-2: lowers the front-to-back ratio of an aperiodic screen by this many dB,
   * for an empirical correction made elsewhere (tx-gain.ts). The screen's reflection coefficient
   * q (at each elevation and frequency) is replaced by the q′ for which BS.705-2 eq. (1) gives a
   * ratio that much lower: (1 + q′)/(1 − q′) = 10^(−Δ/20)·(1 + q)/(1 − q). The field behind the
   * screen, (1 − q′)·F_D, rises by about Δ; in front the factor
   * [1 + q′² − 2q′ cos(2kDr cos θ cos φ)]^½ changes with q′, so the pattern stays continuous at the
   * plane of the screen, and the normalisation is recomputed. 0 or undefined: BS.705-2 unchanged.
   */
  screenFtbrReductionDb?: number;
}

/** The pattern of an antenna geometry at one operating frequency (uncached). */
export function computePattern(g: AntennaGeometry, o: PatternOptions): AntennaPatternAtFrequency | null {
  const f = o.fMHz;
  const fd = o.designMHz && o.designMHz > 0 ? o.designMHz : f;
  const slew = g.kind === 'curtain' && g.reflector !== 'none' ? (o.slewDeg ?? 0) : 0;
  switch (g.kind) {
    case 'curtain':
      return build((s) => curtainModel(g, f, fd, s, o.screen, o.screenFtbrReductionDb ?? 0), slew);
    case 'tropical':
      return build(() => tropicalModel(g, f, fd), 0);
    case 'quadrant':
      return build(() => dipoleArrayModel(quadrantElements(g, f, fd), f, false), 0);
    case 'crossed-dipole':
      return build(() => dipoleArrayModel(crossedDipoleElements(g, f, fd), f, false), 0);
    case 'log-periodic': {
      const els = logPeriodicElements(g, f);
      // Outside its frequency range no element is resonant: not modelled.
      return els.length ? build(() => dipoleArrayModel(els, f, true), 0) : null;
    }
    case 'rhombic':
      return build(() => rhombicModel(g, f), 0);
    case 'double-rhomboid':
      return build(() => travellingWaveModel(doubleRhomboidWires(g), g.heightM, f, true), 0);
    case 'monopole':
      return build(() => monopoleModel(g, f), 0);
  }
}

const cache = new Map<string, AntennaPatternAtFrequency | null>();
const CACHE_MAX = 4000;

/**
 * The pattern of the antenna with a given ITU designation at an operating frequency, or null when
 * the type is not modelled. Results are cached: a pattern costs about a millisecond to build.
 */
export function antennaPattern(designation: string, o: PatternOptions): AntennaPatternAtFrequency | null {
  const key = [designation, o.fMHz, o.designMHz ?? '', o.slewDeg ?? 0, o.screenFtbrReductionDb ?? 0].join('|');
  if (cache.has(key)) return cache.get(key)!;
  const g = parseAntennaDesignation(designation);
  const p = g ? computePattern(g, o) : null;
  if (cache.size >= CACHE_MAX) cache.clear();
  cache.set(key, p);
  return p;
}

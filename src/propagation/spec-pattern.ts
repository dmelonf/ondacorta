/**
 * Radiation patterns of antennas known by their published figures rather than their dimensions:
 * the peak gain, the take-off angle, the azimuth half-power beamwidth and the front-to-back ratio
 * that a manufacturer's data sheet or the operator gives (src/propagation/antenna-models.ts). No
 * dimension of the antenna is assumed; the pattern is the simplest physical radiator that has
 * those figures.
 *
 * The model (a horizontally polarised aperture over the ground):
 *
 *   |E|² = T(γx)² · K² · [ (sinθ sinφ)² · |1 − Rv e^{−ja}|² + cos²φ · |1 + Rh e^{−ja}|² ],
 *   a = 2 k h sinθ,
 *
 * with θ the elevation and φ the azimuth offset from the boresight (x axis), and:
 *
 *  - the ground: the direct and the reflected ray of a horizontal source at an equivalent height h
 *    above average ground (εr 4, σ 0.01 S/m, ITU-R BS.705-2 § 3.1), with the Fresnel coefficients
 *    Rv and Rh of the existing BS.705-2 code (antenna-pattern.ts). The two bracketed terms are the
 *    field components of a source polarised along y (horizontal, across the boresight): the one in
 *    the vertical plane of incidence (Eθ ∝ −sinθ sinφ) reflects with Rv, the horizontal one
 *    (Eφ ∝ cos φ) with Rh. h is chosen so that the maximum lies at the stated take-off angle;
 *  - K, the element: a half-wave dipole along y for log-periodic arrays (whose radiators are
 *    half-wave dipoles in the active region), K = cos(π/2·cosγy)/sin²γy with cosγy = cosθ sinφ;
 *    none (K = 1) for a travelling-wave antenna such as a rhombic;
 *  - T, the unidirectional (end-fire) factor: T² = (1 − b)·((1 + cosγ)/2)^q + b, the standard
 *    cos^q(γ/2) model of a unidirectional radiator. q is chosen so that the azimuth pattern at the
 *    take-off angle has the stated half-power width; b sets the back radiation so that the
 *    front-to-back ratio at the take-off angle is the stated one. For a log-periodic array γ is
 *    the angle from the boresight axis (cosγ = cosθ cosφ: 'axial'), as for an end-fire array of
 *    dipoles. For a rhombic it is the azimuth offset alone (cosγ = cosφ: 'azimuthal'): its legs
 *    are laid out so that their lobes add at the design elevation, so its free-space beam is not
 *    centred on the horizontal axis, and a narrow axial factor could not put the maximum at the
 *    stated take-off angle (with q ≈ 160 for a 15° beam the product of ground and axial factor
 *    peaks below 9.1° whatever the height).
 *
 * Why this is enough for the elevation pattern: for horizontally polarised broadcast antennas the
 * elevation pattern is dominated by the interference of the direct and the ground-reflected ray.
 * TCI's own tables bear this out: with the take-off angle alone, the ground factor sin(kh sinθ)
 * reproduces the lower and upper half-power angles TCI gives for its 516, 527, 527B and 524
 * log-periodic antennas within 0–2° in 14 of 16 rows (docs/MODEL.md, "Operator antennas"). The
 * model therefore takes the elevation pattern from the take-off angle and predicts the half-power
 * angles, which are compared with the data sheet rather than fitted.
 *
 * Beyond the first lobe, though, the ground factor of a single equivalent height has further
 * lobes of nearly the same strength (for a 14° take-off angle, one at 47° only 2 dB down). A real
 * array's own vertical aperture and element pattern suppress them: TCI states side lobes below
 * −13 dB for its 516, and its plotted elevation patterns are single-lobed. The single-lobe form
 * below therefore keeps the ground's first lobe below the take-off angle, where the ground alone
 * sets the pattern, and above it falls off as a Gaussian in elevation with a stated (or the
 * ground's own) upper half-power elevation, with no further lobe:
 *
 *   |E|² = E(θ) · A(θ, φ),
 *   E(θ) = ground factor relative to its maximum            (θ ≤ θ0),
 *   E(θ) = exp(−ln 2 · ((θ − θ0) / (θu − θ0))²)            (θ > θ0),
 *   A(θ, φ) = T(θ, φ) K²(θ, φ) / T(θ, 0)                     (K² the dipole's free-space power pattern),
 *
 * with q and b fitted to the beamwidth and front-to-back ratio as before. The full ground form
 * stays available as a sensitivity case (ANTENNA_MODEL_CHOICES.elevation).
 *
 * Gain: the stated peak gain is kept as it is (it includes the antenna's losses); the pattern only
 * shapes it. The directivity the shape implies is reported (consistency) so that a stated gain
 * that the shape cannot reach, or one implying an implausible efficiency, shows up; by default a
 * stated gain above it is lowered to it (antenna-models.ts).
 *
 * The planning floor of BS.705-2 Part 2 § 5.3 (25 dB below the maximum) is applied, as for every
 * documented antenna.
 */
import { FLOOR_BELOW_MAX_DB, groundReflection, type AntennaPatternAtFrequency } from './antenna-pattern';

const D2R = Math.PI / 180;
const TWO_PI = 2 * Math.PI;

export type ApertureElement = 'half-wave-dipole' | 'none';
export type EndFireAxis = 'axial' | 'azimuthal';
/**
 * The back term of the end-fire factor: 'floor' adds b in every direction (the cos^q(γ/2) + b
 * model, so that the sides radiate as much as the back); 'lobe' adds b·((1 − cosγ)/2)^q, a back
 * lobe that mirrors the front one, leaving the sides to the main lobe's own tails.
 */
export type BackForm = 'floor' | 'lobe';

/** The end-fire factor T for cosγ = cx. */
function endFireFactor(p: Pick<ApertureParameters, 'q' | 'b' | 'back'>, cx: number): number {
  const front = (1 - p.b) * ((1 + cx) / 2) ** p.q;
  return p.back === 'lobe' ? front + p.b * ((1 - cx) / 2) ** p.q : front + p.b;
}

/** The parameters of the radiator, after fitting. */
export interface ApertureParameters {
  fMHz: number;
  /** Equivalent height of the radiator above ground (m). */
  heightM: number;
  /** Exponent of the end-fire factor. */
  q: number;
  /** Back-radiation fraction of the end-fire factor. */
  b: number;
  /** How the back radiation is spread (endFireFactor); undefined: 'floor'. */
  back?: BackForm;
  element: ApertureElement;
  endFire: EndFireAxis;
}

/** The figures a pattern must have. */
export interface ApertureTargets {
  fMHz: number;
  /** Take-off angle: elevation of maximum radiation (deg). */
  takeoffDeg: number;
  /** Azimuth half-power (−3 dB) full width at the take-off angle (deg). */
  azimuthBeamwidthDeg: number;
  /** Front-to-back ratio at the take-off angle (dB); undefined: no back term (b = 0). */
  frontToBackDb?: number;
  /** How the back radiation is spread; undefined: 'floor'. */
  back?: BackForm;
  element: ApertureElement;
  endFire: EndFireAxis;
}

/** |E|² of the radiator towards elevation el and azimuth offset off (radians), in arbitrary units. */
export function apertureField2(p: ApertureParameters, el: number, off: number): number {
  const se = Math.sin(el), ce = Math.cos(el);
  const sp = Math.sin(off), cp = Math.cos(off);
  // Ground: direct + reflected ray of a source at height h.
  const k = (TWO_PI * p.fMHz) / 300;
  const a = 2 * k * p.heightM * se;
  const ca = Math.cos(a), sa = Math.sin(a);
  const gr = groundReflection(el, p.fMHz);
  const tr = 1 - (gr.rv.re * ca + gr.rv.im * sa), ti = -(gr.rv.im * ca - gr.rv.re * sa);
  const pr = 1 + (gr.rh.re * ca + gr.rh.im * sa), pi = gr.rh.im * ca - gr.rh.re * sa;
  const t2 = tr * tr + ti * ti, p2 = pr * pr + pi * pi;
  // Element.
  let k2 = 1;
  if (p.element === 'half-wave-dipole') {
    const cy = ce * sp;
    const s2 = 1 - cy * cy;
    const kk = s2 < 1e-12 ? Math.PI / 4 : Math.cos((Math.PI / 2) * cy) / s2;
    k2 = kk * kk;
  }
  // End-fire factor.
  const cx = p.endFire === 'axial' ? ce * cp : cp;
  const t = endFireFactor(p, cx);
  return t * k2 * ((se * sp) ** 2 * t2 + cp * cp * p2);
}

/** Elevation (rad) of the maximum along the boresight. */
function boresightPeak(p: ApertureParameters): number {
  let best = -1, bestEl = 0;
  for (let e = 0.25; e < 90; e += 0.25) {
    const v = apertureField2(p, e * D2R, 0);
    if (v > best) {
      best = v;
      bestEl = e;
    }
  }
  let lo = Math.max(0.01, bestEl - 0.25) * D2R, hi = Math.min(89.99, bestEl + 0.25) * D2R;
  const g = (Math.sqrt(5) - 1) / 2;
  for (let i = 0; i < 40; i++) {
    const x1 = hi - g * (hi - lo), x2 = lo + g * (hi - lo);
    if (apertureField2(p, x1, 0) > apertureField2(p, x2, 0)) hi = x2;
    else lo = x1;
  }
  return (lo + hi) / 2;
}

/** Bisection for a monotone function's root on [lo, hi]. */
function bisect(f: (x: number) => number, lo: number, hi: number, iterations = 60): number {
  let flo = f(lo);
  for (let i = 0; i < iterations; i++) {
    const mid = (lo + hi) / 2;
    const fm = f(mid);
    if (Math.sign(fm) === Math.sign(flo)) {
      lo = mid;
      flo = fm;
    } else hi = mid;
  }
  return (lo + hi) / 2;
}

export interface ApertureFit {
  params: ApertureParameters;
  /** Whether the stated beamwidth could be reached (false: the element alone is narrower; q = 0). */
  beamwidthReached: boolean;
}

/**
 * The radiator with the stated take-off angle, azimuth beamwidth and front-to-back ratio. The
 * equivalent height sets the take-off angle, the end-fire exponent the beamwidth and the back
 * fraction the front-to-back ratio; the three are adjusted in turn until they agree (they
 * interact only weakly). azimuthForm 'separable' fits q to the azimuth factor of the single-lobe
 * form (singleLobeField2) instead of the full aperture field.
 */
export function fitAperture(t: ApertureTargets, azimuthForm: 'aperture' | 'separable' = 'aperture'): ApertureFit {
  const lambda = 300 / t.fMHz;
  const theta0 = t.takeoffDeg * D2R;
  const p: ApertureParameters = {
    fMHz: t.fMHz,
    heightM: lambda / (4 * Math.sin(theta0)),
    q: 2,
    b: 0,
    ...(t.back ? { back: t.back } : {}),
    element: t.element,
    endFire: t.endFire,
  };
  // The back fraction b that gives the stated ratio R at the take-off angle. With F and B the
  // front term's values in front and behind: for the floor, R = ((1 − b)F + b) / ((1 − b)B + b),
  // so b = (F − R·B) / (F − 1 + R(1 − B)); for the mirrored lobe, R = ((1 − b)F + bB) / ((1 − b)B + bF),
  // so b = (F − R·B) / ((R + 1)(F − B)). 0 when the front term alone already radiates that much behind.
  const backFraction = (q: number) => {
    if (t.frontToBackDb === undefined) return 0;
    const c = t.endFire === 'axial' ? Math.cos(theta0) : 1;
    const f = ((1 + c) / 2) ** q, bk = ((1 - c) / 2) ** q;
    const r = 10 ** (t.frontToBackDb / 10);
    const b = t.back === 'lobe' ? (f - r * bk) / ((r + 1) * (f - bk)) : (f - r * bk) / (f - 1 + r * (1 - bk));
    return Math.max(0, b);
  };
  let reached = true;
  const halfWidth = (t.azimuthBeamwidthDeg / 2) * D2R;
  for (let it = 0; it < 8; it++) {
    // Height: the boresight maximum at the take-off angle. The peak elevation falls as h grows.
    // Search the first lobe only: h between λ/(4 sin 89.9°)·0.5 and the height whose first lobe
    // is at 0.5°.
    const hLo = lambda / (4 * Math.sin(89.9 * D2R)) * 0.5;
    const hHi = lambda / (4 * Math.sin(0.5 * D2R));
    p.heightM = bisect((h) => {
      p.heightM = h;
      return boresightPeak(p) - theta0;
    }, hLo, hHi);
    // Beamwidth: the azimuth pattern at the take-off angle 3 dB down at ±half the width.
    const g = (q: number) => {
      const save = { q: p.q, b: p.b };
      p.q = q;
      p.b = backFraction(q);
      const ratio = azimuthForm === 'separable'
        ? separableAzimuth2(p, theta0, halfWidth)
        : apertureField2(p, theta0, halfWidth) / apertureField2(p, theta0, 0);
      const v = 10 * Math.log10(ratio) + 3.0103;
      p.q = save.q;
      p.b = save.b;
      return v;
    };
    if (g(0) <= 0) {
      p.q = 0;
      reached = false;
    } else {
      p.q = bisect(g, 0, 5000);
      reached = true;
    }
    p.b = backFraction(p.q);
  }
  return { params: p, beamwidthReached: reached };
}

/** The half-wave dipole's free-space power pattern (1 across the boresight); 1 for no element. */
function elementPower(p: ApertureParameters, el: number, off: number): number {
  if (p.element !== 'half-wave-dipole') return 1;
  const cy = Math.cos(el) * Math.sin(off);
  const s2 = 1 - cy * cy;
  return s2 < 1e-12 ? 0 : Math.cos((Math.PI / 2) * cy) ** 2 / s2;
}

/**
 * The azimuth factor A(θ, φ) of the single-lobe form: end-fire factor and element at elevation el
 * and azimuth offset off (radians), relative to the boresight at the same elevation.
 */
export function separableAzimuth2(p: ApertureParameters, el: number, off: number): number {
  const ce = Math.cos(el);
  const cx = p.endFire === 'axial' ? ce * Math.cos(off) : Math.cos(off);
  const c0 = p.endFire === 'axial' ? ce : 1;
  const t = endFireFactor(p, cx);
  const t0 = endFireFactor(p, c0);
  return (t * elementPower(p, el, off)) / t0;
}

/** Half-power elevation (deg) of the ground form along the boresight, below (−1) or above (+1) the take-off angle. */
export function groundHalfPowerDeg(p: ApertureParameters, takeoffDeg: number, side: -1 | 1): number | undefined {
  const half = apertureField2(p, takeoffDeg * D2R, 0) / 2;
  const step = 0.05 * side;
  let prev = takeoffDeg;
  for (let e = takeoffDeg + step; e > 0 && e < 90; e += step) {
    if (apertureField2(p, e * D2R, 0) < half) return bisect((x) => apertureField2(p, x * D2R, 0) - half, prev, e);
    prev = e;
  }
  return undefined;
}

/** A single-lobe radiator: the fitted aperture (its height, q and b) and the elevation figures. */
export interface SingleLobe {
  params: ApertureParameters;
  takeoffDeg: number;
  /** Upper half-power elevation of the Gaussian flank (deg). */
  upperHalfPowerDeg: number;
  /** The ground form's boresight field² at the take-off angle (normalisation of the lower flank). */
  peak: number;
}

export function singleLobe(params: ApertureParameters, takeoffDeg: number, upperHalfPowerDeg: number): SingleLobe {
  return { params, takeoffDeg, upperHalfPowerDeg, peak: apertureField2(params, takeoffDeg * D2R, 0) };
}

/** E(θ) of the single-lobe form, 1 at the take-off angle (el in radians). */
export function singleLobeElevation2(s: SingleLobe, el: number): number {
  const e = el / D2R;
  if (e <= s.takeoffDeg) return apertureField2(s.params, el, 0) / s.peak;
  const x = (e - s.takeoffDeg) / (s.upperHalfPowerDeg - s.takeoffDeg);
  return Math.exp(-Math.LN2 * x * x);
}

/** |E|² of the single-lobe form, 1 at the take-off angle on the boresight (radians). */
export function singleLobeField2(s: SingleLobe, el: number, off: number): number {
  return singleLobeElevation2(s, el) * separableAzimuth2(s.params, el, off);
}

/** The figures of a main radiator, for checking against the stated ones. */
export interface MainSummary {
  /** Elevation of maximum and the half-power elevations along the boresight (deg); upper undefined when none below 90°. */
  takeoffDeg: number;
  lowerHalfPowerDeg: number;
  upperHalfPowerDeg: number | undefined;
  /** Azimuth half-power full width at the take-off angle (deg). */
  azimuthBeamwidthDeg: number;
  /** Front-to-back ratio at the take-off angle (dB). */
  frontToBackDb: number;
  /** Directivity relative to the power radiated into the upper half-space over the real ground (dBi). */
  directivityDbi: number;
}

export interface ApertureSummary extends MainSummary {
  /**
   * The gain of the same shape as BS.705-2 normalises it, relative to the power radiated over a
   * perfectly conducting ground (the ground's absorption counted as a loss).
   */
  bs705GainDbi: number;
  /** Directivity of the same radiator over a perfectly conducting ground (dBi). */
  perfectGroundDirectivityDbi: number;
}

/** ∫∫ field² cosθ dθ dφ over the upper hemisphere (midpoint rule, 0.5° × 1°). */
export function hemisphereIntegral(field2: (el: number, off: number) => number, symmetric: boolean): number {
  const dE = 0.5, dA = 1;
  let total = 0;
  for (let e = dE / 2; e < 90; e += dE) {
    const el = e * D2R;
    let sum = 0;
    if (symmetric) for (let a = dA / 2; a < 180; a += dA) sum += 2 * field2(el, a * D2R);
    else for (let a = -180 + dA / 2; a < 180; a += dA) sum += field2(el, a * D2R);
    total += sum * Math.cos(el);
  }
  return total * dE * D2R * dA * D2R;
}

/** The figures of a fitted radiator, for checking against the stated ones. */
export function summarizeAperture(p: ApertureParameters): ApertureSummary {
  const theta0 = boresightPeak(p);
  const peak = apertureField2(p, theta0, 0);
  const half = peak / 2;
  const findEl = (from: number, step: number) => {
    let prev = from;
    for (let e = from + step; e > 0 && e < 90; e += step) {
      if (apertureField2(p, e * D2R, 0) < half) {
        return bisect((x) => apertureField2(p, x * D2R, 0) - half, prev, e);
      }
      prev = e;
    }
    return undefined;
  };
  const t0 = theta0 / D2R;
  const lower = findEl(t0, -0.05) ?? 0;
  const upper = findEl(t0, 0.05);
  let az = 0;
  for (let a = 0.05; a < 180; a += 0.05) {
    if (apertureField2(p, theta0, a * D2R) < half) {
      az = 2 * bisect((x) => apertureField2(p, theta0, x * D2R) - half, a - 0.05, a);
      break;
    }
  }
  const back = apertureField2(p, theta0, Math.PI);
  const real = hemisphereIntegral((el, off) => apertureField2(p, el, off), true);
  const perfect = hemisphereIntegral((el, off) => perfectGroundField2(p, el, off), true);
  return {
    takeoffDeg: t0,
    lowerHalfPowerDeg: lower,
    upperHalfPowerDeg: upper,
    azimuthBeamwidthDeg: az,
    frontToBackDb: 10 * Math.log10(peak / back),
    directivityDbi: 10 * Math.log10((4 * Math.PI * peak) / real),
    bs705GainDbi: 10 * Math.log10((4 * Math.PI * peak) / perfect),
    perfectGroundDirectivityDbi: 10 * Math.log10((4 * Math.PI * perfectPeak(p)) / perfect),
  };
}

/** The figures of a single-lobe radiator (its upper half-power elevation is the one it was given). */
export function summarizeSingleLobe(s: SingleLobe): MainSummary {
  const p = s.params, theta0 = s.takeoffDeg * D2R;
  let az = 0;
  for (let a = 0.05; a < 180; a += 0.05) {
    if (separableAzimuth2(p, theta0, a * D2R) < 0.5) {
      az = 2 * bisect((x) => separableAzimuth2(p, theta0, x * D2R) - 0.5, a - 0.05, a);
      break;
    }
  }
  const integral = hemisphereIntegral((el, off) => singleLobeField2(s, el, off), true);
  return {
    takeoffDeg: s.takeoffDeg,
    lowerHalfPowerDeg: groundHalfPowerDeg(p, s.takeoffDeg, -1) ?? 0,
    upperHalfPowerDeg: s.upperHalfPowerDeg,
    azimuthBeamwidthDeg: az,
    frontToBackDb: -10 * Math.log10(separableAzimuth2(p, theta0, Math.PI)),
    directivityDbi: 10 * Math.log10((4 * Math.PI) / integral),
  };
}

/** Maximum of the radiator's field² over a perfectly conducting ground (searched along the boresight). */
function perfectPeak(p: ApertureParameters): number {
  let best = 0;
  for (let e = 0.1; e < 90; e += 0.1) best = Math.max(best, perfectGroundField2(p, e * D2R, 0));
  return best;
}

/** The same radiator over a perfectly conducting ground (Rh = −1, Rv = +1), for the BS.705-2 normalisation. */
function perfectGroundField2(p: ApertureParameters, el: number, off: number): number {
  const se = Math.sin(el), ce = Math.cos(el);
  const sp = Math.sin(off), cp = Math.cos(off);
  const k = (TWO_PI * p.fMHz) / 300;
  const a = 2 * k * p.heightM * se;
  // |1 − e^{−ja}|² = |1 + (−1) e^{−ja}|² = 2 − 2 cos a for both polarisations.
  const g2 = 2 - 2 * Math.cos(a);
  let k2 = 1;
  if (p.element === 'half-wave-dipole') {
    const cy = ce * sp;
    const s2 = 1 - cy * cy;
    const kk = s2 < 1e-12 ? Math.PI / 4 : Math.cos((Math.PI / 2) * cy) / s2;
    k2 = kk * kk;
  }
  const cx = p.endFire === 'axial' ? ce * cp : cp;
  const t = endFireFactor(p, cx);
  return t * k2 * ((se * sp) ** 2 + cp * cp) * g2;
}

/**
 * A pattern with a stated peak gain (dBi) and the shape of a relative field² function, in the form
 * the rest of the model uses. The shape's maximum must lie on the boresight at maxElevationDeg.
 */
export function patternFromShape(
  gainDbi: number,
  maxElevationDeg: number,
  field2: (el: number, off: number) => number,
  hemisphereIntegralValue: number,
): AntennaPatternAtFrequency {
  const peak = field2(maxElevationDeg * D2R, 0);
  const floorDbi = gainDbi >= FLOOR_BELOW_MAX_DB ? 0 : gainDbi - FLOOR_BELOW_MAX_DB;
  const raw = (offsetDeg: number, elevationDeg: number) => {
    const el = Math.max(0, Math.min(90, elevationDeg)) * D2R;
    const v = field2(el, offsetDeg * D2R);
    return v > 0 ? gainDbi + 10 * Math.log10(v / peak) : -Infinity;
  };
  return {
    gainDbi: (o, e) => Math.max(floorDbi, raw(o, e)),
    rawGainDbi: raw,
    maxGainDbi: gainDbi,
    maxElevationDeg,
    maxOffsetDeg: 0,
    floorDbi,
    nominalSlewDeg: 0,
    hemisphereIntegral: hemisphereIntegralValue,
  };
}

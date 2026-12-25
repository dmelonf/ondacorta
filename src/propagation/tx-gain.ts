/**
 * Transmitting-antenna gain from the documented antenna of a transmission, for VOACAP.
 *
 * When the schedule names the antenna (an ITU reference code with its designation, design
 * frequency and slew, as in the HFCC schedule), its radiation pattern at the operating frequency
 * is calculated as Recommendation ITU-R BS.705-2 does (antenna-pattern.ts), and VOACAP evaluates
 * it at the take-off angle of every propagation mode: a low-angle curtain favours long hops, a
 * high-angle antenna short ones, and a mode leaving in a null of the vertical pattern is weak.
 *
 * VOACAP evaluates the gain at each mode's monthly-median take-off angle, as it was designed to
 * (its decile tables were measured with real antennas and already contain the day-to-day change
 * of the ray direction, CCIR Report 252-2, § 8.8). No smoothing over the take-off angle is added:
 * one was tried (a median over the night-to-night spread of the reflection height) and removed,
 * since it rested on extra assumptions and changed almost no listed estimate; the BS.705-2 floor
 * already bounds the nulls.
 *
 * Three effects are added to the bare pattern, each with a documented basis:
 *
 *  1. Back radiation of curtains with an aperiodic screen. BS.705-2 (Annex 1, Part 2, Fig. 54)
 *     compares measured and calculated front-to-back ratios of an HR 4/4/1.0 curtain: 26
 *     measurements between FR 0.67 and 1.28 lie about the calculation with a mean difference of
 *     0.1 dB and an r.m.s. difference of 2.9 dB. Behind the screen (more than 90° from the
 *     physical orientation) the gain therefore has an uncertainty of 2.9 dB. No such comparison
 *     is documented for the main lobe, side lobes, tuned reflectors or other antenna types, so
 *     no uncertainty is added there; the BS.705-2 floor (25 dB below the maximum) bounds the
 *     nulls, whose calculated depth real antennas do not reach.
 *
 *  2. Unknown orientation. HFCC gives no azimuth for non-directional types (quadrant, crossed
 *     dipoles, tropical arrays, monopoles), whose patterns still vary with azimuth by up to a
 *     few dB, nor for some directional antennas (azimuth 0, the format's placeholder). The
 *     pattern is then averaged over azimuth (in power), and the spread of the gain over azimuth
 *     (standard deviation in dB) is its uncertainty: every orientation is equally likely.
 *
 *  3. Narrow aperiodic curtains radiate more to the back than BS.705-2 calculates (empirical,
 *     outside BS.705-2). BS.705-2 (Part 1, "Diffraction") says that diffraction round the edges
 *     of a finite screen lowers the front-to-back ratio, more so the closer the dipoles are to
 *     an edge, and that its model leaves this out. Part 2, Fig. 55, gives measured ratios of five
 *     curtains. Against this model (reference screen), the three with two dipoles per row
 *     (HR 2/4/1.0, 2/3/0.6, 2/2/0.4) measure 3.6, 7.2 and 6.8 dB lower (18 of 18 points lower);
 *     the two with four (HR 4/4/1.0, 4/3/0.55) +0.8 and −1.9 dB. For curtains with one or two
 *     dipoles per row the ratio is therefore lowered by NARROW_SCREEN.ftbrReductionDb, through an
 *     equivalent reflection coefficient of the screen (antenna-pattern.ts, screenFtbrReductionDb),
 *     which keeps the pattern continuous at the plane of the screen and renormalises it. Its
 *     uncertainty is propagated through the pattern instead of the 2.9 dB of effect 1: the gain's
 *     change per decibel of the ratio, times NARROW_SCREEN.ftbrSigmaDb. One dipole per row was not
 *     measured: those curtains get the same correction as an extrapolation (their screen edges are
 *     nearer still). docs/MODEL.md gives the statistics and the limitations.
 */
import {
  antennaPattern,
  parseAntennaDesignation,
  type AntennaGeometry,
  type AntennaPatternAtFrequency,
} from './antenna-pattern';
import { TX_MODEL_PIECES } from './model-pieces';
import { choicesKey, figureModelPattern, operatorAntennaModel } from './antenna-models';

/** R.m.s. difference between measured and calculated front-to-back ratios, BS.705-2 Part 2 Fig. 54 (dB). */
export const SCREEN_BACK_SIGMA_DB = 2.9;

/**
 * Front-to-back correction of aperiodic curtains with few dipoles per row, from BS.705-2 Part 2
 * Fig. 55 (effect 3 above; docs/MODEL.md).
 */
export const NARROW_SCREEN = {
  /** Curtains with at most this many dipoles per row (m): 2 measured, 1 extrapolated. */
  maxDipolesPerRow: 2,
  /** Measured minus calculated ratio, three antennas: −6.2 ± 1.1 dB (random effects), rounded. */
  ftbrReductionDb: 6,
  /**
   * Uncertainty of the ratio of one such antenna at one frequency (dB, 1σ): between antennas 1.4,
   * within an antenna 2.9, of the mean 1.4 (1.1 statistical, 0.9 for the unknown design frequency
   * of the measured antennas), added in quadrature.
   */
  ftbrSigmaDb: 3.5,
} as const;

/** Whether a geometry gets the narrow-screen correction (effect 3). */
export function narrowScreen(g: AntennaGeometry): boolean {
  return g.kind === 'curtain' && g.reflector === 'aperiodic' && g.m <= NARROW_SCREEN.maxDipolesPerRow;
}

export interface PatternSpec {
  /** ITU designation, e.g. "AHR(S)4/4/0.5". */
  designation: string;
  /** Design frequency (MHz); the operating frequency when not given. */
  designMHz?: number;
  /** Slew (deg, clockwise): azimuth of maximum radiation minus physical orientation. */
  slewDeg?: number;
  /**
   * Azimuth of maximum radiation (deg from north). Undefined when the orientation is unknown or
   * not given for the type: the pattern is then averaged over azimuth.
   */
  azimuthDeg?: number;
  /**
   * An antenna modelled from its published figures (antenna-models.ts, a figure model), by id;
   * `designation` is then its name.
   */
  model?: string;
  /** Overrides TX_MODEL_PIECES.narrowScreenFtbr for this antenna (an operator antenna's choice). */
  narrowScreenFtbr?: boolean;
}

export interface TxPattern {
  /** Identifies the pattern (designation, frequencies, slew, azimuth), for caching VOACAP runs. */
  key: string;
  /** The BS.705-2 geometry; undefined for an antenna modelled from its figures (spec.model). */
  geometry?: AntennaGeometry;
  /** Highest gain (dBi) and its elevation (deg); for an averaged pattern, of the azimuthal mean. */
  maxGainDbi: number;
  maxElevationDeg: number;
  /** Whether the gain depends on the path azimuth (the antenna's orientation is known). */
  oriented: boolean;
  /** Planning gain (dBi, with the BS.705-2 floor) towards a path azimuth and a take-off angle (deg). */
  gainDbi(azimuthDeg: number, elevationDeg: number): number;
  /** Uncertainty of that gain (dB, one standard deviation), 0 where none is documented. */
  sigmaDb(azimuthDeg: number, elevationDeg: number): number;
}

/** Clockwise offset of a bearing from a reference azimuth, in (−180°, 180°]. */
function signedOffset(bearingDeg: number, refDeg: number): number {
  const d = (((bearingDeg - refDeg) % 360) + 540) % 360 - 180;
  return d === -180 ? 180 : d;
}

const AVG_EL_STEP = 0.5;
const AVG_AZ_STEP = 5;

/** Azimuthal power mean (dB) and spread (dB, standard deviation) of a pattern, tabulated in elevation on first use. */
function azimuthAverage(p: AntennaPatternAtFrequency): { mean(el: number): number; sigma(el: number): number } {
  let mean: Float64Array | null = null, sigma: Float64Array | null = null;
  const fill = () => {
    const n = Math.round(90 / AVG_EL_STEP) + 1;
    mean = new Float64Array(n);
    sigma = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const el = i * AVG_EL_STEP;
      let sp = 0, s1 = 0, s2 = 0, k = 0;
      for (let a = -180 + AVG_AZ_STEP / 2; a < 180; a += AVG_AZ_STEP) {
        const g = p.gainDbi(a, el);
        sp += 10 ** (g / 10);
        s1 += g;
        s2 += g * g;
        k++;
      }
      mean[i] = 10 * Math.log10(sp / k);
      sigma[i] = Math.sqrt(Math.max(0, s2 / k - (s1 / k) ** 2));
    }
  };
  const lookup = (t: Float64Array, el: number) => {
    const x = Math.max(0, Math.min(90, el)) / AVG_EL_STEP;
    const i = Math.min(t.length - 2, Math.floor(x));
    return t[i] + (x - i) * (t[i + 1] - t[i]);
  };
  return {
    mean(el) {
      if (!mean) fill();
      return lookup(mean!, el);
    },
    sigma(el) {
      if (!sigma) fill();
      return lookup(sigma!, el);
    },
  };
}

const cache = new Map<string, TxPattern | null>();
const CACHE_MAX = 4000;

/** The documented antenna's gain at an operating frequency, or null when its type is not modelled. */
export function txPattern(spec: PatternSpec, fMHz: number): TxPattern | null {
  if (spec.model !== undefined) return figureTxPattern(spec, fMHz);
  const oriented = spec.azimuthDeg !== undefined;
  const slewDeg = spec.slewDeg ?? 0;
  const geometry = parseAntennaDesignation(spec.designation);
  const narrow = !!geometry && (spec.narrowScreenFtbr ?? TX_MODEL_PIECES.narrowScreenFtbr) && narrowScreen(geometry);
  const ftbrDb = narrow ? NARROW_SCREEN.ftbrReductionDb : 0;
  const key = [spec.designation, fMHz, spec.designMHz ?? '', slewDeg, oriented ? spec.azimuthDeg : 'mean', narrow ? `ftbr-${ftbrDb}` : '']
    .join('|');
  if (cache.has(key)) return cache.get(key)!;
  const opts = { fMHz, designMHz: spec.designMHz, slewDeg, ...(narrow ? { screenFtbrReductionDb: ftbrDb } : {}) };
  const p = geometry ? antennaPattern(spec.designation, opts) : null;
  let out: TxPattern | null = null;
  if (geometry && p) {
    if (oriented) {
      const az = spec.azimuthDeg!;
      // Behind an aperiodic screen: more than 90° from the physical orientation (azimuth − slew).
      const screenBack = geometry.kind === 'curtain' && geometry.reflector === 'aperiodic';
      // Narrow screens: the uncertainty of the front-to-back ratio, propagated through the
      // pattern (the planning gain's change for a ratio 1 dB lower), continuous in angle.
      const pLower = narrow ? antennaPattern(spec.designation, { ...opts, screenFtbrReductionDb: ftbrDb + 1 }) : null;
      out = {
        key,
        geometry,
        maxGainDbi: p.maxGainDbi,
        maxElevationDeg: p.maxElevationDeg,
        oriented: true,
        gainDbi: (bearing, el) => p.gainDbi(signedOffset(bearing, az), el),
        sigmaDb: (bearing, el) => {
          if (!TX_MODEL_PIECES.screenBackSigma || !screenBack) return 0;
          if (pLower) {
            const off = signedOffset(bearing, az);
            return Math.abs(pLower.gainDbi(off, el) - p.gainDbi(off, el)) * NARROW_SCREEN.ftbrSigmaDb;
          }
          return Math.abs(signedOffset(bearing, az - slewDeg)) > 90 ? SCREEN_BACK_SIGMA_DB : 0;
        },
      };
    } else {
      const avg = azimuthAverage(p);
      let maxGainDbi = -Infinity, maxElevationDeg = 0;
      for (let el = 0; el <= 90; el += AVG_EL_STEP) {
        const g = avg.mean(el);
        if (g > maxGainDbi) {
          maxGainDbi = g;
          maxElevationDeg = el;
        }
      }
      out = {
        key,
        geometry,
        maxGainDbi,
        maxElevationDeg,
        oriented: false,
        gainDbi: (_bearing, el) => avg.mean(el),
        sigmaDb: (_bearing, el) => avg.sigma(el),
      };
    }
  }
  if (cache.size >= CACHE_MAX) cache.clear();
  cache.set(key, out);
  return out;
}

/**
 * An antenna modelled from its published figures (antenna-models.ts). No uncertainty is attached
 * to its gain: the spread of the open choices is measured as a sensitivity (validation/), not
 * calibrated, so it is not added to the day-to-day spread (docs/MODEL.md, "Operator antennas").
 */
function figureTxPattern(spec: PatternSpec, fMHz: number): TxPattern | null {
  const m = operatorAntennaModel(spec.model!);
  if (!m || m.kind !== 'figures') return null;
  const oriented = spec.azimuthDeg !== undefined;
  const key = ['model', spec.model, choicesKey(), fMHz, oriented ? spec.azimuthDeg : 'mean'].join('|');
  if (cache.has(key)) return cache.get(key)!;
  const mp = figureModelPattern(m, fMHz);
  let out: TxPattern | null = null;
  if (mp) {
    const p = mp.pattern;
    if (oriented) {
      const az = spec.azimuthDeg!;
      out = {
        key,
        maxGainDbi: p.maxGainDbi,
        maxElevationDeg: p.maxElevationDeg,
        oriented: true,
        gainDbi: (bearing, el) => p.gainDbi(signedOffset(bearing, az), el),
        sigmaDb: () => 0,
      };
    } else {
      const avg = azimuthAverage(p);
      let maxGainDbi = -Infinity, maxElevationDeg = 0;
      for (let el = 0; el <= 90; el += AVG_EL_STEP) {
        const g = avg.mean(el);
        if (g > maxGainDbi) {
          maxGainDbi = g;
          maxElevationDeg = el;
        }
      }
      out = { key, maxGainDbi, maxElevationDeg, oriented: false, gainDbi: (_b, el) => avg.mean(el), sigmaDb: (_b, el) => avg.sigma(el) };
    }
  }
  if (cache.size >= CACHE_MAX) cache.clear();
  cache.set(key, out);
  return out;
}

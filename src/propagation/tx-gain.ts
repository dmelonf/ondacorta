/**
 * Transmitting-antenna gain from the documented antenna of a transmission, for VOACAP.
 *
 * When the schedule names the antenna (an ITU reference code with its designation, design
 * frequency and slew, as in the HFCC schedule), its radiation pattern at the operating frequency
 * is calculated as Recommendation ITU-R BS.705-2 does (antenna-pattern.ts), and VOACAP evaluates
 * it at the take-off angle of every propagation mode: a low-angle curtain favours long hops, a
 * high-angle antenna short ones, and a mode leaving in a null of the vertical pattern is weak.
 *
 * Three effects are added to the bare pattern, each with a documented basis:
 *
 *  1. Take-off angle. VOACAP gives each mode one take-off angle, that of the monthly-median
 *     ionosphere. From day to day the reflection height varies, and with it the angle: the
 *     standard deviation of the F2-peak height hmF2 about its mean is about 10–15 km around
 *     midday and 25–40 km after midnight (J. W. Wright, "Mean electron density variations of the
 *     quiet ionosphere, No. 13: Summary of one year of data, May 1959 – April 1960", NBS Technical
 *     Note 40-13, 1962, Fig. 28: quiet days, 15–50° N along 75° W, read from the contours); the
 *     middle values 12.5 and 32.5 km are used, between them a linear transition while the F2
 *     layer above the transmitter passes into the Earth's shadow (solar zenith angle 90° to 107°,
 *     the shadow height at 300 km). For a fixed hop length, a change dh of the reflection height
 *     changes the take-off angle Δ by dΔ = cos²Δ · R / ((R + h)² sin φ) dh, with φ half the hop's
 *     central angle (spherical Earth, h = 300 km). The gain given to VOACAP is the median of the
 *     planning gain over that normal distribution of angles (15 equiprobable points): unchanged on
 *     the flanks of a lobe, where the gain is monotonic in the angle, and lower at a lobe's peak
 *     and higher in a null, where a single angle is not representative. The angle, not the gain
 *     in dB, is taken as normally distributed, so no Gaussian in dB is assumed near nulls.
 *     The day-to-day spread is not widened: VOACAP's decile tables are empirical, measured with
 *     real antennas, and already contain the variation of antenna gain with the ray direction
 *     (CCIR Report 252-2, § 8.8). Only the median is corrected.
 *
 *  2. Back radiation of curtains with an aperiodic screen. BS.705-2 (Annex 1, Part 2, Fig. 54)
 *     compares measured and calculated front-to-back ratios of an HR 4/4/1.0 curtain: 26
 *     measurements between FR 0.67 and 1.28 lie about the calculation with a mean difference of
 *     0.1 dB and an r.m.s. difference of 2.9 dB. Behind the screen (more than 90° from the
 *     physical orientation) the gain therefore has an uncertainty of 2.9 dB. No such comparison
 *     is documented for the main lobe, side lobes, tuned reflectors or other antenna types, so
 *     no uncertainty is added there; the BS.705-2 floor (25 dB below the maximum) bounds the
 *     nulls, whose calculated depth real antennas do not reach.
 *
 *  3. Unknown orientation. HFCC gives no azimuth for non-directional types (quadrant, crossed
 *     dipoles, tropical arrays, monopoles), whose patterns still vary with azimuth by up to a
 *     few dB, nor for some directional antennas (azimuth 0, the format's placeholder). The
 *     pattern is then averaged over azimuth (in power), and the spread of the gain over azimuth
 *     (standard deviation in dB) is its uncertainty: every orientation is equally likely.
 */
import type { LatLon } from '../geo/geodesy';
import {
  antennaPattern,
  parseAntennaDesignation,
  type AntennaGeometry,
  type AntennaPatternAtFrequency,
} from './antenna-pattern';
import { computeZenithAngle } from './voacap/sun';
import { TX_MODEL_PIECES } from './model-pieces';

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;

/** Day-to-day standard deviation of hmF2 (km), quiet days, Wright (1962) Fig. 28. */
export const HMF2_SIGMA_KM = { day: 12.5, night: 32.5 } as const;
/** Solar zenith angles (deg) over which the F2 layer above the transmitter goes from sunlit to dark. */
export const F2_TWILIGHT_ZENITH_DEG = [90, 107] as const;
/** Reflection height used for the geometry of the take-off angle (km). */
export const F2_HEIGHT_KM = 300;
const EARTH_RADIUS_KM = 6370;
/** R.m.s. difference between measured and calculated front-to-back ratios, BS.705-2 Part 2 Fig. 54 (dB). */
export const SCREEN_BACK_SIGMA_DB = 2.9;

/** Standard-normal quantiles at (k − ½)/15, k = 1…15: equiprobable points of the take-off distribution. */
const NODES = [
  -1.83391, -1.28155, -0.96742, -0.72791, -0.5244, -0.34069, -0.16789, 0, 0.16789, 0.34069, 0.5244, 0.72791,
  0.96742, 1.28155, 1.83391,
];

/** Standard deviation of hmF2 (km) above a transmitter at a UTC hour of a month. */
export function hmF2SigmaKm(tx: LatLon, month: number, utcHour: number): number {
  const z = computeZenithAngle({ lat: tx.lat * D2R, lon: tx.lon * D2R }, utcHour / 24, month) * R2D;
  const [z0, z1] = F2_TWILIGHT_ZENITH_DEG;
  const t = Math.min(1, Math.max(0, (z - z0) / (z1 - z0)));
  return HMF2_SIGMA_KM.day + t * (HMF2_SIGMA_KM.night - HMF2_SIGMA_KM.day);
}

/** Standard deviation of the take-off angle (deg) of a ray leaving at elevationDeg, for a reflection-height spread sigmaHKm. */
export function takeoffSigmaDeg(elevationDeg: number, sigmaHKm: number, heightKm = F2_HEIGHT_KM): number {
  const d = Math.max(0, Math.min(89.9, elevationDeg)) * D2R;
  const R = EARTH_RADIUS_KM, Rh = R + heightKm;
  const phi = Math.PI / 2 - d - Math.asin((R * Math.cos(d)) / Rh);
  const dDdh = (Math.cos(d) ** 2 * R) / (Rh * Rh * Math.sin(Math.max(phi, 1e-6)));
  return dDdh * sigmaHKm * R2D;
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
}

export interface TxPattern {
  /** Identifies the pattern (designation, frequencies, slew, azimuth), for caching VOACAP runs. */
  key: string;
  geometry: AntennaGeometry;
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
  const oriented = spec.azimuthDeg !== undefined;
  const slewDeg = spec.slewDeg ?? 0;
  const key = [spec.designation, fMHz, spec.designMHz ?? '', slewDeg, oriented ? spec.azimuthDeg : 'mean'].join('|');
  if (cache.has(key)) return cache.get(key)!;
  const geometry = parseAntennaDesignation(spec.designation);
  const p = geometry ? antennaPattern(spec.designation, { fMHz, designMHz: spec.designMHz, slewDeg }) : null;
  let out: TxPattern | null = null;
  if (geometry && p) {
    if (oriented) {
      const az = spec.azimuthDeg!;
      // Behind an aperiodic screen: more than 90° from the physical orientation (azimuth − slew).
      const screenBack = geometry.kind === 'curtain' && geometry.reflector === 'aperiodic';
      out = {
        key,
        geometry,
        maxGainDbi: p.maxGainDbi,
        maxElevationDeg: p.maxElevationDeg,
        oriented: true,
        gainDbi: (bearing, el) => p.gainDbi(signedOffset(bearing, az), el),
        sigmaDb: (bearing) =>
          TX_MODEL_PIECES.screenBackSigma && screenBack && Math.abs(signedOffset(bearing, az - slewDeg)) > 90
            ? SCREEN_BACK_SIGMA_DB
            : 0,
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
 * The gain VOACAP should use for a mode leaving at elevationDeg: the median of the planning gain
 * over the day-to-day distribution of the take-off angle (see the module comment).
 */
export function medianGainOverTakeoff(p: TxPattern, sigmaHKm: number): (azimuthDeg: number, elevationDeg: number) => number {
  const values = new Float64Array(NODES.length);
  return (az, el) => {
    const s = takeoffSigmaDeg(el, sigmaHKm);
    if (!(s > 0)) return p.gainDbi(az, el);
    for (let i = 0; i < NODES.length; i++) values[i] = p.gainDbi(az, Math.max(0, Math.min(90, el + s * NODES[i])));
    values.sort();
    return values[(NODES.length - 1) / 2];
  };
}

/**
 * Whether the ionosphere supports the path tonight, and the reception distribution that follows.
 *
 * VOACAP gives, for each hour of the month, the median SNR with day-to-day decile spreads and,
 * separately, MUFday: the fraction of days on which the working frequency is below the path MUF.
 * Its reliability uses only the SNR spread (a two-piece normal), and its median folds the chance
 * of an unsupported day into a modest extra loss. That describes a link that is a bit weaker on
 * bad days. It cannot describe the situation of a short path at night, where on most days the
 * frequency is above the MUF and the receiver sits in the skip zone: the night's signal is then
 * either there or largely gone. A frequency open on one night in three was reported as 100 %.
 *
 * Here the night is treated as one of two cases, weighted by VOACAP's own MUFday:
 *
 *   supported (probability MUFday): VOACAP's SNR distribution;
 *   not supported (1 − MUFday):     the same distribution lowered by the "above-the-MUF" loss of
 *                                   ITU-R P.533-14, eq. (26) for F2 modes, eq. (25) for E modes,
 *                                   evaluated at the median f/MUF of the unsupported nights.
 *
 * Nothing here is fitted to observations: the weights come from VOACAP and the loss from P.533.
 * Because VOACAP's median already contains its own allowance for unsupported days, keeping it as
 * the supported-night value can only make the result more cautious, never more optimistic than
 * VOACAP alone. The same loss reproduces the operational-MUF ratios of ITU-R P.1240 (about 1.3 at
 * night): with 20 dB of margin a link survives up to f/MUF = 1 + (20/36)² ≈ 1.3.
 */
import { NORM_DECILE, cumulativeNormal } from './voacap/types';

/** ITU-R P.533-14 eq. (26): F2-mode loss above the basic MUF, 36·√(f/fb − 1) dB, at most 62 dB. */
export const F2_ABOVE_MUF = { coefficientDb: 36, maxDb: 62 } as const;
/** ITU-R P.533-14 eq. (25): E-mode loss above the basic MUF, 130·(f/fb − 1)² dB, at most 81 dB. */
export const E_ABOVE_MUF = { coefficientDb: 130, maxDb: 81 } as const;

/** "Above-the-MUF" loss (dB) for a frequency `ratio` = f/fb times the basic MUF. */
export function aboveMufLossDb(ratio: number, layer: 'E' | 'F' = 'F'): number {
  if (!(ratio > 1)) return 0;
  if (layer === 'E') return Math.min(E_ABOVE_MUF.maxDb, E_ABOVE_MUF.coefficientDb * (ratio - 1) ** 2);
  return Math.min(F2_ABOVE_MUF.maxDb, F2_ABOVE_MUF.coefficientDb * Math.sqrt(ratio - 1));
}

/**
 * Day-to-day spread of the MUF, as a fraction of its median, used when it cannot be recovered
 * from VOACAP's MUFday (frequency too close to the median MUF, or MUFday near 0 or 1). ITU-R
 * P.1239 gives night-time lower-decile ratios of about 0.8, i.e. σ ≈ 0.2 / 1.28 ≈ 0.15.
 */
export const DEFAULT_MUF_RELATIVE_SIGMA = 0.15;

/**
 * Median ratio f/MUF over the nights on which the MUF is below f.
 *
 * The MUF is taken as normally distributed around its median, as VOACAP does. Its spread is
 * recovered from VOACAP's MUFday: P(MUF > f) = MUFday fixes how many standard deviations f lies
 * from the median.
 */
export function closedNightMufRatio(freqMHz: number, mufMHz: number, mufDay: number): number {
  if (!(mufMHz > 0)) return Infinity;
  const p = Math.min(1, Math.max(0, mufDay));
  let sigma = DEFAULT_MUF_RELATIVE_SIGMA * mufMHz;
  if (p > 0.02 && p < 0.98) {
    const z = normalQuantile(1 - p); // where f sits in the MUF distribution
    if (Math.abs(z) > 0.1) {
      const s = (freqMHz - mufMHz) / z;
      if (s > 0) sigma = Math.min(0.4 * mufMHz, Math.max(0.05 * mufMHz, s));
    }
  }
  // Median of the MUF restricted to the nights it is below f (the lower (1 − p) of the distribution).
  const mufClosed = mufMHz + sigma * normalQuantile(Math.max(1e-9, (1 - p) / 2));
  return Math.max(1, freqMHz / Math.max(0.05 * mufMHz, mufClosed));
}

/** A two-piece normal distribution of SNR (dB), as VOACAP describes day-to-day variability. */
export interface SnrComponent {
  weight: number;
  medianDb: number;
  /** Standard deviations below and above the median (dB). */
  lowerSigmaDb: number;
  upperSigmaDb: number;
}

function componentCdf(c: SnrComponent, x: number): number {
  const z = x - c.medianDb;
  return cumulativeNormal(z <= 0 ? z / Math.max(1e-6, c.lowerSigmaDb) : z / Math.max(1e-6, c.upperSigmaDb));
}

/** P(SNR ≥ x) for a mixture of components (weights summing to 1). */
export function mixtureExceedance(components: SnrComponent[], x: number): number {
  let p = 0;
  for (const c of components) p += c.weight * (1 - componentCdf(c, x));
  return Math.min(1, Math.max(0, p));
}

/** SNR value x with P(SNR ≤ x) = q, by bisection. */
export function mixtureQuantile(components: SnrComponent[], q: number): number {
  let lo = Infinity;
  let hi = -Infinity;
  for (const c of components) {
    lo = Math.min(lo, c.medianDb - 8 * c.lowerSigmaDb - 1);
    hi = Math.max(hi, c.medianDb + 8 * c.upperSigmaDb + 1);
  }
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (1 - mixtureExceedance(components, mid) < q) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Standard deviation (dB) from a VOACAP decile deviation. */
export function sigmaFromDecile(decileDb: number): number {
  return Math.max(0, decileDb) / NORM_DECILE;
}

/**
 * Inverse of the standard normal distribution (P. J. Acklam's rational approximation, relative
 * error below 1.2e-9).
 */
export function normalQuantile(p: number): number {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const pl = 0.02425;
  if (p < pl) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > 1 - pl) {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  const q = p - 0.5;
  const r = q * q;
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/**
 * Switches for the separable pieces of the transmitter model, so that each one's effect can be
 * measured on its own and a piece can be dropped without touching the others
 * (scripts/compare-pieces.ts). The app always runs with every piece on.
 *
 * With all of them off, the model is the one before documented antenna patterns: the generic
 * antenna for every transmission, and powers only from the schedule, the site name or the
 * class ranges.
 */
export const TX_MODEL_PIECES = {
  /** A documented antenna uses its own BS.705-2 pattern; off: the generic antenna model. */
  documentedPatterns: true,
  /**
   * An antenna without a documented orientation is averaged over azimuth, with the spread over
   * azimuth as its uncertainty; off: it is pointed at the azimuth the source gives (HFCC: 0).
   */
  orientationAverage: true,
  /** VOACAP gets the median gain over the take-off spread; off: the gain at the median take-off angle. */
  takeoffMedian: true,
  /** The 2.9 dB uncertainty behind an aperiodic screen; off: none. */
  screenBackSigma: true,
  /** The broadcaster's documented powers at the same site are borrowed; off: the class range. */
  siblingPower: true,
};

/** Every piece on: the model the app uses. */
export const ALL_TX_MODEL_PIECES: Readonly<typeof TX_MODEL_PIECES> = { ...TX_MODEL_PIECES };

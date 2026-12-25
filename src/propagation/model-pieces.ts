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
  /**
   * The documented uncertainty behind an aperiodic screen (2.9 dB; for narrow screens the
   * propagated uncertainty of their corrected front-to-back ratio); off: none.
   */
  screenBackSigma: true,
  /**
   * Aperiodic curtains with one or two dipoles per row get a front-to-back ratio 6 dB lower
   * than BS.705-2's, from measurements (tx-gain.ts, effect 3); off: the BS.705-2 pattern.
   */
  narrowScreenFtbr: true,
  /** The broadcaster's documented powers at the same site are borrowed; off: the class range. */
  siblingPower: true,
  /**
   * At a site whose operator documents the power its transmitters run at (WRMI: 100 kW nominal
   * on all frequencies), a transmission with no documented power of its own is taken to use it
   * (several levels: the middle of their range in dB, with its spread); off: the next fallback
   * (borrowed or class power).
   */
  operatorPowerRange: true,
  /**
   * Powers and antennas documented or estimated for individual transmitters from cited sources
   * (src/data/transmitter-facts.ts), for transmissions whose schedule gives none; off: the
   * fallbacks below them (borrowed or class power, beam from the target area).
   */
  citedFacts: true,
  /**
   * The antennas a site's operator assigns to its transmitters, frequency by frequency
   * (src/data/operator-antennas.ts: WRMI's 13 transmitters), with the patterns modelled from their
   * published figures (antenna-models.ts), in place of the schedule's antenna and azimuth; off:
   * the schedule's.
   */
  operatorAntennas: true,
};

/** The model the app uses. */
export const ALL_TX_MODEL_PIECES: Readonly<typeof TX_MODEL_PIECES> = { ...TX_MODEL_PIECES };

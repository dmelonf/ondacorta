/**
 * Facts about the WRMI transmitting station (Okeechobee, Florida) taken from WRMI's technical page,
 * https://wrmi.net/about-wrmi/technical-facilities/ (read on 2026-12-22). Only the figures are
 * kept, each as WRMI states it; nothing here is measured or inferred. How they are used:
 *
 *  - SITE locates the station's entries in the schedule (wrmi-merge.ts).
 *  - TRANSMITTERS gives the power levels at which the station can operate. They are used only for
 *    transmissions whose own power no source documents (antenna.ts, powerFor): that a transmitter
 *    can also run at 50 kW does not say how often it does, so the power filed for a transmission
 *    (HFCC: 100 kW) is kept. At most 12 transmitters are on the air at once (B26 grid), so the
 *    twelve 100 kW ones can carry every transmission.
 *
 * The antennas WRMI describes are in wrmi-antennas.ts, kept out of the app because the model does
 * not use them.
 */

export const WRMI_TECHNICAL_PAGE = 'https://wrmi.net/about-wrmi/technical-facilities/';

/** 27°27′30″ N, 80°56′00″ W. */
export const WRMI_SITE = { lat: 27 + 27 / 60 + 30 / 3600, lon: -(80 + 56 / 60) } as const;

/** A schedule's site this close to WRMI_SITE is WRMI's (EiBi gives its coordinates to 0.0001°). */
export const WRMI_SITE_KM = 2;

export const WRMI_TRANSMITTERS = {
  /** "Twelve 100,000 watt and one 50,000 watt." */
  ratedKw: [...Array<number>(12).fill(100), 50],
  /** "All of the 100-kw transmitters can also be operated at 50 kilowatts." */
  operatingKw: [50, 100],
  /** "One of them is able to operate at a continuously-variable power level up to 100 kilowatts." */
  variableUpToKw: 100,
} as const;

/**
 * Facts about the WRMI transmitting station (Okeechobee, Florida) taken from WRMI's technical page,
 * https://wrmi.net/about-wrmi/technical-facilities/ (read on 2026-12-22), and from WRMI's reply by
 * email to the author of Onda Corta (WRMI_EMAIL). Only the figures are kept, each as WRMI states
 * it; nothing here is measured or inferred. How they are used:
 *
 *  - SITE locates the station's entries in the schedule (wrmi-merge.ts).
 *  - WRMI_EMAIL.nominalKw is the power of the transmissions whose own power no source documents
 *    (transmission-context.ts; antenna.ts, powerFor). The power filed for a transmission (HFCC:
 *    100 kW for all of WRMI's in B26) is kept.
 *  - WRMI_EMAIL.beams gives the azimuth of a beam the spreadsheet leaves without one
 *    (wrmi-merge.ts, addWrmiAzimuths).
 *  - TRANSMITTERS is kept as the technical page states it and is no longer used by the model: the
 *    levels the transmitters can run at (50 or 100 kW) give way to the nominal power WRMI gave for
 *    all its frequencies.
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

/**
 * What WRMI told the author of Onda Corta in its reply by email, reported on 2026-12-23, in which
 * it also agreed to the use of its schedule information (THIRD_PARTY_NOTICES.md, "WRMI").
 */
export const WRMI_EMAIL = {
  reported: '2026-12-23',
  /** "Our nominal power on all frequencies is 100 kw." */
  nominalKw: 100,
  /**
   * Beams the spreadsheet leaves without an azimuth: "I think Transmitter 7 (17790 kHz) may not
   * have the azimuth indicated. It is 160 degrees." Said of the current (B26) schedule, so used
   * for that season only.
   */
  beams: [{ season: 'B26', transmitter: 7, khz: 17790, azimuthDeg: 160 }],
} as const;

/** The azimuth WRMI gave by email for a transmitter's beam in a season, if it gave one. */
export function emailBeamAzimuth(season: string, khz: number): number | undefined {
  return WRMI_EMAIL.beams.find((b) => b.season === season && b.khz === khz)?.azimuthDeg;
}

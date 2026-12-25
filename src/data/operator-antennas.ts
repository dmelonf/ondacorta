/**
 * Antennas that a site's operator says its transmitters use, frequency by frequency. They apply to
 * the physical transmissions of the site, whatever programme a transmission carries (WRMI leases
 * airtime to other broadcasters): every scheduled entry at the site on an assigned frequency, in
 * the season the assignment was given for, takes the assigned antenna and azimuth in place of what
 * the schedule names (src/propagation/transmission-context.ts). Frequencies change from season to
 * season, so an assignment is not carried over to another season's schedule.
 *
 * WRMI (Okeechobee, Florida): the transmitter, frequency, azimuth and antenna of each of its 13
 * transmitters, supplied by WRMI and verified by its engineers, December 2026, for season B26. The
 * correspondence itself is private and not reproduced; docs/MODEL.md ("Operator antennas") records
 * what was used. The antenna at each azimuth is identified on WRMI's technical page
 * (src/data/wrmi-antennas.ts): the only rhombics at 44° are type 1 (44A, 44B) and the only one at
 * 142° is type 2 (142A); the only TCI 527 at 160° is 160B; the TCI 611 is 44C.
 */
import type { LatLon } from '../geo/geodesy';
import { WRMI_SITE, WRMI_SITE_KM } from './wrmi-facility';

export interface OperatorAntennaAssignment {
  /** The operator's transmitter number. */
  transmitter: number;
  khz: number;
  /** Azimuth of maximum radiation (deg from true north). */
  azimuthDeg: number;
  /** Antenna, as WRMI names it. */
  antennaName: string;
  /** Model id (src/propagation/antenna-models.ts). */
  model: string;
}

export interface OperatorAntennaTable {
  /** Id of the source (as for powers, e.g. "wrmi"). */
  source: string;
  site: LatLon;
  /** Largest distance (km) from `site` of a schedule site taken to be the same. */
  siteKm: number;
  /** Season the assignment was given for (schedule season code). */
  season: string;
  /** When it was given (YYYY-MM). */
  reported: string;
  assignments: readonly OperatorAntennaAssignment[];
}

export const WRMI_ANTENNA_TABLE: OperatorAntennaTable = {
  source: 'wrmi',
  site: WRMI_SITE,
  siteKm: WRMI_SITE_KM,
  season: 'B26',
  reported: '2026-12',
  assignments: [
    { transmitter: 2, khz: 7730, azimuthDeg: 44, antennaName: 'WYFR Rhombic', model: 'WYFR rhombic type 1' },
    { transmitter: 3, khz: 5800, azimuthDeg: 160, antennaName: 'TCI 527 Log Periodic', model: 'TCI 527-6' },
    { transmitter: 4, khz: 5050, azimuthDeg: 160, antennaName: 'TCI 527 Log Periodic', model: 'TCI 527-6' },
    { transmitter: 5, khz: 7570, azimuthDeg: 285, antennaName: 'TCI 516 Log Periodic', model: 'TCI 516-6' },
    { transmitter: 6, khz: 9395, azimuthDeg: 355, antennaName: 'TCI 516 Log Periodic', model: 'TCI 516-6' },
    // Supersedes the 160° WRMI gave earlier (src/data/wrmi-facility.ts, WRMI_EMAIL).
    { transmitter: 7, khz: 17790, azimuthDeg: 142, antennaName: 'WYFR Rhombic', model: 'WYFR rhombic type 2' },
    { transmitter: 8, khz: 5950, azimuthDeg: 355, antennaName: 'TCI 516 Log Periodic', model: 'TCI 516-6' },
    { transmitter: 9, khz: 15770, azimuthDeg: 44, antennaName: 'TCI 611 2x4 Curtain', model: 'TCI 611 HR 2/4/1' },
    { transmitter: 10, khz: 9955, azimuthDeg: 160, antennaName: 'TCI 527 Log Periodic', model: 'TCI 527-6' },
    { transmitter: 11, khz: 9455, azimuthDeg: 315, antennaName: 'TCI 516 Log Periodic', model: 'TCI 516-6' },
    { transmitter: 12, khz: 5850, azimuthDeg: 315, antennaName: 'TCI 516 Log Periodic', model: 'TCI 516-6' },
    { transmitter: 13, khz: 7780, azimuthDeg: 222, antennaName: 'TCI 516 Log Periodic', model: 'TCI 516-6' },
    { transmitter: 14, khz: 5010, azimuthDeg: 181, antennaName: 'TCI 515 Log Periodic', model: 'TCI 515-3' },
  ],
};

export const OPERATOR_ANTENNA_TABLES: readonly OperatorAntennaTable[] = [WRMI_ANTENNA_TABLE];

/**
 * Horizontal radiation of the ITU reference antenna codes for HF broadcasting.
 *
 * Schedules filed under Article 12 of the Radio Regulations (ITU, HFCC) identify each
 * transmitting antenna by a reference code. The code ranges follow the antenna types of
 * Recommendation ITU-R BS.705 ("Transmitting antennas for HF broadcasting", ITU-R BR, edition of
 * 27 April 2026, section 3):
 *
 *   100–299 AHR(S) curtain, aperiodic screen reflector     directional
 *   300–499 CHR(S) curtain, tuned dipole reflector         directional
 *   500–699 EHR(S) curtain, end-fed, tuned reflector       directional
 *   700–749 CH     curtain without reflector               bidirectional (front and back)
 *   750–799 CT     tropical dipole array                   non-directional (high-angle radiation)
 *   800–849 LPH    horizontal log-periodic                 directional
 *   850–859 LPV    vertical log-periodic                   directional
 *   860–874 YU     Yagi-Uda                                directional
 *   875–924 RH     rhombic                                 directional
 *   925–949 HQ     quadrant                                non-directional
 *   950–974 HX     crossed dipoles                         non-directional
 *   975–990 VM     vertical monopole                       non-directional
 *
 * Code 991 (a new antenna described separately) and unknown codes have no class.
 */
export type AntennaPattern = 'directional' | 'bidirectional' | 'non-directional';

const RANGES: [number, number, AntennaPattern][] = [
  [100, 699, 'directional'],
  [700, 749, 'bidirectional'],
  [750, 799, 'non-directional'],
  [800, 924, 'directional'],
  [925, 990, 'non-directional'],
];

/** Horizontal radiation class of an ITU reference antenna code, or null if the code has none. */
export function antennaPatternForCode(code: number): AntennaPattern | null {
  for (const [lo, hi, pattern] of RANGES) if (code >= lo && code <= hi) return pattern;
  return null;
}

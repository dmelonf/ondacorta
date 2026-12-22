/**
 * The antennas of the WRMI transmitting station (Okeechobee, Florida) as WRMI's technical page,
 * https://wrmi.net/about-wrmi/technical-facilities/ (read on 2026-12-22), describes them; each
 * figure as WRMI states it. They are not used for predictions, and nothing in the app imports
 * this file: which antenna of a given bearing a transmission uses is not published, the nominal
 * figures of the log periodics are not consistent with HFCC's filed design or other listings, and
 * the double rhomboids' patterns, computed from the published geometry, are too sensitive to it
 * to be trusted (docs/MODEL.md, "WRMI's antennas"). scripts/wrmi-antennas.ts reproduces the
 * comparison.
 */

export type WrmiAntennaType = 'log-periodic' | 'curtain' | 'double-rhomboid';

export interface WrmiAntenna {
  /** WRMI's designations; the number is the orientation in degrees from true north. */
  ids: string[];
  azimuthDeg: number;
  type: WrmiAntennaType;
  model: string;
  /** Frequency coverage (MHz) when WRMI gives one; the double rhomboids are "all frequencies". */
  rangeMHz?: [number, number];
  /** Nominal figures as WRMI states them. */
  gainDbi?: number | [number, number];
  takeOffDeg?: number | [number, number];
  azimuthBeamwidthDeg?: number;
  /** Geometry of a double rhomboid, as the BS.705-style designation of antenna-pattern.ts ("DRH…"). */
  geometry?: string;
}

/**
 * The 23 antennas, grouped by type and orientation. Log periodics: TCI 516-6 (nine), 527-6-100
 * (two), 515-3 (one). Curtain: TCI 611, 2×4 (one). Double rhomboids, nested in sets of two:
 * Type 1 (44A, 44B, 87) and Type 2 (142A, 160A). The double-rhomboid geometry is the one WRMI
 * gives for each type ("nominally"); WRMI does not say how the two antennas of a nested set
 * differ.
 */
export const WRMI_ANTENNAS: WrmiAntenna[] = [
  ...(
    [
      [['355A', '355B'], 355],
      [['151A'], 151],
      [['222A', '222B'], 222],
      [['285A', '285B'], 285],
      [['315A', '315B'], 315],
    ] as [string[], number][]
  ).map(([ids, az]): WrmiAntenna => ({
    ids,
    azimuthDeg: az,
    type: 'log-periodic',
    model: 'TCI 516-6',
    rangeMHz: [5.8, 17.9],
    gainDbi: 14.5,
    takeOffDeg: 14,
    azimuthBeamwidthDeg: 68,
  })),
  ...(
    [
      [['140A'], 140],
      [['160B'], 160],
    ] as [string[], number][]
  ).map(([ids, az]): WrmiAntenna => ({
    ids,
    azimuthDeg: az,
    type: 'log-periodic',
    model: 'TCI 527-6-100',
    rangeMHz: [5.95, 26.1],
    gainDbi: [16.5, 18.2],
    takeOffDeg: [20, 13],
    azimuthBeamwidthDeg: 36,
  })),
  {
    ids: ['181'],
    azimuthDeg: 181,
    type: 'log-periodic',
    model: 'TCI 515-3',
    rangeMHz: [3.9, 18],
    gainDbi: 12,
    takeOffDeg: 45,
    azimuthBeamwidthDeg: 90,
  },
  {
    ids: ['44C'],
    azimuthDeg: 44,
    type: 'curtain',
    model: 'TCI 611, 2×4 (2/4/1)',
    rangeMHz: [11.65, 21.9],
    gainDbi: 19.5,
    takeOffDeg: 7,
    azimuthBeamwidthDeg: 45,
  },
  ...(
    [
      [['44A'], 44],
      [['44B'], 44],
      [['87'], 87],
    ] as [string[], number][]
  ).map(([ids, az]): WrmiAntenna => ({
    ids,
    azimuthDeg: az,
    type: 'double-rhomboid',
    model: 'Double rhomboid, Type 1 (nested pair)',
    gainDbi: 20,
    takeOffDeg: 8,
    azimuthBeamwidthDeg: 10,
    geometry: 'DRH168/36/223/29.6/55',
  })),
  ...(
    [
      [['142A'], 142],
      [['160A'], 160],
    ] as [string[], number][]
  ).map(([ids, az]): WrmiAntenna => ({
    ids,
    azimuthDeg: az,
    type: 'double-rhomboid',
    model: 'Double rhomboid, Type 2 (nested pair)',
    gainDbi: 18,
    takeOffDeg: 10,
    azimuthBeamwidthDeg: 15,
    geometry: 'DRH94/52.2/160/37.7/43',
  })),
];

/**
 * The antennas WRMI could use for a beam: those of that orientation whose stated frequency
 * coverage includes the frequency (the double rhomboids cover all frequencies). More than one
 * means the published facts do not say which is used.
 */
export function wrmiAntennasFor(azimuthDeg: number, freqMHz: number): WrmiAntenna[] {
  return WRMI_ANTENNAS.filter(
    (a) => a.azimuthDeg === azimuthDeg && (!a.rangeMHz || (freqMHz >= a.rangeMHz[0] && freqMHz <= a.rangeMHz[1])),
  );
}

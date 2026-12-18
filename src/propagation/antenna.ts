/**
 * Transmitting-antenna and power assumptions.
 *
 * Openly licensed schedules (EiBi) give the target area of each transmission but not the antenna,
 * azimuth or power. To use that information without inventing data, the model:
 *
 *  - uses the azimuth and power given by a source when available;
 *  - otherwise infers the beam direction from the target area (bearing from the transmitter to a
 *    representative point of the area, or the compass direction for codes such as "NE");
 *  - models international broadcasts with a generic curtain-array pattern and domestic or global
 *    services with a low-gain non-directional antenna;
 *  - assumes a nominal power by service type when the power is unknown.
 *
 * Every assumption is labelled in the results so the interface can say so. Reception outside the
 * main beam is never excluded: side and back radiation are modelled with a floor of −20 dB
 * relative to the main lobe (typical front-to-back ratio of screened HF curtain arrays,
 * ITU-R BS.705), so a station beamed elsewhere can still rank well if the ionosphere is favourable.
 */
import { bearingDiff, distanceKm, initialBearing, type LatLon } from '../geo/geodesy';
import { ITU_TO_ISO } from '../data/codes/countries';
import countryCenters from '../data/codes/country-centers.json';

export interface AntennaModel {
  kind: 'directional' | 'omni';
  /** Main-lobe gain, dBi. */
  gainDbi: number;
  /** Beam azimuth, degrees from north (directional only). */
  azimuthDeg?: number;
  /** Half-power (−3 dB) full beamwidth, degrees. */
  beamwidthDeg?: number;
  /** Lowest relative gain outside the main lobe, dB (negative). */
  floorDb?: number;
  /** Where the azimuth comes from. */
  basis: 'source' | 'target-area' | 'compass' | 'none';
}

export const DIRECTIONAL_GAIN_DBI = 17;
export const DIRECTIONAL_BEAMWIDTH_DEG = 50;
export const DIRECTIONAL_FLOOR_DB = -20;
export const OMNI_GAIN_DBI = 2;

/** Nominal powers (kW) used only when no source gives the transmitter power. */
export const ASSUMED_POWER_KW = { international: 100, domestic: 10, pirate: 0.1 } as const;

/** Approximate representative points of EiBi target-area codes (degrees). */
export const TARGET_POINTS: Record<string, LatLon> = {
  Af: { lat: 5, lon: 20 }, Am: { lat: 10, lon: -75 }, As: { lat: 35, lon: 95 },
  Car: { lat: 18, lon: -72 }, Cau: { lat: 42, lon: 45 }, CIS: { lat: 55, lon: 50 },
  CNA: { lat: 40, lon: -95 }, ENA: { lat: 40, lon: -78 }, Eu: { lat: 50, lon: 10 },
  FE: { lat: 35, lon: 120 }, In: { lat: 22, lon: 78 }, LAm: { lat: -10, lon: -60 },
  ME: { lat: 28, lon: 45 }, NAO: { lat: 45, lon: -35 }, Oc: { lat: -25, lon: 145 },
  SAO: { lat: -25, lon: -15 }, SEA: { lat: 10, lon: 105 }, SEE: { lat: 42, lon: 23 },
  Sib: { lat: 60, lon: 100 }, Tib: { lat: 31, lon: 88 }, WIO: { lat: -10, lon: 55 },
  WNA: { lat: 40, lon: -118 }, NAm: { lat: 40, lon: -95 }, SAm: { lat: -20, lon: -60 },
  CAm: { lat: 14, lon: -87 }, EAf: { lat: 0, lon: 36 }, WAf: { lat: 10, lon: -5 },
  NAf: { lat: 28, lon: 10 }, SAf: { lat: -25, lon: 25 }, CAf: { lat: 0, lon: 20 },
  EEu: { lat: 52, lon: 30 }, WEu: { lat: 47, lon: 3 }, NEu: { lat: 60, lon: 15 },
  SEu: { lat: 41, lon: 15 }, CEu: { lat: 50, lon: 15 }, SAs: { lat: 22, lon: 78 },
  CAs: { lat: 42, lon: 65 }, NAs: { lat: 60, lon: 100 }, EAs: { lat: 35, lon: 120 },
  WAs: { lat: 35, lon: 45 }, NIn: { lat: 28, lon: 78 }, SIn: { lat: 12, lon: 78 },
  NOc: { lat: 10, lon: 160 }, SOc: { lat: -35, lon: 160 }, EOc: { lat: -15, lon: -150 },
  WOc: { lat: -5, lon: 150 }, Tas: { lat: -42, lon: 147 },
};

const COMPASS: Record<string, number> = {
  N: 0, NNE: 22.5, NE: 45, ENE: 67.5, E: 90, ESE: 112.5, SE: 135, SSE: 157.5,
  S: 180, SSW: 202.5, SW: 225, WSW: 247.5, W: 270, WNW: 292.5, NW: 315, NNW: 337.5,
};

const centers = countryCenters as unknown as Record<string, [number, number]>;

/** Representative point for a target code (region or ITU country), if known. */
export function targetPoint(code: string): LatLon | null {
  if (TARGET_POINTS[code]) return TARGET_POINTS[code];
  const iso = ITU_TO_ISO[code];
  const c = iso ? centers[iso] : undefined;
  return c ? { lat: c[0], lon: c[1] } : null;
}

export interface TransmissionContext {
  tx: LatLon;
  /** Host country of the transmitter (ITU code). */
  txCountry: string;
  /** Home country of the broadcaster (ITU code). */
  homeCountry: string;
  target: string;
  category: string;
  azimuthDeg?: number;
  powerKw?: number;
}

export function inferAntenna(ctx: TransmissionContext): AntennaModel {
  const directional = (azimuthDeg: number, basis: AntennaModel['basis']): AntennaModel => ({
    kind: 'directional',
    gainDbi: DIRECTIONAL_GAIN_DBI,
    azimuthDeg,
    beamwidthDeg: DIRECTIONAL_BEAMWIDTH_DEG,
    floorDb: DIRECTIONAL_FLOOR_DB,
    basis,
  });
  const omni: AntennaModel = { kind: 'omni', gainDbi: OMNI_GAIN_DBI, basis: 'none' };

  if (ctx.azimuthDeg !== undefined && ctx.azimuthDeg >= 0) return directional(ctx.azimuthDeg, 'source');
  const t = ctx.target;
  if (COMPASS[t] !== undefined) return directional(COMPASS[t], 'compass');
  if (!t || t === 'Glo' || t === ctx.txCountry || t === ctx.homeCountry) return omni;
  const p = targetPoint(t);
  if (!p) return omni;
  // Regional services close to the transmitter (< 1500 km) are treated as non-directional.
  if (distanceKm(ctx.tx, p) < 1500) return omni;
  return directional(initialBearing(ctx.tx, p), 'target-area');
}

/** Gain (dBi) towards a bearing, using the parabolic main-lobe model of ITU-R antenna patterns. */
export function antennaGainToward(a: AntennaModel, bearingDeg: number): number {
  if (a.kind === 'omni' || a.azimuthDeg === undefined) return a.gainDbi;
  const off = bearingDiff(bearingDeg, a.azimuthDeg);
  const bw = a.beamwidthDeg ?? DIRECTIONAL_BEAMWIDTH_DEG;
  const rel = Math.max(a.floorDb ?? DIRECTIONAL_FLOOR_DB, -12 * (off / bw) ** 2);
  return a.gainDbi + rel;
}

export interface PowerAssumption {
  kw: number;
  assumed: boolean;
}

export function powerFor(ctx: TransmissionContext, antenna: AntennaModel): PowerAssumption {
  if (ctx.powerKw !== undefined && ctx.powerKw > 0) return { kw: ctx.powerKw, assumed: false };
  if (ctx.category === 'pirate') return { kw: ASSUMED_POWER_KW.pirate, assumed: true };
  const international =
    antenna.kind === 'directional' || ctx.homeCountry === 'CLA' || ctx.txCountry !== ctx.homeCountry;
  return { kw: international ? ASSUMED_POWER_KW.international : ASSUMED_POWER_KW.domestic, assumed: true };
}

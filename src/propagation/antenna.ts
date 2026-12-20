/**
 * Transmitting-antenna and power assumptions.
 *
 * Openly licensed schedules (EiBi) give the target area of each transmission but not the antenna,
 * azimuth or power. To use that information without inventing data, the model:
 *
 *  - uses the power, azimuth and antenna type given by a source when available (the HFCC
 *    schedule, matched to EiBi entries in src/data/hfcc-match.ts);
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
import { sitePowersForStation, type SitePower } from '../data/site-power';
import { antennaPatternForCode } from '../data/codes/antenna-codes';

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
  /** Radiates equally towards azimuthDeg and its opposite (a curtain without reflector). */
  bidirectional?: boolean;
  /** ITU designation of the antenna when a source gives it, e.g. "AHR(S)4/4/0.5". */
  designation?: string;
}

export const DIRECTIONAL_GAIN_DBI = 17;
export const DIRECTIONAL_BEAMWIDTH_DEG = 50;
export const DIRECTIONAL_FLOOR_DB = -20;
export const OMNI_GAIN_DBI = 2;
/**
 * A curtain without reflector sends the same main lobe forwards and backwards, so each lobe
 * carries half the power of the reflector version: 3 dB less gain.
 */
export const BIDIRECTIONAL_GAIN_DBI = DIRECTIONAL_GAIN_DBI - 3;

/**
 * Transmitter power when no source gives it: a typical value and a spread, by kind of service.
 *
 * The power is unknown, not merely imprecise, so it is described as a log-normal range rather
 * than a single number: `kw` is the median and `sigmaDb` the standard deviation in dB. The spread
 * is added to the day-to-day spread of the signal (see reception.ts), so a listing whose power is
 * unknown gets a less certain estimate instead of a confident one built on a guess.
 *
 *  - international: a directional (long-distance) or clandestine service. Shortwave broadcast
 *    transmitters for such services are mostly 50–500 kW: median 100 kW, ±5 dB (≈ 30–300 kW).
 *  - regional: a non-directional service (target within 1500 km, or the host country itself).
 *    These range from hobby and community stations of well under 1 kW to national services of
 *    100 kW or more: median 10 kW, ±10 dB (1–100 kW). Leasing a transmitter abroad says nothing
 *    about its size (1 kW private sites and 300 kW international sites both host foreign
 *    broadcasters), so relays use this class too unless their antenna is directional.
 *  - pirate: unlicensed stations, typically from a few watts to about 1 kW: median 0.1 kW, ±10 dB.
 */
export const POWER_PRIORS = {
  international: { kw: 100, sigmaDb: 5 },
  regional: { kw: 10, sigmaDb: 10 },
  pirate: { kw: 0.1, sigmaDb: 10 },
} as const;
export type PowerClass = keyof typeof POWER_PRIORS;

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
  /** Name of the station as written in the source, to match powers a site name ties to a broadcaster. */
  stationName?: string;
  target: string;
  category: string;
  azimuthDeg?: number;
  /** Power of this transmission given by the schedule (kW). */
  powerKw?: number;
  /** ITU reference antenna code given by the schedule, and its designation. */
  antennaCode?: number;
  antennaDesignation?: string;
  /** Id of the source of powerKw, azimuthDeg and the antenna (e.g. "hfcc"). */
  technicalSource?: string;
  /** Nominal transmitter powers written in the site's name in the source (see site-power.ts). */
  sitePowers?: readonly SitePower[];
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
  const hasAzimuth = ctx.azimuthDeg !== undefined && ctx.azimuthDeg >= 0;

  // An antenna documented by the source: its type says whether the beam has a direction.
  const pattern = ctx.antennaCode !== undefined ? antennaPatternForCode(ctx.antennaCode) : null;
  const designation = ctx.antennaDesignation ? { designation: ctx.antennaDesignation } : {};
  if (pattern === 'non-directional') return { ...omni, ...designation };
  if (pattern === 'bidirectional' && hasAzimuth)
    return { ...directional(ctx.azimuthDeg!, 'source'), gainDbi: BIDIRECTIONAL_GAIN_DBI, bidirectional: true, ...designation };
  if (pattern === 'directional' && hasAzimuth) return { ...directional(ctx.azimuthDeg!, 'source'), ...designation };
  // A directional antenna whose source gives no azimuth is handled like an undocumented one.

  if (hasAzimuth) return directional(ctx.azimuthDeg!, 'source');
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
  const off = a.bidirectional
    ? Math.min(bearingDiff(bearingDeg, a.azimuthDeg), bearingDiff(bearingDeg, a.azimuthDeg + 180))
    : bearingDiff(bearingDeg, a.azimuthDeg);
  const bw = a.beamwidthDeg ?? DIRECTIONAL_BEAMWIDTH_DEG;
  const rel = Math.max(a.floorDb ?? DIRECTIONAL_FLOOR_DB, -12 * (off / bw) ** 2);
  return a.gainDbi + rel;
}

/**
 * Where the power comes from:
 *  - 'schedule': the schedule gives the power of this transmission;
 *  - 'site-name': the site's name in the source documents the nominal power of its transmitters
 *    (of this broadcaster's transmitters, when the name ties a power to a broadcaster);
 *  - 'class-prior': nothing documents it; a typical range for the kind of service is assumed.
 */
export type PowerSource = 'schedule' | 'site-name' | 'class-prior';

export interface PowerAssumption {
  /** Power used for the median estimate (kW): documented, the middle of a documented range, or the median of an assumed range. */
  kw: number;
  /** True when no source gives the power of this transmission as a single value. */
  assumed: boolean;
  /** Uncertainty of the power (dB, one standard deviation); 0 when a single value is documented. */
  sigmaDb: number;
  source: PowerSource;
  /** The documented values behind `kw` (kW), for 'schedule' and 'site-name'. */
  documentedKw?: number[];
  /** For 'schedule': the id of the source that gives the power (e.g. "hfcc"), when known. */
  documentedBy?: string;
  /** For 'site-name': the broadcasters the site name ties these values to, when it does. */
  documentedFor?: string[];
  /** Which assumption applies (for 'class-prior' only). */
  powerClass?: PowerClass;
}

/**
 * Standard deviation (dB) of a power known only to lie between two documented values, taken as
 * uniformly distributed in dB between them: (range in dB) / √12.
 */
export function rangeSigmaDb(minKw: number, maxKw: number): number {
  return (10 * Math.log10(maxKw / minKw)) / Math.sqrt(12);
}

export function powerFor(ctx: TransmissionContext, antenna: AntennaModel): PowerAssumption {
  if (ctx.powerKw !== undefined && ctx.powerKw > 0)
    return {
      kw: ctx.powerKw,
      assumed: false,
      sigmaDb: 0,
      source: 'schedule',
      documentedKw: [ctx.powerKw],
      ...(ctx.technicalSource ? { documentedBy: ctx.technicalSource } : {}),
    };
  // Powers in the site name: those tied to this station's broadcaster, else those for the whole site.
  const named = sitePowersForStation(ctx.sitePowers, ctx.stationName ?? '');
  const site = named?.kw.filter((kw) => kw > 0) ?? [];
  if (named && site.length) {
    const lo = Math.min(...site);
    const hi = Math.max(...site);
    const scope = named.broadcasters ? { documentedFor: named.broadcasters } : {};
    // One documented value: used as it is. Several: any of them may be in use, so the middle of
    // the range in dB, with the spread of a uniform distribution over it.
    return lo === hi
      ? { kw: lo, assumed: false, sigmaDb: 0, source: 'site-name', documentedKw: site, ...scope }
      : { kw: Math.sqrt(lo * hi), assumed: true, sigmaDb: rangeSigmaDb(lo, hi), source: 'site-name', documentedKw: site, ...scope };
  }
  const cls: PowerClass =
    ctx.category === 'pirate'
      ? 'pirate'
      : antenna.kind === 'directional' || ctx.homeCountry === 'CLA'
        ? 'international'
        : 'regional';
  return { kw: POWER_PRIORS[cls].kw, assumed: true, sigmaDb: POWER_PRIORS[cls].sigmaDb, source: 'class-prior', powerClass: cls };
}

/**
 * Transmitting-antenna and power assumptions.
 *
 * Openly licensed schedules (EiBi) give the target area of each transmission but not the antenna,
 * azimuth or power. To use that information without inventing data, the model:
 *
 *  - uses the power, azimuth and antenna type given by a source when available (the HFCC
 *    schedule, matched to EiBi entries in src/data/hfcc-match.ts); when the antenna's ITU
 *    designation is a modelled type, its radiation pattern at the operating frequency
 *    (ITU-R BS.705-2, see antenna-pattern.ts and tx-gain.ts) replaces the generic patterns below
 *    and is evaluated by VOACAP at the take-off angle of each mode;
 *  - otherwise infers the beam direction from the target area (bearing from the transmitter to a
 *    representative point of the area, or the compass direction for codes such as "NE");
 *  - models international broadcasts with a generic curtain-array pattern and domestic or global
 *    services with a low-gain non-directional antenna;
 *  - when the power is unknown, uses the powers the schedule documents for the same broadcaster
 *    at the same site, else assumes a nominal power by service type.
 *
 * Every assumption is labelled in the results so the interface can say so. Reception outside the
 * main beam is never excluded: in the generic pattern, side and back radiation are modelled with
 * a floor of −20 dB relative to the main lobe (typical front-to-back ratio of screened HF curtain
 * arrays, ITU-R BS.705); documented patterns use the BS.705-2 floor (25 dB below the maximum).
 * A station beamed elsewhere can still rank well if the ionosphere is favourable.
 */
import { bearingDiff, distanceKm, initialBearing, type LatLon } from '../geo/geodesy';
import { ITU_TO_ISO } from '../data/codes/countries';
import countryCenters from '../data/codes/country-centers.json';
import { sitePowersForStation, type SitePower } from '../data/site-power';
import { antennaPatternForCode } from '../data/codes/antenna-codes';
import { txPattern, type PatternSpec } from './tx-gain';
import { TX_MODEL_PIECES } from './model-pieces';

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
  /**
   * Present when the gain comes from the documented antenna's BS.705-2 pattern (gainDbi is then
   * its maximum at the operating frequency, and beamwidthDeg and floorDb do not apply); absent
   * when the generic pattern above is assumed. azimuthDeg in the spec is the azimuth the pattern
   * is pointed at (documented or inferred, see basis), absent when the orientation is unknown
   * and the pattern is averaged over azimuth.
   */
  pattern?: PatternSpec & { freqMHz: number };
  /** Elevation of maximum radiation (deg), with a documented pattern. */
  maxElevationDeg?: number;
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
  /** Design frequency of the antenna (kHz) when it differs from the operating frequency, and slew (deg). */
  antennaDesignKhz?: number;
  antennaSlewDeg?: number;
  /** Operating frequency (MHz): needed to evaluate a documented antenna's pattern. */
  freqMHz?: number;
  /**
   * Powers (kW) the schedule documents for other transmissions of the same broadcaster from the
   * same site (see powerFor).
   */
  siblingPowersKw?: readonly number[];
  /** Uncertainty (dB) of a power inferred from those, measured on the data (siblingPowerIndex). */
  siblingPowerSigmaDb?: number;
  /** Id of the source of powerKw, azimuthDeg and the antenna (e.g. "hfcc"). */
  technicalSource?: string;
  /** Nominal transmitter powers written in the site's name in the source (see site-power.ts). */
  sitePowers?: readonly SitePower[];
  /**
   * Power levels (kW) at which the site's operator says its transmitters run, and the id of that
   * source (e.g. "wrmi"), when it documents them (see powerFor).
   */
  operatorPowersKw?: readonly number[];
  operatorPowerSource?: string;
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
  const designation = ctx.antennaDesignation ? { designation: ctx.antennaDesignation } : {};

  // The documented antenna's own pattern, pointed at azimuthDeg (or averaged over azimuth), when
  // its type is modelled; otherwise the generic model is kept.
  const documented = (m: AntennaModel, azimuthDeg?: number, slewDeg?: number): AntennaModel => {
    if (!TX_MODEL_PIECES.documentedPatterns || !ctx.antennaDesignation || !ctx.freqMHz) return m;
    // Without the azimuth average, an unoriented antenna is pointed where the source says (HFCC: 0).
    const az = azimuthDeg ?? (TX_MODEL_PIECES.orientationAverage ? undefined : Math.max(0, ctx.azimuthDeg ?? 0));
    const spec: PatternSpec = {
      designation: ctx.antennaDesignation,
      ...(ctx.antennaDesignKhz ? { designMHz: ctx.antennaDesignKhz / 1000 } : {}),
      ...(slewDeg ? { slewDeg } : {}),
      ...(az !== undefined ? { azimuthDeg: az } : {}),
    };
    const p = txPattern(spec, ctx.freqMHz);
    if (!p) return m;
    const { beamwidthDeg: _bw, floorDb: _floor, ...rest } = m;
    return { ...rest, gainDbi: p.maxGainDbi, maxElevationDeg: p.maxElevationDeg, pattern: { ...spec, freqMHz: ctx.freqMHz } };
  };

  // An antenna documented by the source: its type says whether the beam has a direction.
  const pattern = ctx.antennaCode !== undefined ? antennaPatternForCode(ctx.antennaCode) : null;
  if (pattern === 'non-directional') return documented({ ...omni, ...designation });
  if (pattern === 'bidirectional' && hasAzimuth)
    return documented(
      { ...directional(ctx.azimuthDeg!, 'source'), gainDbi: BIDIRECTIONAL_GAIN_DBI, bidirectional: true, ...designation },
      ctx.azimuthDeg,
    );
  if (pattern === 'directional' && hasAzimuth)
    return documented({ ...directional(ctx.azimuthDeg!, 'source'), ...designation }, ctx.azimuthDeg, ctx.antennaSlewDeg);
  // A directional antenna whose source gives no azimuth: the beam direction is inferred as for an
  // undocumented one, and its own pattern is pointed there; when no direction can be inferred,
  // its pattern is averaged over azimuth (every orientation equally likely).
  const pointed = (m: AntennaModel): AntennaModel => {
    if (pattern === null) return m;
    const bidirectional = pattern === 'bidirectional' ? { bidirectional: true } : {};
    return m.kind === 'directional'
      ? documented({ ...m, ...bidirectional, ...designation }, m.azimuthDeg)
      : documented({ ...m, ...designation });
  };

  if (hasAzimuth) return pointed(directional(ctx.azimuthDeg!, 'source'));
  const t = ctx.target;
  if (COMPASS[t] !== undefined) return pointed(directional(COMPASS[t], 'compass'));
  if (!t || t === 'Glo' || t === ctx.txCountry || t === ctx.homeCountry) return pointed(omni);
  const p = targetPoint(t);
  if (!p) return pointed(omni);
  // Regional services close to the transmitter (< 1500 km) are treated as non-directional.
  if (distanceKm(ctx.tx, p) < 1500) return pointed(omni);
  return pointed(directional(initialBearing(ctx.tx, p), 'target-area'));
}

/** A documented antenna's gain as VOACAP evaluates it, mode by mode (see tx-gain.ts). */
export interface VoacapTxGain {
  /** Identifies the pattern and frequency, to key VOACAP runs. */
  key: string;
  /** Gain (dBi) towards a path azimuth at a mode's take-off angle (degrees). */
  gainDbi(azimuthDeg: number, elevationDeg: number): number;
  /** Documented uncertainty of the gain (dB) towards a path azimuth and take-off angle. */
  sigmaDb(azimuthDeg: number, elevationDeg: number): number;
}

/** The pattern VOACAP should evaluate for this antenna, or null when the generic model applies (added after VOACAP). */
export function voacapTxGain(a: AntennaModel): VoacapTxGain | null {
  if (!a.pattern) return null;
  const p = txPattern(a.pattern, a.pattern.freqMHz);
  if (!p) return null;
  return { key: p.key, gainDbi: p.gainDbi, sigmaDb: p.sigmaDb };
}

/** Gain (dBi) towards a bearing, using the parabolic main-lobe model of ITU-R antenna patterns. */
export function antennaGainToward(a: AntennaModel, bearingDeg: number): number {
  // A documented pattern: its gain at the elevation of maximum radiation (VOACAP uses the take-off angle of each mode).
  if (a.pattern) {
    const p = txPattern(a.pattern, a.pattern.freqMHz);
    if (p) return p.gainDbi(bearingDeg, p.maxElevationDeg);
  }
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
 *  - 'same-broadcaster-site': inferred from the powers the schedule gives for other transmissions
 *    of the same broadcaster from the same site (see siblingPowerIndex);
 *  - 'operator': the site's operator documents the power levels its transmitters run at, and the
 *    transmission has no documented power of its own;
 *  - 'class-prior': nothing documents it; a typical range for the kind of service is assumed.
 */
export type PowerSource = 'schedule' | 'site-name' | 'same-broadcaster-site' | 'operator' | 'class-prior';

export interface PowerAssumption {
  /** Power used for the median estimate (kW): documented, the middle of a documented range, or the median of an assumed range. */
  kw: number;
  /** True when no source gives the power of this transmission as a single value. */
  assumed: boolean;
  /** Uncertainty of the power (dB, one standard deviation); 0 when a single value is documented. */
  sigmaDb: number;
  source: PowerSource;
  /** The documented values behind `kw` (kW), for 'schedule', 'site-name' and 'same-broadcaster-site'. */
  documentedKw?: number[];
  /** For 'schedule' and 'operator': the id of the source that gives the power (e.g. "hfcc"), when known. */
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
  // The levels at which the site's operator says its transmitters run, for a transmission whose own
  // power nobody documents. That a transmitter can run at a lower level says nothing about how
  // often it does, so they never replace a transmission's documented power (above). Several
  // levels: any may be in use, as with several powers in a site's name (below).
  const levels = TX_MODEL_PIECES.operatorPowerRange ? (ctx.operatorPowersKw?.filter((kw) => kw > 0) ?? []) : [];
  if (levels.length) {
    const lo = Math.min(...levels);
    const hi = Math.max(...levels);
    const by = ctx.operatorPowerSource ? { documentedBy: ctx.operatorPowerSource } : {};
    return lo === hi
      ? { kw: lo, assumed: false, sigmaDb: 0, source: 'operator', documentedKw: [lo], ...by }
      : { kw: Math.sqrt(lo * hi), assumed: true, sigmaDb: rangeSigmaDb(lo, hi), source: 'operator', documentedKw: [lo, hi], ...by };
  }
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
  // Powers documented for the same broadcaster at the same site: their median, with the larger of
  // the rule's measured error and the spread of the values (see siblingPowerIndex).
  const siblings = TX_MODEL_PIECES.siblingPower ? (ctx.siblingPowersKw?.filter((kw) => kw > 0) ?? []) : [];
  if (siblings.length) {
    const kw = medianKw(siblings);
    const sigmaDb = Math.max(
      ctx.siblingPowerSigmaDb ?? SIBLING_POWER_SIGMA_DB,
      rangeSigmaDb(Math.min(...siblings), Math.max(...siblings)),
    );
    return { kw, assumed: true, sigmaDb, source: 'same-broadcaster-site', documentedKw: [...siblings].sort((a, b) => a - b) };
  }
  const cls: PowerClass =
    ctx.category === 'pirate'
      ? 'pirate'
      : antenna.kind === 'directional' || ctx.homeCountry === 'CLA'
        ? 'international'
        : 'regional';
  return { kw: POWER_PRIORS[cls].kw, assumed: true, sigmaDb: POWER_PRIORS[cls].sigmaDb, source: 'class-prior', powerClass: cls };
}

/** Median of powers, taken in dB (the geometric mean of the middle two for an even count). */
export function medianKw(kws: readonly number[]): number {
  const a = [...kws].sort((x, y) => x - y);
  const n = a.length;
  return n % 2 ? a[(n - 1) / 2] : Math.sqrt(a[n / 2 - 1] * a[n / 2]);
}

/**
 * Uncertainty (dB) of a power inferred from the same broadcaster's other transmissions from the
 * same site: the r.m.s. error with which the median of the others reproduces each power the HFCC
 * schedule documents, leave-one-out over all broadcaster–site groups with two or more documented
 * transmissions. B26 schedule matched on 2026-12-20: 2858 transmissions in 186 groups, exact in
 * 87 %, r.m.s. 1.76 dB (largest spread within a group 8.8 dB). siblingPowerIndex recomputes it
 * for the data in use; this value is used when that is not possible.
 */
export const SIBLING_POWER_SIGMA_DB = 1.8;

export interface SiblingPowerIndex {
  /** Documented powers (kW) of the broadcaster's other transmissions from the site. */
  powersFor(stationId: number, siteId: number, entryId: number): number[];
  /** Leave-one-out r.m.s. error (dB) of the median rule over the data, or null with too few groups. */
  looRmsDb: number | null;
}

/**
 * Index of the powers a schedule source documents (technicalSource set, powerKw given) by
 * broadcaster and site. Only documented values enter; inferred powers never feed other inferences.
 */
export function siblingPowerIndex(
  entries: readonly { id: number; stationId: number; siteId: number; powerKw?: number; technicalSource?: string }[],
): SiblingPowerIndex {
  const groups = new Map<string, { id: number; kw: number }[]>();
  for (const e of entries) {
    if (!e.technicalSource || !(e.powerKw !== undefined && e.powerKw > 0) || e.siteId < 0) continue;
    const k = `${e.stationId}|${e.siteId}`;
    const g = groups.get(k);
    if (g) g.push({ id: e.id, kw: e.powerKw });
    else groups.set(k, [{ id: e.id, kw: e.powerKw }]);
  }
  let n = 0, sq = 0, multi = 0;
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    multi++;
    for (let i = 0; i < g.length; i++) {
      const others = g.filter((_, j) => j !== i).map((x) => x.kw);
      const err = 10 * Math.log10(g[i].kw / medianKw(others));
      sq += err * err;
      n++;
    }
  }
  return {
    powersFor(stationId, siteId, entryId) {
      return (groups.get(`${stationId}|${siteId}`) ?? []).filter((x) => x.id !== entryId).map((x) => x.kw);
    },
    looRmsDb: multi >= 20 ? Math.sqrt(sq / n) : null,
  };
}

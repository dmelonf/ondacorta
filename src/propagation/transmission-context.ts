/**
 * The description of a scheduled transmission that the antenna and power models work from
 * (antenna.ts), built the same way by the prediction worker and the command-line tools.
 */
import { OPERATOR_ANTENNA_TABLES, type OperatorAntennaTable } from '../data/operator-antennas';
import { factsByEntry, type TransmitterFact } from '../data/transmitter-facts';
import type { ScheduleData, ScheduleEntry, TransmitterSite } from '../data/types';
import { WRMI_EMAIL, WRMI_SITE, WRMI_SITE_KM } from '../data/wrmi-facility';
import { distanceKm } from '../geo/geodesy';
import { locationUsable } from '../ranking/certainty';
import {
  SIBLING_POWER_SIGMA_DB,
  siblingPowerIndex,
  type SiblingPowerIndex,
  type TransmissionContext,
} from './antenna';
import { TX_MODEL_PIECES } from './model-pieces';

/** Documented powers by broadcaster and site, computed once per schedule. */
const indexes = new WeakMap<ScheduleData, SiblingPowerIndex>();
export function siblingPowersOf(data: ScheduleData): SiblingPowerIndex {
  let ix = indexes.get(data);
  if (!ix) {
    ix = siblingPowerIndex(data.entries);
    indexes.set(data, ix);
  }
  return ix;
}

/**
 * Power levels documented by the operator of a site: for its Okeechobee site, the nominal power
 * WRMI gave for all its frequencies (src/data/wrmi-facility.ts, WRMI_EMAIL).
 */
const operatorCache = new WeakMap<TransmitterSite, { kw: readonly number[]; source: string } | null>();
function operatorPowers(site: TransmitterSite): { kw: readonly number[]; source: string } | null {
  let p = operatorCache.get(site);
  if (p === undefined) {
    p = site.precision === 'site' && distanceKm(site, WRMI_SITE) <= WRMI_SITE_KM ? { kw: [WRMI_EMAIL.nominalKw], source: 'wrmi' } : null;
    operatorCache.set(site, p);
  }
  return p;
}

/** The operator antenna tables that apply at a site in a season, computed once per site. */
const antennaTableCache = new WeakMap<TransmitterSite, Map<string, OperatorAntennaTable | null>>();
function operatorAntennaTable(site: TransmitterSite, season: string): OperatorAntennaTable | null {
  let bySeason = antennaTableCache.get(site);
  if (!bySeason) {
    bySeason = new Map();
    antennaTableCache.set(site, bySeason);
  }
  let t = bySeason.get(season);
  if (t === undefined) {
    t =
      site.precision === 'site'
        ? (OPERATOR_ANTENNA_TABLES.find((x) => x.season === season && distanceKm(site, x.site) <= x.siteKm) ?? null)
        : null;
    bySeason.set(season, t);
  }
  return t;
}

/**
 * The antenna the site's operator assigns to the transmission's frequency
 * (src/data/operator-antennas.ts), replacing the schedule's antenna and azimuth: it describes the
 * physical transmitter, whatever programme it carries.
 */
function operatorAntennaContext(data: ScheduleData, site: TransmitterSite, e: ScheduleEntry): Partial<TransmissionContext> | null {
  if (!TX_MODEL_PIECES.operatorAntennas || !data.season) return null;
  const table = operatorAntennaTable(site, data.season.code);
  const a = table?.assignments.find((x) => x.khz === Math.round(e.khz));
  if (!table || !a) return null;
  return {
    azimuthDeg: a.azimuthDeg,
    antennaCode: undefined,
    antennaDesignation: undefined,
    antennaDesignKhz: undefined,
    antennaSlewDeg: undefined,
    antennaClass: 'directional',
    azimuthCandidatesDeg: undefined,
    operatorAntenna: { model: a.model, source: table.source, transmitter: a.transmitter },
  };
}

/**
 * What a cited fact (src/data/transmitter-facts.ts) adds to a transmission's context: only what
 * the schedule leaves open. Its power, or the kind of service that sets the assumed power, when
 * the schedule gives none; its antenna when the schedule names no antenna and gives no azimuth. A
 * fact's single azimuth is used as the schedule's would be; disputed azimuths are kept together
 * (azimuthCandidatesDeg); a BS.705 designation brings its calculated pattern. A directional
 * antenna without a documented azimuth adds nothing: the generic rule infers the beam.
 */
function citedContext(fact: TransmitterFact, e: ScheduleEntry): Partial<TransmissionContext> {
  const out: Partial<TransmissionContext> = {};
  if (e.powerKw === undefined) {
    if (fact.power) out.citedPower = { ...fact.power, id: fact.id };
    else if (fact.powerClass) out.citedPowerClass = { cls: fact.powerClass, id: fact.id };
  }
  const a = fact.antenna;
  if (!a || e.antennaCode !== undefined || e.azimuthDeg !== undefined) return out;
  if (a.kind === 'non-directional') return { ...out, antennaClass: 'non-directional' };
  const antennaClass = a.bidirectional ? 'bidirectional' : 'directional';
  const designation = a.designation
    ? { antennaDesignation: a.designation, ...(a.designKhz ? { antennaDesignKhz: a.designKhz } : {}) }
    : {};
  const az = a.azimuthsDeg ?? [];
  if (az.length > 1) return { ...out, antennaClass, azimuthCandidatesDeg: az };
  if (az.length === 1) return { ...out, antennaClass, azimuthDeg: az[0], ...designation };
  return out;
}

/** The context of an entry, or null without a usable transmitter location (never a guessed one). */
export function transmissionContext(data: ScheduleData, e: ScheduleEntry): TransmissionContext | null {
  const site = e.siteId >= 0 ? data.sites[e.siteId] : undefined;
  if (!site || !locationUsable(site)) return null;
  const station = data.stations[e.stationId];
  const siblings = siblingPowersOf(data);
  const siblingPowersKw = e.powerKw === undefined ? siblings.powersFor(e.stationId, e.siteId, e.id) : [];
  const operator = operatorPowers(site);
  const fact = TX_MODEL_PIECES.citedFacts ? factsByEntry(data).get(e.id) : undefined;
  return {
    tx: { lat: site.lat, lon: site.lon },
    txCountry: site.country,
    homeCountry: station.country,
    stationName: station.name,
    target: e.target,
    category: e.category,
    azimuthDeg: e.azimuthDeg,
    powerKw: e.powerKw,
    sitePowers: site.nominalPowers,
    antennaCode: e.antennaCode,
    antennaDesignation: e.antennaCode !== undefined ? data.antennas?.[e.antennaCode] : undefined,
    ...(e.antennaDesignKhz !== undefined ? { antennaDesignKhz: e.antennaDesignKhz } : {}),
    ...(e.antennaSlewDeg !== undefined ? { antennaSlewDeg: e.antennaSlewDeg } : {}),
    freqMHz: e.khz / 1000,
    technicalSource: e.technicalSource,
    ...(siblingPowersKw.length
      ? { siblingPowersKw, siblingPowerSigmaDb: siblings.looRmsDb ?? SIBLING_POWER_SIGMA_DB }
      : {}),
    ...(operator ? { operatorPowersKw: operator.kw, operatorPowerSource: operator.source } : {}),
    ...(fact ? citedContext(fact, e) : {}),
    ...operatorAntennaContext(data, site, e),
  };
}

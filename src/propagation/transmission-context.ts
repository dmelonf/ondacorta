/**
 * The description of a scheduled transmission that the antenna and power models work from
 * (antenna.ts), built the same way by the prediction worker and the command-line tools.
 */
import type { ScheduleData, ScheduleEntry, TransmitterSite } from '../data/types';
import { WRMI_SITE, WRMI_SITE_KM, WRMI_TRANSMITTERS } from '../data/wrmi-facility';
import { distanceKm } from '../geo/geodesy';
import { locationUsable } from '../ranking/certainty';
import { SIBLING_POWER_SIGMA_DB, siblingPowerIndex, type SiblingPowerIndex, type TransmissionContext } from './antenna';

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
 * Power levels documented by the operator of a site: WRMI's technical page for its Okeechobee site
 * (src/data/wrmi-facility.ts).
 */
const operatorCache = new WeakMap<TransmitterSite, { kw: readonly number[]; source: string } | null>();
function operatorPowers(site: TransmitterSite): { kw: readonly number[]; source: string } | null {
  let p = operatorCache.get(site);
  if (p === undefined) {
    p = site.precision === 'site' && distanceKm(site, WRMI_SITE) <= WRMI_SITE_KM ? { kw: WRMI_TRANSMITTERS.operatingKw, source: 'wrmi' } : null;
    operatorCache.set(site, p);
  }
  return p;
}

/** The context of an entry, or null without a usable transmitter location (never a guessed one). */
export function transmissionContext(data: ScheduleData, e: ScheduleEntry): TransmissionContext | null {
  const site = e.siteId >= 0 ? data.sites[e.siteId] : undefined;
  if (!site || !locationUsable(site)) return null;
  const station = data.stations[e.stationId];
  const siblings = siblingPowersOf(data);
  const siblingPowersKw = e.powerKw === undefined ? siblings.powersFor(e.stationId, e.siteId, e.id) : [];
  const operator = operatorPowers(site);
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
  };
}

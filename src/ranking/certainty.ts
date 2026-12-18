/**
 * How certain a listing is, kept separate from how well it would be received.
 *
 * The reception estimate answers "if this transmitter is on air, how well would I hear it?".
 * Two other questions come first, and the schedule data can only partly answer them:
 *
 *  - Is it on air? EiBi marks some transmissions as irregular ("irr", "tent", "test"), and notes
 *    the month a transmission was last confirmed by a listener. Listings without a confirmation
 *    for a long time are often stations that have closed.
 *  - Where is the transmitter? Without its location there is no propagation path to compute.
 *
 * Listings that fail either test are hidden by default and shown on request, with a label. They
 * are never given an invented location or a penalty on their reception estimate.
 */
import type { ScheduleEntry, TransmitterSite } from '../data/types';
import { cachedDaySpec } from '../schedule/occurrence';

/**
 * A country-level location is used for propagation only if every listed site of that country
 * lies within this distance of the assumed position. At typical shortwave distances that keeps
 * the path-length error within roughly one hop.
 */
export const MAX_APPROX_RADIUS_KM = 500;

/** A listing whose most recent confirmed log is older than this is "unconfirmed". */
export const UNCONFIRMED_AFTER_MONTHS = 24;

export type OnAirStatus = 'scheduled' | 'irregular' | 'unconfirmed';

/** True if the transmitter location is known well enough to compute a propagation path. */
export function locationUsable(site: TransmitterSite | undefined): boolean {
  if (!site) return false;
  if (site.precision === 'site') return true;
  return site.precision === 'country' && site.radiusKm !== undefined && site.radiusKm <= MAX_APPROX_RADIUS_KM;
}

/** Months between a "YYYY-MM" month and the month of `now` (UTC). */
function monthsSince(yyyyMm: string, now: Date): number {
  const [y, m] = yyyyMm.split('-').map(Number);
  if (!y || !m) return 0;
  return (now.getUTCFullYear() - y) * 12 + (now.getUTCMonth() + 1 - m);
}

export function onAirStatus(e: ScheduleEntry, now: Date): OnAirStatus {
  if (cachedDaySpec(e.days).kind === 'irregular') return 'irregular';
  if (e.lastHeard && monthsSince(e.lastHeard, now) > UNCONFIRMED_AFTER_MONTHS) return 'unconfirmed';
  return 'scheduled';
}

/** Listings shown by default: regular schedule, recently confirmed and a usable location. */
export function isCertain(e: ScheduleEntry, site: TransmitterSite | undefined, now: Date): boolean {
  return onAirStatus(e, now) === 'scheduled' && locationUsable(site);
}

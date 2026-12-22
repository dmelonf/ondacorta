import type { AppliedScheduleCorrection } from './schedule-corrections';
import type { AppliedSiteCorrection } from './site-corrections';
import type { SuspensionReport } from './suspension-check';

/** Shape of public/data/meta.json: provenance and freshness of the published datasets. */
export interface UpdateStatus {
  status?: 'ok' | 'failed';
  updatedAt?: string;
  lastAttempt?: string;
  lastError?: string;
}

export interface DataMeta {
  formatVersion: 1;
  schedule?: UpdateStatus & {
    season?: string;
    seasonStart?: string;
    seasonEnd?: string;
    sources?: string[];
    entries?: number;
    /**
     * Transmitter parameters from the HFCC schedule: whether they could be added, and to how many
     * entries. When the HFCC files could not be used, `retained` entries kept the parameters of
     * the previously published dataset, which were retrieved at `retainedFrom`.
     */
    hfcc?: UpdateStatus & { matched?: number; retained?: number; retainedFrom?: string };
    /**
     * WRMI's own schedule (wrmi-merge.ts): the season and effective date of its grid, what it
     * changed in the EiBi entries of WRMI's site, and how many of its relays changed since the
     * previous update. When the spreadsheet could not be used, the extract of the previous update
     * (retrieved at `retainedFrom`) was applied again if it is for the same season.
     */
    wrmi?: UpdateStatus & {
      season?: string;
      effective?: string;
      added?: number;
      corrected?: number;
      confirmed?: number;
      trimmed?: number;
      removed?: number;
      /** WRMI relays not applied because EiBi's entry was logged after the relay's table was dated. */
      superseded?: number;
      /** WRMI relays not applied because their Eastern Time period had ended (US clock change). */
      expired?: number;
      azimuths?: number;
      changes?: number;
      retainedFrom?: string;
    };
    /** EiBi site coordinates replaced by corrected ones (src/data/site-corrections.ts), with their evidence. */
    siteCorrections?: AppliedSiteCorrection[];
    /** EiBi entries corrected from a regulator's or operator's evidence (src/data/schedule-corrections.ts). */
    scheduleCorrections?: AppliedScheduleCorrection[];
    /** Documented suspensions and their state in this build (src/data/suspensions.ts, suspension-check.ts). */
    suspensions?: SuspensionReport[];
  };
  spaceWeather?: UpdateStatus;
}

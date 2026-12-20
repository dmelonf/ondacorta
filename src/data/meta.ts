import type { AppliedSiteCorrection } from './site-corrections';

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
    /** EiBi site coordinates replaced by corrected ones (src/data/site-corrections.ts), with their evidence. */
    siteCorrections?: AppliedSiteCorrection[];
  };
  spaceWeather?: UpdateStatus;
}

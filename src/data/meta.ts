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
  };
  spaceWeather?: UpdateStatus;
}

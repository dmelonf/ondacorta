/**
 * Prediction host: owns the schedule, the space-weather snapshot and the propagation model, and
 * answers rank/forecast requests. Independent of the Worker API so it can be tested in Node.
 */
import { DATA_PATHS } from '../config/app';
import { decodeSchedule, type ScheduleFile } from '../data/schedule-file';
import type { ScheduleData, ScheduleEntry } from '../data/types';
import { inferAntenna, powerFor, type TransmissionContext } from '../propagation/antenna';
import {
  NOISE_ENVIRONMENTS,
  ReceptionModel,
  estimateFromReference,
  type NoiseEnvironment,
  type ReferencePrediction,
} from '../propagation/reception';
import { parseIonoMonth } from '../propagation/voacap';
import { locationUsable } from '../ranking/certainty';
import { activeTransmissions, groupProgrammes, toRanked, type RankedTransmission } from '../ranking/rank';
import { occurrencesBetween } from '../schedule/occurrence';
import { kpAt, solarIndexFor, type SpaceWeatherSnapshot } from '../spaceweather';
import type {
  ForecastHour,
  ForecastRequest,
  ForecastResponse,
  RankRequest,
  RankResponse,
  TransmissionAssumptions,
} from './protocol';

export type BinaryLoader = (path: string) => Promise<ArrayBuffer>;
export type JsonLoader = <T>(path: string) => Promise<T>;

const HOUR = 3600_000;

/** The parts of the hour starting at hourStart when an entry is on, as fractions of the hour. */
function hourSpans(e: ScheduleEntry, hourStart: number): [number, number][] {
  return occurrencesBetween(e, new Date(hourStart), 1).map((o) => [
    Math.max(0, (o.start.getTime() - hourStart) / HOUR),
    Math.min(1, (o.end.getTime() - hourStart) / HOUR),
  ]);
}

/** The parts of sorted, merged intervals `from` not covered by sorted, merged intervals `cut`. */
function subtractSpans(from: [number, number][], cut: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const [a, b] of from) {
    let pos = a;
    for (const [c, d] of cut) {
      if (d <= pos || c >= b) continue;
      if (c > pos) out.push([pos, c]);
      pos = Math.max(pos, d);
    }
    if (pos < b) out.push([pos, b]);
  }
  return out;
}

/** Sorts intervals and joins those that overlap or touch. */
function mergeSpans(spans: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const [a, b] of [...spans].sort((x, y) => x[0] - y[0])) {
    if (b <= a) continue;
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

export class EngineHost {
  data: ScheduleData | null = null;
  spaceWeather: SpaceWeatherSnapshot | null = null;
  private readonly model = new ReceptionModel();
  private readonly cache = new Map<string, ReferencePrediction>();

  constructor(
    private readonly loadJson: JsonLoader,
    private readonly loadBinary: BinaryLoader,
  ) {}

  async init(): Promise<void> {
    const [file, sw] = await Promise.all([
      this.loadJson<ScheduleFile>(DATA_PATHS.schedule),
      this.loadJson<SpaceWeatherSnapshot>(DATA_PATHS.spaceWeather).catch(() => null),
    ]);
    this.data = decodeSchedule(file);
    this.spaceWeather = sw;
  }

  /** For tests and tooling: provide already-loaded inputs. */
  setInputs(data: ScheduleData, sw: SpaceWeatherSnapshot | null): void {
    this.data = data;
    this.spaceWeather = sw;
    this.cache.clear();
  }

  private async ensureMonth(month: number): Promise<void> {
    if (this.model.hasMonth(month)) return;
    const buf = await this.loadBinary(DATA_PATHS.iono(month));
    this.model.addMonth(parseIonoMonth(buf));
  }

  private context(e: ScheduleEntry): TransmissionContext | null {
    const data = this.data!;
    const site = e.siteId >= 0 ? data.sites[e.siteId] : undefined;
    // No propagation path without a usable transmitter location (never a guessed one).
    if (!site || !locationUsable(site)) return null;
    return {
      tx: { lat: site.lat, lon: site.lon },
      txCountry: site.country,
      homeCountry: data.stations[e.stationId].country,
      stationName: data.stations[e.stationId].name,
      target: e.target,
      category: e.category,
      azimuthDeg: e.azimuthDeg,
      powerKw: e.powerKw,
      sitePowers: site.nominalPowers,
    };
  }

  assumptionsFor(e: ScheduleEntry): TransmissionAssumptions | null {
    const ctx = this.context(e);
    if (!ctx) return null;
    const antenna = inferAntenna(ctx);
    return { antenna, power: powerFor(ctx, antenna) };
  }

  private reference(
    siteId: number,
    rx: { lat: number; lon: number },
    month: number,
    ssn: number,
    utcHour: number,
    freqsMHz: number[],
    noise: NoiseEnvironment,
  ): ReferencePrediction {
    const site = this.data!.sites[siteId];
    const key = [siteId, rx.lat.toFixed(3), rx.lon.toFixed(3), month, ssn, utcHour, noise, freqsMHz.join(',')].join('|');
    let ref = this.cache.get(key);
    if (!ref) {
      ref = this.model.reference({
        tx: { lat: site.lat, lon: site.lon },
        rx,
        month,
        ssn,
        utcHour,
        freqsMHz,
        noiseDbwAt3MHz: NOISE_ENVIRONMENTS[noise],
      });
      if (this.cache.size > 4000) this.cache.clear();
      this.cache.set(key, ref);
    }
    return ref;
  }

  async rank(req: RankRequest): Promise<RankResponse> {
    const t0 = performance.now();
    const data = this.data;
    if (!data) throw new Error('not initialised');
    const time = new Date(req.timeMs);
    const month = time.getUTCMonth() + 1;
    await this.ensureMonth(month);
    const solar = solarIndexFor(time, this.spaceWeather);
    // Quarter-hour resolution keeps results stable for caching while following the day cycle.
    const utcHour = Math.round((time.getUTCHours() + time.getUTCMinutes() / 60) * 4) / 4;

    const active = activeTransmissions(data, {
      time,
      includeOther: req.includeOther,
      includeUncertain: req.includeUncertain === true,
    });
    const bySite = new Map<number, number[]>();
    for (const a of active) {
      if (!a.locationKnown) continue;
      const f = bySite.get(a.entry.siteId) ?? [];
      f.push(a.entry.khz / 1000);
      bySite.set(a.entry.siteId, f);
    }
    const refs = new Map<number, ReferencePrediction>();
    for (const [siteId, freqs] of bySite) {
      const uniq = [...new Set(freqs)].sort((a, b) => a - b);
      refs.set(siteId, this.reference(siteId, req.rx, month, solar.r12, utcHour, uniq, req.noise));
    }
    const assumptions: Record<number, TransmissionAssumptions> = {};
    const ranked: RankedTransmission[] = active.map((a) => {
      const as = this.assumptionsFor(a.entry);
      const ref = refs.get(a.entry.siteId);
      if (!as || !ref) return toRanked(a, null);
      assumptions[a.entry.id] = as;
      return toRanked(a, estimateFromReference(ref, a.entry.khz / 1000, as.antenna, as.power));
    });
    return {
      type: 'rank',
      reqId: req.reqId,
      timeMs: req.timeMs,
      programmes: groupProgrammes(ranked, data),
      assumptions,
      solar,
      kp: kpAt(time, this.spaceWeather),
      kpSeries: this.spaceWeather ? { retrievedAt: this.spaceWeather.retrievedAt, kp: this.spaceWeather.kp } : null,
      elapsedMs: performance.now() - t0,
    };
  }

  /**
   * 24 hourly predictions for one frequency of a programme.
   *
   * The parts of an hour on air are those covered by any entry of the same station, frequency and
   * language(s), the same rule the station card uses to follow back-to-back entries (EiBi often
   * splits one broadcast into several slots, sometimes from different transmitter sites). They
   * are given as fractions of the hour, so a half-hour slot fills half of its bar: a station that
   * alternates two languages every 30 minutes is on air in both, for half of each hour. That
   * hour's prediction, at its middle, comes from an entry on air during it: the selected one if
   * it is, otherwise one from the same site, otherwise one with a known site. Off-air hours use
   * the selected entry, to show how the frequency would be heard if it were on air.
   *
   * The parts of the hour when the station uses the same frequency for another language (same
   * station, frequency and category, as in the "Idiomas en … kHz" list) are given separately,
   * so the page can tell them apart from silence.
   */
  async forecast(req: ForecastRequest): Promise<ForecastResponse> {
    const data = this.data;
    if (!data) throw new Error('not initialised');
    const e = data.entries[req.entryId];
    const langs = e.languages.join(',');
    const programme = data.entries.filter(
      (s) => s.stationId === e.stationId && s.khz === e.khz && s.languages.join(',') === langs,
    );
    const otherLanguages = data.entries.filter(
      (s) =>
        s.stationId === e.stationId &&
        s.khz === e.khz &&
        s.category === e.category &&
        s.languages.length > 0 &&
        s.languages.join(',') !== langs,
    );
    const first = Math.floor(req.fromMs / HOUR) * HOUR;
    const hours: ForecastHour[] = [];
    for (let i = 0; i < 24; i++) {
      const hourStart = first + i * HOUR;
      const t = new Date(hourStart + HOUR / 2);
      const onAirNow = programme.filter((s) => hourSpans(s, hourStart).length > 0);
      const onAirSpans = mergeSpans(onAirNow.flatMap((s) => hourSpans(s, hourStart)));
      const otherLanguageSpans = subtractSpans(
        mergeSpans(otherLanguages.flatMap((s) => hourSpans(s, hourStart))),
        onAirSpans,
      );
      const src = onAirNow.includes(e)
        ? e
        : (onAirNow.find((s) => s.siteId === e.siteId) ?? onAirNow.find((s) => this.assumptionsFor(s)) ?? onAirNow[0] ?? e);
      const onAir = onAirSpans.length > 0;
      const as = this.assumptionsFor(src);
      if (!as) {
        hours.push({ timeMs: hourStart, onAir, onAirSpans, otherLanguageSpans, snrDb: null, quality: null });
        continue;
      }
      const month = t.getUTCMonth() + 1;
      await this.ensureMonth(month);
      const solar = solarIndexFor(t, this.spaceWeather);
      const utcHour = t.getUTCHours() + 0.5;
      const ref = this.reference(src.siteId, req.rx, month, solar.r12, utcHour, [e.khz / 1000], req.noise);
      const est = estimateFromReference(ref, e.khz / 1000, as.antenna, as.power);
      hours.push({
        timeMs: hourStart,
        onAir,
        onAirSpans,
        otherLanguageSpans,
        snrDb: est && Number.isFinite(est.snrDb) ? est.snrDb : null,
        quality: est ? est.quality : null,
      });
    }
    return { type: 'forecast', reqId: req.reqId, entryId: req.entryId, hours };
  }
}

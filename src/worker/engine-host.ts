/**
 * Prediction host: owns the schedule, the space-weather snapshot and the propagation model, and
 * answers rank/forecast requests. Independent of the Worker API so it can be tested in Node.
 */
import { DATA_PATHS } from '../config/app';
import { decodeSchedule, type ScheduleFile } from '../data/schedule-file';
import type { ScheduleData, ScheduleEntry } from '../data/types';
import { inferAntenna, powerFor, voacapTxGain, type VoacapTxGain } from '../propagation/antenna';
import { transmissionContext } from '../propagation/transmission-context';
import { hmF2SigmaKm } from '../propagation/tx-gain';
import {
  NOISE_ENVIRONMENTS,
  ReceptionModel,
  estimateFromReference,
  type NoiseEnvironment,
  type ReferencePrediction,
  type TxGainInput,
} from '../propagation/reception';
import { parseIonoMonth } from '../propagation/voacap';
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

  assumptionsFor(e: ScheduleEntry): TransmissionAssumptions | null {
    const ctx = transmissionContext(this.data!, e);
    if (!ctx) return null;
    const antenna = inferAntenna(ctx);
    return { antenna, power: powerFor(ctx, antenna) };
  }

  /**
   * One VOACAP run at 1 kW from a site to the receiver, for a set of frequencies; frequencies in
   * `gains` use that documented antenna pattern, the others an isotropic antenna.
   */
  private reference(
    siteId: number,
    rx: { lat: number; lon: number },
    month: number,
    ssn: number,
    utcHour: number,
    freqsMHz: number[],
    noise: NoiseEnvironment,
    gains: ReadonlyMap<number, VoacapTxGain> = new Map(),
  ): ReferencePrediction {
    const site = this.data!.sites[siteId];
    const freqKeys = freqsMHz.map((f) => (gains.has(f) ? `${f}:${gains.get(f)!.key}` : String(f)));
    const key = [siteId, rx.lat.toFixed(3), rx.lon.toFixed(3), month, ssn, utcHour, noise, freqKeys.join(',')].join('|');
    let ref = this.cache.get(key);
    if (!ref) {
      const tx = { lat: site.lat, lon: site.lon };
      // Day-to-day spread of the reflection height above the transmitter at this hour (tx-gain.ts).
      const sigmaHKm = hmF2SigmaKm(tx, month, utcHour);
      const txGains = new Map<number, TxGainInput>();
      for (const [f, g] of gains) txGains.set(f, { key: g.key, gainDbi: g.gainFn(sigmaHKm) });
      ref = this.model.reference({
        tx,
        rx,
        month,
        ssn,
        utcHour,
        freqsMHz,
        noiseDbwAt3MHz: NOISE_ENVIRONMENTS[noise],
        txGains,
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
    // One VOACAP run per site covers all its frequencies. Transmissions with a documented antenna
    // need their own pattern in the run; when two transmissions share a site and a frequency with
    // different antennas, the second goes into a further run ("layer") of that site.
    const assumptions: Record<number, TransmissionAssumptions> = {};
    const gainOf = new Map<number, VoacapTxGain | null>();
    const bySite = new Map<number, Map<number, (VoacapTxGain | null)[]>>();
    for (const a of active) {
      if (!a.locationKnown) continue;
      const as = this.assumptionsFor(a.entry);
      if (!as) continue;
      assumptions[a.entry.id] = as;
      const g = voacapTxGain(as.antenna);
      gainOf.set(a.entry.id, g);
      const byFreq = bySite.get(a.entry.siteId) ?? new Map<number, (VoacapTxGain | null)[]>();
      const f = a.entry.khz / 1000;
      const list = byFreq.get(f) ?? [];
      if (!list.some((x) => (x?.key ?? null) === (g?.key ?? null))) list.push(g);
      byFreq.set(f, list);
      bySite.set(a.entry.siteId, byFreq);
    }
    const refs = new Map<number, ReferencePrediction[]>();
    for (const [siteId, byFreq] of bySite) {
      const layers = Math.max(...[...byFreq.values()].map((l) => l.length));
      const runs: ReferencePrediction[] = [];
      for (let i = 0; i < layers; i++) {
        const freqs: number[] = [];
        const gains = new Map<number, VoacapTxGain>();
        for (const [f, list] of byFreq) {
          if (i >= list.length) continue;
          freqs.push(f);
          if (list[i]) gains.set(f, list[i]!);
        }
        freqs.sort((a, b) => a - b);
        runs.push(this.reference(siteId, req.rx, month, solar.r12, utcHour, freqs, req.noise, gains));
      }
      refs.set(siteId, runs);
    }
    const ranked: RankedTransmission[] = active.map((a) => {
      const as = assumptions[a.entry.id];
      if (!as) return toRanked(a, null);
      const f = a.entry.khz / 1000;
      const key = gainOf.get(a.entry.id)?.key ?? null;
      const layer = bySite.get(a.entry.siteId)!.get(f)!.findIndex((x) => (x?.key ?? null) === key);
      const ref = refs.get(a.entry.siteId)![layer];
      return toRanked(a, estimateFromReference(ref, f, as.antenna, as.power));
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
   * category, in any language: what a listener tuned to that frequency hears. This follows
   * back-to-back entries (EiBi often splits one broadcast into several slots, sometimes from
   * different transmitter sites) and language changes (the "Idiomas en … kHz" list). They are
   * given as fractions of the hour, so a half-hour slot fills half of its bar.
   *
   * That hour's prediction, at its middle, comes from an entry on air during it: the selected one
   * if it is; otherwise one of the same programme (same languages), else one in another language;
   * among those, one from the selected entry's site, else one with a known site. Off-air hours use
   * the selected entry, to show how the frequency would be heard if it were on air.
   */
  async forecast(req: ForecastRequest): Promise<ForecastResponse> {
    const data = this.data;
    if (!data) throw new Error('not initialised');
    const e = data.entries[req.entryId];
    const langs = e.languages.join(',');
    const carrier = data.entries.filter((s) => s.stationId === e.stationId && s.khz === e.khz && s.category === e.category);
    const pick = (xs: ScheduleEntry[]) =>
      xs.find((s) => s.siteId === e.siteId) ?? xs.find((s) => this.assumptionsFor(s)) ?? xs[0];
    const first = Math.floor(req.fromMs / HOUR) * HOUR;
    const hours: ForecastHour[] = [];
    for (let i = 0; i < 24; i++) {
      const hourStart = first + i * HOUR;
      const t = new Date(hourStart + HOUR / 2);
      const onAirNow = carrier.filter((s) => hourSpans(s, hourStart).length > 0);
      const onAirSpans = mergeSpans(onAirNow.flatMap((s) => hourSpans(s, hourStart)));
      const src = onAirNow.includes(e)
        ? e
        : (pick(onAirNow.filter((s) => s.languages.join(',') === langs)) ?? pick(onAirNow) ?? e);
      const onAir = onAirSpans.length > 0;
      const as = this.assumptionsFor(src);
      if (!as) {
        hours.push({ timeMs: hourStart, onAir, onAirSpans, snrDb: null, quality: null });
        continue;
      }
      const month = t.getUTCMonth() + 1;
      await this.ensureMonth(month);
      const solar = solarIndexFor(t, this.spaceWeather);
      const utcHour = t.getUTCHours() + 0.5;
      const g = voacapTxGain(as.antenna);
      const f = e.khz / 1000;
      const ref = this.reference(src.siteId, req.rx, month, solar.r12, utcHour, [f], req.noise, g ? new Map([[f, g]]) : undefined);
      const est = estimateFromReference(ref, f, as.antenna, as.power);
      hours.push({
        timeMs: hourStart,
        onAir,
        onAirSpans,
        snrDb: est && Number.isFinite(est.snrDb) ? est.snrDb : null,
        quality: est ? est.quality : null,
      });
    }
    return { type: 'forecast', reqId: req.reqId, entryId: req.entryId, hours };
  }
}

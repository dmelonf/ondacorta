/**
 * Prediction host: owns the schedule, the space-weather snapshot and the propagation model, and
 * answers rank/forecast requests. Independent of the Worker API so it can be tested in Node.
 */
import { DATA_PATHS } from '../config/app';
import { decodeSchedule, type ScheduleFile } from '../data/schedule-file';
import { isSuspended } from '../data/suspensions';
import type { ScheduleData, ScheduleEntry } from '../data/types';
import { inferAntenna, powerFor, voacapTxGain, type AntennaModel, type VoacapTxGain } from '../propagation/antenna';
import { transmissionContext } from '../propagation/transmission-context';
import { computeCoverageChunk, type CoverageJob } from '../propagation/coverage';
import { emptyResult, mergeChunk, nodeCount, nodeLatLon, type CoverageGridResult, type GridSpec } from '../propagation/coverage-grid';
import {
  NOISE_ENVIRONMENTS,
  ReceptionModel,
  estimateFromReference,
  qualityBars,
  type NoiseEnvironment,
  type ReceptionEstimate,
  type ReferencePrediction,
  type TxGainInput,
} from '../propagation/reception';
import { parseIonoMonth } from '../propagation/voacap';
import { locationUsable } from '../ranking/certainty';
import { activeTransmissions, groupProgrammes, standbyTransmissions, toRanked, type Programme, type RankedTransmission, type SelectOptions } from '../ranking/rank';
import { occurrencesBetween } from '../schedule/occurrence';
import { kpAt, solarIndexFor, type SpaceWeatherSnapshot } from '../spaceweather';
import type {
  CoverageHour,
  CoverageSetupRequest,
  CoverageSetupResponse,
  ForecastHour,
  ForecastRequest,
  ForecastResponse,
  ProgrammeRequest,
  ProgrammeResponse,
  RankContext,
  RankRequest,
  RankResponse,
  SlotEstimate,
  SlotsRequest,
  SlotsResponse,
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

/**
 * Identifies an antenna configuration: the key of the pattern used inside VOACAP (designation,
 * frequency, slew and azimuth) when there is one, otherwise the generic antenna's parameters.
 */
function antennaConfigKey(a: AntennaModel): string {
  return (
    voacapTxGain(a)?.key ??
    ['generic', a.kind, a.designation ?? '', a.azimuthDeg ?? '', a.gainDbi, a.beamwidthDeg ?? '', (a.azimuthCandidatesDeg ?? []).join('/')].join('|')
  );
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
      const txGains = new Map<number, TxGainInput>();
      for (const [f, g] of gains) txGains.set(f, { key: g.key, gainDbi: g.gainDbi });
      ref = this.model.reference({
        tx: { lat: site.lat, lon: site.lon },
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

  /**
   * Reception estimates for a set of transmissions at one time (month, sunspot number, UTC hour).
   * One VOACAP run per site covers all its frequencies. Transmissions with a documented antenna
   * need their own pattern in the run; when two transmissions share a site and a frequency with
   * different antennas, the second goes into a further run ("layer") of that site. Entries whose
   * site is not usable, or without assumptions, get no estimate.
   */
  private estimateAt(
    entries: ScheduleEntry[],
    rx: { lat: number; lon: number },
    month: number,
    ssn: number,
    utcHour: number,
    noise: NoiseEnvironment,
  ): { estimates: Map<number, ReceptionEstimate | null>; assumptions: Record<number, TransmissionAssumptions> } {
    const assumptions: Record<number, TransmissionAssumptions> = {};
    const gainOf = new Map<number, VoacapTxGain | null>();
    const bySite = new Map<number, Map<number, (VoacapTxGain | null)[]>>();
    for (const e of entries) {
      const as = this.assumptionsFor(e);
      if (!as) continue;
      assumptions[e.id] = as;
      const g = voacapTxGain(as.antenna);
      gainOf.set(e.id, g);
      const byFreq = bySite.get(e.siteId) ?? new Map<number, (VoacapTxGain | null)[]>();
      const f = e.khz / 1000;
      const list = byFreq.get(f) ?? [];
      if (!list.some((x) => (x?.key ?? null) === (g?.key ?? null))) list.push(g);
      byFreq.set(f, list);
      bySite.set(e.siteId, byFreq);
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
        runs.push(this.reference(siteId, rx, month, ssn, utcHour, freqs, noise, gains));
      }
      refs.set(siteId, runs);
    }
    const estimates = new Map<number, ReceptionEstimate | null>();
    for (const e of entries) {
      const as = assumptions[e.id];
      if (!as) continue;
      const f = e.khz / 1000;
      const key = gainOf.get(e.id)?.key ?? null;
      const layer = bySite.get(e.siteId)!.get(f)!.findIndex((x) => (x?.key ?? null) === key);
      const ref = refs.get(e.siteId)![layer];
      estimates.set(e.id, estimateFromReference(ref, f, as.antenna, as.power));
    }
    return { estimates, assumptions };
  }

  /**
   * Estimated reception for broadcasts at given times (the station search): each clock hour a
   * broadcast covers is predicted at the middle of the part it covers, as a ranking at that time
   * would, and the broadcast gets the range of those predictions. Broadcasts longer than a day
   * are sampled over their first 24 hours.
   */
  async slots(req: SlotsRequest): Promise<SlotsResponse> {
    const data = this.data;
    if (!data) throw new Error('not initialised');
    type Group = { month: number; r12: number; utcHour: number; entries: Map<number, ScheduleEntry>; items: number[] };
    const groups = new Map<string, Group>();
    req.items.forEach((it, i) => {
      const e = data.entries[it.entryId];
      if (!e || !locationUsable(e.siteId >= 0 ? data.sites[e.siteId] : undefined)) return;
      const end = Math.min(it.endMs, it.startMs + 24 * HOUR);
      for (let h = Math.floor(it.startMs / HOUR) * HOUR; h < end; h += HOUR) {
        const a = Math.max(it.startMs, h);
        const b = Math.min(end, h + HOUR);
        if (b <= a) continue;
        const t = new Date((a + b) / 2);
        const month = t.getUTCMonth() + 1;
        const r12 = solarIndexFor(t, this.spaceWeather).r12;
        const utcHour = Math.round((t.getUTCHours() + t.getUTCMinutes() / 60) * 4) / 4;
        const k = `${month}|${r12}|${utcHour}`;
        let g = groups.get(k);
        if (!g) groups.set(k, (g = { month, r12, utcHour, entries: new Map(), items: [] }));
        g.entries.set(e.id, e);
        g.items.push(i);
      }
    });
    const out: (SlotEstimate | null)[] = req.items.map(() => null);
    for (const g of groups.values()) {
      await this.ensureMonth(g.month);
      const { estimates } = this.estimateAt([...g.entries.values()], req.rx, g.month, g.r12, g.utcHour, req.noise);
      for (const i of g.items) {
        const est = estimates.get(req.items[i].entryId);
        if (!est) continue;
        const prev = out[i];
        const snr = Number.isFinite(est.snrDb) ? est.snrDb : -1e9;
        const rel = Number.isFinite(est.reliabilityVoacap) ? est.reliabilityVoacap : NaN;
        if (!prev) {
          out[i] = { best: est.quality, worst: est.quality, snrDb: snr, relMin: rel, relMax: rel };
          continue;
        }
        if (qualityBars(est.quality) > qualityBars(prev.best)) prev.best = est.quality;
        if (qualityBars(est.quality) < qualityBars(prev.worst)) prev.worst = est.quality;
        prev.snrDb = Math.max(prev.snrDb, snr);
        if (Number.isFinite(rel)) {
          prev.relMin = Number.isFinite(prev.relMin) ? Math.min(prev.relMin, rel) : rel;
          prev.relMax = Number.isFinite(prev.relMax) ? Math.max(prev.relMax, rel) : rel;
        }
      }
    }
    return { type: 'slots', reqId: req.reqId, estimates: out };
  }

  /**
   * The programmes on the air at a time: the transmissions `select` lets through (and `keep`),
   * predicted at the receiver and grouped as the listing groups them.
   */
  private async programmesAt(
    select: SelectOptions,
    rx: { lat: number; lon: number },
    noise: NoiseEnvironment,
    keep: (e: ScheduleEntry) => boolean = () => true,
  ): Promise<RankContext & { programmes: Programme[] }> {
    const data = this.data;
    if (!data) throw new Error('not initialised');
    const time = select.time;
    const month = time.getUTCMonth() + 1;
    await this.ensureMonth(month);
    const solar = solarIndexFor(time, this.spaceWeather);
    // Quarter-hour resolution keeps results stable for caching while following the day cycle.
    const utcHour = Math.round((time.getUTCHours() + time.getUTCMinutes() / 60) * 4) / 4;

    const active = activeTransmissions(data, select).filter((a) => keep(a.entry));
    const standby = standbyTransmissions(data, select).filter((a) => keep(a.entry));
    const known = [...active, ...standby].filter((a) => a.locationKnown).map((a) => a.entry);
    const { estimates, assumptions } = this.estimateAt(known, rx, month, solar.r12, utcHour, noise);
    const ranked: RankedTransmission[] = active.map((a) => toRanked(a, estimates.get(a.entry.id) ?? null));
    const spares: RankedTransmission[] = standby.map((a) => toRanked(a, estimates.get(a.entry.id) ?? null));
    return {
      timeMs: time.getTime(),
      programmes: groupProgrammes(ranked, data, spares),
      assumptions,
      solar,
      kp: kpAt(time, this.spaceWeather),
    };
  }

  async rank(req: RankRequest): Promise<RankResponse> {
    const t0 = performance.now();
    const select = { time: new Date(req.timeMs), includeOther: req.includeOther, includeUncertain: req.includeUncertain === true };
    const r = await this.programmesAt(select, req.rx, req.noise);
    return {
      type: 'rank',
      reqId: req.reqId,
      ...r,
      kpSeries: this.spaceWeather ? { retrievedAt: this.spaceWeather.retrievedAt, kp: this.spaceWeather.kp } : null,
      elapsedMs: performance.now() - t0,
    };
  }

  /**
   * The programme of one broadcast at a time, as the listing at that time would show it, so that
   * the station search opens the same details: the station's transmissions on the air then
   * (irregular, unconfirmed and unknown-site ones too, as the search lists them), grouped; the
   * programme holding the entry, as a frequency on air or an alternative one.
   */
  async programme(req: ProgrammeRequest): Promise<ProgrammeResponse> {
    const data = this.data;
    if (!data) throw new Error('not initialised');
    const e = data.entries[req.entryId];
    const select = { time: new Date(req.timeMs), includeOther: req.includeOther || e.category !== 'broadcast', includeUncertain: true };
    const r = await this.programmesAt(select, req.rx, req.noise, (s) => s.stationId === e.stationId);
    const programme =
      r.programmes.find((p) => [p.best, ...p.alternatives, ...p.standby].some((t) => t.entryId === e.id)) ?? null;
    return { type: 'programme', reqId: req.reqId, timeMs: r.timeMs, assumptions: r.assumptions, solar: r.solar, kp: r.kp, programme };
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
    const carrier = data.entries.filter(
      (s) => s.stationId === e.stationId && s.khz === e.khz && s.category === e.category && !isSuspended(data, s),
    );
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

  /**
   * What a coverage map of one transmission needs (CoverageSetupResponse): its transmitter, its
   * antenna and power assumptions (the same as the point predictions use), the region to show
   * first, and for each hour of the UTC day containing timeMs the month, the sunspot number and
   * whether the transmission is on air. The map is of this entry's transmitter at every hour.
   * An hour is on air when any scheduled entry of the same physical transmission is: the same
   * site, frequency and antenna (pattern and azimuth, antennaConfigKey), whatever programme or
   * station it carries; suspended entries other than this one do not count. Hours it is off air
   * are hypothetical (how it would be received if it were on air).
   */
  async coverageSetup(req: CoverageSetupRequest): Promise<CoverageSetupResponse> {
    const data = this.data;
    if (!data) throw new Error('not initialised');
    const e = data.entries[req.entryId];
    const site = e && e.siteId >= 0 ? data.sites[e.siteId] : undefined;
    const assumptions = e ? this.assumptionsFor(e) : null;
    if (!e || !site || !assumptions) return { type: 'coverageSetup', reqId: req.reqId, entryId: req.entryId, setup: null };
    // The same physical transmission: the site, the frequency and the antenna (pattern and
    // azimuth), whatever programme it carries.
    const config = antennaConfigKey(assumptions.antenna);
    const same = data.entries.filter((s) => {
      if (s === e) return true;
      if (s.siteId !== e.siteId || s.khz !== e.khz || isSuspended(data, s)) return false;
      const as = this.assumptionsFor(s);
      return !!as && antennaConfigKey(as.antenna) === config;
    });
    const dayStartMs = Math.floor(req.timeMs / (24 * HOUR)) * 24 * HOUR;
    const hours: CoverageHour[] = [];
    for (let h = 0; h < 24; h++) {
      const timeMs = dayStartMs + h * HOUR;
      const t = new Date(timeMs + HOUR / 2);
      const onAirSpans = mergeSpans(same.flatMap((s) => hourSpans(s, timeMs)));
      hours.push({
        timeMs,
        utcHour: h,
        month: t.getUTCMonth() + 1,
        ssn: solarIndexFor(t, this.spaceWeather).r12,
        onAir: onAirSpans.length > 0,
        onAirSpans,
      });
    }
    const tx = { lat: site.lat, lon: site.lon };
    return {
      type: 'coverageSetup',
      reqId: req.reqId,
      entryId: req.entryId,
      setup: {
        tx,
        freqMHz: e.khz / 1000,
        assumptions,
        patternKey: voacapTxGain(assumptions.antenna)?.key ?? null,
        dayStartMs,
        hours,
      },
    };
  }

  /** A whole coverage grid in this thread (tests and tools; the app uses the coverage workers). */
  async coverageGrid(job: CoverageJob, grid: GridSpec): Promise<CoverageGridResult> {
    await this.ensureMonth(job.month);
    const n = nodeCount(grid);
    const nodes = new Int32Array(n);
    const lats = new Float64Array(n), lons = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const p = nodeLatLon(grid, i);
      nodes[i] = i;
      lats[i] = p.lat;
      lons[i] = p.lon;
    }
    const r = emptyResult(grid);
    mergeChunk(r, computeCoverageChunk(this.model, job, nodes, lats, lons));
    return r;
  }
}

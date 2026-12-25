/**
 * The two probabilities the app computes, compared over the whole schedule, before the app shows
 * VOACAP's own reliability in place of its adjusted one:
 *
 *   reliability        VOACAP's deciles widened by the uncertainty of the transmitter power and of
 *                      the antenna gain (one distribution for both kinds of spread);
 *   reliabilityVoacap  VOACAP's deciles alone: the fraction of days of the month on which the SNR
 *                      reaches "fair", given the assumed power and antenna.
 *
 * Both at the app's "fair" threshold (9 dB in 5 kHz). The two coincide when nothing is uncertain.
 * Every on-air transmission of the list is compared (the best frequency of each programme and its
 * alternatives), at several receivers and hours of one December day, with the residential noise
 * level and the app's own settings. Groups: WRMI, then the rest by how the power and the antenna
 * are known. The ranking itself orders by median SNR, which neither probability enters; the
 * script reports what the top of the list would be if it were ordered by either probability.
 *
 *   npx tsx validation/reliability-compare.ts [--date 2026-12-16] [--hours 0,3,6,9,12,15,18,21]
 *
 * Output: validation/out/reliability-compare.json. Nothing is tuned.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WRMI_SITE, WRMI_SITE_KM } from '../src/data/wrmi-facility';
import { distanceKm } from '../src/geo/geodesy';
import { stationDisplayName } from '../src/i18n/names';
import type { ReceptionEstimate } from '../src/propagation/reception';
import { EngineHost } from '../src/worker/engine-host';
import type { TransmissionAssumptions } from '../src/worker/protocol';

const ROOT = resolve(fileURLToPath(import.meta.url), '../..');
const OUT = join(ROOT, 'validation/out');
const arg = (n: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const DATE = arg('date') ?? '2026-12-16';
const HOURS = (arg('hours') ?? '0,3,6,9,12,15,18,21').split(',').map(Number);
const RECEIVERS = [
  { name: 'Heidelberg', lat: 49.3988, lon: 8.6724 },
  { name: 'Madrid', lat: 40.4168, lon: -3.7038 },
  { name: 'Mar del Plata', lat: -38.0055, lon: -57.5426 },
  { name: 'Buenos Aires', lat: -34.6037, lon: -58.3816 },
  { name: 'São Paulo', lat: -23.5505, lon: -46.6333 },
  { name: 'New York', lat: 40.7128, lon: -74.006 },
  { name: 'Nairobi', lat: -1.2921, lon: 36.8219 },
  { name: 'Tokyo', lat: 35.6762, lon: 139.6503 },
];
const TOP = 10;

type Group = 'WRMI' | 'power and antenna documented' | 'power documented, generic antenna' | 'power uncertain or assumed, documented antenna' | 'power uncertain or assumed, generic antenna';
const GROUPS: Group[] = [
  'WRMI',
  'power and antenna documented',
  'power documented, generic antenna',
  'power uncertain or assumed, documented antenna',
  'power uncertain or assumed, generic antenna',
];

interface Row {
  rx: string;
  hour: number;
  list: 'default' | 'all';
  station: string;
  khz: number;
  best: boolean;
  group: Group;
  powerSigmaDb: number;
  snrDb: number;
  rel: number;
  relVoacap: number;
}

function groupOf(host: EngineHost, entryId: number, a: TransmissionAssumptions | undefined): Group {
  const data = host.data!;
  const s = data.sites[data.entries[entryId].siteId];
  if (s && s.precision === 'site' && distanceKm(s, WRMI_SITE) <= WRMI_SITE_KM) return 'WRMI';
  const powerKnown = !!a && !a.power.assumed && a.power.sigmaDb === 0;
  const antennaKnown = !!a?.antenna.pattern;
  if (powerKnown) return antennaKnown ? 'power and antenna documented' : 'power documented, generic antenna';
  return antennaKnown ? 'power uncertain or assumed, documented antenna' : 'power uncertain or assumed, generic antenna';
}

function quantile(sorted: number[], p: number): number {
  if (!sorted.length) return NaN;
  const x = p * (sorted.length - 1);
  const i = Math.floor(x);
  return i + 1 < sorted.length ? sorted[i] + (x - i) * (sorted[i + 1] - sorted[i]) : sorted[i];
}
const r1 = (x: number) => Math.round(x * 10) / 10;
const r3 = (x: number) => Math.round(x * 1000) / 1000;
/** "About N days in 10", as the app would say it (N rounded; the extremes said in words). */
const tenths = (p: number) => (p >= 0.95 ? 'almost every day' : p < 0.05 ? 'fewer than 1 in 20' : String(Math.round(p * 10)));

function summary(rows: Row[]) {
  const d = rows.map((r) => (r.rel - r.relVoacap) * 100).sort((a, b) => a - b);
  const ad = d.map(Math.abs).sort((a, b) => a - b);
  const n = d.length;
  if (!n) return null;
  const share = (f: (r: Row) => boolean) => r1((100 * rows.filter(f).length) / n);
  return {
    n,
    meanPp: r1(d.reduce((s, x) => s + x, 0) / n),
    medianPp: r1(quantile(d, 0.5)),
    p05Pp: r1(quantile(d, 0.05)),
    p95Pp: r1(quantile(d, 0.95)),
    meanAbsPp: r1(ad.reduce((s, x) => s + x, 0) / n),
    medianAbsPp: r1(quantile(ad, 0.5)),
    p95AbsPp: r1(quantile(ad, 0.95)),
    maxAbsPp: r1(ad[n - 1]),
    shareAbsAtLeast5Pp: share((r) => Math.abs(r.rel - r.relVoacap) >= 0.05),
    shareAbsAtLeast10Pp: share((r) => Math.abs(r.rel - r.relVoacap) >= 0.1),
    shareAbsAtLeast20Pp: share((r) => Math.abs(r.rel - r.relVoacap) >= 0.2),
    /** Share in which "about N days in 10" would read differently. */
    shareWordingChanges: share((r) => tenths(r.rel) !== tenths(r.relVoacap)),
    medianPowerSigmaDb: r1(quantile(rows.map((r) => r.powerSigmaDb).sort((a, b) => a - b), 0.5)),
  };
}

/** Spearman's rank correlation, with average ranks for ties. */
function spearman(x: number[], y: number[]): number {
  const rank = (v: number[]) => {
    const idx = v.map((_, i) => i).sort((a, b) => v[a] - v[b]);
    const r = new Array<number>(v.length);
    for (let i = 0; i < idx.length; ) {
      let j = i;
      while (j + 1 < idx.length && v[idx[j + 1]] === v[idx[i]]) j++;
      for (let k = i; k <= j; k++) r[idx[k]] = (i + j) / 2;
      i = j + 1;
    }
    return r;
  };
  const a = rank(x), b = rank(y);
  const n = x.length;
  const ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n;
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < n; i++) {
    sab += (a[i] - ma) * (b[i] - mb);
    saa += (a[i] - ma) ** 2;
    sbb += (b[i] - mb) ** 2;
  }
  return sab / Math.sqrt(saa * sbb);
}

async function main() {
  const host = new EngineHost(
    async <T>(p: string) => JSON.parse(readFileSync(join(ROOT, 'public', p), 'utf8')) as T,
    async (p: string) => {
      const b = readFileSync(join(ROOT, 'public', p));
      return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
    },
  );
  await host.init();
  const rows: Row[] = [];
  const tops: {
    rx: string;
    hour: number;
    programmes: number;
    atLeast99Voacap: number;
    atLeast99App: number;
    topBySnr: { station: string; khz: number; group: Group; snrDb: number; rel: number; relVoacap: number }[];
    overlapTopVoacap: number;
    overlapTopApp: number;
    spearmanSnrVoacap: number;
    spearmanSnrApp: number;
  }[] = [];
  for (const rx of RECEIVERS)
    for (const hour of HOURS) {
      const timeMs = Date.parse(`${DATE}T${String(hour).padStart(2, '0')}:00:00Z`);
      for (const list of ['default', 'all'] as const) {
        const all = list === 'all';
        const r = await host.rank({ type: 'rank', reqId: 1, timeMs, rx, noise: 'residential', includeOther: all, includeUncertain: all });
        const best: Row[] = [];
        for (const p of r.programmes) {
          const station = `${stationDisplayName(host.data!.stations[p.stationId].name)} (${p.languages.join(',') || '—'})`;
          for (const t of [p.best, ...p.alternatives]) {
            const e: ReceptionEstimate | null = t.estimate;
            if (!e) continue;
            const a = r.assumptions[t.entryId];
            const row: Row = {
              rx: rx.name,
              hour,
              list,
              station,
              khz: t.khz,
              best: t === p.best,
              group: groupOf(host, t.entryId, a),
              powerSigmaDb: a?.power.sigmaDb ?? NaN,
              snrDb: e.snrDb,
              rel: e.reliability,
              relVoacap: e.reliabilityVoacap,
            };
            rows.push(row);
            if (row.best) best.push(row);
          }
        }
        if (list !== 'default' || !best.length) continue;
        // The list's order (median SNR, then frequency), and the orders by either probability
        // (ties broken by the list's order, as a sort by probability would have to).
        const bySnr = best; // r.programmes is already in the list's order
        const pos = new Map(bySnr.map((b, i) => [b, i]));
        const byP = (k: 'rel' | 'relVoacap') => [...bySnr].sort((a, b) => b[k] - a[k] || pos.get(a)! - pos.get(b)!);
        const topSet = new Set(bySnr.slice(0, TOP));
        const overlap = (l: Row[]) => l.slice(0, TOP).filter((b) => topSet.has(b)).length;
        tops.push({
          rx: rx.name,
          hour,
          programmes: bySnr.length,
          atLeast99Voacap: bySnr.filter((b) => b.relVoacap >= 0.99).length,
          atLeast99App: bySnr.filter((b) => b.rel >= 0.99).length,
          topBySnr: bySnr.slice(0, TOP).map((b) => ({ station: b.station, khz: b.khz, group: b.group, snrDb: r1(b.snrDb), rel: r3(b.rel), relVoacap: r3(b.relVoacap) })),
          overlapTopVoacap: overlap(byP('relVoacap')),
          overlapTopApp: overlap(byP('rel')),
          spearmanSnrVoacap: r3(spearman(bySnr.map((b) => b.snrDb), bySnr.map((b) => b.relVoacap))),
          spearmanSnrApp: r3(spearman(bySnr.map((b) => b.snrDb), bySnr.map((b) => b.rel))),
        });
      }
    }

  const sel = (list: Row['list'], f: (r: Row) => boolean = () => true) => rows.filter((r) => r.list === list && f(r));
  const bins: [number, number][] = [[0, 0.1], [0.1, 0.3], [0.3, 0.7], [0.7, 0.9], [0.9, 1.0001]];
  const out = {
    generated: new Date().toISOString(),
    method: {
      date: DATE,
      hoursUtc: HOURS,
      receivers: RECEIVERS,
      noise: 'residential',
      threshold: 'fair: 9 dB in 5 kHz',
      difference: "app's reliability − VOACAP's reliability, percentage points",
      lists: { default: 'the list as the app shows it by default', all: 'with other and uncertain stations included' },
      groups: 'WRMI (by site); others: power documented as one value (σ = 0) or not; antenna with a documented pattern or the generic one',
      wording: 'about N days in 10 (N rounded); ≥ 95 %: almost every day; < 5 %: fewer than 1 in 20',
    },
    overall: Object.fromEntries((['default', 'all'] as const).map((l) => [l, summary(sel(l))])),
    byGroup: Object.fromEntries(GROUPS.map((g) => [g, { default: summary(sel('default', (r) => r.group === g)), all: summary(sel('all', (r) => r.group === g)) }])),
    byVoacapReliability: bins.map(([a, b]) => ({ from: a, to: Math.min(b, 1), ...summary(sel('all', (r) => r.relVoacap >= a && r.relVoacap < b)) })),
    bestOnly: summary(sel('default', (r) => r.best)),
    top: {
      caseCount: tops.length,
      meanOverlapTop10ByVoacap: r1(tops.reduce((s, t) => s + t.overlapTopVoacap, 0) / tops.length),
      meanOverlapTop10ByApp: r1(tops.reduce((s, t) => s + t.overlapTopApp, 0) / tops.length),
      minOverlapTop10ByVoacap: Math.min(...tops.map((t) => t.overlapTopVoacap)),
      minOverlapTop10ByApp: Math.min(...tops.map((t) => t.overlapTopApp)),
      medianSpearmanSnrVoacap: r3(quantile(tops.map((t) => t.spearmanSnrVoacap).sort((a, b) => a - b), 0.5)),
      medianSpearmanSnrApp: r3(quantile(tops.map((t) => t.spearmanSnrApp).sort((a, b) => a - b), 0.5)),
      medianProgrammesAtLeast99Voacap: quantile(tops.map((t) => t.atLeast99Voacap).sort((a, b) => a - b), 0.5),
      medianProgrammesAtLeast99App: quantile(tops.map((t) => t.atLeast99App).sort((a, b) => a - b), 0.5),
      top10: summary(
        tops.flatMap((t) => t.topBySnr.map((b) => ({ ...b, rx: t.rx, hour: t.hour, list: 'default' as const, best: true, powerSigmaDb: NaN }))),
      ),
      cases: tops,
    },
    points: rows.filter((r) => r.list === 'all').map((r) => [GROUPS.indexOf(r.group), r3(r.relVoacap), r3(r.rel), r1(r.snrDb)]),
  };
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'reliability-compare.json'), JSON.stringify(out, null, 1));

  const line = (label: string, s: ReturnType<typeof summary>) =>
    s &&
    console.log(
      `${label.padEnd(48)} n ${String(s.n).padStart(6)} | mean ${s.meanPp} median ${s.medianPp} (5–95 %: ${s.p05Pp}, ${s.p95Pp}) | |Δ| mean ${s.meanAbsPp} P95 ${s.p95AbsPp} max ${s.maxAbsPp} | ≥5 ${s.shareAbsAtLeast5Pp} % ≥10 ${s.shareAbsAtLeast10Pp} % ≥20 ${s.shareAbsAtLeast20Pp} % | wording ${s.shareWordingChanges} % | σP ${s.medianPowerSigmaDb}`,
    );
  console.log('App − VOACAP reliability (pp):');
  line('all, default list', out.overall.default);
  line('all, with other and uncertain', out.overall.all);
  line('best frequency of each programme, default list', out.bestOnly);
  line('top 10 of the default list', out.top.top10);
  for (const g of GROUPS) line(`  ${g} (all)`, out.byGroup[g].all);
  for (const b of out.byVoacapReliability) line(`  VOACAP ${b.from}–${b.to}`, b as never);
  console.log(
    `Top 10 by SNR vs by probability: overlap mean ${out.top.meanOverlapTop10ByVoacap} (VOACAP) / ${out.top.meanOverlapTop10ByApp} (app), min ${out.top.minOverlapTop10ByVoacap} / ${out.top.minOverlapTop10ByApp}; Spearman with SNR median ${out.top.medianSpearmanSnrVoacap} / ${out.top.medianSpearmanSnrApp}; programmes ≥ 99 %: median ${out.top.medianProgrammesAtLeast99Voacap} / ${out.top.medianProgrammesAtLeast99App}`,
  );
  for (const c of tops.filter((t) => (t.rx === 'Mar del Plata' && t.hour === 0) || (t.rx === 'Heidelberg' && t.hour === 18))) {
    console.log(`\n${c.rx} ${String(c.hour).padStart(2, '0')} UTC (${c.programmes} programmes):`);
    for (const b of c.topBySnr)
      console.log(`  ${b.station.slice(0, 40).padEnd(40)} ${String(b.khz).padStart(6)} ${String(b.snrDb).padStart(6)} dB  app ${(b.rel * 100).toFixed(0).padStart(3)} %  VOACAP ${(b.relVoacap * 100).toFixed(0).padStart(3)} %  ${b.group}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

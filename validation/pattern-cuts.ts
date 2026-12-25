/**
 * Cuts of the transmitting antenna patterns the app uses for WRMI's transmitters, for the figures
 * of the checkpoint and the report (validation/plot-patterns.py): the schedule's antenna (B) and
 * WRMI's assignment (C), with the open model choices of the antenna concerned, at each
 * transmitter's frequency. Gains are what VOACAP receives (TxPattern.gainDbi: dBi over the real
 * ground, with the floor).
 *
 *   npx tsx validation/pattern-cuts.ts   → validation/out/pattern-cuts.json
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WRMI_ANTENNA_TABLE } from '../src/data/operator-antennas';
import { ANTENNA_MODEL_CHOICES, figuresAt, operatorAntennaModel } from '../src/propagation/antenna-models';
import type { TxPattern } from '../src/propagation/tx-gain';
import { loadSchedule, wrmiTransmissions } from './lib/cases';

const ROOT = resolve(fileURLToPath(import.meta.url), '../..');
const OUT = join(ROOT, 'validation/out');
const DEFAULT = { ...ANTENNA_MODEL_CHOICES };

// The plots draw the first two variants that change an antenna's pattern: their order matters.
const LP = ['TCI 515-3', 'TCI 516-6', 'TCI 527-6'];
const RH = ['WYFR rhombic type 1', 'WYFR rhombic type 2'];
const VARIANTS: { id: string; label: string; choices: Partial<typeof ANTENNA_MODEL_CHOICES>; models: string[] }[] = [
  { id: 'ftbr14', label: 'FTBR 14 dB', choices: { minimumSheetFtbr: 14 }, models: ['TCI 515-3', 'TCI 516-6'] },
  { id: 'ftbr25', label: 'FTBR 25 dB', choices: { minimumSheetFtbr: 25 }, models: ['TCI 515-3', 'TCI 516-6'] },
  { id: 'elev-ground', label: 'ground elevation form', choices: { elevation: 'ground' }, models: [...LP, ...RH] },
  { id: 'back-floor', label: 'back radiation as a floor', choices: { back: 'floor' }, models: LP },
  { id: '611-narrow', label: 'narrow-screen FTBR', choices: { tci611Ftbr: 'narrow-screen' }, models: ['TCI 611 HR 2/4/1'] },
  { id: 'rh-main-lobe', label: 'main lobe only', choices: { rhombic: 'main-lobe' }, models: RH },
  { id: '516-datasheet', label: 'TCI data sheet (21°)', choices: { tci516: 'datasheet' }, models: ['TCI 516-6'] },
  { id: '516-warped', label: 'data-sheet pattern at 14°', choices: { tci516: 'warped' }, models: ['TCI 516-6'] },
  { id: 'rh-page-figures', label: "WRMI page's figures", choices: { rhombic: 'page-figures' }, models: RH },
  { id: 'rh-geometry', label: 'geometry alone', choices: { rhombic: 'geometry' }, models: RH },
  { id: 'gain-stated', label: 'stated gain kept', choices: { gain: 'stated' }, models: [...LP, ...RH] },
];

const EL = Array.from({ length: 181 }, (_, i) => i * 0.5); // 0–90°
const REL_AZ = Array.from({ length: 361 }, (_, i) => i - 180); // −180…180° from the beam

/** Elevation cuts along elevationBeamDeg (the antenna's own beam); azimuth cuts from beamDeg (WRMI's). */
function cuts(p: TxPattern | null, beamDeg: number, elevations: number[], elevationBeamDeg = beamDeg) {
  if (!p) return null;
  const r1 = (x: number) => Math.round(x * 100) / 100;
  return {
    key: p.key,
    maxGainDbi: r1(p.maxGainDbi),
    maxElevationDeg: r1(p.maxElevationDeg),
    oriented: p.oriented,
    /** Gain (dBi) against elevation, towards the beam and towards its back. */
    elevationBeamDeg,
    elevationFront: EL.map((e) => r1(p.gainDbi(elevationBeamDeg, e))),
    elevationBack: EL.map((e) => r1(p.gainDbi((elevationBeamDeg + 180) % 360, e))),
    /** Gain against azimuth from the beam, at each listed elevation. */
    azimuth: Object.fromEntries(elevations.map((e) => [e, REL_AZ.map((a) => r1(p.gainDbi((beamDeg + a + 360) % 360, e)))])),
  };
}

function main() {
  const data = loadSchedule();
  const B = wrmiTransmissions(data, 'schedule');
  const C = wrmiTransmissions(data, 'operator');
  const out = C.map((c, i) => {
    const b = B[i];
    const fMHz = c.khz / 1000;
    const a = c.antenna;
    const beam = a.azimuthDeg ?? a.pattern?.azimuthDeg ?? 0;
    const bBeam = b.antenna.pattern?.azimuthDeg ?? b.antenna.azimuthDeg ?? beam;
    const id = WRMI_ANTENNA_TABLE.assignments[i].model;
    const model = operatorAntennaModel(id);
    // Azimuth cuts at both take-off angles of maximum radiation, and at 5° and 20°.
    const elevations = [...new Set([5, 20, Math.round(c.pattern?.maxElevationDeg ?? 10), Math.round(b.pattern?.maxElevationDeg ?? 10)])].sort((x, y) => x - y);
    const variants = VARIANTS.filter((v) => model && v.models.includes(model.id)).map((v) => {
      Object.assign(ANTENNA_MODEL_CHOICES, DEFAULT, v.choices);
      try {
        const vc = wrmiTransmissions(data, 'operator')[i];
        return { id: v.id, label: v.label, cuts: cuts(vc.pattern, beam, elevations) };
      } finally {
        Object.assign(ANTENNA_MODEL_CHOICES, DEFAULT);
      }
    });
    return {
      transmitter: c.transmitter,
      khz: c.khz,
      antennaName: model?.name ?? id,
      modelId: model?.id ?? null,
      figures: model && model.kind === 'figures' ? figuresAt(model, fMHz) : null,
      beamDeg: beam,
      scheduleBeamDeg: bBeam,
      schedule: { designation: b.antenna.designation ?? b.antenna.kind, cuts: cuts(b.pattern, beam, elevations, bBeam) },
      operator: { designation: a.pattern?.designation ?? a.designation ?? '', cuts: cuts(c.pattern, beam, elevations) },
      variants,
      elevations,
    };
  });
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'pattern-cuts.json'), JSON.stringify({ elevationDeg: EL, relativeAzimuthDeg: REL_AZ, transmitters: out }));
  for (const t of out)
    console.log(
      `TX${t.transmitter} ${t.khz}: schedule ${t.schedule.designation} → max ${t.schedule.cuts?.maxGainDbi} dBi at ${t.schedule.cuts?.maxElevationDeg}°; ` +
        `WRMI ${t.antennaName} → max ${t.operator.cuts?.maxGainDbi} dBi at ${t.operator.cuts?.maxElevationDeg}°` +
        (t.variants.length ? `; variants ${t.variants.map((v) => `${v.id} ${v.cuts?.maxGainDbi}/${v.cuts?.maxElevationDeg}°`).join(', ')}` : ''),
    );
}

main();

/**
 * The cases of the WRMI validation (docs/VALIDATION.md): the transmitter, receiver locations,
 * months and sunspot numbers, and the antenna of every WRMI transmitter in each configuration,
 * taken through the app's own pipeline (schedule → transmission context → antenna model →
 * pattern) so that the validation tests what the app computes.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { WRMI_ANTENNA_TABLE } from '../../src/data/operator-antennas';
import { decodeSchedule, type ScheduleFile } from '../../src/data/schedule-file';
import type { ScheduleData, ScheduleEntry } from '../../src/data/types';
import { WRMI_SITE, WRMI_SITE_KM } from '../../src/data/wrmi-facility';
import { destination, distanceKm } from '../../src/geo/geodesy';
import { inferAntenna, powerFor, type AntennaModel } from '../../src/propagation/antenna';
import { TX_MODEL_PIECES } from '../../src/propagation/model-pieces';
import { transmissionContext } from '../../src/propagation/transmission-context';
import { txPattern, type TxPattern } from '../../src/propagation/tx-gain';

export interface Place {
  name: string;
  lat: number;
  lon: number;
  /** Boresight point of an azimuth: the azimuth and distance (km). */
  boresight?: { azimuthDeg: number; km: number };
}

/** Two decimals: what the VOACAP CIRCUIT card holds, so both programs get the same coordinates. */
const r2 = (x: number) => Math.round(x * 100) / 100;

/** WRMI, Okeechobee (WRMI_SITE rounded to the CIRCUIT card). */
export const TX = { lat: r2(WRMI_SITE.lat), lon: r2(WRMI_SITE.lon) };

/** The receivers the user listed. */
export const CITIES: Place[] = [
  { name: 'Mar del Plata', lat: -38.01, lon: -57.54 },
  { name: 'Buenos Aires', lat: -34.6, lon: -58.38 },
  { name: 'São Paulo', lat: -23.55, lon: -46.63 },
  { name: 'Brasília', lat: -15.79, lon: -47.88 },
  { name: 'Havana', lat: 23.11, lon: -82.37 },
  { name: 'Mexico City', lat: 19.43, lon: -99.13 },
  { name: 'New York', lat: 40.71, lon: -74.01 },
  { name: 'Chicago', lat: 41.88, lon: -87.63 },
  { name: 'Los Angeles', lat: 34.05, lon: -118.24 },
  { name: 'Vancouver', lat: 49.28, lon: -123.12 },
  { name: 'London', lat: 51.51, lon: -0.13 },
  { name: 'Heidelberg', lat: 49.4, lon: 8.67 },
  { name: 'Madrid', lat: 40.42, lon: -3.7 },
];

/** Azimuths of WRMI's beams (WRMI_ANTENNA_TABLE). */
export const BEAMS = [...new Set(WRMI_ANTENNA_TABLE.assignments.map((a) => a.azimuthDeg))].sort((a, b) => a - b);
export const BORESIGHT_KM = [1500, 3000, 6000, 9000];

export function boresightPoints(): Place[] {
  return BEAMS.flatMap((az) =>
    BORESIGHT_KM.map((km) => {
      const p = destination(WRMI_SITE, az, km);
      return { name: `${az}° ${km} km`, lat: r2(p.lat), lon: r2(p.lon), boresight: { azimuthDeg: az, km } };
    }),
  );
}

export const RECEIVERS: Place[] = [...CITIES, ...boresightPoints()];

/** Months and sunspot numbers: four seasons at a mid-cycle-decline SSN, and December at a low and a high one. */
export const EPOCHS = [
  { month: 3, ssn: 60 },
  { month: 6, ssn: 60 },
  { month: 9, ssn: 60 },
  { month: 12, ssn: 60 },
  { month: 12, ssn: 10 },
  { month: 12, ssn: 150 },
];

export const SYSTEM = {
  minTakeoffAngleDeg: 3,
  manMadeNoiseDbwAt3MHz: -145,
  requiredSnrDbHz: 73,
  requiredReliability: 0.9,
};

export function loadSchedule(path = resolve('public/data/schedule.json')): ScheduleData {
  return decodeSchedule(JSON.parse(readFileSync(path, 'utf8')) as ScheduleFile);
}

export interface WrmiTransmission {
  transmitter: number;
  khz: number;
  /**
   * One scheduled entry on the frequency at the site. With the operator's antennas all of them
   * share the antenna; with the schedule's, entries without an HFCC antenna get the generic one
   * (distinctAntennas lists the patterns then).
   */
  entry: ScheduleEntry;
  entries: number;
  antenna: AntennaModel;
  pattern: TxPattern | null;
  powerKw: number;
  /** The entries' antennas (pattern keys, or "generic") when they differ. */
  distinctAntennas?: string[];
}

export type AntennaConfig = 'schedule' | 'operator';

/** The WRMI transmitters with the antenna the app gives them: the schedule's (HFCC) or the operator's. */
export function wrmiTransmissions(data: ScheduleData, config: AntennaConfig): WrmiTransmission[] {
  const saved = TX_MODEL_PIECES.operatorAntennas;
  TX_MODEL_PIECES.operatorAntennas = config === 'operator';
  try {
    const atSite = data.entries.filter((e) => {
      const s = data.sites[e.siteId];
      return s && s.precision === 'site' && distanceKm(s, WRMI_SITE) <= WRMI_SITE_KM;
    });
    return WRMI_ANTENNA_TABLE.assignments.map((a) => {
      const list = atSite.filter((e) => Math.round(e.khz) === a.khz);
      if (!list.length) throw new Error(`no scheduled entry on ${a.khz} kHz at WRMI`);
      const models = list.map((e) => {
        const ctx = transmissionContext(data, e)!;
        const antenna = inferAntenna(ctx);
        return { e, antenna, power: powerFor(ctx, antenna), key: (antenna.pattern ? txPattern(antenna.pattern, antenna.pattern.freqMHz)?.key : undefined) ?? 'generic' };
      });
      // Several entries on one frequency: report whether they share the antenna.
      const keys = new Set(models.map((m) => m.key));
      const m = models[0];
      return {
        transmitter: a.transmitter,
        khz: a.khz,
        entry: m.e,
        entries: list.length,
        antenna: m.antenna,
        pattern: m.antenna.pattern ? txPattern(m.antenna.pattern, m.antenna.pattern.freqMHz) : null,
        powerKw: m.power.kw,
        ...(keys.size > 1 ? { distinctAntennas: [...keys] } : {}),
      };
    });
  } finally {
    TX_MODEL_PIECES.operatorAntennas = saved;
  }
}

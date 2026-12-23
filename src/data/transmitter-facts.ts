/**
 * Facts about individual transmitters that no schedule source gives, each taken from a cited
 * source: a regulator's register, the operator, or, when nothing better exists, a third party.
 *
 * The schedules used by the app give the power and antenna of a transmission only for HFCC
 * registrations (src/data/hfcc-match.ts) and WRMI's own site (wrmi-facility.ts). For the other
 * transmissions the model falls back to a power assumed by kind of service and a beam inferred
 * from the target area (src/propagation/antenna.ts). Where that fallback is known to be wrong, a
 * fact here replaces it:
 *
 *  - power: the value the model uses (the median of the power in use) and its uncertainty. A
 *    power is 'documented' when a regulator or the operator gives it for these transmissions, and
 *    'estimated' otherwise; the app shows an estimated power as one it assumes.
 *  - power class: when the sources establish only the kind of site (e.g. that its transmitters are
 *    rated at hundreds of kilowatts) and no power for the transmissions, the class assumption for
 *    that kind of service, as the model uses when nothing is documented, with no number of its own.
 *  - antenna: whether the antenna is directional, the beam azimuths the sources give and, only
 *    when a source documents its dimensions, an ITU-R BS.705 designation whose pattern is
 *    calculated as for HFCC antennas. When sources disagree on the azimuth, every azimuth they
 *    give is kept and taken as equally likely (see antenna.ts).
 *  - status: a reason, from a source, to think the transmission may not be on the air. The app
 *    then lists it as unconfirmed ("Sin confirmar") with that reason (src/ranking/certainty.ts).
 *
 * The evidence for each fact is in transmitter-evidence.ts, under the same id: its sources (with
 * dates and the words the fact rests on), each power value they give and whether it is the power
 * in use, the transmitter's rating or a licence's maximum, and the reasoning that leads to the
 * values here. Only the tests, scripts and docs read that file, so its text stays out of the app;
 * a test checks that the two agree. docs/DATA.md lists the facts and those considered and not
 * used.
 *
 * A fact never replaces a value a schedule source gives for the transmission (HFCC's power,
 * azimuth or antenna): it only fills what is missing. Facts are applied when the app runs, so
 * each can be removed or changed on its own, and TX_MODEL_PIECES.citedFacts turns the power and
 * antenna facts off together (scripts/compare-pieces.ts).
 */
import type { Localized } from '../i18n';
import type { ScheduleData, ScheduleEntry } from './types';

export interface PowerFact {
  /** Power the model uses (kW): the median of the power in use. */
  kw: number;
  /** Uncertainty of the power in use (dB, one standard deviation). */
  sigmaDb: number;
  /** documented: a regulator or the operator gives it for these transmissions; estimated: weaker evidence. */
  basis: 'documented' | 'estimated';
  /** Documented lower and upper values of the power in use (kW), shown as a range, when there are two. */
  rangeKw?: readonly [number, number];
}

export interface AntennaFact {
  /**
   * non-directional: the model's generic low-gain antenna, no pattern assumed. directional: a
   * beam towards the azimuths below (a directional antenna with no documented azimuth is left to
   * the generic rule, which infers the beam from the target area).
   */
  kind: 'non-directional' | 'directional';
  /** Azimuths of maximum radiation the sources give (deg). Several: the sources disagree. */
  azimuthsDeg?: readonly number[];
  /** Radiates equally on both sides of the beam (a dipole or a curtain without reflector). */
  bidirectional?: boolean;
  /** ITU-R BS.705 designation, when a source gives the antenna's dimensions, and its design frequency (kHz). */
  designation?: string;
  designKhz?: number;
  basis: 'documented' | 'estimated';
}

export interface TransmitterFact {
  /** Also the id of its evidence in transmitter-evidence.ts. */
  id: string;
  /** Station name as EiBi writes it. */
  station: RegExp;
  /** EiBi transmitter site (ITU country and site code). */
  site: { country: string; code: string };
  /** Frequencies (kHz, matched within 1 kHz); every frequency of the station at the site when absent. */
  khz?: readonly number[];
  power?: PowerFact;
  /**
   * Instead of a power: the kind of service the sources establish for the site's transmitters
   * (see the header). Only 'international' is used.
   */
  powerClass?: 'international';
  antenna?: AntennaFact;
  /** Why the transmission may not be on the air, as the app shows it in each language. */
  possiblyInactive?: Localized;
}

export const TRANSMITTER_FACTS: readonly TransmitterFact[] = [
  // --- Regulators and operators --------------------------------------------------------------
  {
    // HCJB's regional service for Ecuador; 1 kW only from a secondary source; antenna undocumented.
    id: 'hcjb-pichincha-6050',
    station: /^HCJB/,
    site: { country: 'EQA', code: 'c' },
    khz: [6050],
    power: { kw: 1, sigmaDb: 5, basis: 'estimated' },
    antenna: { kind: 'non-directional', basis: 'estimated' },
  },
  {
    // EBC: 100 kW in use (250 kW rating); 312° from EBC's engineering manager.
    id: 'rna-brasilia-11780',
    station: /Nacional.*Amaz/,
    site: { country: 'B', code: 'b' },
    khz: [11780],
    power: { kw: 100, sigmaDb: 2, basis: 'documented' },
    antenna: { kind: 'directional', azimuthsDeg: [312], basis: 'documented' },
  },
  {
    // EBC: 100 kW in use; azimuth disputed: 239° (EBC, 2025) or 344° (a listener's list, 2026).
    id: 'rna-brasilia-6180',
    station: /Nacional.*Amaz/,
    site: { country: 'B', code: 'b' },
    khz: [6180],
    power: { kw: 100, sigmaDb: 2, basis: 'documented' },
    antenna: { kind: 'directional', azimuthsDeg: [239, 344], basis: 'documented' },
  },
  {
    // Operator: 10 kW by day, 5 kW at night. MCom register: half-wave dipole 10.21 m high, 20°.
    id: 'voz-missionaria-11750',
    station: /Voz Mission/,
    site: { country: 'B', code: 'fp' },
    khz: [11750],
    power: { kw: Math.sqrt(50), sigmaDb: 2, basis: 'documented', rangeKw: [5, 10] },
    antenna: {
      kind: 'directional',
      azimuthsDeg: [20],
      bidirectional: true,
      designation: 'CH1/1/0.4',
      designKhz: 11750,
      basis: 'documented',
    },
  },
  {
    // Operator: 10 kW by day, 5 kW at night; its dipole is not in the register.
    id: 'voz-missionaria-5940',
    station: /Voz Mission/,
    site: { country: 'B', code: 'cb' },
    khz: [5940],
    power: { kw: Math.sqrt(50), sigmaDb: 2, basis: 'documented', rangeKw: [5, 10] },
    antenna: { kind: 'non-directional', basis: 'estimated' },
  },
  {
    // MinTIC's AM plan: 5 kW authorised (call sign HJDH).
    id: 'hjdh-puerto-lleras',
    station: /Alcarav|Voz de tu Conciencia/,
    site: { country: 'CLM', code: 'pl' },
    khz: [5910, 6010],
    power: { kw: 5, sigmaDb: 4, basis: 'documented' },
  },
  {
    // IFT concession: 1 kW.
    id: 'xeppm-6185',
    station: /^Radio Educaci/,
    site: { country: 'MEX', code: 'e' },
    khz: [6185],
    power: { kw: 1, sigmaDb: 3, basis: 'documented' },
  },
  {
    // Traficom licence and the operator: 500 W, non-directional antenna.
    id: 'realmix-6005',
    station: /^RealMix/,
    site: { country: 'FIN', code: 'r' },
    khz: [6005],
    power: { kw: 0.5, sigmaDb: 2, basis: 'documented' },
    antenna: { kind: 'non-directional', basis: 'documented' },
  },
  {
    // Traficom licence: 30 W, non-directional antenna, weekends only (schedule-corrections.ts).
    id: 'radio-ambience-6095',
    station: /^Radio Ambience/,
    site: { country: 'FIN', code: 'lp' },
    khz: [6095],
    power: { kw: 0.03, sigmaDb: 3, basis: 'documented' },
    antenna: { kind: 'non-directional', basis: 'documented' },
  },
  {
    // Traficom licence and the operator: 100 W, non-directional antenna.
    id: 'blacksmith-knoll-6120',
    station: /^Radio Blacksmith Knoll/,
    site: { country: 'FIN', code: 'pk' },
    khz: [6120],
    power: { kw: 0.1, sigmaDb: 2, basis: 'documented' },
    antenna: { kind: 'non-directional', basis: 'documented' },
  },
  {
    // The broadcaster's schedule: 100 kW.
    id: 'bible-voice-tashkent-7590',
    station: /^Bible Voice$/,
    site: { country: 'UZB', code: '' },
    khz: [7590],
    power: { kw: 100, sigmaDb: 0, basis: 'documented' },
  },
  {
    // The broadcaster's schedule: 200 kW.
    id: 'bible-voice-tashkent-9340',
    station: /^Bible Voice$/,
    site: { country: 'UZB', code: '' },
    khz: [9340],
    power: { kw: 200, sigmaDb: 0, basis: 'documented' },
  },
  {
    // No shortwave licence in Traficom's register; 15 W from a listeners' guide.
    id: 'roll-fm-7400',
    station: /^Roll FM/,
    site: { country: 'FIN', code: 'hv' },
    khz: [7400],
    possiblyInactive: {
      es: 'El registro de licencias de radio de Finlandia (Traficom) no tiene una licencia de onda corta para esta emisora.',
      en: 'Finland’s register of radio licences (Traficom) has no shortwave licence for this station.',
    },
    power: { kw: 0.015, sigmaDb: 6, basis: 'estimated' },
  },
  {
    // The power of its transmitter, for when it returns. Off the air since January 2026: a
    // documented suspension (suspensions.ts), so no broadcast is listed meanwhile.
    id: 'northern-star-5895',
    station: /^Radio Northern Star/,
    site: { country: 'NOR', code: 'be' },
    khz: [5895],
    power: { kw: 0.05, sigmaDb: 6, basis: 'estimated' },
  },

  // --- Third parties and secondary sources only (estimated) ----------------------------------
  {
    // 1 kW into a vertical tower (2011).
    id: 'cfrx-toronto-6070',
    station: /^CFRX/,
    site: { country: 'CAN', code: 't' },
    khz: [6070],
    power: { kw: 1, sigmaDb: 3, basis: 'estimated' },
  },
  {
    // A new 1 kW transmitter seen on a visit (2018).
    id: 'radio-tarma-4775',
    station: /^Radio Tarma/,
    site: { country: 'PRU', code: 'ta' },
    khz: [4775],
    power: { kw: 1, sigmaDb: 3, basis: 'estimated' },
  },
  {
    // 5 kW on both frequencies, from a forum (2025).
    id: 'inconfidencia-belo-horizonte',
    station: /^Rádio Inconfid/,
    site: { country: 'B', code: 'c' },
    khz: [6010, 15190],
    power: { kw: 5, sigmaDb: 4, basis: 'estimated' },
  },
  {
    // Transmitters rated 200 kW (secondary sources, unsourced): a high-power international site,
    // not a power. Its transmissions to nearby targets are not small regional ones.
    id: 'voice-of-korea-kujang',
    station: /^Voice of Korea/,
    site: { country: 'KRE', code: 'u' },
    powerClass: 'international',
  },
  {
    // Four transmitters rated 300 kW for "the site near Taipei" (trade press, 2013): as above.
    id: 'rti-tamsui',
    station: /^Radio Taiwan Int/,
    site: { country: 'TWN', code: 's' },
    powerClass: 'international',
  },
];

/** The fact that applies to a transmission, if any (the first that matches). */
export function factForEntry(
  data: ScheduleData,
  e: ScheduleEntry,
  facts: readonly TransmitterFact[] = TRANSMITTER_FACTS,
): TransmitterFact | undefined {
  const site = e.siteId >= 0 ? data.sites[e.siteId] : undefined;
  if (!site || site.precision !== 'site') return undefined;
  const name = data.stations[e.stationId]?.name ?? '';
  return facts.find(
    (f) =>
      f.site.country === site.country &&
      f.site.code === site.code &&
      f.station.test(name) &&
      (!f.khz || f.khz.some((k) => Math.abs(k - e.khz) < 1)),
  );
}

const indexes = new WeakMap<ScheduleData, Map<number, TransmitterFact>>();

/** Entry id → fact, computed once per schedule. */
export function factsByEntry(data: ScheduleData): Map<number, TransmitterFact> {
  let ix = indexes.get(data);
  if (!ix) {
    ix = new Map();
    for (const e of data.entries) {
      const f = factForEntry(data, e);
      if (f) ix.set(e.id, f);
    }
    indexes.set(data, ix);
  }
  return ix;
}

/**
 * Spanish (Argentina) strings of the coverage map. They are loaded with the map
 * (src/i18n/coverage.ts, imported only by its lazily loaded sheet), not with the page; the label
 * of the button that opens it is in es.ts (coverage.button).
 */
import type { Widen } from './es';

export const coverageEs = {
  title: 'Mapa de cobertura',
  region: 'Región',
  noise: 'Ruido eléctrico',
  regions: {
    world: 'Mundo',
    americas: 'América',
    southAmerica: 'Sudamérica',
    centralAmerica: 'Centroamérica y Caribe',
    northAmerica: 'Norteamérica',
    europe: 'Europa',
    africa: 'África',
    asia: 'Asia',
    oceania: 'Oceanía y Pacífico',
  },
  quantity: 'Mostrar',
  showSnr: 'Calidad (SNR)',
  showReliability: 'Probabilidad',
  hour: 'Hora',
  hourValue: (utc: string, local: string, place: string) => `${utc} UTC · ${local} en ${place}`,
  play: 'Recorrer las 24 horas',
  pause: 'Pausar',
  onAir: 'Al aire',
  offAir: 'Fuera del aire',
  offAirNote: 'A esta hora este transmisor no está al aire: el mapa muestra cómo se escucharía si transmitiera.',
  computing: (percent: string) => `Calculando… ${percent} %`,
  failed: 'No se pudo calcular el mapa.',
  noMap: 'No se puede hacer el mapa: no se conoce la ubicación del transmisor.',
  legendSnr: 'Relación señal/ruido mediana, en 5 kHz',
  legendReliability: (fair: string, db: string) =>
    `Porcentaje de días del mes en que la recepción sería “${fair}” o mejor (${db} dB en 5 kHz, 46 dB-Hz), según el modelo`,
  bandAtLeast: (label: string, from: string) => `${label}: ${from} o más`,
  bandBetween: (label: string, from: string, to: string) => `${label}: ${from} a ${to}`,
  bandBelow: (label: string, to: string) => `${label}: menos de ${to} (sin color)`,
  belowPercent: (to: string) => `Menos de ${to} (sin color)`,
  percentBetween: (from: string, to: string) => `${from} a ${to}`,
  percentAtLeast: (from: string) => `${from} o más`,
  antennaDirectional: (gain: string, azimuth: string) => `antena direccional de ${gain} dBi hacia ${azimuth}°`,
  antennaOmni: (gain: string) => `antena no direccional de ${gain} dBi`,
  power: (kw: string, assumed: boolean) => `${kw} kW${assumed ? ' (supuesta)' : ''}`,
  powerChosen: (kw: string) => `${kw} kW (elegida)`,
  /** Only when the power is assumed: another value can be chosen. */
  powerLabel: 'Potencia del transmisor (no conocida)',
  when: (date: string, from: string, to: string, mid: string) => `${date}, ${from}–${to} UTC (calculado a las ${mid} UTC)`,
  caption: (noise: string, step: string) =>
    `Estimación para un día típico del mes (mediana de VOACAP), con antena receptora isotrópica y ruido eléctrico “${noise}”. Cada cuadro es un punto calculado cada ${step}°; no se interpola entre puntos.`,
  tapHint: 'Tocá el mapa para ver los valores de un punto.',
  tooltip: (snr: string, quality: string, percent: string) => `${snr} dB (${quality}) · ${percent} % de los días`,
  tooltipIfOnAir: (values: string) => `si transmitiera, ${values}`,
  noValue: 'sin valor',
  downloadPng: 'Descargar imagen',
  downloadCsv: 'Descargar datos (CSV)',
  transmitter: 'Transmisor',
  receiver: 'Vos',
  credit: 'Onda Corta · VOACAP método 30 (versión en TypeScript)',
};

export type CoverageStrings = Widen<typeof coverageEs>;

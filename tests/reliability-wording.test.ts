/**
 * How the technical details say VOACAP's reliability: a share of days of the month, rounded to
 * tenths, with the extremes said in words.
 */
import { describe, expect, it } from 'vitest';
import { en } from '../src/i18n/en';
import { es } from '../src/i18n/es';

describe('reliability wording', () => {
  it('says it in tenths of the days of the month in Spanish', () => {
    const s = (p: number) => es.details.reliabilityValue(p, 'Regular', '9');
    expect(s(70)).toBe(
      'Según el modelo, a esta hora la recepción sería regular o mejor aproximadamente 7 de cada 10 días del mes, suponiendo que la emisora esté transmitiendo (70 %; umbral “Regular”: 9 dB en 5 kHz).',
    );
    expect(s(5)).toContain('aproximadamente 1 de cada 10 días del mes');
    expect(s(94)).toContain('aproximadamente 9 de cada 10 días del mes');
    expect(s(95)).toContain('casi todos los días del mes');
    expect(s(100)).toContain('casi todos los días del mes');
    expect(s(4)).toContain('menos de 1 de cada 20 días del mes');
    expect(s(0)).toContain('menos de 1 de cada 20 días del mes');
    // Never 0 or 100 %: the rounded extremes are said as bounds.
    expect(s(100)).toContain('(> 99 %;');
    expect(s(0)).toContain('(< 1 %;');
    expect(s(99)).toContain('(99 %;');
  });

  it('gives the cards a short probability', () => {
    expect(es.probability(80)).toBe('Probabilidad 80 %');
    expect(es.probability(100)).toBe('Probabilidad > 99 %');
    expect(es.probability(0)).toBe('Probabilidad < 1 %');
    expect(en.probability(80)).toBe('Probability 80%');
    expect(en.probability(100)).toBe('Probability > 99%');
  });

  it('says it in tenths of the days of the month in English', () => {
    const s = (p: number) => en.details.reliabilityValue(p, 'Fair', '9');
    expect(s(70)).toBe(
      'According to the model, reception at this hour would be fair or better on about 7 days out of 10 in the month, assuming the station is on air (70%; “Fair” threshold: 9 dB in 5 kHz).',
    );
    expect(s(12)).toContain('on about 1 day out of 10 in the month');
    expect(s(96)).toContain('on almost every day of the month');
    expect(s(3)).toContain('on fewer than 1 day in 20');
  });
});

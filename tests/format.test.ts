import { describe, expect, it } from 'vitest';
import {
  endLabel,
  formatCoords,
  formatDec1,
  formatKhz,
  formatKm,
  formatTime,
  isValidTimeZone,
  khzForClipboard,
  localDateParts,
  meterBand,
  relativeDayTime,
  stormLabel,
  switchLabel,
  zonedTimeToUtc,
} from '../src/i18n/format';
import { languageList } from '../src/i18n/names';

const AR = 'America/Argentina/Buenos_Aires';
const ms = (iso: string) => Date.parse(iso);

describe('Spanish number formatting', () => {
  it('groups thousands with a dot and uses a decimal comma', () => {
    expect(formatKhz(9650)).toBe('9.650');
    expect(formatKhz(6765.1)).toBe('6.765,1');
    expect(formatKhz(5980)).toBe('5.980');
    expect(formatDec1(-3.25)).toMatch(/^-3,[23]$/);
    expect(formatKm(12412.4)).toBe('12.410 km'); // long distances to the nearest 10 km
    expect(formatKm(412.4)).toBe('412 km');
  });

  it('copies frequencies without grouping', () => {
    expect(khzForClipboard(9650)).toBe('9650');
    expect(khzForClipboard(6765.1)).toBe('6765.1');
  });

  it('formats coordinates with hemispheres', () => {
    expect(formatCoords(-38.0055, -57.5426)).toBe('38,01° S · 57,54° O');
    expect(formatCoords(52.52, 13.4)).toBe('52,52° N · 13,40° E');
  });
});

describe('storm notice', () => {
  const BER = 'Europe/Berlin';
  const now = ms('2026-12-20T12:48:00Z'); // Sunday 13:48 in Heidelberg
  const tail = '. En esas horas la recepción puede ser peor que lo estimado, sobre todo en trayectos que pasan cerca de los polos.';
  const ahead = (start: string, end: string | null, maxKp: number) =>
    stormLabel({ kind: 'ahead', startMs: ms(start), endMs: end ? ms(end) : null, maxKp }, now, BER);
  it('says when a forecast storm starts and ends, relative to the chosen day', () => {
    expect(ahead('2026-12-20T18:00:00Z', '2026-12-21T06:00:00Z', 5)).toBe(
      `Se pronostica una tormenta geomagnética leve desde las 19:00 hasta mañana a las 07:00 (índice Kp previsto: hasta 5,0)${tail}`,
    );
    expect(ahead('2026-12-20T18:00:00Z', '2026-12-20T23:00:00Z', 4.67)).toContain(
      'desde las 19:00 hasta la medianoche (índice Kp previsto: hasta 4,7)',
    );
    expect(ahead('2026-12-20T23:00:00Z', '2026-12-22T02:00:00Z', 6)).toContain(
      'tormenta geomagnética moderada desde la medianoche hasta el martes a las 03:00',
    );
    // Qualifiers follow NOAA's G scale.
    expect(ahead('2026-12-20T18:00:00Z', null, 7)).toContain('una tormenta geomagnética fuerte desde');
    expect(ahead('2026-12-20T18:00:00Z', null, 8.67)).toContain('una tormenta geomagnética severa desde');
    expect(ahead('2026-12-20T18:00:00Z', null, 9)).toContain('una tormenta geomagnética extrema desde');
    // Lasting until the end of NOAA's forecast: no end time.
    expect(ahead('2026-12-21T09:00:00Z', null, 5.33)).toBe(
      `Se pronostica una tormenta geomagnética leve desde mañana a las 10:00 (índice Kp previsto: hasta 5,3)${tail}`,
    );
  });

  it('says until when a storm at the chosen time lasts', () => {
    const t = ms('2026-12-20T18:30:00Z'); // 19:30 in Heidelberg
    const rest = '. La recepción puede ser peor que lo estimado, sobre todo en trayectos que pasan cerca de los polos.';
    const end = ms('2026-12-21T06:00:00Z');
    expect(stormLabel({ kind: 'now', kp: { kp: 4.67, kind: 'predicted' }, endMs: end, maxKp: 5 }, t, BER)).toBe(
      `Se pronostica una tormenta geomagnética leve hasta mañana a las 07:00 (índice Kp previsto: hasta 5,0)${rest}`,
    );
    expect(stormLabel({ kind: 'now', kp: { kp: 5.33, kind: 'estimated' }, endMs: ms('2026-12-20T21:00:00Z'), maxKp: 5.33 }, t, BER)).toBe(
      `Hay una tormenta geomagnética leve en curso (índice Kp 5,3); se pronostica que siga hasta las 22:00${rest}`,
    );
    expect(stormLabel({ kind: 'now', kp: { kp: 5, kind: 'observed' }, endMs: null, maxKp: 5 }, t, BER)).toBe(
      `Hay una tormenta geomagnética leve en curso (índice Kp 5,0)${rest}`,
    );
    expect(stormLabel({ kind: 'now', kp: { kp: 6, kind: 'predicted' }, endMs: null, maxKp: 6 }, t, BER)).toBe(
      `Se pronostica una tormenta geomagnética moderada para esta hora (índice Kp previsto: hasta 6,0)${rest}`,
    );
  });
});

describe('local time', () => {
  it('uses 24-hour time in the location time zone', () => {
    expect(formatTime(ms('2026-12-18T23:00:00Z'), AR)).toBe('20:00');
    expect(formatTime(ms('2026-12-18T03:05:00Z'), AR)).toBe('00:05');
    expect(formatTime(ms('2026-12-18T23:00:00Z'), 'Asia/Kolkata')).toBe('04:30');
  });

  it('converts a local wall-clock time to UTC', () => {
    expect(new Date(zonedTimeToUtc(2026, 12, 18, 22, 0, AR)).toISOString()).toBe('2026-12-19T01:00:00.000Z');
    // Across a DST change in Europe (29 March 2026, 02:00 → 03:00 CEST).
    expect(new Date(zonedTimeToUtc(2026, 3, 29, 12, 0, 'Europe/Berlin')).toISOString()).toBe('2026-03-29T10:00:00.000Z');
    expect(new Date(zonedTimeToUtc(2026, 3, 28, 12, 0, 'Europe/Berlin')).toISOString()).toBe('2026-03-28T11:00:00.000Z');
    const p = localDateParts(ms('2026-12-19T01:00:00Z'), AR);
    expect(p).toEqual({ y: 2026, m: 12, d: 18, hh: 22, mm: 0 });
  });

  it('describes when a programme ends', () => {
    const now = ms('2026-12-18T20:00:00Z'); // 17:00 in Argentina (Friday)
    expect(endLabel(ms('2026-12-18T21:30:00Z'), now, AR)).toBe('Hasta las 18:30');
    expect(endLabel(ms('2026-12-19T05:00:00Z'), now, AR)).toBe('Hasta mañana a las 02:00');
    expect(endLabel(ms('2026-12-20T13:00:00Z'), now, AR)).toBe('Hasta el domingo a las 10:00');
    expect(endLabel(null, now, AR)).toBe('Las 24 horas');
    // Ends exactly at local midnight; and a midnight crossing in local time but not in UTC.
    expect(endLabel(ms('2026-12-19T03:00:00Z'), ms('2026-12-19T01:30:00Z'), AR)).toBe('Hasta la medianoche');
    expect(endLabel(ms('2026-12-19T04:00:00Z'), ms('2026-12-19T01:30:00Z'), AR)).toBe('Hasta mañana a las 01:00');
  });

  it('describes a change of language on the same frequency', () => {
    const now = ms('2026-12-18T20:00:00Z'); // 17:00 in Argentina
    expect(switchLabel('castellano', ms('2026-12-18T21:30:00Z'), now, AR)).toBe('Cambia a castellano a las 18:30');
    expect(switchLabel('castellano', ms('2026-12-19T03:00:00Z'), ms('2026-12-19T01:30:00Z'), AR)).toBe(
      'Cambia a castellano a la medianoche',
    );
    expect(switchLabel('inglés', ms('2026-12-19T04:00:00Z'), ms('2026-12-19T01:30:00Z'), AR)).toBe(
      'Cambia a inglés mañana a las 01:00',
    );
  });

  it('names languages at the start and in the middle of a sentence', () => {
    const table = {};
    expect(languageList(['S'], table)).toBe('Castellano');
    expect(languageList(['S'], table, true)).toBe('castellano');
    expect(languageList(['E', 'F'], table)).toBe('Inglés y francés');
    expect(languageList(['F', 'E'], table)).toBe('Francés e inglés');
    expect(languageList(['A', 'HI'], table, true)).toBe('árabe e hindi');
    expect(languageList(['S', 'YUN'], table)).toBe('Castellano y lenguas de Yunnan');
  });

  it('describes later listening times', () => {
    const now = ms('2026-12-18T20:00:00Z');
    expect(relativeDayTime(ms('2026-12-19T01:00:00Z'), now, AR)).toBe('hoy a las 22:00');
    expect(relativeDayTime(ms('2026-12-19T10:00:00Z'), now, AR)).toBe('mañana a las 07:00');
  });

  it('accepts nautical and UTC zones and rejects nonsense', () => {
    expect(isValidTimeZone('Etc/GMT+3')).toBe(true);
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
  });
});

describe('meter bands', () => {
  it('maps frequencies to broadcast bands', () => {
    expect(meterBand(9650)).toBe(31);
    expect(meterBand(6070)).toBe(49);
    expect(meterBand(15345)).toBe(19);
    expect(meterBand(8000)).toBeNull();
  });
});

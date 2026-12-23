import { describe, expect, it } from 'vitest';
import {
  MIN_POPULATION,
  spanishAdmin1Name,
  spanishPlaceName,
  type SpanishAlternate,
} from '../scripts/lib/spanish-place-names';
import { flagEmoji, flagForItu } from '../src/data/codes/countries';
import { countryName, isoCountryName } from '../src/i18n/names';

/** GeoNames Spanish rows; "*" marks a preferred name, "~" a colloquial one, "†" a historic one. */
function rows(...names: string[]): SpanishAlternate[] {
  return names.map((n) => ({
    name: n.replace(/[*~†]/g, ''),
    preferred: n.includes('*'),
    colloquial: n.includes('~'),
    historic: n.includes('†'),
  }));
}

const BIG = 1_000_000;

describe('Spanish names of places', () => {
  it('uses the Spanish name of a large place abroad', () => {
    expect(spanishPlaceName('1', 'Munich', 'DE', BIG, rows('Múnich'))).toBe('Múnich');
    expect(spanishPlaceName('1', 'Cape Town', 'ZA', BIG, rows('Ciudad del Cabo', 'El Cabo'))).toBe('Ciudad del Cabo');
    expect(spanishPlaceName('1', 'Istanbul', 'TR', BIG, rows('Constantinopla†', 'Estambul*'))).toBe('Estambul');
  });

  it('adds Spanish accents to the same name, but never removes diacritics', () => {
    expect(spanishPlaceName('1', 'Hanoi', 'VN', BIG, rows('Hanoi', 'Hanói*'))).toBe('Hanói');
    expect(spanishPlaceName('1', 'Kuldīga', 'LV', BIG, rows('Kuldiga'))).toBe('Kuldīga');
    expect(spanishPlaceName('1', 'Bodø', 'NO', BIG, rows('Bodo'))).toBe('Bodø');
    expect(spanishPlaceName('1', 'Mumbai', 'IN', BIG, rows('Mumbai', 'Bombay*†'))).toBe('Mumbai');
  });

  it('keeps the name of a small place', () => {
    expect(spanishPlaceName('1', 'Villefranque', 'FR', MIN_POPULATION - 1, rows('Milafranga'))).toBe('Villefranque');
    expect(spanishPlaceName('1', 'Assisi', 'IT', MIN_POPULATION - 1, rows('Asís*'))).toBe('Assisi');
  });

  it('uses only preferred names in Spanish-speaking countries', () => {
    expect(spanishPlaceName('1', 'Mexico City', 'MX', BIG, rows('Ciudad de México*', 'México'))).toBe('Ciudad de México');
    expect(spanishPlaceName('1', 'San José', 'CR', BIG, rows('Pizote'))).toBe('San José');
  });

  it('does not take a longer or shorter form of the same name for a translation', () => {
    expect(spanishPlaceName('1', 'Salta', 'AR', BIG, rows('Ciudad de Salta*'))).toBe('Salta');
    expect(spanishPlaceName('1', 'San Carlos de Bariloche', 'AR', BIG, rows('Bariloche*'))).toBe('San Carlos de Bariloche');
    expect(spanishPlaceName('1', 'Le Cannet', 'FR', BIG, rows('Cannet*'))).toBe('Le Cannet');
  });

  it('skips rows that are not Spanish names', () => {
    expect(spanishPlaceName('1', 'Dubrovnik', 'HR', BIG, rows('la perla del Adriático'))).toBe('Dubrovnik');
    expect(spanishPlaceName('1', 'Ivry-sur-Seine', 'FR', BIG, rows('Ivry sobre Sena'))).toBe('Ivry-sur-Seine');
    expect(spanishPlaceName('1', 'Kobe', 'JP', BIG, rows('Kōbe'))).toBe('Kobe');
    expect(spanishPlaceName('1', 'Barda', 'AZ', BIG, rows('Bərdə'))).toBe('Barda');
  });

  it('applies the curated corrections', () => {
    expect(spanishPlaceName('3553478', 'Havana', 'CU', BIG, rows('La Habana'))).toBe('La Habana');
    expect(spanishPlaceName('3089658', 'Oświęcim', 'PL', BIG, rows('Auschwitz'))).toBe('Oświęcim');
  });
});

describe('Spanish names of first-level divisions', () => {
  it('drops the kind of unit and keeps the name', () => {
    expect(spanishAdmin1Name('AR.05', 'Cordoba', rows('Provincia de Córdoba*', 'Córdoba'))).toBe('Córdoba');
    expect(spanishAdmin1Name('CL.14', 'Los Lagos Region', rows('Región de Los Lagos*', 'Los Lagos'))).toBe('Los Lagos');
    expect(spanishAdmin1Name('JP.34', 'Saitama', rows('prefectura de Saitama'))).toBe('Saitama');
    expect(spanishAdmin1Name('RU.56', 'Oryol oblast', rows('óblast de Oriol'))).toBe('Óblast de Oriol');
  });

  it('drops an English word for the kind of unit', () => {
    expect(spanishAdmin1Name('BO.08', 'Santa Cruz Department', rows('Santa Cruz'))).toBe('Santa Cruz');
    expect(spanishAdmin1Name('CO.29', 'Valle del Cauca Department')).toBe('Valle del Cauca');
    expect(spanishAdmin1Name('SI.99', 'Municipality of Radeče', rows('Radece Municipio'))).toBe('Radeče');
    expect(spanishAdmin1Name('ZM.01', 'Western Province')).toBe('Western Province');
  });

  it('translates English names', () => {
    expect(spanishAdmin1Name('DE.02', 'Bavaria', rows('Baviera*', 'Bayern'))).toBe('Baviera');
    expect(spanishAdmin1Name('ES.51', 'Andalusia', rows('Andalucía', 'Comunidad Autónoma de Andalucía'))).toBe('Andalucía');
  });

  it('applies the curated corrections', () => {
    expect(spanishAdmin1Name('DE.13', 'Saxony', rows('Sachsen*'))).toBe('Sajonia');
  });
});

describe('country names', () => {
  it('follows Argentine usage for both ISO and ITU codes', () => {
    expect(isoCountryName('RO')).toBe('Rumania');
    expect(countryName('ROU')).toBe('Rumania');
    expect(isoCountryName('DE')).toBe('Alemania');
  });

  it('gives the islands of the South Atlantic their Argentine names and flag', () => {
    expect(isoCountryName('FK')).toBe('Islas Malvinas');
    expect(countryName('FLK')).toBe('Islas Malvinas');
    expect(isoCountryName('GS')).toBe('Islas Georgias del Sur y Sandwich del Sur');
    expect(countryName('SGA')).toBe('Islas Georgias del Sur');
    expect(countryName('SSI')).toBe('Islas Sandwich del Sur');
    for (const flag of [flagEmoji('FK'), flagEmoji('GS'), flagForItu('FLK'), flagForItu('SGA'), flagForItu('SSI')]) {
      expect(flag).toBe(flagEmoji('AR'));
    }
    expect(flagEmoji('AR')).toBe('🇦🇷');
    expect(flagEmoji('DE')).toBe('🇩🇪');
  });
});

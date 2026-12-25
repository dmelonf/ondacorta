/**
 * The coverage map's strings in the language of this page load. Only the map's sheet imports this
 * module, so the strings of both languages travel in its separate chunk, not in the page's bundle.
 */
import { coverageEn } from './coverage-en';
import { coverageEs, type CoverageStrings } from './coverage-es';
import { lang } from './index';

export const coverageUi: CoverageStrings = lang === 'en' ? coverageEn : coverageEs;

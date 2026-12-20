/**
 * Corrections of EiBi transmitter-site coordinates that independent sources show to be wrong.
 *
 * A correction applies only while EiBi still gives the coordinates it replaces (within 0.01°).
 * If EiBi fixes or moves the site, the correction stops applying and the build warns, so that it
 * can be removed. Every correction applied is listed in meta.json (`schedule.siteCorrections`),
 * with its reason and evidence. The evidence is documented in docs/DATA.md.
 */
export interface SiteCorrection {
  /** EiBi's ITU country code and site code. */
  country: string;
  code: string;
  /** The coordinates EiBi gives, which are replaced (deg). */
  eibi: { lat: number; lon: number };
  /** The corrected coordinates (deg). */
  lat: number;
  lon: number;
  reason: string;
  /** Independent sources that show the error and locate the site. */
  evidence: string[];
  /** When the evidence was checked (ISO date). */
  checked: string;
}

/** A correction as applied to a build, for meta.json. */
export interface AppliedSiteCorrection {
  country: string;
  code: string;
  name: string;
  from: [number, number];
  to: [number, number];
  reason: string;
  evidence: string[];
  checked: string;
}

const TOLERANCE_DEG = 0.01;

export const SITE_CORRECTIONS: readonly SiteCorrection[] = [
  {
    country: 'CHN',
    code: 'as',
    eibi: { lat: 37.45, lon: 107.6833 },
    lat: 34.45,
    lon: 107.6833,
    reason:
      'Latitude 37°27′ N written for 34°27′ N. EiBi names the site Baoji-Sifangshan, station "724" (Shaanxi), but ' +
      '37.45° N 107.68° E is in Dingbian County (Yulin), about 340 km north of Baoji. At 34°27′ N, with EiBi\'s own ' +
      'longitude, the point is in Gujun, Qishan County (Baoji), 4 km from Sifangshan village.',
    evidence: [
      'Chinese Wikipedia, "国家广播电视总局无线电台管理局" (revision 90249567): station 724 at 陕西省宝鸡市岐山县画鲁路, Qishan County, Baoji.',
      'OpenStreetMap: 四方山村 (Sifangshan village), Gujun, Qishan County, Baoji, at 34.484° N 107.692° E (node 14045804797).',
      'OpenStreetMap (Nominatim reverse geocoding): 37.45° N 107.6833° E lies in Youfangzhuang, Dingbian County, Yulin; ' +
        '34.45° N 107.6833° E in Gujun, Qishan County, Baoji.',
      'HFCC B26: the 34 transmissions EiBi lists at Baoji-Sifangshan are all filed at HFCC site BJI "Baoji" ' +
        '(34°30′ N 107°10′ E), HFCC\'s only site near Baoji.',
    ],
    checked: '2026-12-20',
  },
];

/** The correction that applies to an EiBi site as EiBi gives it, if any. */
export function siteCorrection(
  site: { country: string; code: string; lat: number; lon: number },
  corrections: readonly SiteCorrection[] = SITE_CORRECTIONS,
): SiteCorrection | undefined {
  return corrections.find(
    (c) =>
      c.country === site.country &&
      c.code === site.code &&
      Math.abs(site.lat - c.eibi.lat) <= TOLERANCE_DEG &&
      Math.abs(site.lon - c.eibi.lon) <= TOLERANCE_DEG,
  );
}

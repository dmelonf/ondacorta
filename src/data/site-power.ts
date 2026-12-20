/**
 * Transmitter powers written into EiBi site names.
 *
 * EiBi gives no power per transmission, but some of its site names carry the nominal power of
 * the site's transmitters, e.g. "Tiganesti 300kW", "Aligarh (4x250kW)",
 * "Beijing-Doudian (150/500 kW CRI)", "Guwahati (1x200kW, 1x50kW)". These are documented values
 * for the site, not for a particular transmission: when a name lists several, any of them may be
 * in use.
 */

/** A number, or several separated by "/", immediately followed by "kW" ("4x250kW" yields 250). */
const KW = /(\d+(?:[.,]\d+)?(?:\s*\/\s*\d+(?:[.,]\d+)?)*)\s*kW\b/gi;

/** Nominal transmitter powers (kW) named in a site name, ascending and without repeats. */
export function powersFromSiteName(name: string): number[] {
  const out = new Set<number>();
  for (const m of name.matchAll(KW)) {
    for (const part of m[1].split('/')) {
      const kw = Number(part.trim().replace(',', '.'));
      if (kw > 0 && Number.isFinite(kw)) out.add(kw);
    }
  }
  return [...out].sort((a, b) => a - b);
}

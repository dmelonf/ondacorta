/** Normalisation used both when building the place index and when searching it. */
export function normalizeForSearch(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’'`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Shard of the place index holding names that start with this normalised key: the first two
 * characters ("ma", "b_" for "b" followed by a space or digit), or "__" for other initials.
 */
export function shardKeyFor(normalized: string): string {
  const a = normalized[0] ?? '_';
  if (!/[a-z]/.test(a)) return '__';
  const b = normalized[1] ?? '_';
  return a + (/[a-z]/.test(b) ? b : '_');
}

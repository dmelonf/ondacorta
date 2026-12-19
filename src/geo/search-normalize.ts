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

/**
 * Words that do not start a search key on their own: "de bariloche" is not indexed, "bariloche" is.
 * Articles and prepositions of the languages most common in place names.
 */
const LINKING_WORDS = new Set([
  'a', 'al', 'am', 'an', 'd', 'da', 'das', 'de', 'dei', 'del', 'della', 'der', 'des', 'di', 'die', 'do', 'dos', 'du',
  'e', 'el', 'en', 'et', 'i', 'im', 'in', 'l', 'la', 'las', 'le', 'les', 'lo', 'los', 'of', 'on', 'sur', 'the', 'y', 'zu', 'zum', 'zur',
]);

/**
 * Normalised search keys of a place name: the whole name and every tail that starts at a later
 * word, so that "San Carlos de Bariloche" is found as "Bariloche" or "Carlos", and "Villa Carlos
 * Paz" as "Carlos Paz". Tails that start with a linking word ("de bariloche") or a digit are left
 * out.
 */
export function searchKeys(name: string): string[] {
  const full = normalizeForSearch(name);
  if (!full) return [];
  const words = full.split(' ');
  const keys = [full];
  for (let i = 1; i < words.length; i++) {
    const w = words[i];
    if (w.length < 2 || LINKING_WORDS.has(w) || !/^[a-z]/.test(w)) continue;
    keys.push(words.slice(i).join(' '));
  }
  return keys;
}

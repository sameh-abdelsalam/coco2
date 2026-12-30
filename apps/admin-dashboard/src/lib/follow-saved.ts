const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The same value whatever the order of its keys; a missing key is the same as an undefined one. */
function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => same(v, b[i]));
  if (!isObject(a) || !isObject(b)) return false;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => same(a[k], b[k]));
}

/**
 * The draft of a settings page after the saved settings changed from `was` to `now` elsewhere: what the
 * merchant changed stays, field by field, and everything else follows. Otherwise the old values would
 * read as the merchant's own edits and the next save would write them back.
 */
export function followSaved<T>(draft: T, was: T, now: T): T {
  if (same(draft, was)) return now;
  if (!isObject(draft) || !isObject(was) || !isObject(now)) return draft;
  const keys = new Set([...Object.keys(now), ...Object.keys(draft)]);
  return Object.fromEntries([...keys].map((k) => [k, followSaved(draft[k], was[k], now[k])])) as T;
}

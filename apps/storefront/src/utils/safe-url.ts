/**
 * A merchant- or storage-supplied link is only ever rendered when it is a plain web address:
 * a javascript:/data: value pasted into Settings (or tampered into localStorage) never
 * becomes a clickable href on the customer's page.
 */
export function safeHttpUrl(url: string | undefined | null): string {
  const v = (url || '').trim();
  return /^https?:\/\/[^\s]+$/i.test(v) ? v : '';
}

/** The pay page may also be a same-site path the server handed back. */
export function safePayUrl(url: string | undefined | null): string {
  const v = (url || '').trim();
  if (safeHttpUrl(v)) return v;
  return /^\/(?!\/)[^\s]*$/.test(v) ? v : '';
}

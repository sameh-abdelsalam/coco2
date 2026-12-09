// Store images are uploaded in two sizes (internal/uploads): "<name>-l.webp" (1600 px, product
// pages) and "<name>-s.webp" (480 px, lists). Lists and small pictures use the small one, so a
// phone on 4G downloads a fraction of the bytes (owner, 2026-11-29: the store opens in under 2.5 s).

/** The small version of an uploaded image; other addresses are returned as they are. */
export const thumb = (url?: string): string | undefined => (url ? url.replace(/-l\.(webp|jpg)$/, '-s.$1') : url);

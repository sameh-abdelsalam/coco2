import { storageKey } from './paths';

// Preview links' tokens (owner 2026-12-08), kept for the whole visit and taken out of the address bar
// so they never leave in a Referer to an outside link. Customers never have one.
// ?preview=... opens the unpublished store design; ?page_preview=... a landing page's draft.
function keepToken(param: string, key: string): string {
  const raw = new URLSearchParams(window.location.search).get(param) ?? '';
  // The address keeps ?<param>=on so the merchant sees it is a preview; the secret itself is not kept there.
  const t = raw === 'on' ? '' : raw;
  if (t) {
    try {
      sessionStorage.setItem(key, t);
    } catch {
      // Blocked storage: the token still works for this page load from the variable below.
    }
    const u = new URL(window.location.href);
    u.searchParams.set(param, 'on');
    window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash);
  }
  if (t) return t;
  try {
    return sessionStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

// Scoped to this store: on a shared domain one store's preview token is never sent to another.
export const previewToken = keepToken('preview', storageKey('coco-preview'));
export const pagePreviewToken = keepToken('page_preview', storageKey('coco-page-preview'));

const addParam = (path: string, name: string, token: string) => (token ? `${path}${path.includes('?') ? '&' : '?'}${name}=${encodeURIComponent(token)}` : path);

/** The path with the design preview token added when there is one. */
export const withPreview = (path: string) => addParam(path, 'preview', previewToken);

/** A landing page's path with its draft preview token (the server reads it as preview). */
export const withPagePreview = (path: string) => addParam(path, 'preview', pagePreviewToken);

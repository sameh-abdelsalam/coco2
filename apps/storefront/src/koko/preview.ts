// The design preview link's token (?preview=...), kept for the whole visit so every page shows the
// unpublished draft (owner 2026-12-08). Customers never have one.
export const previewToken = (() => {
  const t = new URLSearchParams(window.location.search).get('preview') ?? '';
  if (t) {
    sessionStorage.setItem('koko-preview', t);
    // Out of the address bar, so it never leaves in a Referer to an outside link.
    const u = new URL(window.location.href);
    u.searchParams.delete('preview');
    window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash);
  }
  return t || sessionStorage.getItem('koko-preview') || '';
})();

/** The path with the preview token added when there is one. */
export const withPreview = (path: string) => (previewToken ? `${path}${path.includes('?') ? '&' : '?'}preview=${encodeURIComponent(previewToken)}` : path);

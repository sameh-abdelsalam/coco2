import { useEffect } from 'react';

// Owner 2026-12-10: the browser fills saved emails and passwords only on sign-in and sign-up; inside
// the dashboard no field is filled by itself (a token or a code box looked like a password to it).
// An SMS code box keeps one-time-code so the phone can still offer the code.
export function blockAutofill(el: Element) {
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLFormElement)) return;
  if (el.getAttribute('autocomplete') === 'one-time-code') return;
  // Browsers ignore "off" on a password box; "new-password" stops them filling a saved one.
  const want = el instanceof HTMLInputElement && el.type === 'password' ? 'new-password' : 'off';
  // Written only when different: the page watcher sees every write, and an equal one would loop.
  if (el.getAttribute('autocomplete') !== want) el.setAttribute('autocomplete', want);
}

function blockUnder(root: ParentNode) {
  root.querySelectorAll('input, textarea, form').forEach(blockAutofill);
}

/** Turns browser autofill off on every field of the page while on (the signed-in dashboard). */
export function useNoAutofill(on: boolean) {
  useEffect(() => {
    if (!on) return;
    blockUnder(document);
    const seen = new MutationObserver((changes) => {
      for (const c of changes) {
        if (c.type === 'attributes') blockAutofill(c.target as Element);
        c.addedNodes.forEach((n) => {
          if (n instanceof Element) {
            blockAutofill(n);
            blockUnder(n);
          }
        });
      }
    });
    // A field whose type or autocomplete changes later (React re-render) is set again.
    seen.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['type', 'autocomplete'] });
    return () => seen.disconnect();
  }, [on]);
}

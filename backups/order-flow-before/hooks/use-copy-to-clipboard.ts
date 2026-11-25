import { useState } from 'react';

/**
 * Copies text and remembers what was copied for a short moment, so the button can show
 * a check mark. Pass a key (for example a row id) when several copy buttons share the hook.
 */
export function useCopyToClipboard(resetMs = 1500) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copy = (text: string, key = 'default') => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), resetMs);
  };

  return { copy, isCopied: (key = 'default') => copiedKey === key };
}

import { useState } from 'react';
import { notify } from '@/lib/notify';

/**
 * Copies text and remembers what was copied for a short moment, so the button can show
 * a check mark. Pass a key (for example a row id) when several copy buttons share the hook.
 */
export function useCopyToClipboard(resetMs = 1500) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copy = (text: string, key = 'default') => {
    const shown = text.length > 60 ? `${text.slice(0, 60)}...` : text;
    // Tell the truth: the browser can refuse the copy (for example when the page is not focused).
    const done = navigator.clipboard?.writeText(text) ?? Promise.reject(new Error('no clipboard'));
    done.then(
      () => notify.success('تم النسخ', { description: shown, duration: 2000, group: 'copy' }),
      () => notify.error('تعذّر النسخ', { description: 'اضغط على الصفحة ثم حاول مرة أخرى.', group: 'copy-failed' }),
    );
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), resetMs);
  };

  return { copy, isCopied: (key = 'default') => copiedKey === key };
}

import { useEffect, useRef, useState } from 'react';
import { notify } from '@/lib/notify';

/**
 * Copies text and remembers what was copied for a short moment, so the button can show
 * a check mark. Pass a key (for example a row id) when several copy buttons share the hook.
 * The copied text itself is never shown in the notification: copy buttons also copy
 * secret keys and tokens, which must not reappear on screen in a toast.
 */
export function useCopyToClipboard(resetMs = 1500) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = (text: string, key = 'default') => {
    const ticket = ++latest.current;
    // Tell the truth: the browser can refuse the copy (for example when the page is not focused),
    // so the check mark appears only once the copy really happened.
    const done = navigator.clipboard?.writeText(text) ?? Promise.reject(new Error('no clipboard'));
    done.then(
      () => {
        notify.success('تم النسخ', { duration: 2000, group: 'copy' });
        if (ticket !== latest.current) return;
        setCopiedKey(key);
        // A new copy restarts the moment, so an older copy's timer never clears the newer check mark.
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setCopiedKey(null), resetMs);
      },
      () => {
        if (ticket === latest.current) setCopiedKey(null);
        notify.error('تعذّر النسخ', { description: 'اضغط على الصفحة ثم حاول مرة أخرى.', group: 'copy-failed' });
      },
    );
  };

  return { copy, isCopied: (key = 'default') => copiedKey === key };
}

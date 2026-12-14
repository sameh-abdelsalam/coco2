import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { finishConnect } from '@/lib/api/inbox-api';
import { errorMessage } from '@/lib/api/client';
import { notify } from '@/lib/notify';

const DONE: Record<string, string> = { ads: 'تم ربط حساب الإعلانات.', whatsapp: 'تم ربط رقم واتساب. اختره لتأكيد الطلبات إن أردت.' };

/**
 * Facebook sends the merchant back to /messages/channels (the return address registered with Meta)
 * with a code, or an error when they cancelled. The signed-in dashboard finishes the connect for its
 * own store and lands on «ربط القنوات»; the state names what was connected. Answers whether it is
 * still finishing, and calls onDone after a connect so the cards read again.
 */
export function useMetaReturn(onDone: () => void): boolean {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const code = params.get('code');
  const state = params.get('state') ?? '';
  const cancelled = params.has('error');
  const [finishing, setFinishing] = useState(!!code);
  const started = useRef('');
  useEffect(() => {
    if (!code && !cancelled) return;
    // One return address is finished once, even if the effect runs again (StrictMode).
    const key = code ?? 'cancelled';
    if (started.current === key) return;
    started.current = key;
    const kind = state.split('.')[1];
    // The new address opens a fresh page (App.tsx keys pages by address), so it is opened only once
    // the connect is saved: opened earlier, it read the channels before the connect and showed none.
    const land = () => navigate(kind === 'ads' ? '/channels?platform=meta' : '/channels', { replace: true });
    if (!code) {
      land();
      return void notify.error('تم إلغاء الربط قبل اكتماله.');
    }
    finishConnect(code, state)
      .then(() => {
        notify.success(DONE[kind] ?? 'تم ربط فيسبوك وإنستجرام.');
        onDone();
      })
      .catch((e) => notify.error('تعذّر إكمال الربط', { description: errorMessage(e) }))
      .finally(() => {
        setFinishing(false);
        // Only while still on the address Facebook returned to: a merchant who moved on stays there.
        if (new URLSearchParams(window.location.search).has('code')) land();
      });
    // Runs once for the address Facebook returned to.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return finishing;
}

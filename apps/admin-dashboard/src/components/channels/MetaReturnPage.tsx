import { useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { finishConnect } from '@/lib/api/inbox-api';
import { errorMessage } from '@/lib/api/client';
import { notify } from '@/lib/notify';

/** What was connected (the state names it), and the settings page it belongs to. */
const KINDS: Record<string, { to: string; done: string }> = {
  ads: { to: '/settings/platforms?platform=meta', done: 'تم ربط حساب الإعلانات.' },
  whatsapp: { to: '/settings/whatsapp', done: 'تم ربط رقم واتساب. اختره لتأكيد الطلبات إن أردت.' },
  pages: { to: '/settings/social', done: 'تم ربط فيسبوك وإنستجرام.' },
};

/**
 * /messages/channels, the return address registered with Meta: Facebook sends the merchant back here
 * with a code, or an error when they cancelled. The signed-in dashboard finishes the connect for its
 * own store, then opens the settings page of what was connected.
 */
export function MetaReturnPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const started = useRef(false);
  useEffect(() => {
    // One return address is finished once, even if the effect runs again (StrictMode).
    if (started.current) return;
    started.current = true;
    const code = params.get('code');
    const state = params.get('state') ?? '';
    const kind = KINDS[state.split('.')[1]] ?? KINDS.whatsapp;
    // Opened only once the connect is saved, so the page never reads the channels before it, and only
    // while still on this address: a merchant who moved on stays there.
    const land = () => window.location.pathname.endsWith('/messages/channels') && navigate(kind.to, { replace: true });
    if (!code) {
      land();
      if (params.has('error')) notify.error('تم إلغاء الربط قبل اكتماله.');
      return;
    }
    finishConnect(code, state)
      .then(() => notify.success(kind.done))
      .catch((e) => notify.error('تعذّر إكمال الربط', { description: errorMessage(e) }))
      .finally(land);
    // Runs once for the address Facebook returned to.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="flex justify-center py-16">
      <DotsSpinner />
    </div>
  );
}

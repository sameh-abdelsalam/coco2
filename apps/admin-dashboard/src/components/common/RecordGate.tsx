import { useEffect, useState, type ReactNode } from 'react';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { ApiError } from '@/lib/api/client';

/**
 * Makes sure one record is in its cache before its page renders: the dashboard holds only the
 * records it has read (orders, customers), so a page opened from a link or a reload reads its
 * record from the server first. While reading it says so; a 404 lets the page show its own
 * "not found" card, and any other failure (network, server) is told as a failure with a retry,
 * never dressed up as a missing record.
 */
export function RecordGate({ id, has, load, children }: { id?: string; has: (id: string) => boolean; load: (id: string) => Promise<unknown>; children: ReactNode }) {
  const [state, setState] = useState<{ id?: string; kind: 'loading' | 'ready' | 'failed' }>(() => ({ id, kind: !id || has(id) ? 'ready' : 'loading' }));
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!id || has(id)) {
      setState({ id, kind: 'ready' });
      return;
    }
    let alive = true;
    setState({ id, kind: 'loading' });
    void load(id).then(
      () => alive && setState({ id, kind: 'ready' }),
      (e) => alive && setState({ id, kind: e instanceof ApiError && e.status === 404 ? 'ready' : 'failed' }),
    );
    return () => {
      alive = false;
    };
    // `has` and `load` are fixed per record kind.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, retry]);

  if (state.id !== id || state.kind === 'loading')
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-xs text-[var(--c-text-2)]" role="status">
        <DotsSpinner className="text-[var(--c-brand)]" />
        جارٍ تحميل السجل
      </div>
    );
  if (state.kind === 'failed')
    return (
      <div className="bg-[var(--c-surface)] border border-[var(--c-line)] rounded-surface p-6 text-center space-y-3" role="alert">
        <p className="text-sm text-[var(--c-text)]">تعذّر تحميل السجل الآن.</p>
        <p className="text-xs text-[var(--c-text-2)]">قد يكون الاتصال انقطع لحظة. السجل نفسه لم يتغير.</p>
        <button
          type="button"
          onClick={() => setRetry((n) => n + 1)}
          className="motion-micro motion-press px-4 py-2 rounded-control text-xs font-bold bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] cursor-pointer"
        >
          إعادة المحاولة
        </button>
      </div>
    );
  return <>{children}</>;
}

import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft, ListChecks } from 'lucide-react';
import { BottomBar } from '@/components/layout/BottomBars';
import { currentUser } from '@/lib/api/session';
import { SETUP_STEPS } from '@/lib/setup';
import { useSetup } from './use-setup';

const isOwner = () => currentUser()?.role === 'owner';

/**
 * Opens the guided setup instead of the home page when the dashboard opens (right after sign-up too),
 * until it is finished or its owner chose otherwise. Any other address opens as asked.
 */
export function useSetupFirst(open: boolean) {
  const { state, left } = useSetup();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (open && isOwner() && pathname === '/' && !state.hidden && left.length) void navigate('/setup', { replace: true });
    // Once, when the dashboard opens: going home later stays home.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

/**
 * The bar at the bottom of every page while a step of the setup is not done; it opens that step. The
 * whole width on a phone, a small one at the right on a wider screen. It gives its place to the
 * table's bulk bar while rows are chosen.
 */
export function SetupButton() {
  const { left } = useSetup();
  const navigate = useNavigate();
  if (!left.length || !isOwner()) return null;
  const done = SETUP_STEPS.length - left.length;
  return (
    <BottomBar spacer="h-13">
      <button
        type="button"
        onClick={() => void navigate(`/setup/${left[0]}`)}
        className="motion-micro motion-press pointer-events-auto relative flex w-full sm:w-80 h-13 items-center gap-3 overflow-hidden px-3 rounded-control border border-[var(--c-brand)] bg-[var(--c-surface)] text-[var(--c-text)] text-start shadow-lg hover:bg-[var(--c-brand-soft)] cursor-pointer [#bottom-bars:has([role=toolbar][aria-hidden=false])_&]:hidden"
      >
        <ListChecks className="w-5 h-5 shrink-0 text-[var(--c-brand)]" aria-hidden />
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block text-xs font-bold">إكمال تجهيز المتجر</span>
          <span className="block text-[11px] text-[var(--c-text-2)]">
            اكتملت {done} من {SETUP_STEPS.length} خطوات
          </span>
        </span>
        <ChevronLeft className="w-4 h-4 shrink-0 text-[var(--c-text-2)]" aria-hidden />
        <span aria-hidden className="absolute bottom-0 inset-x-0 h-1 bg-[var(--c-line)]">
          <span className="block h-full bg-[var(--c-brand)]" style={{ width: `${(done / SETUP_STEPS.length) * 100}%` }} />
        </span>
      </button>
    </BottomBar>
  );
}

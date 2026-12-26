import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ListChecks } from 'lucide-react';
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
 * A small floating icon at the bottom left of every page while a step of the setup is not done
 * (owner, 2026-12-26), with how many are left on it; it opens the first of them. It gives its place
 * to the table's bulk bar while rows are chosen.
 */
export function SetupButton() {
  const { left } = useSetup();
  const navigate = useNavigate();
  if (!left.length || !isOwner()) return null;
  const label = `إكمال تجهيز المتجر، اكتملت ${SETUP_STEPS.length - left.length} من ${SETUP_STEPS.length} خطوات`;
  return (
    <BottomBar spacer="h-12">
      <button
        type="button"
        onClick={() => void navigate(`/setup/${left[0]}`)}
        aria-label={label}
        title={label}
        className="motion-micro motion-press pointer-events-auto relative ms-auto flex size-12 items-center justify-center rounded-control bg-[var(--c-brand)] text-[var(--c-on-brand)] shadow-lg hover:bg-[var(--c-brand-hover)] cursor-pointer [#bottom-bars:has([role=toolbar][aria-hidden=false])_&]:hidden"
      >
        <ListChecks className="w-6 h-6" aria-hidden />
        <span aria-hidden className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 flex items-center justify-center rounded-badge bg-rose-600 text-white text-[11px] font-bold">
          {left.length}
        </span>
      </button>
    </BottomBar>
  );
}

import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ListChecks } from 'lucide-react';
import { BottomBar } from '@/components/layout/BottomBars';
import { currentUser } from '@/lib/api/session';
import { countWords } from '@/lib/count-words';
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

/** The floating button on every page while a step of the setup is not done; it opens that step. */
export function SetupButton() {
  const { left } = useSetup();
  const navigate = useNavigate();
  if (!left.length || !isOwner()) return null;
  return (
    <BottomBar spacer="h-10">
      <button
        type="button"
        onClick={() => void navigate(`/setup/${left[0]}`)}
        className="motion-micro motion-press pointer-events-auto inline-flex w-fit items-center gap-2 px-4 h-10 rounded-control bg-[var(--c-brand)] text-[var(--c-on-brand)] text-xs font-bold shadow-lg hover:bg-[var(--c-brand-hover)] cursor-pointer"
      >
        <ListChecks className="w-4 h-4" aria-hidden />
        إكمال تجهيز المتجر: متبقي {countWords(left.length, 'step')}
      </button>
    </BottomBar>
  );
}

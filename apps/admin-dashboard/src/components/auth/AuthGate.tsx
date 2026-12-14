import { useEffect, useState } from 'react';
import { restoreSeen } from '@/lib/last-seen';
import { RotateCw } from 'lucide-react';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { Toaster } from '@/components/ui/toaster';
import { SignInPage } from '@/components/auth/SignInPage';
import { SignUpPage } from '@/components/auth/SignUpPage';
import { errorMessage } from '@/lib/api/client';
import { logOut, restoreSession, takeNotice, useSession } from '@/lib/api/session';
import { loadAllData } from '@/lib/api/sync';
import { startLiveStream } from '@/lib/api/live';
import { notify } from '@/lib/notify';
import { useDocumentTitle } from '@/hooks/use-document-title';
import { useNoAutofill } from '@/lib/no-autofill';

/**
 * The dashboard opens only for a signed-in user: it checks a saved session, shows the sign-in
 * screen otherwise, then loads the store's data and opens the live stream. A failed load shows
 * the reason with a retry button instead of waiting forever.
 */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const session = useSession();
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // CoCo Orders' intro page links to the dashboard with ?signup=1 to open the sign-up screen first.
  const [signingUp, setSigningUp] = useState(() => new URLSearchParams(window.location.search).has('signup'));
  const signedIn = session.status === 'signedIn';
  const signedOut = session.status === 'signedOut';
  // Whether the store is stopped: the data is read again the moment it opens (a payment, a restart).
  const sub = session.status === 'signedIn' ? session.user.subscription : undefined;
  const stopped = !!sub && (!!sub.suspended || !sub.paidUntil || new Date(sub.paidUntil).getTime() <= Date.now());
  // Inside the dashboard the browser fills no field by itself; sign-in and sign-up keep it (owner 2026-12-10).
  useNoAutofill(signedIn);
  // Before the dashboard opens, the tab names the sign-in or sign-up screen; App.tsx names every page after that.
  useDocumentTitle(signedOut ? (signingUp ? 'إنشاء حساب' : 'تسجيل الدخول') : null);

  useEffect(() => {
    void restoreSession();
    // The confirmation of the step that opened the page fresh (sign-out, new store).
    const notice = takeNotice();
    if (notice) notify.success(notice);
  }, []);

  useEffect(() => {
    if (!signedIn) return;
    // What this member saw before a reload of the tab shows at once and is read again quietly.
    if (session.status === 'signedIn') restoreSeen(session.user.id);
    let stop = () => {};
    let alive = true;
    setLoadError(null);
    loadAllData()
      .then(() => {
        if (!alive) return;
        setReady(true);
        stop = startLiveStream();
      })
      .catch((e) => {
        if (!alive) return;
        const message = errorMessage(e);
        setLoadError(message);
        notify.error('تعذّر تحميل بيانات المتجر', { description: message });
      });
    return () => {
      alive = false;
      stop();
      setReady(false);
    };
  }, [signedIn, attempt, stopped]);

  if (signedOut)
    return (
      <>
        {signingUp ? <SignUpPage onSignIn={() => setSigningUp(false)} /> : <SignInPage onSignUp={() => setSigningUp(true)} />}
        <Toaster />
      </>
    );
  if (loadError)
    return (
      <div className="min-h-svh bg-[var(--c-surface)] flex items-center justify-center p-4">
        <div className="motion-enter bg-[var(--c-surface)] rounded-surface border border-[var(--c-line)] shadow-xs p-6 max-w-sm w-full text-center space-y-3">
          <h1 className="text-base text-[var(--c-text)]">تعذّر تحميل بيانات المتجر</h1>
          <p className="text-xs text-[var(--c-text-2)] leading-relaxed">{loadError}</p>
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setAttempt((n) => n + 1)}
              className="motion-micro motion-press inline-flex items-center gap-2 px-4 py-2 rounded-control bg-[var(--c-brand)] text-[var(--c-on-brand)] text-sm hover:bg-[var(--c-brand-hover)] cursor-pointer"
            >
              <RotateCw className="w-4 h-4" />
              إعادة المحاولة
            </button>
            <button
              type="button"
              onClick={() => void logOut()}
              className="motion-micro motion-press px-4 py-2 rounded-control border border-[var(--c-line-strong)] bg-[var(--c-surface)] text-sm text-[var(--c-text)] hover:bg-[var(--c-brand-soft)] cursor-pointer"
            >
              تسجيل الخروج
            </button>
          </div>
        </div>
        <Toaster />
      </div>
    );
  if (!signedIn || !ready)
    return (
      <div className="min-h-svh bg-[var(--c-surface)] flex items-center justify-center">
        <DotsSpinner className="text-[var(--c-brand)]" />
        <Toaster />
      </div>
    );
  return <>{children}</>;
}

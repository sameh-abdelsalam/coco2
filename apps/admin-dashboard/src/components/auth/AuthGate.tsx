import { useEffect, useState } from 'react';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { Toaster } from '@/components/ui/toaster';
import { SignInPage } from '@/components/auth/SignInPage';
import { SignUpPage } from '@/components/auth/SignUpPage';
import { errorMessage, isApiMode } from '@/lib/api/client';
import { restoreSession, useSession } from '@/lib/api/session';
import { loadAllData } from '@/lib/api/sync';
import { startLiveStream } from '@/lib/api/live';
import { notify } from '@/lib/notify';
import { useDocumentTitle } from '@/hooks/use-document-title';

/**
 * On the API, the dashboard opens only for a signed-in user: it checks a saved session, shows the
 * sign-in screen otherwise, then loads the store's data and opens the live stream. Without the API
 * (sample data) it shows the dashboard directly.
 */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const session = useSession();
  const [ready, setReady] = useState(false);
  // koko's intro page links to the dashboard with ?signup=1 to open the sign-up screen first.
  const [signingUp, setSigningUp] = useState(() => new URLSearchParams(window.location.search).has('signup'));
  const signedIn = session.status === 'signedIn';
  // Before the dashboard opens, the tab names the sign-in or sign-up screen; App.tsx names every page after that.
  const signedOut = isApiMode && session.status === 'signedOut';
  useDocumentTitle(signedOut ? (signingUp ? 'إنشاء حساب' : 'تسجيل الدخول') : null);

  useEffect(() => {
    if (isApiMode) void restoreSession();
  }, []);

  useEffect(() => {
    if (!isApiMode || !signedIn) return;
    let stop = () => {};
    loadAllData()
      .then(() => {
        setReady(true);
        stop = startLiveStream();
      })
      .catch((e) => notify.error('تعذّر تحميل بيانات المتجر', { description: errorMessage(e) }));
    return () => {
      stop();
      setReady(false);
    };
  }, [signedIn]);

  if (!isApiMode) return <>{children}</>;
  if (session.status === 'signedOut')
    return (
      <>
        {signingUp ? <SignUpPage onSignIn={() => setSigningUp(false)} /> : <SignInPage onSignUp={() => setSigningUp(true)} />}
        <Toaster />
      </>
    );
  if (!signedIn || !ready)
    return (
      <div className="min-h-svh bg-[#FFFFFF] flex items-center justify-center">
        <DotsSpinner className="text-[#0F9D58]" />
        <Toaster />
      </div>
    );
  return <>{children}</>;
}

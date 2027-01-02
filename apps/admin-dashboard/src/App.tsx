import { Suspense, startTransition, useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AppSidebar } from '@/components/app-sidebar';
import { SidebarProvider, SidebarInset } from '@/components/ui/sidebar';
import { ScrollToTop } from '@/components/common/ScrollToTop';
import { AppHeader } from '@/components/layout/AppHeader';
import { PageFrame } from '@/components/layout/PageFrame';
import { PageContent, PageLoading } from '@/components/layout/PageContent';
import { movedTo } from '@/components/layout/moved-pages';
import { preloadPages } from '@/components/layout/page-files';
import { BottomBarsHost } from '@/components/layout/BottomBars';
import type { HomeSubTab } from '@/components/dashboard/HomePage';
import { useActivePage } from '@/hooks/use-active-page';
import { usePageKey } from '@/hooks/use-page-key';
import { useDocumentTitle } from '@/hooks/use-document-title';
import { markRecordRead } from '@/lib/notices';
import { PAGE_METADATA } from '@/lib/page-metadata';
import { Toaster } from '@/components/ui/toaster';
import { ApprovalPrompt } from '@/components/common/ApprovalPrompt';
import { PrintPaperPrompt } from '@/components/common/PrintPaperPrompt';
import { ExportColumnsPrompt } from '@/components/common/ExportColumnsPrompt';
import { loadManagerAuthStatus } from '@/lib/api/manager-auth-api';
import { SubscriptionBar, useSubscription } from '@/components/layout/SubscriptionBar';
import { StoreClosedPage } from '@/components/layout/StoreClosedPage';

/**
 * App shell: sidebar on the right, sticky header, and the current page below it.
 * The page frame is keyed by the page, so every page plays its entrance (PageFrame).
 */
export function App() {
  const navigate = useNavigate();
  const route = useActivePage();
  const { activePage } = route;
  // A number opened from another page (?q=CU-1001) opens the list again with that search.
  const frame = usePageKey(activePage);
  // Lives here, not in the home page, so the chosen sub-tab survives leaving the home page.
  const [homeSubTab, setHomeSubTab] = useState<HomeSubTab>('overview');
  // Whether protected actions take the owner's PIN or a manager's code (the PIN window's label).
  useEffect(() => {
    loadManagerAuthStatus().catch(() => {});
    // The other pages load in the background once this one is on screen.
    preloadPages();
  }, []);

  const { pathname, search } = useLocation();
  useEffect(() => {
    // Not worth an error: the notification stays unread and the bell still has it.
    markRecordRead(pathname).catch(() => {});
  }, [pathname]);

  // A transition: the page on screen stays until the next one is ready, never a loading screen between pages.
  const handleNavigate = (pageId: string) => startTransition(() => void navigate(pageId === 'home' ? '/' : `/${pageId}`));
  const currentMeta = PAGE_METADATA[activePage] || PAGE_METADATA.home;
  // Stopped by the platform, or ended unpaid: the closed-store page replaces the whole dashboard (owner 2026-12-14).
  const sub = useSubscription();
  const closed = sub.suspended ? 'suspended' : sub.ended ? (sub.trial ? 'trial' : 'ended') : null;
  useDocumentTitle(closed ? (closed === 'suspended' ? 'المتجر موقوف' : 'الاشتراك') : null); // an open store: the header names it

  const moved = movedTo(pathname, search);
  if (moved && !closed) return <Navigate to={moved} replace />;

  if (closed)
    return (
      <>
        <StoreClosedPage reason={closed} />
        <Toaster />
      </>
    );

  return (
    <SidebarProvider defaultOpen={true}>
      {/* Every route navigation starts at the top of the page. */}
      <ScrollToTop />
      <AppSidebar activeId={activePage} onNavigateTab={handleNavigate} />

      <SidebarInset className="bg-[var(--c-surface)] flex flex-col flex-1 min-w-0">
        <SubscriptionBar view={sub} />
        <AppHeader meta={currentMeta} onBack={handleNavigate} />
        {/* Outside the keyed wrapper, so a page still loading keeps the previous one on screen. */}
        <Suspense fallback={<PageLoading />}>
          <PageFrame key={frame.key} still={frame.inside}>
            <PageContent route={route} meta={currentMeta} onNavigate={handleNavigate} homeSubTab={homeSubTab} setHomeSubTab={setHomeSubTab} />
          </PageFrame>
        </Suspense>
        {/* The form save bar and the table bar, always at the bottom of the open page. */}
        <BottomBarsHost />
      </SidebarInset>
      {/* The results of the merchant's own actions (saves, errors, deletes), bottom left; events live in the notifications page (the bell). */}
      <Toaster />
      {/* Asks for the owner's PIN or a manager's code whenever the server needs approval. */}
      <ApprovalPrompt />
      <PrintPaperPrompt />
      <ExportColumnsPrompt />
    </SidebarProvider>
  );
}

export default App;

import { Suspense, startTransition, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AppSidebar } from '@/components/app-sidebar';
import { SidebarProvider, SidebarInset } from '@/components/ui/sidebar';
import { ScrollToTop } from '@/components/common/ScrollToTop';
import { AppHeader } from '@/components/layout/AppHeader';
import { PageFrame } from '@/components/layout/PageFrame';
import { PageContent, PageLoading } from '@/components/layout/PageContent';
import { PageNoticesHost } from '@/components/common/page-notices';
import { preloadPages } from '@/components/layout/page-files';
import { BottomBarsHost } from '@/components/layout/BottomBars';
import type { HomeSubTab } from '@/components/dashboard/HomePage';
import { useActivePage } from '@/hooks/use-active-page';
import { useDocumentTitle } from '@/hooks/use-document-title';
import { PAGE_METADATA } from '@/lib/page-metadata';
import { Toaster } from '@/components/ui/toaster';
import { ApprovalPrompt } from '@/components/common/ApprovalPrompt';
import { PrintPaperPrompt } from '@/components/common/PrintPaperPrompt';
import { ExportColumnsPrompt } from '@/components/common/ExportColumnsPrompt';
import { loadManagerAuthStatus } from '@/lib/api/manager-auth-api';
import { SubscriptionBar, useSubscription } from '@/components/layout/SubscriptionBar';
import { StoreClosedPage } from '@/components/layout/StoreClosedPage';

/** What a list starts with (a search, a status) rebuilds the page; anything else in the address
 * (an open chat, the notifications tab, a settings step) is followed by the page as it stands. */
const startsWith = (search: string) => ['q', 'search', 'tab'].map((k) => new URLSearchParams(search).get(k) ?? '').join('|');

/**
 * App shell: sidebar on the right, sticky header, and the current page below it.
 * The page frame is keyed by the page, so every page plays its entrance (PageFrame).
 */
export function App() {
  const navigate = useNavigate();
  // A number opened from another page (?q=CU-1001) opens the list again with that search.
  const location = useLocation();
  const route = useActivePage();
  const { activePage } = route;
  // Lives here, not in the home page, so the chosen sub-tab survives leaving the home page.
  const [homeSubTab, setHomeSubTab] = useState<HomeSubTab>('overview');
  // Whether protected actions take the owner's PIN or a manager's code (the PIN window's label).
  useEffect(() => {
    loadManagerAuthStatus().catch(() => {});
    // The other pages load in the background once this one is on screen.
    preloadPages();
  }, []);

  // A transition: the page on screen stays until the next one is ready, never a loading screen between pages.
  const handleNavigate = (pageId: string) => startTransition(() => void navigate(pageId === 'home' ? '/' : `/${pageId}`));
  const currentMeta = PAGE_METADATA[activePage] || PAGE_METADATA.home;
  // Stopped by the platform, or ended unpaid: the closed-store page replaces the whole dashboard (owner 2026-12-14).
  const sub = useSubscription();
  const closed = sub.suspended ? 'suspended' : sub.ended ? (sub.trial ? 'trial' : 'ended') : null;
  useDocumentTitle(closed ? (closed === 'suspended' ? 'المتجر موقوف' : 'الاشتراك') : currentMeta.title);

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
          <PageFrame key={`${activePage}|${startsWith(location.search)}`} still={!!(location.state as { tab?: boolean } | null)?.tab}>
            <PageNoticesHost title={currentMeta.title}>
              <PageContent route={route} meta={currentMeta} onNavigate={handleNavigate} homeSubTab={homeSubTab} setHomeSubTab={setHomeSubTab} />
            </PageNoticesHost>
          </PageFrame>
        </Suspense>
        {/* The form save bar and the table bar, always at the bottom of the open page. */}
        <BottomBarsHost />
      </SidebarInset>
      {/* The results of the merchant's own actions (saves, errors, deletes), bottom left; events live in the pages' «الإشعارات» tabs. */}
      <Toaster />
      {/* Asks for the owner's PIN or a manager's code whenever the server needs approval. */}
      <ApprovalPrompt />
      <PrintPaperPrompt />
      <ExportColumnsPrompt />
    </SidebarProvider>
  );
}

export default App;

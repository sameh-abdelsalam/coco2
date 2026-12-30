import { PageFrame } from '@/components/layout/PageFrame';
import { useEffect, useState } from 'react';
import { CreditCard, LayoutDashboard, Palette, Settings, Store, type LucideIcon } from 'lucide-react';
import { Toaster } from '@/components/ui/toaster';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { platformApi, setSignedOutHandler } from './api';
import { SignIn } from './SignIn';
import { OverviewPage } from './OverviewPage';
import { StoresPage } from './StoresPage';
import { PaymentsPage } from './PaymentsPage';
import { DesignRequestsPage } from './DesignRequestsPage';
import { SettingsPage } from './SettingsPage';
import { clearPlatformMemory } from './use-list';
import { PlatformBrand } from '@/components/platform-brand';
import { NavUser } from '@/components/nav-user';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar';

type PageId = 'overview' | 'stores' | 'payments' | 'design' | 'settings';

const PAGES: { id: PageId; label: string; hint: string; icon: LucideIcon }[] = [
  { id: 'overview', label: 'نظرة عامة', hint: 'أرقام المنصة والاشتراكات', icon: LayoutDashboard },
  { id: 'stores', label: 'المتاجر', hint: 'كل المتاجر واشتراكاتها وإيقافها', icon: Store },
  { id: 'payments', label: 'مدفوعات الاشتراك', hint: 'كل دفعات الاشتراك من المتاجر', icon: CreditCard },
  { id: 'design', label: 'طلبات التصميم', hint: 'طلبات تصميم المتاجر المشتركة', icon: Palette },
  { id: 'settings', label: 'الإعدادات', hint: 'أسعار الاشتراك وإعدادات المنصة', icon: Settings },
];

// Each page has its own address (#stores), so a reload or a shared link opens the same page.
const pageOfHash = (): PageId => PAGES.find((p) => '#' + p.id === window.location.hash)?.id ?? 'overview';

/** The platform admin panel (owner 2026-12-07): CoCo's own management, apart from every store. */
export function PlatformApp() {
  const [email, setEmail] = useState<string | null | undefined>(undefined);
  const [page, setPageState] = useState<PageId>(pageOfHash);
  const setPage = (id: PageId) => {
    window.location.hash = id;
    setPageState(id);
  };
  useEffect(() => {
    const onHash = () => setPageState(pageOfHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const meta = PAGES.find((p) => p.id === page)!;

  useEffect(() => {
    setSignedOutHandler(() => (clearPlatformMemory(), setEmail(null)));
    platformApi.me().then(
      (m) => setEmail(m.email),
      () => setEmail(null),
    );
  }, []);

  useEffect(() => {
    document.title = `${PAGES.find((p) => p.id === page)?.label} | إدارة CoCo Orders`;
  }, [page]);

  const logout = async () => {
    await platformApi.logout().catch(() => {});
    clearPlatformMemory();
    setEmail(null);
  };

  return (
    <>
      <Toaster />
      {email === undefined ? (
        <div className="min-h-svh flex items-center justify-center">
          <DotsSpinner className="text-[var(--c-brand)]" />
        </div>
      ) : email === null ? (
        <SignIn onIn={setEmail} />
      ) : (
        <SidebarProvider defaultOpen={true}>
          {/* The same side menu as the store dashboard (owner 2026-12-11). */}
          <Sidebar collapsible="icon" side="right" className="border-l border-[var(--c-line)] font-medium [&_*]:font-medium [font-feature-settings:'ss01']">
            <SidebarHeader className="h-16 border-b border-[var(--c-line)] px-3 flex justify-center group-data-[collapsible=icon]:px-0 group-data-[collapsible=icon]:items-center">
              <PlatformBrand />
            </SidebarHeader>
            <SidebarContent className="px-2 py-2 group-data-[collapsible=icon]:px-0">
              <SidebarGroup className="py-1">
                <PagesMenu page={page} onPage={setPage} />
              </SidebarGroup>
            </SidebarContent>
            <SidebarFooter className="border-t border-[var(--c-line)] p-3 group-data-[collapsible=icon]:px-0 group-data-[collapsible=icon]:items-center">
              <NavUser user={{ name: email }} onLogout={logout} />
            </SidebarFooter>
            <SidebarRail />
          </Sidebar>
          <SidebarInset className="bg-[var(--c-surface)] flex flex-col flex-1 min-w-0">
            <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center gap-3 border-b border-[var(--c-line)] bg-[var(--c-surface)] px-3 sm:px-4">
              <SidebarTrigger className="md:hidden text-[var(--c-text)] hover:bg-[var(--c-brand-soft)] rounded-control" />
              <div className="flex flex-col justify-center text-right">
                <h1 className="text-sm sm:text-base font-bold text-[var(--c-text)] leading-tight">{meta.label}</h1>
                <p className="text-[11px] text-[var(--c-text-2)] leading-tight hidden md:block mt-0.5">{meta.hint}</p>
              </div>
            </header>
            <PageFrame key={page}>
              {page === 'overview' && <OverviewPage onOpen={setPage} />}
              {page === 'stores' && <StoresPage />}
              {page === 'payments' && <PaymentsPage />}
              {page === 'design' && <DesignRequestsPage />}
              {page === 'settings' && <SettingsPage />}
            </PageFrame>
          </SidebarInset>
        </SidebarProvider>
      )}
    </>
  );
}

/** The pages in the side menu; on a phone the menu covers the page, so choosing one closes it. */
function PagesMenu({ page, onPage }: { page: PageId; onPage: (id: PageId) => void }) {
  const { setOpenMobile } = useSidebar();
  return (
    <SidebarMenu className="space-y-0.5">
      {PAGES.map((p) => (
        <SidebarMenuItem key={p.id}>
          <SidebarMenuButton
            asChild
            isActive={page === p.id}
            className="group/item text-xs text-[var(--c-text)] hover:text-[var(--c-brand)] hover:bg-[var(--c-brand-soft)] rounded-control transition-none data-[active=true]:bg-[var(--c-brand-soft)] data-[active=true]:text-[var(--c-brand)]"
          >
            <a
              href={'#' + p.id}
              aria-label={p.label}
              onClick={(e) => {
                e.preventDefault();
                setOpenMobile(false);
                onPage(p.id);
              }}
            >
              <p.icon className="w-4 h-4 text-[var(--c-brand)] group-hover/item:text-[var(--c-brand)] shrink-0" />
              <span className="group-data-[collapsible=icon]:hidden">{p.label}</span>
            </a>
          </SidebarMenuButton>
        </SidebarMenuItem>
      ))}
    </SidebarMenu>
  );
}

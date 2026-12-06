import { useEffect, useState } from 'react';
import { CreditCard, LayoutDashboard, LogOut, Palette, Settings, Store, type LucideIcon } from 'lucide-react';
import { cn } from 'cn';
import { Toaster } from '@/components/ui/toaster';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { platformApi, setSignedOutHandler } from './api';
import { SignIn } from './SignIn';
import { OverviewPage } from './OverviewPage';
import { StoresPage } from './StoresPage';
import { PaymentsPage } from './PaymentsPage';
import { DesignRequestsPage } from './DesignRequestsPage';
import { SettingsPage } from './SettingsPage';

type PageId = 'overview' | 'stores' | 'payments' | 'design' | 'settings';

const PAGES: { id: PageId; label: string; icon: LucideIcon }[] = [
  { id: 'overview', label: 'نظرة عامة', icon: LayoutDashboard },
  { id: 'stores', label: 'المتاجر', icon: Store },
  { id: 'payments', label: 'مدفوعات الاشتراك', icon: CreditCard },
  { id: 'design', label: 'طلبات التصميم', icon: Palette },
  { id: 'settings', label: 'الإعدادات', icon: Settings },
];

/** The platform admin panel (owner 2026-12-07): CoCo's own management, apart from every store. */
export function PlatformApp() {
  const [email, setEmail] = useState<string | null | undefined>(undefined);
  const [page, setPage] = useState<PageId>('overview');

  useEffect(() => {
    setSignedOutHandler(() => setEmail(null));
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
    setEmail(null);
  };

  return (
    <>
      <Toaster />
      {email === undefined ? (
        <div className="min-h-svh flex items-center justify-center">
          <DotsSpinner className="text-[#0F9D58]" />
        </div>
      ) : email === null ? (
        <SignIn onIn={setEmail} />
      ) : (
        <div className="min-h-svh">
          <header className="bg-white border-b border-[#C8C8C8] shadow-xs">
            <div className="max-w-7xl mx-auto px-4 h-14 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <span dir="ltr" className="text-lg font-medium">
                  <span className="text-[#0F9D58]">CoCo</span> <span className="text-[#333333]">Orders</span>
                </span>
                <span className="text-xs text-[#555555]">إدارة المنصة</span>
              </div>
              <div className="flex items-center gap-3">
                <span dir="ltr" className="hidden sm:inline text-xs text-[#737373]">
                  {email}
                </span>
                <button type="button" onClick={logout} className="motion-micro flex items-center gap-1.5 text-xs text-[#555555] hover:text-rose-700 cursor-pointer">
                  <LogOut className="w-4 h-4" />
                  تسجيل الخروج
                </button>
              </div>
            </div>
            <nav className="max-w-7xl mx-auto px-4 flex gap-1 overflow-x-auto">
              {PAGES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPage(p.id)}
                  aria-current={page === p.id ? 'page' : undefined}
                  className={cn(
                    'motion-micro flex items-center gap-1.5 px-3 py-2.5 text-sm font-medium border-b-2 cursor-pointer whitespace-nowrap',
                    page === p.id ? 'border-[#0F9D58] text-[#0F9D58]' : 'border-transparent text-[#555555] hover:text-[#333333]',
                  )}
                >
                  <p.icon className="w-4 h-4" />
                  {p.label}
                </button>
              ))}
            </nav>
          </header>
          <main className="max-w-7xl mx-auto px-4 py-5">
            {page === 'overview' && <OverviewPage onOpen={setPage} />}
            {page === 'stores' && <StoresPage />}
            {page === 'payments' && <PaymentsPage />}
            {page === 'design' && <DesignRequestsPage />}
            {page === 'settings' && <SettingsPage />}
          </main>
        </div>
      )}
    </>
  );
}

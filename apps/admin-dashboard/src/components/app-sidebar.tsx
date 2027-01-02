import { canEdit } from '@/lib/permissions';
import * as React from 'react';
import { useLocation } from 'react-router-dom';
import { LayoutDashboard, ShoppingBag, ShoppingCart, Package, Users, TicketPercent, Undo2, HandCoins, Settings, Megaphone, MessagesSquare, Palette } from 'lucide-react';

import { can, currentUser as sessionUser, logOut, useSession } from '@/lib/api/session';
import { NavMain, type NavSection } from '@/components/nav-main';
import { NavUser } from '@/components/nav-user';
import { PlatformBrand } from '@/components/platform-brand';
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarRail, useSidebar } from '@/components/ui/sidebar';

/** Ends the session; the dashboard opens fresh on the sign-in screen, which confirms it. */
const logout = () => void logOut();

/** The side menu (owner, 2027-01-02): what is used every day; everything that is set once is in the settings. */
const navSections: NavSection[] = [
  {
    label: 'الرئيسية',
    items: [{ id: 'home', title: 'الصفحة الرئيسية', url: '/', icon: LayoutDashboard }],
  },
  {
    label: 'المبيعات',
    items: [
      { id: 'orders', title: 'إدارة الطلبات', url: '/orders', icon: ShoppingBag, also: ['suspect-orders'] },
      { id: 'abandoned-carts', title: 'السلات المتروكة', url: '/abandoned-carts', icon: ShoppingCart },
      { id: 'messages', title: 'رسائل العملاء', url: '/messages', icon: MessagesSquare },
      { id: 'returns', title: 'المرتجعات والتوالف', url: '/returns', icon: Undo2, also: ['damaged'] },
    ],
  },
  {
    label: 'المتجر',
    items: [
      { id: 'products', title: 'المنتجات والفئات', url: '/products', icon: Package, also: ['categories'] },
      { id: 'customers', title: 'إدارة العملاء', url: '/customers', icon: Users },
      { id: 'discounts', title: 'أكواد الخصم', url: '/discounts', icon: TicketPercent },
      { id: 'design', title: 'تصميم المتجر', url: '/design', icon: Palette, also: ['landing'] },
      { id: 'ads', title: 'الإعلانات والتتبع', url: '/ads/performance', icon: Megaphone },
    ],
  },
  {
    label: 'الإدارة',
    items: [
      { id: 'collections', title: 'إدارة التحصيلات', url: '/collections', icon: HandCoins },
      // Adding a company or a member opens from the settings, so it keeps the settings lit.
      { id: 'settings', title: 'الإعدادات', url: '/settings', icon: Settings, also: ['shipping', 'team'] },
    ],
  },
];

interface AppSidebarProps extends React.ComponentProps<typeof Sidebar> {
  activeId?: string;
  onNavigateTab?: (tab: string) => void;
}

/**
 * Pages a team member sees: only those they have a permission for (owner, 2026-11-26). The team
 * pages are the owner's. The API refuses the rest anyway; hiding them keeps the menu clear.
 */
const PAGE_PERMISSIONS: Record<string, string[] | 'owner'> = {
  orders: ['orders.view'],
  'abandoned-carts': ['carts.view'],
  'suspect-orders': ['orders.view'],
  messages: ['inbox.reply'],
  returns: ['returns.view', 'returns.manage'],
  damaged: ['returns.view', 'returns.manage'],
  products: ['catalog.view', 'catalog.manage'],
  categories: ['catalog.view', 'catalog.manage'],
  customers: ['customers.view', 'customers.manage'],
  discounts: ['discounts.manage'],
  shipping: ['settings.manage'],
  collections: ['money.collections'],
  team: 'owner',
  // The settings open for every member: each of its pages asks for its own permission (SettingsPage).
  // Ads save the store's tracking settings, which only the owner may save.
  ads: 'owner',
  // The store design saves the theme, which only the owner may save.
  design: 'owner',
  landing: 'owner',
};

/** Whether the signed-in member may open a page; the sidebar and the page itself both use it. */
export const pageAllowed = (id: string) => {
  // A sub-page (orders/details, products/edit, ...) needs what its module needs.
  const [module, sub] = id.split('/');
  if ((sub === 'new' || sub === 'edit') && !canEdit(module)) return false;
  const need = PAGE_PERMISSIONS[module];
  if (!need) return true;
  if (need === 'owner') return sessionUser()?.role === 'owner';
  return need.some((p) => can(p));
};

export function AppSidebar({ activeId = 'home', onNavigateTab, ...props }: AppSidebarProps) {
  useSession(); // the menu follows the signed-in member's permissions
  const sections = navSections.map((s) => ({ ...s, items: s.items.filter((i) => pageAllowed(i.id)) })).filter((s) => s.items.length > 0);
  // The phone's back button closes the open menu with the page it leaves.
  const { pathname } = useLocation();
  const { setOpenMobile } = useSidebar();
  React.useEffect(() => setOpenMobile(false), [pathname, setOpenMobile]);

  const handleSelect = (id: string) => {
    onNavigateTab?.(id);
  };

  return (
    // The side menu (owner, 2026-12-04): light bold (Medium 500) on every text, and the font's ss01 (الحروف المرسلة).
    <Sidebar collapsible="icon" side="right" className="border-l border-[var(--c-line)] font-medium [&_*]:font-medium [font-feature-settings:'ss01']" {...props}>
      <SidebarHeader className="h-16 border-b border-[var(--c-line)] px-3 flex justify-center group-data-[collapsible=icon]:px-0 group-data-[collapsible=icon]:items-center">
        <PlatformBrand />
      </SidebarHeader>
      <SidebarContent className="px-2 py-2 group-data-[collapsible=icon]:px-0">
        <NavMain sections={sections} activeId={activeId} onSelect={handleSelect} />
      </SidebarContent>
      <SidebarFooter className="border-t border-[var(--c-line)] p-3 group-data-[collapsible=icon]:px-0 group-data-[collapsible=icon]:items-center">
        <NavUser user={sessionUser() ?? { name: '' }} onLogout={logout} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

import * as React from 'react';
import {
  LayoutDashboard,
  ShoppingBag,
  ShoppingCart,
  Package,
  LayoutGrid,
  Users,
  TicketPercent,
  CreditCard,
  Truck,
  Undo2,
  PackageX,
  HandCoins,
  Settings,
  UsersRound,
  MessagesSquare,
  BarChart3,
  Link2,
  PlugZap,
  Activity,
  MessageSquareCheck,
  Palette,
  PanelsTopLeft,
} from 'lucide-react';

import { can, currentUser as sessionUser, logOut, useSession } from '@/lib/api/session';
import { NavMain, type NavSection } from '@/components/nav-main';
import { NavUser } from '@/components/nav-user';
import { PlatformBrand } from '@/components/platform-brand';
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarRail } from '@/components/ui/sidebar';

/** Ends the session; the dashboard opens fresh on the sign-in screen, which confirms it. */
const logout = () => void logOut();

const navSections: NavSection[] = [
  {
    label: 'الرئيسية',
    items: [{ id: 'home', title: 'الصفحة الرئيسية', url: '/', icon: LayoutDashboard }],
  },
  {
    label: 'المبيعات',
    items: [
      { id: 'orders', title: 'إدارة الطلبات', url: '/orders', icon: ShoppingBag },
      { id: 'abandoned-carts', title: 'السلات المتروكة', url: '/abandoned-carts', icon: ShoppingCart },
      { id: 'confirmation', title: 'تأكيد الطلبات التلقائي', url: '/confirmation', icon: MessageSquareCheck },
      { id: 'messages', title: 'الرسائل', url: '/messages', icon: MessagesSquare },
      { id: 'returns', title: 'إدارة المرتجعات', url: '/returns', icon: Undo2 },
      { id: 'damaged', title: 'إدارة التوالف', url: '/damaged', icon: PackageX },
    ],
  },
  {
    label: 'الكتالوج',
    items: [
      { id: 'products', title: 'إدارة المنتجات', url: '/products', icon: Package },
      { id: 'categories', title: 'إدارة الفئات', url: '/categories', icon: LayoutGrid },
    ],
  },
  {
    label: 'العملاء والتسويق',
    items: [
      { id: 'customers', title: 'إدارة العملاء', url: '/customers', icon: Users },
      { id: 'discounts', title: 'أكواد الخصم', url: '/discounts', icon: TicketPercent },
    ],
  },
  {
    label: 'واجهة المتجر',
    items: [
      { id: 'design', title: 'تصميم المتجر', url: '/design', icon: Palette },
      { id: 'landing', title: 'صفحات الهبوط', url: '/landing', icon: PanelsTopLeft },
    ],
  },
  {
    label: 'الإعلانات',
    items: [
      { id: 'ads/platforms', title: 'ربط المنصات', url: '/ads/platforms', icon: PlugZap },
      { id: 'ads/events', title: 'الأحداث والتتبع', url: '/ads/events', icon: Activity },
      { id: 'ads/audiences', title: 'الجماهير والكتالوج', url: '/ads/audiences', icon: UsersRound },
      { id: 'ads/links', title: 'روابط الحملات', url: '/ads/links', icon: Link2 },
      { id: 'ads/performance', title: 'أداء الإعلانات', url: '/ads/performance', icon: BarChart3 },
    ],
  },
  {
    label: 'الدفع والشحن',
    items: [
      { id: 'payments', title: 'إدارة الدفع', url: '/payments', icon: CreditCard },
      { id: 'shipping', title: 'إدارة الشحن', url: '/shipping', icon: Truck },
      { id: 'collections', title: 'إدارة التحصيلات', url: '/collections', icon: HandCoins },
    ],
  },
  {
    label: 'الإعدادات',
    items: [
      { id: 'team', title: 'إدارة الفريق', url: '/team', icon: UsersRound },
      { id: 'settings', title: 'الإعدادات', url: '/settings', icon: Settings },
    ],
  },
];

interface AppSidebarProps extends React.ComponentProps<typeof Sidebar> {
  activeId?: string;
  onNavigateTab?: (tab: string) => void;
}

/**
 * Pages a team member sees: only those they have a permission for (owner, 2026-11-26). The team
 * page is the owner's. The API refuses the rest anyway; hiding them keeps the menu clear.
 */
const PAGE_PERMISSIONS: Record<string, string[] | 'owner'> = {
  orders: ['orders.view'],
  'abandoned-carts': ['carts.view'],
  messages: ['inbox.reply'],
  returns: ['returns.view', 'returns.manage'],
  damaged: ['returns.view', 'returns.manage'],
  products: ['catalog.view', 'catalog.manage'],
  categories: ['catalog.view', 'catalog.manage'],
  customers: ['customers.view', 'customers.manage'],
  discounts: ['discounts.manage'],
  payments: ['settings.manage'],
  shipping: ['settings.manage'],
  collections: ['money.collections'],
  team: 'owner',
  // Only the owner can save settings (the API refuses others), so team members do not see the page.
  settings: 'owner',
  // Ads save the store's tracking settings, which only the owner may save.
  ads: 'owner',
  // The store design saves the theme, which only the owner may save.
  design: 'owner',
  landing: 'owner',
  confirmation: 'owner',
};

/** Whether the signed-in member may open a page; the sidebar and the page itself both use it. */
export const pageAllowed = (id: string) => {
  // A sub-page (orders/details, products/edit, ...) needs what its module needs.
  const need = PAGE_PERMISSIONS[id.split('/')[0]];
  if (!need) return true;
  if (need === 'owner') return sessionUser()?.role === 'owner';
  return need.some((p) => can(p));
};

export function AppSidebar({ activeId = 'home', onNavigateTab, ...props }: AppSidebarProps) {
  useSession(); // the menu follows the signed-in member's permissions
  const sections = navSections.map((s) => ({ ...s, items: s.items.filter((i) => pageAllowed(i.id)) })).filter((s) => s.items.length > 0);
  const handleSelect = (id: string) => {
    onNavigateTab?.(id);
  };

  return (
    // The side menu (owner, 2026-12-04): light bold (Medium 500) on every text, and the font's ss01 (الحروف المرسلة).
    <Sidebar collapsible="icon" side="right" className="border-l border-[#C8C8C8] font-medium [&_*]:font-medium [font-feature-settings:'ss01']" {...props}>
      <SidebarHeader className="h-16 border-b border-[#C8C8C8] px-3 flex justify-center group-data-[collapsible=icon]:px-0 group-data-[collapsible=icon]:items-center">
        <PlatformBrand />
      </SidebarHeader>
      <SidebarContent className="px-2 py-2 group-data-[collapsible=icon]:px-0">
        <NavMain sections={sections} activeId={activeId} onSelect={handleSelect} />
      </SidebarContent>
      <SidebarFooter className="border-t border-[#C8C8C8] p-3 group-data-[collapsible=icon]:px-0 group-data-[collapsible=icon]:items-center">
        <NavUser user={sessionUser() ?? { name: '' }} onLogout={logout} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

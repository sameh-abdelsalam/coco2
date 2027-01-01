import { LayoutGrid, Package, Settings2 } from 'lucide-react';
import { PageTabs } from '@/components/common/PageTabs';
import { currentUser } from '@/lib/api/session';

const TABS = [
  { id: 'categories', to: '/categories', label: 'الفئات', icon: LayoutGrid },
  { id: 'products', to: '/products', label: 'المنتجات', icon: Package },
  { id: 'settings', to: '/products?view=settings', label: 'الإعدادات', icon: Settings2, about: 'متى يُعد المنتج قاربًا على النفاد.' },
] as const;

/** «المنتجات والفئات» (owner, 2026-12-09): the two catalog lists as tabs of one page, and the stock settings (owner only, 2026-12-17). */
export const CatalogTabs = ({ active }: { active: 'products' | 'categories' | 'settings' }) => (
  <PageTabs tabs={currentUser()?.role === 'owner' ? TABS : TABS.slice(0, 2)} active={active} label="أقسام المنتجات والفئات" />
);

import { LayoutGrid, Package } from 'lucide-react';
import { PageTabs } from '@/components/common/PageTabs';

const TABS = [
  { id: 'products', to: '/products', label: 'المنتجات', icon: Package },
  { id: 'categories', to: '/categories', label: 'الفئات', icon: LayoutGrid },
] as const;

/** «المنتجات والفئات» (owner, 2026-12-09): the two catalog lists as tabs of one page. */
export const CatalogTabs = ({ active }: { active: 'products' | 'categories' }) => <PageTabs tabs={TABS} active={active} label="أقسام المنتجات والفئات" />;

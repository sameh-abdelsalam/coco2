import { PackageX, Undo2 } from 'lucide-react';
import { PageTabs } from '@/components/common/PageTabs';
import { usePendingCounts } from '@/hooks/use-pending-counts';

const TABS = [
  { id: 'returns', to: '/returns', label: 'المرتجعات', icon: Undo2 },
  { id: 'damaged', to: '/damaged', label: 'التوالف', icon: PackageX },
] as const;

/** «المرتجعات والتوالف» (owner, 2027-01-02): the two lists as tabs of one page. */
export function ReturnsTabs({ active }: { active: (typeof TABS)[number]['id'] }) {
  const waiting = usePendingCounts().damaged.count;
  return <PageTabs tabs={TABS.map((t) => (t.id === 'damaged' ? { ...t, count: waiting } : t))} active={active} label="أقسام المرتجعات والتوالف" />;
}

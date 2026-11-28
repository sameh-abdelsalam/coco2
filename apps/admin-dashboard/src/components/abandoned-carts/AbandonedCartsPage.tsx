import { urlSearch } from '@/lib/record-numbers';
import { AttentionStrip } from '@/components/data-table/attention-strip';
import { ATTENTION_LABEL, ATTENTION_TAB, cartAttention, openedOnAttention } from '@/lib/attention';
import React, { useMemo, useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import type { DateRange } from 'react-day-picker';
import {
  ConfirmDialog,
  DataTableToolbar,
  FloatingActionBar,
  SelectionCheckbox,
  exportToCsv,
  useActiveFilters,
  useRowSelection,
  type TableAction,
} from '@/components/data-table';
import { StatusTabs } from '@/components/common/ModulePage';
import { useCollection } from '@/lib/collection';
import { CART_STATUSES, abandonedCartsStore, remoteCarts, type AbandonedCart, type CartStatus } from '@/lib/abandoned-carts-store';
import { deleteRecords, reportFailure } from '@/lib/api/records';
import { CART_CSV_COLUMNS, getCartId, inPeriod, matchesCart, type PeriodId } from './carts-config';
import { CartsSummary } from './CartsSummary';
import { CartsInsights } from './CartsInsights';
import { CartRow } from './CartRow';
import { RecoveryMessagesCard } from './RecoveryMessagesCard';

export const AbandonedCartsPage: React.FC = () => {
  const [carts, setCarts] = useCollection(abandonedCartsStore);

  const [period, setPeriod] = useState<PeriodId>('all');
  const [customRange, setCustomRange] = useState<DateRange | undefined>();
  // A number opened from elsewhere (?q=CU-1001) fills the search (unified numbering).
  const [searchQuery, setSearchQuery] = useState(urlSearch);
  // The sidebar counter opens the attention tab (?tab=attention).
  const [activeTab, setActiveTab] = useState<'all' | CartStatus | typeof ATTENTION_TAB>(() => (openedOnAttention() ? ATTENTION_TAB : 'all'));
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<AbandonedCart | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  const periodCarts = useMemo(() => carts.filter((c) => inPeriod(c, period, customRange)), [carts, period, customRange]);

  const { activeCount: activeFilterCount } = useActiveFilters([
    { key: 'tab', value: activeTab, defaultValue: 'all' },
    { key: 'period', value: period, defaultValue: 'all' },
    { key: 'search', value: searchQuery, defaultValue: '' },
  ]);
  const handleResetFilters = () => {
    setActiveTab('all');
    setPeriod('all');
    setCustomRange(undefined);
    setSearchQuery('');
  };

  // Carts still waiting are listed by follow-up score (worth a call first); the rest by last activity.
  const filtered = useMemo(() => {
    const list = periodCarts.filter((c) => (activeTab === ATTENTION_TAB ? !!cartAttention(c) : true) && matchesCart(c, activeTab === ATTENTION_TAB ? 'all' : activeTab, searchQuery));
    return activeTab === 'abandoned' || activeTab === ATTENTION_TAB ? [...list].sort((a, b) => (b.score ?? 0) - (a.score ?? 0)) : list;
  }, [periodCarts, activeTab, searchQuery]);

  const selection = useRowSelection({ pageRows: filtered, availableRows: filtered, getId: getCartId });

  const stamp = () => new Date().toISOString().slice(0, 10);
  const selectionActions: TableAction[] = [
    { id: 'export', label: 'تصدير المحدد', icon: Download, variant: 'primary', onRun: () => exportToCsv(selection.selectedRows, CART_CSV_COLUMNS, `carts-selected-${stamp()}`) },
    { id: 'delete', label: 'حذف', icon: Trash2, variant: 'destructive', onRun: () => setConfirmBulkDelete(true) },
  ];
  const filterActions: TableAction[] = [
    { id: 'export-filtered', label: `تصدير كل النتائج (${filtered.length})`, icon: Download, onRun: () => exportToCsv(filtered, CART_CSV_COLUMNS, `carts-filtered-${stamp()}`) },
  ];

  const tabCount = (id: 'all' | CartStatus) => (id === 'all' ? periodCarts.length : periodCarts.filter((c) => c.status === id).length);

  return (
    <div className="space-y-3 pb-4 w-full max-w-full">
      <CartsSummary carts={periodCarts} period={period} customRange={customRange} onPeriod={setPeriod} onCustomRange={setCustomRange} />

      <DataTableToolbar search={searchQuery} onSearchChange={setSearchQuery} searchPlaceholder="ابحث باسم العميل أو رقم الموبايل..." />

      {/* Status tabs */}
      <StatusTabs
        tabs={[
          { id: 'all' as const, label: 'الكل', count: tabCount('all') },
          { id: ATTENTION_TAB, label: ATTENTION_LABEL, count: periodCarts.filter((c) => !!cartAttention(c)).length, attention: true },
          ...CART_STATUSES.map((t) => ({ id: t.id, label: t.label, count: tabCount(t.id) })),
        ]}
        value={activeTab}
        onChange={setActiveTab}
      />

      {/* Carts table */}
      <div className="w-full bg-white rounded-icon border-y border-[#C8C8C8] shadow-xs overflow-hidden">
        <table className="even-cols w-full text-center table-auto border-collapse">
          <thead>
            <tr className="bg-[#EAF7F0] border-b border-[#A8A8A8] text-[#333333] text-xs font-bold">
              <th className="py-3 px-1 text-center">
                <SelectionCheckbox state={selection.headerState} onChange={selection.togglePage} label="تحديد كل السلات" />
              </th>
              {['العميل', 'الموبايل', 'القيمة', 'وصل إلى', 'المصدر', 'الأولوية', 'آخر نشاط', 'الرسائل', 'الحالة', 'إجراءات'].map((h) => (
                <th key={h} className="py-3 px-1.5 text-center font-bold leading-tight">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#C8C8C8] text-xs">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={11} className="py-12 text-center text-[#555555]">
                  لا توجد سلات متروكة في هذه الفترة.
                </td>
              </tr>
            ) : (
              filtered.map((c) => (
                <React.Fragment key={c.id}>
                <CartRow
                  c={c}
                  selected={selection.isSelected(c.id)}
                  onSelect={() => selection.toggle(c.id)}
                  expanded={expandedId === c.id}
                  onToggle={() => setExpandedId(expandedId === c.id ? null : c.id)}
                  onDelete={() => setDeleting(c)}
                />
                {activeTab === ATTENTION_TAB && <AttentionStrip reason={cartAttention(c)} colSpan={11} />}
                </React.Fragment>
              ))
            )}
          </tbody>
        </table>
      </div>

      <CartsInsights carts={periodCarts} />

      <RecoveryMessagesCard />

      <FloatingActionBar
        selectedCount={selection.count}
        onClearSelection={selection.clear}
        selectionActions={selectionActions}
        activeFilterCount={activeFilterCount}
        onClearFilters={handleResetFilters}
        filterActions={filterActions}
        filteredCount={filtered.length}
      />

      <ConfirmDialog
        open={confirmBulkDelete}
        destructive
        title={`حذف ${selection.count} سلة`}
        description={<>سيتم حذف {selection.count} سلة محددة من القائمة نهائياً. لا يمكن التراجع عن هذا الإجراء.</>}
        confirmLabel={`حذف ${selection.count} سلة`}
        onConfirm={() => {
          const ids = selection.selectedIds;
          void deleteRecords(remoteCarts, [...ids], () => setCarts((prev) => prev.filter((c) => !ids.has(c.id)))).then(reportFailure);
          selection.clear();
          setConfirmBulkDelete(false);
        }}
        onCancel={() => setConfirmBulkDelete(false)}
      />
      <ConfirmDialog
        open={deleting !== null}
        destructive
        title={`حذف سلة ${deleting?.customerName ?? ''}`}
        description={<>سيتم حذف هذه السلة من القائمة نهائياً. لا يمكن التراجع عن هذا الإجراء.</>}
        confirmLabel="حذف السلة"
        onConfirm={() => {
          if (!deleting) return;
          const id = deleting.id;
          void deleteRecords(remoteCarts, [id], () => setCarts((prev) => prev.filter((c) => c.id !== id))).then(reportFailure);
          if (selection.isSelected(id)) selection.toggle(id);
          setDeleting(null);
        }}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
};

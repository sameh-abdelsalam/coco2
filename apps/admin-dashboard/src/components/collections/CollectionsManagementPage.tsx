import { urlSearch } from '@/lib/record-numbers';
import { AttentionStrip } from '@/components/data-table/attention-strip';
import { ATTENTION_LABEL, ATTENTION_TAB, collectionAttention, openedOnAttention } from '@/lib/attention';
import React, { useMemo, useState } from 'react';
import { RemitDialog } from './RemitDialog';
import { CarrierAccountsCard } from './CarrierAccountsCard';
import { useNavigate } from 'react-router-dom';
import { Banknote, Building2, Download, HandCoins } from 'lucide-react';
import {
  ConfirmDialog,
  DataTableToolbar,
  FloatingActionBar,
  SelectionCheckbox,
  exportToCsv,
  useActiveFilters,
  useRowSelection,
  type TableAction,
  useRowAccordion,
} from '@/components/data-table';
import { FiltersCard, Stat, StatusTabs, TablePagination } from '@/components/common/ModulePage';
import { useCollection } from '@/lib/collection';
import { COLLECTION_STATUSES, collectionsStore, netAmount, type CollectionItem } from '@/lib/collections-store';
import { resolveShort } from '@/lib/api/collections-api';
import { reportFailure } from '@/lib/api/records';
import { formatMoney as money } from '@/lib/money';
import { currentActor } from '@/components/common/PinGate';
import { recordRemittance } from '@/lib/order-flow/engine';
import { COLLECTION_CSV_COLUMNS, PAGE_SIZE, matchesCollection, type CollectionPanel } from './collections-list-config';
import { CollectionRow } from './CollectionRow';

/**
 * Cash-on-delivery money held by shipping companies and couriers until they remit it.
 * Only COD orders appear here.
 */
export const CollectionsManagementPage: React.FC = () => {
  const navigate = useNavigate();
  const [items] = useCollection(collectionsStore);

  // A number opened from elsewhere (?q=CU-1001) fills the search (unified numbering).
  const [searchQuery, setSearchQuery] = useState(urlSearch);
  const [holderFilter, setHolderFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  // The sidebar counter opens the attention tab (?tab=attention).
  const [activeTab, setActiveTab] = useState(() => (openedOnAttention() ? ATTENTION_TAB : 'all'));
  const { open: expanded, isOpen, toggle } = useRowAccordion<CollectionPanel>();
  const [page, setPage] = useState(1);
  /** Orders the remittance window is open for: the selected ones, or one row from its actions. */
  const [remitItems, setRemitItems] = useState<CollectionItem[] | null>(null);
  /** A short remittance being settled: the missing amount arrived, or it is accepted as fees. */
  const [settling, setSettling] = useState<{ c: CollectionItem; arrived: boolean } | null>(null);

  const holders = useMemo(() => [...new Set(items.map((c) => c.holder))], [items]);

  const { activeCount, hasActive } = useActiveFilters([
    { key: 'tab', value: activeTab, defaultValue: 'all' },
    { key: 'holder', value: holderFilter, defaultValue: 'all' },
    { key: 'type', value: typeFilter, defaultValue: 'all' },
    { key: 'search', value: searchQuery, defaultValue: '' },
  ]);
  const reset = () => {
    setSearchQuery('');
    setHolderFilter('all');
    setTypeFilter('all');
    setActiveTab('all');
  };

  const filtered = useMemo(
    () => items.filter((c) => (activeTab === ATTENTION_TAB ? !!collectionAttention(c) : true) && matchesCollection(c, { tab: activeTab === ATTENTION_TAB ? 'all' : activeTab, holder: holderFilter, type: typeFilter, search: searchQuery })),
    [items, activeTab, holderFilter, typeFilter, searchQuery],
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const selection = useRowSelection({ pageRows, availableRows: filtered, getId: (c: CollectionItem) => c.id });

  // Summary over everything (not only the filtered rows): what the store is waiting for.
  const held = items.filter((c) => c.status === 'held');
  const sum = (list: CollectionItem[]) => list.reduce((s, c) => s + netAmount(c), 0);
  const heldCompanies = held.filter((c) => c.holderType === 'company');
  const heldCouriers = held.filter((c) => c.holderType === 'courier');
  const notCollected = items.filter((c) => c.status === 'out_for_delivery');
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10);
  const remittedThisMonth = items.filter((c) => c.status === 'remitted' && (c.remittedAt ?? '') >= monthStart);

  // Bulk remittance: only money that is collected and not yet remitted.
  const remittable = selection.selectedRows.filter((c) => c.status === 'held');

  const csv = COLLECTION_CSV_COLUMNS;
  const stamp = () => new Date().toISOString().slice(0, 10);

  /** Closes a short remittance: the missing money arrived (a remittance line), or it becomes the holder's fees. */
  const settleShort = (c: CollectionItem, arrived: boolean) =>
    void resolveShort(c.id, arrived, () => {
      const short = c.shortAmount ?? 0;
      const actor = currentActor();
      if (arrived) {
        collectionsStore.update(c.id, { status: 'remitted', shortAmount: undefined });
        if (c.orderId) recordRemittance(c.orderId, { amount: short, fee: 0, reference: c.remittanceRef }, actor);
      } else {
        collectionsStore.update(c.id, { status: 'remitted', fees: c.fees + short, shortAmount: undefined });
        if (c.orderId) recordRemittance(c.orderId, { amount: short, fee: short, reference: c.remittanceRef }, actor);
      }
    }).then(reportFailure);
  const selectionActions: TableAction[] = [
    { id: 'remit', label: `تسجيل توريد (${remittable.length})`, icon: HandCoins, variant: 'primary', hidden: remittable.length === 0, onRun: () => setRemitItems(remittable) },
    { id: 'export', label: 'تصدير المحدد', icon: Download, onRun: () => exportToCsv(selection.selectedRows, csv, `collections-selected-${stamp()}`) },
  ];
  const filterActions: TableAction[] = [
    { id: 'export-filtered', label: `تصدير كل النتائج (${filtered.length})`, icon: Download, onRun: () => exportToCsv(filtered, csv, `collections-filtered-${stamp()}`) },
  ];

  return (
    <div className="space-y-3 pb-4 w-full max-w-full">
      <section className="motion-enter bg-white rounded-surface border border-[#C8C8C8] shadow-xs p-4 sm:p-5 space-y-3">
        <header className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-icon bg-[#EAF7F0] text-[#0F9D58] flex items-center justify-center shrink-0">
            <Banknote className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#333333]">أموالك لدى شركات الشحن والمناديب</h2>
            <p className="text-xs text-[#555555] mt-0.5">هذه الصفحة لطلبات الدفع عند الاستلام فقط. يظهر المبلغ هنا حتى تورّده لك شركة الشحن أو المندوب.</p>
          </div>
        </header>
        <div className="motion-stagger grid grid-cols-2 lg:grid-cols-4 gap-2">
          <Stat label="لدى شركات الشحن" value={money(sum(heldCompanies))} sub={`${heldCompanies.length} طلب`} tone="text-amber-600" />
          <Stat label="لدى المناديب" value={money(sum(heldCouriers))} sub={`${heldCouriers.length} طلب`} tone="text-amber-600" />
          <Stat label="لم يُحصَّل بعد" value={money(sum(notCollected))} sub={`${notCollected.length} طلب في الطريق`} />
          <Stat label="وُرِّد هذا الشهر" value={money(sum(remittedThisMonth))} sub={`${remittedThisMonth.length} طلب`} tone="text-[#0B5E3B]" />
        </div>
      </section>

      <CarrierAccountsCard />

      <DataTableToolbar search={searchQuery} onSearchChange={setSearchQuery} searchPlaceholder="ابحث برقم الطلب أو اسم العميل..." />

      <FiltersCard
        title="فلاتر التحصيلات"
        hint="صفِّ المبالغ حسب الجهة التي تحملها."
        hasActive={hasActive}
        onReset={reset}
        filters={[
          { id: 'holder', label: 'الجهة', icon: Building2, value: holderFilter, onChange: setHolderFilter, options: [{ id: 'all', label: 'الكل' }, ...holders.map((h) => ({ id: h, label: h }))] },
          {
            id: 'type',
            label: 'النوع',
            icon: HandCoins,
            value: typeFilter,
            onChange: setTypeFilter,
            options: [
              { id: 'all', label: 'الكل' },
              { id: 'company', label: 'شركات الشحن' },
              { id: 'courier', label: 'مناديب المتجر' },
            ],
          },
        ]}
      />

      <StatusTabs
        value={activeTab}
        onChange={setActiveTab}
        tabs={[
          { id: 'all', label: 'الكل', count: items.length },
          { id: ATTENTION_TAB, label: ATTENTION_LABEL, count: items.filter((c) => !!collectionAttention(c)).length, attention: true },
          ...COLLECTION_STATUSES.map((s) => ({ id: s.id, label: s.label, count: items.filter((c) => c.status === s.id).length })),
        ]}
      />

      <div className="w-full bg-white rounded-icon border-y border-[#C8C8C8] shadow-xs overflow-hidden">
        <table className="even-cols w-full text-center table-auto border-collapse">
          <thead>
            <tr className="bg-[#EAF7F0] border-b border-[#A8A8A8] text-[#333333] text-xs font-bold">
              <th className="py-3 px-1">
                <SelectionCheckbox state={selection.headerState} onChange={selection.togglePage} label="تحديد كل المبالغ في هذه الصفحة" />
              </th>
              {['رقم الطلب', 'العميل', 'الجهة', 'الصافي لك', 'تاريخ التحصيل', 'الحالة', 'إجراءات'].map((h) => (
                <th key={h} className="py-3 px-1.5 font-bold leading-tight">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#C8C8C8] text-xs">
            {pageRows.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-12 text-[#555555]">
                  لا توجد مبالغ مطابقة للبحث أو الفلاتر.
                </td>
              </tr>
            ) : (
              pageRows.map((c) => (
                <React.Fragment key={c.id}>
                <CollectionRow
                  c={c}
                  selected={selection.isSelected(c.id)}
                  onSelect={() => selection.toggle(c.id)}
                  isOpen={(panel) => isOpen(c.id, panel)}
                  openPanel={expanded?.panel}
                  onToggle={(panel) => toggle(c.id, panel)}
                  onEditOrder={() => navigate(`/orders/${c.orderId}/edit`)}
                  onOpenOrder={() => navigate(`/orders/${c.orderId}`)}
                  onRemit={() => setRemitItems([c])}
                  onSettle={(arrived) => setSettling({ c, arrived })}
                />
                {activeTab === ATTENTION_TAB && <AttentionStrip reason={collectionAttention(c)} colSpan={8} />}
                </React.Fragment>
              ))
            )}
          </tbody>
        </table>
        <TablePagination page={safePage} totalPages={totalPages} onPage={setPage} shown={pageRows.length} total={filtered.length} noun="مبلغ" />
      </div>

      <FloatingActionBar
        selectedCount={selection.count}
        onClearSelection={selection.clear}
        selectionActions={selectionActions}
        activeFilterCount={activeCount}
        onClearFilters={reset}
        filterActions={filterActions}
        filteredCount={filtered.length}
      />

      <RemitDialog
        items={remitItems}
        onClose={() => setRemitItems(null)}
        onDone={() => {
          selection.clear();
          setRemitItems(null);
        }}
      />

      <ConfirmDialog
        open={settling !== null}
        title={settling?.arrived ? `وصل المبلغ الناقص (${money(settling?.c.shortAmount ?? 0)})` : `احتساب ${money(settling?.c.shortAmount ?? 0)} رسومًا`}
        description={
          settling?.arrived
            ? <>يُسجَّل أن {settling?.c.holder} ورّدت المبلغ الناقص للطلب {settling?.c.orderNumber}، ويُغلق.</>
            : <>يُضاف المبلغ الناقص إلى رسوم {settling?.c.holder} على الطلب {settling?.c.orderNumber}، ولن يُطالب به.</>
        }
        confirmLabel={settling?.arrived ? 'تسجيل الوصول' : 'احتسابه رسومًا'}
        doneMessage={settling?.arrived ? 'تم تسجيل وصول المبلغ الناقص' : 'تم احتساب المبلغ الناقص رسومًا'}
        onConfirm={() => {
          if (settling) settleShort(settling.c, settling.arrived);
          setSettling(null);
        }}
        onCancel={() => setSettling(null)}
      />
    </div>
  );
};

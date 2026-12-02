import { notify } from '@/lib/notify';
import { todayISO } from '@/lib/order-dates';
import { urlSearch } from '@/lib/record-numbers';
import { EmptyTableRow } from '@/components/data-table';
import { AttentionStrip } from '@/components/data-table/attention-strip';
import { ATTENTION_LABEL, ATTENTION_TAB, openedOnAttention } from '@/lib/attention';
import React, { useEffect, useState } from 'react';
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
  TABLE_CARD,
} from '@/components/data-table';
import { FiltersCard, Stat, StatusTabs, TablePagination } from '@/components/common/ModulePage';
import { useCollection } from '@/lib/collection';
import {
  COLLECTION_STATUSES,
  cachedCollectionsPage,
  collectionsChanged,
  collectionsStore,
  fetchCollectionsPage,
  type CollectionItem,
  type CollectionTile,
  type CollectionsPage,
} from '@/lib/collections-store';
import { useServerPage, type ServerList } from '@/hooks/use-server-page';
import { resolveShort } from '@/lib/api/collections-api';
import { reportFailure } from '@/lib/api/records';
import { errorMessage } from '@/lib/api/client';
import { formatMoney as money } from '@/lib/money';
import { COLLECTION_CSV_COLUMNS, PAGE_SIZE, collectionsListQuery, type CollectionPanel } from './collections-list-config';
import { CollectionRow } from './CollectionRow';

const COLLECTIONS_LIST: ServerList<CollectionItem, CollectionsPage> = {
  store: collectionsStore,
  fetchPage: fetchCollectionsPage,
  cached: cachedCollectionsPage,
  changed: collectionsChanged,
  errorTitle: 'تعذّر تحميل التحصيلات',
};

const NO_TILE: CollectionTile = { amount: 0, count: 0 };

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
  /** Orders the remittance window is open for: the selected ones, or one row from its actions. */
  const [remitItems, setRemitItems] = useState<CollectionItem[] | null>(null);
  /** A short remittance being settled: the missing amount arrived, or it is accepted as fees. */
  const [settling, setSettling] = useState<{ c: CollectionItem; arrived: boolean } | null>(null);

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

  // The server filters, counts, sums and pages the amounts (plan PLAN_server_calculations, phase 4);
  // the page number belongs to one set of filters, so changing a filter goes back to page 1.
  const filters = { tab: activeTab, holder: holderFilter, type: typeFilter, search: searchQuery };
  const filterKey = collectionsListQuery(filters, 1);
  const [pageState, setPageState] = useState({ key: filterKey, page: 1 });
  const currentPage = pageState.key === filterKey ? pageState.page : 1;
  const setPage = (page: number) => setPageState({ key: filterKey, page });
  const list = useServerPage(COLLECTIONS_LIST, collectionsListQuery(filters, currentPage), searchQuery);
  const pageRows = list.rows;
  const totalPages = Math.max(1, Math.ceil(list.total / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  // Deletes can leave the page past the end: the server answers that page empty, so go back to the
  // last page that has rows instead of showing an empty table under "page N of N-1".
  useEffect(() => {
    if (list.page && currentPage > totalPages) setPageState({ key: filterKey, page: totalPages });
  }, [list.page, currentPage, totalPages, filterKey]);
  // A selection may span pages (the rows stay in the cache) and is cleared when the filters change.
  const selection = useRowSelection({ pageRows, availableRows: items, getId: (c: CollectionItem) => c.id });
  const clearSelection = selection.clear;
  useEffect(() => clearSelection(), [filterKey, clearSelection]);
  const holders = list.page?.holders ?? [];

  // The four tiles cover every amount of the store (what it waits for), from the server.
  const tiles = list.page?.summary;
  const heldCompanies = tiles?.heldCompanies ?? NO_TILE;
  const heldCouriers = tiles?.heldCouriers ?? NO_TILE;
  const notCollected = tiles?.notCollected ?? NO_TILE;
  const remittedThisMonth = tiles?.remittedThisMonth ?? NO_TILE;

  // Bulk remittance: only money that is collected and not yet remitted.
  const remittable = selection.selectedRows.filter((c) => c.status === 'held');

  const csv = COLLECTION_CSV_COLUMNS;
  const stamp = () => todayISO();

  /** Closes a short remittance: the missing money arrived (a remittance line), or it becomes the holder's fees. */
  const settleShort = (c: CollectionItem, arrived: boolean) =>
    void resolveShort(c.id, arrived).then((error) => (error ? reportFailure(error) : notify.success(arrived ? 'تم تسجيل وصول المبلغ الناقص' : 'تم احتساب المبلغ الناقص رسومًا')));
  const selectionActions: TableAction[] = [
    {
      id: 'remit',
      label: `تسجيل توريد (${remittable.length})`,
      icon: HandCoins,
      variant: 'primary',
      hidden: remittable.length === 0,
      // One handover comes from one company or courier (the server refuses a mix too).
      onRun: () => {
        if (new Set(remittable.map((c) => c.holder)).size > 1)
          notify.warning('التوريد الواحد يكون من جهة واحدة', { description: 'اختر طلبات شركة واحدة أو مندوب واحد، ثم سجّل التوريد.' });
        else setRemitItems(remittable);
      },
    },
    { id: 'export', label: 'تصدير المحدد', icon: Download, onRun: () => exportToCsv(selection.selectedRows, csv, `collections-selected-${stamp()}`) },
  ];
  const filterActions: TableAction[] = [
    {
      id: 'export-filtered',
      label: `تصدير كل النتائج (${list.total})`,
      icon: Download,
      onRun: async () => {
        const all: CollectionItem[] = [];
        try {
          for (let page = 1; ; page++) {
            const res = await fetchCollectionsPage(collectionsListQuery(filters, page, 200));
            all.push(...res.data);
            if (all.length >= res.total || res.data.length === 0) break;
          }
        } catch (e) {
          return void notify.error('تعذّر تصدير التحصيلات', { description: errorMessage(e) });
        }
        exportToCsv(all, csv, `collections-filtered-${stamp()}`);
      },
    },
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
          <Stat label="لدى شركات الشحن" value={money(heldCompanies.amount)} sub={`${heldCompanies.count} طلب`} tone="text-amber-600" />
          <Stat label="لدى المناديب" value={money(heldCouriers.amount)} sub={`${heldCouriers.count} طلب`} tone="text-amber-600" />
          <Stat label="لم يُحصَّل بعد" value={money(notCollected.amount)} sub={`${notCollected.count} طلب في الطريق`} />
          <Stat label="وُرِّد هذا الشهر" value={money(remittedThisMonth.amount)} sub={`${remittedThisMonth.count} طلب`} tone="text-[#0B5E3B]" />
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
          {
            id: 'holder',
            label: 'الجهة',
            icon: Building2,
            value: holderFilter,
            onChange: setHolderFilter,
            options: [{ id: 'all', label: 'الكل' }, ...holders.map((h) => ({ id: h, label: h }))],
          },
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
          { id: 'all', label: 'الكل', count: list.tabCounts.all ?? 0 },
          { id: ATTENTION_TAB, label: ATTENTION_LABEL, count: list.tabCounts[ATTENTION_TAB] ?? 0, attention: true },
          ...COLLECTION_STATUSES.map((s) => ({ id: s.id, label: s.label, count: list.tabCounts[s.id] ?? 0 })),
        ]}
      />

      <div className={TABLE_CARD}>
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
            {list.loading || pageRows.length === 0 ? (
              <EmptyTableRow
                colSpan={8}
                loading={list.loading}
                failed={list.failed}
                filtered={hasActive}
                empty="لا توجد مبالغ مسجلة بعد."
                noMatch="لا توجد مبالغ مطابقة للبحث أو الفلاتر."
              />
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
                  {activeTab === ATTENTION_TAB && <AttentionStrip reason={c.attentionReason} colSpan={8} />}
                </React.Fragment>
              ))
            )}
          </tbody>
        </table>
        <TablePagination page={safePage} totalPages={totalPages} onPage={setPage} shown={pageRows.length} total={list.total} noun="مبلغ" />
      </div>

      <FloatingActionBar
        selectedCount={selection.count}
        onClearSelection={selection.clear}
        selectionActions={selectionActions}
        activeFilterCount={activeCount}
        onClearFilters={reset}
        filterActions={filterActions}
        filteredCount={list.total}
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
          settling?.arrived ? (
            <>
              يُسجَّل أن {settling?.c.holder} ورّدت المبلغ الناقص للطلب {settling?.c.orderNumber}، ويُغلق.
            </>
          ) : (
            <>
              يُضاف المبلغ الناقص إلى رسوم {settling?.c.holder} على الطلب {settling?.c.orderNumber}، ولن يُطالب به.
            </>
          )
        }
        confirmLabel={settling?.arrived ? 'تسجيل الوصول' : 'احتسابه رسومًا'}
        doneMessage={false}
        onConfirm={() => {
          if (settling) settleShort(settling.c, settling.arrived);
          setSettling(null);
        }}
        onCancel={() => setSettling(null)}
      />
    </div>
  );
};

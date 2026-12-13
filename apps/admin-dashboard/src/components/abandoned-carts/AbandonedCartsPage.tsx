import { todayISO } from '@/lib/order-dates';

/** The day one year before today in Cairo, the oldest day the carts report reads. */
const yearAgoISO = () => {
  const d = new Date(`${todayISO()}T00:00:00`);
  d.setDate(d.getDate() - 365);
  return d.toLocaleDateString('en-CA');
};
import { urlSearch } from '@/lib/record-numbers';
import { AttentionStrip } from '@/components/data-table/attention-strip';
import { ATTENTION_LABEL, ATTENTION_TAB, cartAttention, openedOnAttention } from '@/lib/attention';
import React, { useEffect, useState } from 'react';
import { BarChart3, Download, Settings, ShoppingCart, Trash2 } from 'lucide-react';
import { PageTabs } from '@/components/common/PageTabs';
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
  TABLE_CARD,
  EmptyTableRow,
} from '@/components/data-table';
import { StatusTabs, TablePagination } from '@/components/common/ModulePage';
import { useServerPage, type ServerList } from '@/hooks/use-server-page';
import { useCollection } from '@/lib/collection';
import {
  CART_STATUSES,
  abandonedCartsStore,
  cartsChanged,
  fetchCartStats,
  fetchCartsPage,
  remoteCarts,
  type AbandonedCart,
  type CartStats,
  type CartStatus,
  type CartsPage,
} from '@/lib/abandoned-carts-store';
import { deleteRecords, reportFailure } from '@/lib/api/records';
import { errorMessage } from '@/lib/api/client';
import { notify } from '@/lib/notify';
import { CART_CSV_COLUMNS, cartListQuery, getCartId, periodDates, type PeriodId } from './carts-config';
import { TABLE_PAGE_SIZE } from '@/components/data-table';
import { CartsSummary } from './CartsSummary';
import { CartsInsights } from './CartsInsights';
import { CartRow } from './CartRow';
import { RecoveryMessagesCard } from './RecoveryMessagesCard';

const CARTS_LIST: ServerList<AbandonedCart, CartsPage> = {
  store: abandonedCartsStore,
  fetchPage: fetchCartsPage,
  changed: cartsChanged,
  errorTitle: 'تعذّر تحميل السلات',
};

const TABS = [
  { id: 'settings', to: '/abandoned-carts/settings', label: 'رسائل الاسترجاع', icon: Settings },
  { id: 'carts', to: '/abandoned-carts', label: 'السلات', icon: ShoppingCart },
  { id: 'reports', to: '/abandoned-carts/reports', label: 'التقارير', icon: BarChart3 },
] as const;

/** Abandoned carts as tabs (owner, 2026-12-09): the carts, their reports, and the recovery settings. */
export const AbandonedCartsPage: React.FC<{ tab?: string }> = ({ tab }) => {
  const page = TABS.find((t) => t.id === tab)?.id ?? 'carts';
  const [carts] = useCollection(abandonedCartsStore);

  const [period, setPeriod] = useState<PeriodId>('all');
  const [customRange, setCustomRange] = useState<DateRange | undefined>();
  // A number opened from elsewhere (?q=CU-1001) fills the search (unified numbering).
  const [searchQuery, setSearchQuery] = useState(urlSearch);
  // The sidebar counter opens the attention tab (?tab=attention).
  const [activeTab, setActiveTab] = useState<'all' | CartStatus | typeof ATTENTION_TAB>(() => (openedOnAttention() ? ATTENTION_TAB : 'all'));
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<AbandonedCart | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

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

  // The page number belongs to one set of filters: changing a filter goes back to page 1. The server
  // lists carts still waiting by follow-up score (worth a call first) and the rest by last activity.
  const filters = { tab: activeTab, period, customRange, search: searchQuery };
  const filterKey = cartListQuery(filters, 1);
  const [pageState, setPageState] = useState({ key: filterKey, page: 1 });
  const currentPage = pageState.key === filterKey ? pageState.page : 1;
  const list = useServerPage(CARTS_LIST, cartListQuery(filters, currentPage), searchQuery);
  const pageRows = list.rows;
  const totalPages = Math.max(1, Math.ceil(list.total / TABLE_PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  // Deletes can leave the page past the end: the server answers that page empty, so go back to the
  // last page that has rows instead of showing an empty table under "page N of N-1".
  useEffect(() => {
    if (list.page && currentPage > totalPages) setPageState({ key: filterKey, page: totalPages });
  }, [list.page, currentPage, totalPages, filterKey]);

  // The report of the period (summary and why customers leave), counted by the server.
  // Kept with the period it counts, so another period's numbers never show under the new one.
  const [statsOf, setStatsOf] = useState<{ key: string; stats: CartStats } | null>(null);
  const dates = periodDates(period, customRange);
  const statsKey = dates ? `${dates.from}|${dates.to}` : 'all';
  const stats = statsOf?.key === statsKey ? statsOf.stats : null;
  useEffect(() => {
    let alive = true;
    let ticket = 0;
    const load = () => {
      const mine = ++ticket;
      // «الكل» counts the last year: the server reads at most 366 days (a longer range was refused).
      const d = statsKey === 'all' ? { from: yearAgoISO(), to: todayISO() } : { from: statsKey.split('|')[0], to: statsKey.split('|')[1] };
      fetchCartStats(d.from, d.to)
        .then((st) => alive && mine === ticket && setStatsOf({ key: statsKey, stats: st }))
        .catch((e) => alive && mine === ticket && notify.error('تعذّر تحميل ملخص السلات', { description: errorMessage(e) }));
    };
    load();
    const unsubscribe = cartsChanged.subscribe(load);
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [statsKey]);

  // A selection may span pages (the rows stay in the cache) and is cleared when the filters change.
  const selection = useRowSelection({ pageRows, availableRows: carts, getId: getCartId });
  const clearSelection = selection.clear;
  useEffect(() => clearSelection(), [filterKey, clearSelection]);

  const stamp = () => todayISO();
  const selectionActions: TableAction[] = [
    { id: 'export', label: 'تصدير المحدد', icon: Download, variant: 'primary', onRun: () => exportToCsv(selection.selectedRows, CART_CSV_COLUMNS, `carts-selected-${stamp()}`) },
    { id: 'delete', label: 'حذف', icon: Trash2, variant: 'destructive', onRun: () => setConfirmBulkDelete(true) },
  ];
  const filterActions: TableAction[] = [
    {
      id: 'export-filtered',
      label: `تصدير كل النتائج (${list.total})`,
      icon: Download,
      onRun: async () => {
        try {
          const all: AbandonedCart[] = [];
          for (let page = 1; ; page++) {
            const res = await fetchCartsPage(cartListQuery(filters, page, 200));
            all.push(...res.data);
            if (all.length >= res.total || res.data.length === 0) break;
          }
          exportToCsv(all, CART_CSV_COLUMNS, `carts-filtered-${stamp()}`);
        } catch (e) {
          notify.error('تعذّر تصدير السلات', { description: errorMessage(e) });
        }
      },
    },
  ];

  const tabCount = (id: string) => list.tabCounts[id] ?? 0;

  return (
    <div className="space-y-3 pb-4 w-full max-w-full">
      <PageTabs tabs={TABS} active={page} label="أقسام السلات المتروكة" />
      {page !== 'settings' && <CartsSummary stats={stats} period={period} customRange={customRange} onPeriod={setPeriod} onCustomRange={setCustomRange} />}

      {page === 'carts' && (
        <>
          <DataTableToolbar search={searchQuery} onSearchChange={setSearchQuery} searchPlaceholder="ابحث باسم العميل أو رقم الموبايل..." />

          {/* Status tabs */}
          <StatusTabs
            tabs={[
              { id: 'all' as const, label: 'الكل', count: tabCount('all') },
              { id: ATTENTION_TAB, label: ATTENTION_LABEL, count: tabCount(ATTENTION_TAB), attention: true },
              ...CART_STATUSES.map((t) => ({ id: t.id, label: t.label, count: tabCount(t.id) })),
            ]}
            value={activeTab}
            onChange={setActiveTab}
          />

          {/* Carts table */}
          <div className={TABLE_CARD}>
            <table className="even-cols w-full text-center table-auto border-collapse">
              <thead>
                <tr className="bg-[var(--c-brand-soft)] border-b border-[var(--c-line-strong)] text-[var(--c-text)] text-xs font-bold">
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
              <tbody className="divide-y divide-[var(--c-line)] text-xs">
                {list.loading || pageRows.length === 0 ? (
                  <EmptyTableRow
                    colSpan={11}
                    loading={list.loading}
                    failed={list.failed}
                    filtered={activeFilterCount > 0}
                    empty="لا توجد سلات متروكة بعد."
                    noMatch="لا توجد سلات متروكة مطابقة للبحث أو الفلاتر."
                  />
                ) : (
                  pageRows.map((c) => (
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
            <TablePagination
              page={safePage}
              totalPages={totalPages}
              onPage={(page) => setPageState({ key: filterKey, page })}
              shown={pageRows.length}
              total={list.total}
              noun="سلة"
              summaryClassName="text-center sm:text-right"
            />
          </div>
        </>
      )}

      {page === 'reports' && <CartsInsights stats={stats} />}
      {page === 'settings' && <RecoveryMessagesCard />}

      {page === 'carts' && (
        <FloatingActionBar
          selectedCount={selection.count}
          onClearSelection={selection.clear}
          selectionActions={selectionActions}
          activeFilterCount={activeFilterCount}
          onClearFilters={handleResetFilters}
          filterActions={filterActions}
          filteredCount={list.total}
        />
      )}

      <ConfirmDialog
        open={confirmBulkDelete}
        destructive
        title={`حذف ${selection.count} سلة`}
        description={<>سيتم حذف {selection.count} سلة محددة من القائمة نهائياً. لا يمكن التراجع عن هذا الإجراء.</>}
        confirmLabel={`حذف ${selection.count} سلة`}
        doneMessage={false}
        onConfirm={() => {
          const ids = selection.selectedIds;
          void deleteRecords(remoteCarts, [...ids]).then((e) => {
            if (e) reportFailure(e);
            else notify.success(`تم حذف ${ids.size} سلة`);
            cartsChanged.emit();
          });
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
        doneMessage={false}
        onConfirm={() => {
          if (!deleting) return;
          const id = deleting.id;
          void deleteRecords(remoteCarts, [id]).then((e) => {
            if (e) reportFailure(e);
            else notify.success('تم حذف السلة');
            cartsChanged.emit();
          });
          if (selection.isSelected(id)) selection.toggle(id);
          setDeleting(null);
        }}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
};

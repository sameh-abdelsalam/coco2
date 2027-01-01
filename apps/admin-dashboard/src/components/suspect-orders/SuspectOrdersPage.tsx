import React, { useEffect, useState } from 'react';
import { CheckCircle2, CopyX, PhoneMissed, Settings, ShieldAlert, ShieldX } from 'lucide-react';
import { PageTabs } from '@/components/common/PageTabs';
import { StatusTabs, TablePagination } from '@/components/common/ModulePage';
import {
  DataTable,
  ActionResultDialog,
  ConfirmDialog,
  DataTableToolbar,
  EmptyTableRow,
  FloatingActionBar,
  SelectionCheckbox,
  TABLE_CARD,
  TABLE_PAGE_SIZE,
  useRowSelection,
  type ActionResult,
  type TableAction,
} from '@/components/data-table';
import { OrderActionDialog, type ActionRequest } from '@/components/orders/actions/OrderActionDialog';
import type { OrderPanel } from '@/components/orders/OrderDetailsRow';
import { useOrdersPage } from '@/components/orders/use-orders-page';
import { currentActor } from '@/components/common/PinGate';
import { useCollection } from '@/lib/collection';
import { ordersStore } from '@/lib/orders-store';
import { dropDuplicate, markFake, releaseOrder } from '@/lib/order-flow/steps';
import type { FullOrder } from '@/types';
import { RefusedCheckouts } from './RefusedCheckouts';
import { ReviewSettings } from './ReviewSettings';
import { SuspectOrderRow } from './SuspectOrderRow';

const TABS = [
  { id: 'orders', to: '/suspect-orders', label: 'الطلبات', icon: ShieldAlert },
  { id: 'attempts', to: '/suspect-orders/attempts', label: 'محاولات لم تكتمل', icon: PhoneMissed, about: 'عملاء حاولوا الطلب ولم يُقبل طلبهم.' },
  { id: 'settings', to: '/suspect-orders/settings', label: 'الإعدادات', icon: Settings, about: 'متى يُراجع الطلب قبل تأكيده.' },
] as const;

/** The `review` filter of GET /admin/orders. */
type ReviewTab = 'waiting' | 'duplicate' | 'done';

type BulkId = 'release' | 'mark_fake' | 'drop_duplicate';
const BULK: Record<BulkId, { label: string; text: string; run: (o: FullOrder) => Promise<string | undefined> }> = {
  release: { label: 'طلبات سليمة', text: 'يبدأ تأكيد الطلبات المحددة الآن.', run: (o) => releaseOrder(o.id, currentActor()) },
  mark_fake: { label: 'طلبات وهمية', text: 'تُلغى الطلبات المحددة دون رسالة للعملاء، ولا تُحسب في التقارير.', run: (o) => markFake(o.id, false, currentActor()) },
  drop_duplicate: { label: 'إلغاء المكرر', text: 'تُلغى الطلبات المحددة، ويبقى الطلب الأول لكل عميل كما هو.', run: (o) => dropDuplicate(o.id, currentActor()) },
};

const COLUMNS = ['الطلب', 'العميل', 'المنتجات', 'الإجمالي', 'سبب المراجعة', 'الحالة', 'إجراءات'];

const getOrderId = (o: FullOrder) => o.id;

/** Store orders held before their confirmation (owner, 2026-12-25; the rules: internal/orders/review.go). */
export const SuspectOrdersPage: React.FC<{ tab?: string }> = ({ tab }) => {
  const page = TABS.find((t) => t.id === tab)?.id ?? 'orders';
  return (
    <div className="space-y-3 pb-4 w-full max-w-full">
      <PageTabs tabs={TABS} active={page} label="أقسام الطلبات المشكوك فيها" />
      {page === 'settings' ? <ReviewSettings /> : page === 'attempts' ? <RefusedCheckouts /> : <ReviewList />}
    </div>
  );
};

function ReviewList() {
  const [orders] = useCollection(ordersStore);
  const [review, setReview] = useState<ReviewTab>('waiting');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<{ id: string; panel: OrderPanel } | null>(null);
  const [request, setRequest] = useState<ActionRequest | null>(null);
  const [bulk, setBulk] = useState<BulkId | null>(null);
  const [result, setResult] = useState<ActionResult | null>(null);

  // The page number belongs to one set of filters: changing a filter goes back to page 1.
  const query = (n: number) => {
    const q = new URLSearchParams({ review, page: String(n), limit: String(TABLE_PAGE_SIZE) });
    if (search.trim()) q.set('search', search.trim());
    return q.toString();
  };
  const filterKey = query(1);
  const [pageState, setPageState] = useState({ key: filterKey, page: 1 });
  const currentPage = pageState.key === filterKey ? pageState.page : 1;
  const list = useOrdersPage(query(currentPage), search);
  const totalPages = Math.max(1, Math.ceil(list.total / TABLE_PAGE_SIZE));
  // Decisions empty the last page: go back to the last one that has rows.
  useEffect(() => {
    if (list.page && currentPage > totalPages) setPageState({ key: filterKey, page: totalPages });
  }, [list.page, currentPage, totalPages, filterKey]);

  const selection = useRowSelection({ pageRows: list.rows, availableRows: orders, getId: getOrderId });
  const clearSelection = selection.clear;
  useEffect(() => clearSelection(), [filterKey, clearSelection]);

  const runBulk = async (id: BulkId) => {
    const out: ActionResult = { title: BULK[id].label, succeeded: [], failed: [] };
    for (const o of selection.selectedRows) {
      const why = await BULK[id].run(o);
      if (why) out.failed.push({ id: o.id, label: o.orderNumber, reason: why });
      else out.succeeded.push({ id: o.id, label: o.orderNumber });
    }
    selection.clear();
    setBulk(null);
    setResult(out);
  };
  const done = review === 'done';
  const selectionActions: TableAction[] = [
    { id: 'release', label: BULK.release.label, icon: CheckCircle2, variant: 'primary', hidden: done, onRun: () => setBulk('release') },
    { id: 'drop_duplicate', label: BULK.drop_duplicate.label, icon: CopyX, hidden: review !== 'duplicate', onRun: () => setBulk('drop_duplicate') },
    { id: 'mark_fake', label: BULK.mark_fake.label, icon: ShieldX, variant: 'destructive', hidden: done, onRun: () => setBulk('mark_fake') },
  ];

  return (
    <>
      <DataTableToolbar search={search} onSearchChange={setSearch} searchPlaceholder="ابحث برقم الطلب أو اسم العميل أو رقم الموبايل..." />
      <StatusTabs
        tabs={[
          { id: 'waiting' as const, label: 'قيد المراجعة', count: list.tabCounts.waiting ?? 0, attention: true },
          { id: 'duplicate' as const, label: 'مكررة', count: list.tabCounts.duplicate ?? 0 },
          { id: 'done' as const, label: 'تمت مراجعتها', count: list.tabCounts.done ?? 0 },
        ]}
        value={review}
        onChange={setReview}
      />
      <div className={TABLE_CARD}>
        <DataTable chosen={selection.count} className="even-cols w-full text-center table-auto border-collapse">
          <thead>
            <tr className="bg-[var(--c-brand-soft)] border-b border-[var(--c-line-strong)] text-[var(--c-text)] text-xs font-bold">
              <th className="py-3 px-1 text-center">
                <SelectionCheckbox state={selection.headerState} onChange={selection.togglePage} label="تحديد كل الطلبات" />
              </th>
              {COLUMNS.map((h) => (
                <th key={h} className="py-3 px-1.5 text-center font-bold leading-tight">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--c-line)] text-xs">
            {list.loading || list.rows.length === 0 ? (
              <EmptyTableRow
                colSpan={COLUMNS.length + 1}
                loading={list.loading}
                failed={list.failed}
                filtered={!!search.trim()}
                empty={done ? 'لا توجد طلبات تمت مراجعتها بعد.' : 'لا توجد طلبات قيد المراجعة.'}
                noMatch="لا توجد طلبات مطابقة للبحث."
              />
            ) : (
              list.rows.map((o) => (
                <SuspectOrderRow
                  key={o.id}
                  order={o}
                  selected={selection.isSelected(o.id)}
                  onSelect={() => selection.toggle(o.id)}
                  panel={open?.id === o.id ? open.panel : undefined}
                  onPanel={(panel) => setOpen(open?.id === o.id && open.panel === panel ? null : { id: o.id, panel })}
                  onAction={(action) => setRequest({ orderId: o.id, action })}
                />
              ))
            )}
          </tbody>
        </DataTable>
        <TablePagination
          page={Math.min(currentPage, totalPages)}
          totalPages={totalPages}
          onPage={(n) => setPageState({ key: filterKey, page: n })}
          shown={list.rows.length}
          total={list.total}
          noun="طلب"
          summaryClassName="text-center sm:text-right"
        />
      </div>

      <FloatingActionBar
        selectedCount={done ? 0 : selection.count}
        onClearSelection={selection.clear}
        onSelectPage={selection.selectPage}
        selectionActions={selectionActions}
        activeFilterCount={search.trim() ? 1 : 0}
        onClearFilters={() => setSearch('')}
        filterActions={[]}
        filteredCount={list.total}
      />
      <OrderActionDialog request={request} onClose={() => setRequest(null)} />
      <ConfirmDialog
        open={bulk !== null}
        destructive={bulk !== 'release'}
        title={bulk ? `${BULK[bulk].label} (${selection.count})` : ''}
        description={bulk ? BULK[bulk].text : ''}
        confirmLabel={bulk ? BULK[bulk].label : ''}
        doneMessage={false}
        onConfirm={() => (bulk ? runBulk(bulk) : undefined)}
        onCancel={() => setBulk(null)}
      />
      <ActionResultDialog result={result} onClose={() => setResult(null)} />
    </>
  );
}

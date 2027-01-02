import { canEdit } from '@/lib/permissions';
import { can } from '@/lib/api/session';
import { countWords } from '@/lib/count-words';
import React, { useEffect, useRef, useState } from 'react';
import { ImportButton } from '@/components/common/ImportDialog';
import { OrdersTabs } from './OrdersTabs';
import { ORDER_IMPORT } from './order-import';
import { useNavigate } from 'react-router-dom';
import { todayISO } from '@/lib/order-dates';
import { AlertCircle, Download, Plus, Printer, ListChecks, Trash2, Truck, ClipboardList } from 'lucide-react';
import type { FullOrder } from '@/types';
import { ordersStore } from '@/lib/orders-store';
import { useCollection } from '@/lib/collection';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { usePinGate } from '@/components/common/PinGate';
import { FiltersCard, StatusTabs, TablePagination } from '@/components/common/ModulePage';
import {
  DataTable,
  useRowSelection,
  useRowAccordion,
  exportToCsv,
  DataTableToolbar,
  FloatingActionBar,
  ConfirmDialog,
  ActionResultDialog,
  type ActionResult,
  type TableAction,
  TABLE_CARD,
  EmptyTableRow,
} from '@/components/data-table';
import { ORDER_STATUS_DEFINITIONS } from './order-statuses';
import { ORDERS_PAGE_SIZE, ORDER_CSV_COLUMNS, getOrderId, orderListQuery } from './orders-list-config';
import { useOrdersPage } from './use-orders-page';
import { useOrderFilters } from './use-order-filters';
import { OrderRow } from './OrderRow';
import { COLUMN_COUNT, OrdersTableHead } from './OrdersTableHead';
import { OrderDetailsRow, type OrderPanel } from './OrderDetailsRow';
import { BulkShipDialog } from './actions/BulkShipDialog';
import { BulkStatusDialog } from './actions/BulkStatusDialog';
import { notify } from '@/lib/notify';
import { errorMessage } from '@/lib/api/client';
import { printOrderWaybills, printOrdersCourierSheet } from './shipping-papers';
import { assignCarrier } from '@/lib/order-flow/steps';
import { currentActor } from '@/components/common/PinGate';
import { deleteOrders, fetchAllOrders } from '@/lib/api/orders-api';

const stamp = () => todayISO();

/** Orders list page: toolbar, filters card, status tabs, the orders table and its dialogs. */
export const OrdersManagementPage: React.FC = () => {
  const navigate = useNavigate();
  const [orders] = useCollection(ordersStore);
  const filters = useOrderFilters();
  // The page number belongs to one set of filters: changing a filter goes back to page 1.
  const filterKey = orderListQuery(filters.values, 1);
  const [pageState, setPageState] = useState({ key: filterKey, page: 1 });
  const currentPage = pageState.key === filterKey ? pageState.page : 1;
  const setCurrentPage = (page: number) => setPageState({ key: filterKey, page });
  const list = useOrdersPage(orderListQuery(filters.values, currentPage), filters.values.search);
  const pageOrders = list.rows;
  const accordion = useRowAccordion<OrderPanel>();
  // In «يحتاج إجراء» every order's problem shows at once: its status panel opens by itself until
  // the merchant closes it or opens another panel of that order (owner 2026-12-17).
  const [shut, setShut] = useState<ReadonlySet<string>>(new Set());
  const autoOpen = (o: FullOrder) => filters.statusId === 'action_needed' && !!o.actionNeed && !shut.has(o.id) && accordion.open?.id !== o.id;
  const togglePanel = (o: FullOrder, panel: OrderPanel) => {
    if (autoOpen(o)) setShut((s) => new Set(s).add(o.id));
    if (!autoOpen(o) || panel !== 'shipping') accordion.toggle(o.id, panel);
  };
  const panelOf = (o: FullOrder): OrderPanel | undefined => (accordion.open?.id === o.id ? accordion.open.panel : autoOpen(o) ? 'shipping' : undefined);

  const { copy, isCopied } = useCopyToClipboard(1800);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingOrder, setDeletingOrder] = useState<FullOrder | null>(null);
  const [actionResult, setActionResult] = useState<ActionResult | null>(null);
  const [shipping, setShipping] = useState<FullOrder[] | null>(null);
  const [changingStatus, setChangingStatus] = useState<FullOrder[] | null>(null);
  const pin = usePinGate();

  const totalPages = Math.max(1, Math.ceil(list.total / ORDERS_PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  // Deletes can leave the page past the end: the server answers that page empty, so go back to the
  // last page that has orders instead of showing an empty table under "page N of N-1".
  useEffect(() => {
    if (list.page && currentPage > totalPages) setPageState({ key: filterKey, page: totalPages });
  }, [list.page, currentPage, totalPages, filterKey]);

  // Select-all covers the current page; a selection may span pages (the rows stay in the cache)
  // and is cleared when the filters change, so a bulk action never reaches hidden orders.
  const selection = useRowSelection({ pageRows: pageOrders, availableRows: orders, getId: getOrderId });
  const clearSelection = selection.clear;
  useEffect(() => clearSelection(), [filterKey, clearSelection]);

  const statusTabs = ORDER_STATUS_DEFINITIONS.map((s) => ({
    id: s.id,
    label: s.label,
    count: list.tabCounts[s.id] ?? 0,
    attention: s.id === 'action_needed',
  }));

  // The owner's PIN typed for a delete; on the API it goes with the request.
  const deletePin = useRef<string | undefined>(undefined);

  /** The server deletes (and releases held stock); a refusal keeps the orders. */
  const removeOrders = async (ids: string[]) => {
    try {
      await deleteOrders(ids, deletePin.current);
      notify.success(ids.length === 1 ? 'تم حذف الطلب' : `تم حذف ${countWords(ids.length, 'order', true)}`);
    } catch (e) {
      notify.error('تعذّر حذف الطلب', { description: errorMessage(e) });
    }
  };

  const handleDeleteOne = () => {
    if (!deletingOrder) return;
    const id = deletingOrder.id;
    void removeOrders([id]);
    if (selection.isSelected(id)) selection.toggle(id);
    setDeletingOrder(null);
  };

  const handleDeleteSelected = () => {
    const ids = selection.selectedIds;
    void removeOrders([...ids]);
    selection.clear();
    setConfirmDeleteOpen(false);
  };

  /**
   * Bulk results: a notification always; the detailed window only when some orders were skipped,
   * so the user reads the reasons.
   */
  const showResult = (result: ActionResult) => {
    const ok = result.succeeded.length;
    const skipped = result.failed.length;
    if (ok && !skipped) notify.success(`${result.title}: ${countWords(ok, 'order', true)}`);
    else if (ok) notify.warning(`${result.title}: ${countWords(ok, 'order', true)}، ولم يتغير ${skipped}`, { description: 'افتح التفاصيل لمعرفة السبب.' });
    else notify.error(`${result.title}: لم يتغير أي طلب`);
    if (skipped) setActionResult(result);
  };

  const handlePrintLabels = async () => {
    const result = await printOrderWaybills(selection.selectedRows);
    if (result.succeeded.length || result.failed.length) showResult(result);
  };

  const selectionActions: TableAction[] = [
    {
      id: 'status',
      hidden: !['orders.confirm', 'orders.fulfil', 'money.transfers'].some(can),
      label: 'تغيير الحالة',
      icon: ListChecks,
      variant: 'primary',
      onRun: () => setChangingStatus(selection.selectedRows),
    },
    { id: 'ship', hidden: !can('orders.fulfil'), label: 'تسليم لشركة الشحن', icon: Truck, variant: 'primary', onRun: () => setShipping(selection.selectedRows) },
    { id: 'print', label: 'طباعة البوالص', icon: Printer, variant: 'primary', onRun: handlePrintLabels },
    { id: 'courier-sheet', label: 'كشف المندوب', icon: ClipboardList, variant: 'primary', onRun: () => printOrdersCourierSheet(selection.selectedRows) },
    {
      id: 'export-selected',
      label: 'تصدير المحدد',
      icon: Download,
      onRun: () => exportToCsv(selection.selectedRows, ORDER_CSV_COLUMNS, `orders-selected-${stamp()}`),
    },
    {
      id: 'delete',
      hidden: !canEdit('orders'),
      label: 'حذف',
      icon: Trash2,
      variant: 'destructive',
      onRun: () =>
        pin.guard(true, 'حذف الطلبات', (actor) => {
          deletePin.current = actor.pin;
          setConfirmDeleteOpen(true);
        }),
    },
  ];

  const filterActions: TableAction[] = [
    {
      id: 'export-filtered',
      label: `تصدير كل النتائج (${list.total})`,
      icon: Download,
      onRun: async () => {
        try {
          const all = await fetchAllOrders((page) => orderListQuery(filters.values, page, 200));
          exportToCsv(all, ORDER_CSV_COLUMNS, `orders-filtered-${stamp()}`);
        } catch (e) {
          notify.error('تعذّر تصدير الطلبات', { description: errorMessage(e) });
        }
      },
    },
  ];

  return (
    <div className="space-y-3 pb-4 w-full max-w-full">
      <OrdersTabs active="orders" />
      <DataTableToolbar
        search={filters.search}
        onSearchChange={filters.setSearch}
        searchPlaceholder="ابحث برقم الطلب، اسم العميل، الهاتف، أو كود التتبع..."
        primaryAction={canEdit('orders') ? { label: 'إنشاء طلب', icon: Plus, onClick: () => navigate('/orders/new') } : undefined}
      >
        {canEdit('orders') && <ImportButton spec={ORDER_IMPORT} />}
      </DataTableToolbar>

      <FiltersCard
        title="فلاتر الطلبات"
        hint="صفِّ الطلبات حسب الفترة وحالة الدفع وطريقة الدفع وحالة العميل."
        filters={filters.filterDefs}
        hasActive={filters.hasActive}
        onReset={filters.reset}
      />

      <StatusTabs tabs={statusTabs} value={filters.statusId} onChange={filters.setStatusId} />

      <div className={TABLE_CARD}>
        <div className="w-full">
          <DataTable chosen={selection.count} className="even-cols w-full text-center table-auto border-collapse">
            <OrdersTableHead state={selection.headerState} onToggle={selection.togglePage} />
            <tbody className="divide-y divide-[var(--c-line)] text-xs">
              {list.loading || pageOrders.length === 0 ? (
                <EmptyTableRow
                  colSpan={COLUMN_COUNT}
                  loading={list.loading}
                  failed={list.failed}
                  filtered={filters.hasActive}
                  empty="لا توجد طلبات مضافة بعد."
                  noMatch={
                    <div className="flex flex-col items-center justify-center gap-2 mx-auto">
                      <AlertCircle className="w-6 h-6 text-[var(--c-muted)]" />
                      <span>لا توجد طلبات مطابقة للبحث أو الفلاتر.</span>
                      <button onClick={filters.reset} className="text-xs text-[var(--c-brand)] font-bold hover:underline cursor-pointer">
                        عرض جميع الطلبات
                      </button>
                    </div>
                  }
                />
              ) : (
                pageOrders.map((order) => (
                  <React.Fragment key={order.id}>
                    <OrderRow
                      order={order}
                      flags={order.flags}
                      selected={selection.isSelected(order.id)}
                      onToggleSelect={() => selection.toggle(order.id)}
                      isOpen={(panel) => panelOf(order) !== undefined && (!panel || panelOf(order) === panel)}
                      onTogglePanel={(panel) => togglePanel(order, panel)}
                      copied={isCopied(order.id)}
                      onCopyNumber={() => copy(order.orderNumber, order.id)}
                      onEdit={() => navigate(`/orders/${order.id}/edit`)}
                      onPreview={() => navigate(`/orders/${order.id}`)}
                      onDelete={() =>
                        pin.guard(true, 'حذف الطلب', (actor) => {
                          deletePin.current = actor.pin;
                          setDeletingOrder(order);
                        })
                      }
                    />
                    <OrderDetailsRow
                      open={panelOf(order) !== undefined}
                      order={order}
                      panel={panelOf(order)}
                      colSpan={COLUMN_COUNT}
                      onAssignCarrier={async (c) => {
                        const error = await assignCarrier(order.id, c.id, c.label, currentActor());
                        if (error) notify.error('تعذّر إسناد الطلب', { description: error });
                        else notify.success(`أُسند الطلب إلى ${c.label}`);
                      }}
                    />
                  </React.Fragment>
                ))
              )}
            </tbody>
          </DataTable>
        </div>

        <TablePagination
          page={safePage}
          totalPages={totalPages}
          onPage={setCurrentPage}
          shown={pageOrders.length}
          total={list.total}
          noun="طلب"
          suffix={filters.hasActive && <> (الإجمالي {list.tabCounts.all ?? 0})</>}
          summaryClassName="text-center sm:text-right"
        />
      </div>

      <FloatingActionBar
        selectedCount={selection.count}
        onClearSelection={selection.clear}
        onSelectPage={selection.selectPage}
        selectionActions={selectionActions}
        activeFilterCount={filters.activeCount}
        onClearFilters={filters.reset}
        filterActions={filterActions}
        filteredCount={list.total}
      />

      <ConfirmDialog
        open={confirmDeleteOpen}
        destructive
        title={`حذف ${countWords(selection.count, 'order', true)}`}
        description={<>سيتم حذف {countWords(selection.count, 'order', true)} نهائياً. لا يمكن التراجع عن هذا الإجراء.</>}
        confirmLabel={`حذف ${countWords(selection.count, 'order', true)}`}
        doneMessage={false}
        onConfirm={handleDeleteSelected}
        onCancel={() => setConfirmDeleteOpen(false)}
      />

      <ConfirmDialog
        open={deletingOrder !== null}
        destructive
        title={`حذف الطلب ${deletingOrder?.orderNumber ?? ''}`}
        description={
          <>
            سيتم حذف الطلب {deletingOrder?.orderNumber} الخاص بالعميل {deletingOrder?.customerName} نهائياً. لا يمكن التراجع عن هذا الإجراء.
          </>
        }
        confirmLabel="حذف الطلب"
        doneMessage={false}
        onConfirm={handleDeleteOne}
        onCancel={() => setDeletingOrder(null)}
      />

      <BulkStatusDialog
        orders={changingStatus}
        onClose={() => setChangingStatus(null)}
        onDone={(result) => {
          setChangingStatus(null);
          selection.clear();
          showResult(result);
        }}
      />
      <BulkShipDialog
        orders={shipping}
        onClose={() => setShipping(null)}
        onDone={(result) => {
          setShipping(null);
          selection.clear();
          showResult(result);
        }}
      />
      <ActionResultDialog result={actionResult} onClose={() => setActionResult(null)} />
      {pin.dialog}
    </div>
  );
};

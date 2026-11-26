import { RecordNo, OrderLink } from '@/components/data-table/record-no';
import { numberMatches, urlSearch } from '@/lib/record-numbers';
import React, { useMemo, useState } from 'react';
import { RemitDialog } from './RemitDialog';
import { CarrierAccountsCard } from './CarrierAccountsCard';
import { useNavigate } from 'react-router-dom';
import { Banknote, Building2, Download, Eye, HandCoins } from 'lucide-react';
import { cn } from 'cn';
import {
  AccordionFields,
  ConfirmDialog,
  DataTableToolbar,
  FloatingActionBar,
  SelectionCheckbox,
  exportToCsv,
  selectedRowClass,
  useActiveFilters,
  useRowSelection,
  type CsvColumn,
  type TableAction,
  useRowAccordion,
} from '@/components/data-table';
import { AccordionCell, DETAILS_ROW, FiltersCard, Stat, StatusTabs, TablePagination, rowClass } from '@/components/common/ModulePage';
import { useCollection } from '@/lib/collection';
import { COLLECTION_STATUSES, collectionsStore, netAmount, type CollectionItem, type CollectionStatus } from '@/lib/collections-store';
import { resolveShort } from '@/lib/api/collections-api';
import { reportFailure } from '@/lib/api/records';
import { formatMoney as money } from '@/lib/money';
import { currentActor } from '@/components/common/PinGate';
import { recordRemittance } from '@/lib/order-flow/engine';

const PAGE_SIZE = 10;
const statusOf = (id: CollectionStatus) => COLLECTION_STATUSES.find((s) => s.id === id)!;

const actionBtn = (primary: boolean) =>
  cn('motion-micro motion-press px-3 py-1.5 rounded-control text-xs font-bold border cursor-pointer', primary ? 'bg-[#00A844] text-white border-transparent' : 'bg-white text-[#17212F] border-[#C5CED9]');
const dateLabel = (iso?: string) => (iso ? new Date(`${iso}T00:00:00`).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' }) : '');

type Panel = 'amount' | 'status';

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
  const [activeTab, setActiveTab] = useState('all');
  const { open: expanded, isOpen, toggle } = useRowAccordion<Panel>();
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

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((c) => {
      if (activeTab !== 'all' && c.status !== activeTab) return false;
      if (holderFilter !== 'all' && c.holder !== holderFilter) return false;
      if (typeFilter !== 'all' && c.holderType !== typeFilter) return false;
      if (q && !numberMatches(c.remittanceNumber, q) && !c.orderNumber.toLowerCase().includes(q) && !c.customerName.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, activeTab, holderFilter, typeFilter, searchQuery]);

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

  const csv: CsvColumn<CollectionItem>[] = [
    { header: 'رقم الطلب', value: (c) => c.orderNumber },
    { header: 'العميل', value: (c) => c.customerName },
    { header: 'الجهة', value: (c) => c.holder },
    { header: 'المبلغ المحصَّل', value: (c) => c.amount },
    { header: 'الرسوم', value: (c) => c.fees },
    { header: 'الصافي', value: (c) => netAmount(c) },
    { header: 'الحالة', value: (c) => statusOf(c.status).label },
    { header: 'تاريخ التحصيل', value: (c) => c.collectedAt ?? '' },
    { header: 'تاريخ التوريد', value: (c) => c.remittedAt ?? '' },
    { header: 'رقم التوريد', value: (c) => c.remittanceNumber ?? '' },
    { header: 'مرجع التوريد', value: (c) => c.remittanceRef ?? '' },
  ];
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
      <section className="motion-enter bg-white rounded-surface border border-[#C5CED9] shadow-xs p-4 sm:p-5 space-y-3">
        <header className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-icon bg-[#E5F5EB] text-[#00A844] flex items-center justify-center shrink-0">
            <Banknote className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#17212F]">أموالك لدى شركات الشحن والمناديب</h2>
            <p className="text-xs text-[#526174] mt-0.5">هذه الصفحة لطلبات الدفع عند الاستلام فقط. يظهر المبلغ هنا حتى تورّده لك شركة الشحن أو المندوب.</p>
          </div>
        </header>
        <div className="motion-stagger grid grid-cols-2 lg:grid-cols-4 gap-2">
          <Stat label="لدى شركات الشحن" value={money(sum(heldCompanies))} sub={`${heldCompanies.length} طلب`} tone="text-amber-600" />
          <Stat label="لدى المناديب" value={money(sum(heldCouriers))} sub={`${heldCouriers.length} طلب`} tone="text-amber-600" />
          <Stat label="لم يُحصَّل بعد" value={money(sum(notCollected))} sub={`${notCollected.length} طلب في الطريق`} />
          <Stat label="وُرِّد هذا الشهر" value={money(sum(remittedThisMonth))} sub={`${remittedThisMonth.length} طلب`} tone="text-[#007E33]" />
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
          ...COLLECTION_STATUSES.map((s) => ({ id: s.id, label: s.label, count: items.filter((c) => c.status === s.id).length })),
        ]}
      />

      <div className="w-full bg-white rounded-[5px] border border-[#C5CED9] shadow-xs overflow-hidden">
        <table className="w-full text-center table-auto border-collapse">
          <thead>
            <tr className="bg-[#F1F4F7] border-b border-[#AAB6C5] text-[#17212F] text-xs font-bold">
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
          <tbody className="divide-y divide-[#C5CED9] text-xs">
            {pageRows.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-12 text-[#526174]">
                  لا توجد مبالغ مطابقة للبحث أو الفلاتر.
                </td>
              </tr>
            ) : (
              pageRows.map((c) => {
                const st = statusOf(c.status);
                return (
                  <React.Fragment key={c.id}>
                    <tr aria-selected={selection.isSelected(c.id)} className={rowClass(selection.isSelected(c.id), isOpen(c.id), selectedRowClass)}>
                      <td className="py-3 px-1 align-middle">
                        <SelectionCheckbox state={selection.isSelected(c.id)} onChange={() => selection.toggle(c.id)} label={`تحديد ${c.orderNumber}`} />
                      </td>
                      <td className="py-3 px-1.5 align-middle font-bold font-mono text-[11px] text-[#17212F] whitespace-nowrap"><OrderLink orderNumber={c.orderNumber} />{c.remittanceNumber && <RecordNo number={c.remittanceNumber} />}</td>
                      <td className="py-3 px-1.5 align-middle font-bold text-[#17212F]">{c.customerName}</td>
                      <td className="py-3 px-1.5 align-middle">
                        <span className="block font-bold text-[#17212F]">{c.holder}</span>
                        <span className="block text-[10px] text-[#526174] mt-0.5">{c.holderType === 'company' ? 'شركة شحن' : 'مندوب المتجر'}</span>
                      </td>
                      <td className="py-3 px-1 align-middle whitespace-nowrap">
                        <AccordionCell open={isOpen(c.id, 'amount')} onClick={() => toggle(c.id, 'amount')} title="تفاصيل المبلغ">
                          <span className="font-bold text-[#17212F]">{money(netAmount(c))}</span>
                        </AccordionCell>
                      </td>
                      <td className="py-3 px-1.5 align-middle text-[#526174] whitespace-nowrap">{dateLabel(c.collectedAt) || '-'}</td>
                      <td className="py-3 px-1 align-middle">
                        <AccordionCell open={isOpen(c.id, 'status')} onClick={() => toggle(c.id, 'status')} title="الإجراءات">
                          <span className={cn('font-bold leading-tight', st.color)}>{st.label}</span>
                        </AccordionCell>
                      </td>
                      <td className="py-3 px-2 align-middle whitespace-nowrap">
                        {c.orderId ? (
                          <button type="button" onClick={() => navigate(`/orders/${c.orderId}/edit`)} title="فتح الطلب" aria-label={`فتح الطلب ${c.orderNumber}`} className="motion-micro p-1.5 rounded-icon bg-white text-[#17212F] border border-[#C5CED9] cursor-pointer">
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <span className="text-[#68778A]">-</span>
                        )}
                      </td>
                    </tr>
                    {isOpen(c.id) && (
                      <tr className={DETAILS_ROW}>
                        <td colSpan={8} className="px-3 py-2.5">
                          <div className="w-0 min-w-full">
                            {expanded?.panel === 'amount' && (
                              <AccordionFields
                                fields={[
                                  { label: 'المحصَّل من العميل', value: money(c.amount) },
                                  { label: 'رسوم الجهة', value: money(c.fees) },
                                  { label: 'الصافي لك', value: money(netAmount(c)) },
                                  { label: 'تاريخ التوريد', value: dateLabel(c.remittedAt) },
                                  { label: 'رقم التوريد', value: c.remittanceNumber },
                                  { label: 'مرجع التوريد', value: c.remittanceRef },
                                ]}
                              />
                            )}
                            {expanded?.panel === 'status' && (
                              <div data-tatweel="1" className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-right">
                                <span className="shrink-0 font-bold text-[#526174]">
                                  {c.status === 'out_for_delivery'
                                    ? 'يتحول إلى «محصَّل» تلقائيًا عند تسجيل توصيل الطلب.'
                                    : c.status === 'held'
                                      ? `${money(netAmount(c))} لدى ${c.holder}، بانتظار التوريد.`
                                      : c.status === 'short'
                                        ? `وصل ناقصًا ${money(c.shortAmount ?? 0)}، قيد المطالبة مع ${c.holder}.`
                                        : `تم التوريد في ${dateLabel(c.remittedAt)}.`}
                                </span>
                                {c.status === 'held' && (
                                  <button type="button" onClick={() => setRemitItems([c])} className={actionBtn(true)}>
                                    تسجيل توريد هذا المبلغ
                                  </button>
                                )}
                                {c.status === 'short' && (
                                  <>
                                    <button type="button" onClick={() => setSettling({ c, arrived: true })} className={actionBtn(true)}>
                                      وصل المبلغ الناقص
                                    </button>
                                    <button type="button" onClick={() => setSettling({ c, arrived: false })} className={actionBtn(false)}>
                                      احتسابه رسومًا
                                    </button>
                                  </>
                                )}
                                {c.orderId && (
                                  <button type="button" onClick={() => navigate(`/orders/${c.orderId}`)} className={actionBtn(false)}>
                                    فتح الطلب
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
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

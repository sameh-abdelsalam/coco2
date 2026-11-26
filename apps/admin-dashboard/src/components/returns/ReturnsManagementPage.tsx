import { OrderLink } from '@/components/data-table/record-no';
import { numberMatches, urlSearch } from '@/lib/record-numbers';
import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, Eye, Pencil, Plus, Scale, Trash2, Undo2, Wallet } from 'lucide-react';
import { cn } from 'cn';
import {
  AccordionFields,
  ConfirmDialog,
  DataTableToolbar,
  FloatingActionBar,
  SelectionCheckbox,
  StatusChanger,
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
import {
  MONEY_STATUSES,
  RETURN_STATUSES,
  RETURN_TYPES,
  customerBalance,
  itemsValue,
  returnsStore,
  type MoneyStatus,
  type ReturnCase,
  type ReturnStatus,
  type ReturnType,
  CONDITION_LABELS,
  isDamaged,
} from '@/lib/returns-store';
import { formatMoney } from '@/lib/money';
import { ReturnWizardModal, type ReturnWizardRequest } from './wizard/ReturnWizardModal';
import { InspectReturnDialog, type InspectRequest } from './InspectReturnDialog';
import { CaseMoneyDialog, type CaseMoneyRequest } from './CaseMoneyDialog';
import { notify } from '@/lib/notify';
import { deleteReturnCase, setReturnStatus, settleReturnCase } from '@/lib/api/returns-api';
import { reportFailure } from '@/lib/api/records';
import { currentActor } from '@/components/common/PinGate';

const PAGE_SIZE = 10;
/** Amounts are shown without a sign; the label says who owes whom. */
const money = (n: number) => formatMoney(Math.abs(n));
const typeLabel = (t: ReturnType) => RETURN_TYPES.find((x) => x.id === t)!.label;
const statusOf = (id: ReturnStatus) => RETURN_STATUSES.find((s) => s.id === id)!;
const moneyOf = (id: MoneyStatus) => MONEY_STATUSES.find((s) => s.id === id)!;
const dateLabel = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' });

/** Who owes whom, as a short label. */
const balanceLabel = (c: ReturnCase) => {
  const b = customerBalance(c);
  return b > 0 ? `للعميل ${money(b)}` : b < 0 ? `على العميل ${money(b)}` : 'لا شيء';
};

type Panel = 'items' | 'shipping' | 'money' | 'status';

export const ReturnsManagementPage: React.FC = () => {
  const navigate = useNavigate();
  const [cases] = useCollection(returnsStore);
  const [wizard, setWizard] = useState<ReturnWizardRequest | null>(null);
  const [inspect, setInspect] = useState<InspectRequest | null>(null);
  const [moneyRequest, setMoneyRequest] = useState<CaseMoneyRequest | null>(null);
  const [waiving, setWaiving] = useState<ReturnCase | null>(null);

  // A number opened from elsewhere (?q=CU-1001) fills the search (unified numbering).
  const [searchQuery, setSearchQuery] = useState(urlSearch);
  const [typeFilter, setTypeFilter] = useState('all');
  const [moneyFilter, setMoneyFilter] = useState('all');
  const [faultFilter, setFaultFilter] = useState('all');
  const [activeTab, setActiveTab] = useState('all');
  const { open: expanded, isOpen, toggle } = useRowAccordion<Panel>();
  const [page, setPage] = useState(1);
  const [deleting, setDeleting] = useState<ReturnCase | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  const { activeCount, hasActive } = useActiveFilters([
    { key: 'tab', value: activeTab, defaultValue: 'all' },
    { key: 'type', value: typeFilter, defaultValue: 'all' },
    { key: 'money', value: moneyFilter, defaultValue: 'all' },
    { key: 'fault', value: faultFilter, defaultValue: 'all' },
    { key: 'search', value: searchQuery, defaultValue: '' },
  ]);
  const reset = () => {
    setSearchQuery('');
    setTypeFilter('all');
    setMoneyFilter('all');
    setFaultFilter('all');
    setActiveTab('all');
  };

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cases.filter((c) => {
      if (activeTab !== 'all' && c.status !== activeTab) return false;
      if (typeFilter !== 'all' && c.type !== typeFilter) return false;
      if (moneyFilter !== 'all' && c.moneyStatus !== moneyFilter) return false;
      if (faultFilter !== 'all' && c.faultBy !== faultFilter) return false;
      if (q && !numberMatches(c.number, q) && !c.orderNumber.toLowerCase().includes(q) && !c.customerName.toLowerCase().includes(q) && !c.customerPhone.includes(q)) return false;
      return true;
    });
  }, [cases, activeTab, typeFilter, moneyFilter, faultFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const selection = useRowSelection({ pageRows, availableRows: filtered, getId: (c: ReturnCase) => c.id });

  // Summary over the filtered cases
  const shippingTotal = filtered.reduce((s, c) => s + c.shippingCost, 0);
  const customerShareTotal = filtered.reduce((s, c) => s + c.customerShare, 0);
  const owedToCustomers = filtered.filter((c) => c.moneyStatus === 'refund_pending').reduce((s, c) => s + Math.max(customerBalance(c), 0), 0);
  const owedByCustomers = filtered.filter((c) => c.moneyStatus === 'collect_pending').reduce((s, c) => s + Math.max(-customerBalance(c), 0), 0);

  const csv: CsvColumn<ReturnCase>[] = [
    { header: 'رقم الحالة', value: (c) => c.number ?? '' },
    { header: 'رقم الطلب', value: (c) => c.orderNumber },
    { header: 'العميل', value: (c) => c.customerName },
    { header: 'النوع', value: (c) => typeLabel(c.type) },
    { header: 'القطع', value: (c) => c.items.map((i) => `${i.name} x${i.quantity}`).join(' | ') },
    { header: 'تكلفة الشحن', value: (c) => c.shippingCost },
    { header: 'على العميل من الشحن', value: (c) => c.customerShare },
    { header: 'مبالغ العميل', value: (c) => balanceLabel(c) },
    { header: 'حالة المبالغ', value: (c) => moneyOf(c.moneyStatus).label },
    { header: 'أين القطع', value: (c) => statusOf(c.status).label },
  ];
  const stamp = () => new Date().toISOString().slice(0, 10);
  const selectionActions: TableAction[] = [
    { id: 'export', label: 'تصدير المحدد', icon: Download, variant: 'primary', onRun: () => exportToCsv(selection.selectedRows, csv, `returns-selected-${stamp()}`) },
    { id: 'delete', label: 'حذف', icon: Trash2, variant: 'destructive', onRun: () => setConfirmBulkDelete(true) },
  ];
  const filterActions: TableAction[] = [
    { id: 'export-filtered', label: `تصدير كل النتائج (${filtered.length})`, icon: Download, onRun: () => exportToCsv(filtered, csv, `returns-filtered-${stamp()}`) },
  ];

  return (
    <div className="space-y-3 pb-4 w-full max-w-full">
      <DataTableToolbar
        search={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="ابحث برقم الطلب أو اسم العميل أو الموبايل..."
        primaryAction={{ label: 'تسجيل مرتجع', icon: Plus, onClick: () => setWizard({}) }}
      />

      <section className="motion-enter bg-white rounded-surface border border-[#C5CED9] shadow-xs p-3 sm:p-4">
        <div className="motion-stagger grid grid-cols-2 lg:grid-cols-4 gap-2">
          <Stat label="تكلفة شحن المرتجعات" value={money(shippingTotal)} />
          <Stat label="يتحملها العملاء" value={money(customerShareTotal)} sub={`ويتحمل المتجر ${money(shippingTotal - customerShareTotal)}`} />
          <Stat label="مستحق للعملاء" value={money(owedToCustomers)} tone="text-amber-600" />
          <Stat label="مستحق على العملاء" value={money(owedByCustomers)} tone="text-rose-600" />
        </div>
      </section>

      <FiltersCard
        title="فلاتر المرتجعات"
        hint="صفِّ الحالات حسب النوع والمبالغ والمسؤولية."
        hasActive={hasActive}
        onReset={reset}
        filters={[
          { id: 'type', label: 'النوع', icon: Undo2, value: typeFilter, onChange: setTypeFilter, options: [{ id: 'all', label: 'الكل' }, ...RETURN_TYPES] },
          { id: 'money', label: 'حالة المبالغ', icon: Wallet, value: moneyFilter, onChange: setMoneyFilter, options: [{ id: 'all', label: 'الكل' }, ...MONEY_STATUSES] },
          {
            id: 'fault',
            label: 'المسؤولية',
            icon: Scale,
            value: faultFilter,
            onChange: setFaultFilter,
            options: [
              { id: 'all', label: 'الكل' },
              { id: 'customer', label: 'على العميل' },
              { id: 'store', label: 'خطأ من المتجر' },
            ],
          },
        ]}
      />

      <StatusTabs
        value={activeTab}
        onChange={setActiveTab}
        tabs={[{ id: 'all', label: 'الكل', count: cases.length }, ...RETURN_STATUSES.map((s) => ({ id: s.id, label: s.label, count: cases.filter((c) => c.status === s.id).length }))]}
      />

      <div className="w-full bg-white rounded-[5px] border border-[#C5CED9] shadow-xs overflow-hidden">
        <table className="w-full text-center table-auto border-collapse">
          <thead>
            <tr className="bg-[#F1F4F7] border-b border-[#AAB6C5] text-[#17212F] text-xs font-bold">
              <th className="py-3 px-1">
                <SelectionCheckbox state={selection.headerState} onChange={selection.togglePage} label="تحديد كل الحالات في هذه الصفحة" />
              </th>
              {['رقم الطلب', 'العميل', 'النوع', 'القطع', 'الشحن', 'مبالغ العميل', 'حالة المبالغ', 'أين القطع', 'إجراءات'].map((h) => (
                <th key={h} className="py-3 px-1.5 font-bold leading-tight">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#C5CED9] text-xs">
            {pageRows.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-12 text-[#526174]">
                  لا توجد حالات مطابقة للبحث أو الفلاتر.
                </td>
              </tr>
            ) : (
              pageRows.map((c) => {
                const st = statusOf(c.status);
                const ms = moneyOf(c.moneyStatus);
                const damaged = c.items.filter((i) => isDamaged(i.condition)).reduce((s, i) => s + i.quantity, 0);
                const pieces = c.items.reduce((s, i) => s + i.quantity, 0);
                const bal = customerBalance(c);
                return (
                  <React.Fragment key={c.id}>
                    <tr aria-selected={selection.isSelected(c.id)} className={rowClass(selection.isSelected(c.id), isOpen(c.id), selectedRowClass)}>
                      <td className="py-3 px-1 align-middle">
                        <SelectionCheckbox state={selection.isSelected(c.id)} onChange={() => selection.toggle(c.id)} label={`تحديد ${c.orderNumber}`} />
                      </td>
                      <td className="py-3 px-1.5 align-middle font-bold font-mono text-[11px] text-[#17212F] whitespace-nowrap">
                        <OrderLink orderNumber={c.orderNumber} />
                        {c.number && <div className="font-normal text-[10px] text-[#68778A]">{c.number}</div>}
                      </td>
                      <td className="py-3 px-1.5 align-middle">
                        <span className="block font-bold text-[#17212F]">{c.customerName}</span>
                        <span className="block text-[10px] text-[#526174] mt-0.5">{dateLabel(c.date)}</span>
                      </td>
                      <td className="py-3 px-1.5 align-middle font-bold text-[#17212F] whitespace-nowrap">{typeLabel(c.type)}</td>
                      <td className="py-3 px-1 align-middle whitespace-nowrap">
                        <AccordionCell open={isOpen(c.id, 'items')} onClick={() => toggle(c.id, 'items')} title="عرض القطع">
                          <span className="font-bold text-[#17212F]">{pieces} قطعة</span>
                          {damaged > 0 && <span className="text-[10px] font-bold text-rose-600">({damaged} تالف)</span>}
                        </AccordionCell>
                      </td>
                      <td className="py-3 px-1 align-middle whitespace-nowrap">
                        <AccordionCell open={isOpen(c.id, 'shipping')} onClick={() => toggle(c.id, 'shipping')} title="تفاصيل تكلفة الشحن">
                          <span className="font-bold text-[#17212F]">{money(c.shippingCost)}</span>
                        </AccordionCell>
                      </td>
                      <td className={cn('py-3 px-1.5 align-middle font-bold whitespace-nowrap', bal > 0 ? 'text-amber-600' : bal < 0 ? 'text-rose-600' : 'text-[#526174]')}>
                        {balanceLabel(c)}
                      </td>
                      <td className="py-3 px-1 align-middle">
                        <AccordionCell open={isOpen(c.id, 'money')} onClick={() => toggle(c.id, 'money')} title="تسوية المبالغ مع العميل">
                          <span className={cn('font-bold leading-tight', ms.color)}>{ms.label}</span>
                        </AccordionCell>
                      </td>
                      <td className="py-3 px-1 align-middle">
                        <AccordionCell open={isOpen(c.id, 'status')} onClick={() => toggle(c.id, 'status')} title="أين القطع الآن؟">
                          <span className={cn('font-bold leading-tight', st.color)}>{st.label}</span>
                        </AccordionCell>
                      </td>
                      <td className="py-3 px-2 align-middle whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button type="button" onClick={() => setWizard({ editId: c.id })} title="تعديل" aria-label={`تعديل ${c.orderNumber}`} className="motion-micro p-1.5 rounded-icon bg-white text-[#17212F] border border-[#C5CED9] cursor-pointer">
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {c.orderId && (
                            <button type="button" onClick={() => navigate(`/orders/${c.orderId}`)} title="فتح الطلب" aria-label={`فتح الطلب ${c.orderNumber}`} className="motion-micro p-1.5 rounded-icon bg-white text-[#17212F] border border-[#C5CED9] cursor-pointer">
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button type="button" onClick={() => setDeleting(c)} title="حذف" aria-label={`حذف ${c.orderNumber}`} className="motion-micro p-1.5 rounded-icon bg-white text-rose-600 border border-rose-200 cursor-pointer">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                    {isOpen(c.id) && (
                      <tr className={DETAILS_ROW}>
                        <td colSpan={10} className="px-3 py-2.5">
                          <div className="w-0 min-w-full">
                            {expanded?.panel === 'items' && (
                              <div className="motion-enter w-full text-xs text-center">
                                <div className="grid grid-cols-[2fr_1.5fr_1fr_1fr_1fr] gap-x-4 text-[11px] text-[#526174] pb-2 mb-1 border-b border-[#00A844]/30">
                                  {['المنتج', 'المتغير', 'الكمية', 'السعر', 'الحالة'].map((h) => (
                                    <span key={h}>{h}</span>
                                  ))}
                                </div>
                                {c.items.map((i, k) => (
                                  <div key={k} className="grid grid-cols-[2fr_1.5fr_1fr_1fr_1fr] gap-x-4 items-center py-1.5 border-b border-[#00A844]/15 last:border-b-0">
                                    <span className="font-bold text-[#17212F]">{i.name}</span>
                                    <span className="text-[#526174]">{i.variant || '-'}</span>
                                    <span className="font-bold">{i.quantity}</span>
                                    <span>{money(i.unitPrice * i.quantity)}</span>
                                    <span className={cn('font-bold', isDamaged(i.condition) ? 'text-rose-600' : 'text-[#007E33]')}>{CONDITION_LABELS[i.condition]}</span>
                                  </div>
                                ))}
                                {c.reason && (
                                  <p className="mt-2 text-[#526174]">
                                    السبب: <span className="font-bold text-[#17212F]">{c.reason}</span>
                                  </p>
                                )}
                              </div>
                            )}
                            {expanded?.panel === 'shipping' && (
                              <AccordionFields
                                fields={[
                                  { label: 'تكلفة الشحن على المتجر', value: money(c.shippingCost) },
                                  { label: 'يدفعها العميل', value: money(c.customerShare) },
                                  { label: 'يتحملها المتجر', value: money(c.shippingCost - c.customerShare) },
                                  { label: 'المسؤولية', value: c.faultBy === 'store' ? 'خطأ من المتجر (مجاني للعميل)' : 'على العميل' },
                                  { label: 'رقم تتبع الرجوع', value: c.returnTracking ?? 'غير مسجل', ltr: !!c.returnTracking },
                                  { label: 'قيمة القطع', value: money(itemsValue(c.items)) },
                                ]}
                              />
                            )}
                            {expanded?.panel === 'money' && (
                              <div data-tatweel="1" className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-right">
                                <span className="shrink-0 font-bold text-[#526174]">
                                  {moneyOf(c.moneyStatus).label}
                                  {customerBalance(c) !== 0 && <> ({money(Math.abs(customerBalance(c)))})</>}
                                </span>
                                {c.moneyStatus === 'refund_pending' && (
                                  <button type="button" onClick={() => setMoneyRequest({ c, mode: 'refund' })} className="motion-micro motion-press px-3 py-1.5 rounded-control bg-[#00A844] text-white font-bold cursor-pointer">
                                    رد المبلغ للعميل
                                  </button>
                                )}
                                {c.moneyStatus === 'collect_pending' && (
                                  <>
                                    <button type="button" onClick={() => setMoneyRequest({ c, mode: 'collect' })} className="motion-micro motion-press px-3 py-1.5 rounded-control bg-[#00A844] text-white font-bold cursor-pointer">
                                      سجّل أن العميل دفع
                                    </button>
                                    <button type="button" onClick={() => {
                                        void settleReturnCase(c, 'carry_forward', undefined, currentActor()).then((error) => {
                                          if (error) return reportFailure(error);
                                          notify.info('يُضاف المبلغ على طلب العميل القادم', { description: `${money(Math.abs(customerBalance(c)))} - ${c.customerName}` });
                                        });
                                      }} className="motion-micro motion-press px-3 py-1.5 rounded-control bg-white border border-[#C5CED9] text-[#17212F] font-bold cursor-pointer">
                                      أضفه على طلبه القادم
                                    </button>
                                    <button type="button" onClick={() => setWaiving(c)} className="motion-micro motion-press px-3 py-1.5 rounded-control bg-white border border-rose-200 text-rose-600 font-bold cursor-pointer">
                                      تنازل عن المبلغ
                                    </button>
                                  </>
                                )}
                                {c.moneyStatus === 'carried_forward' && (
                                  <span className="text-[#526174]">{c.carriedToOrder ? `أُضيف على الطلب ${c.carriedToOrder}` : 'يظهر تلقائيًا عند إنشاء طلب جديد لنفس الرقم.'}</span>
                                )}
                                <span className="basis-full text-[11px] text-[#68778A]">{c.orderId ? 'يُسجَّل المبلغ في حساب الطلب أيضًا، فتبقى الأرقام واحدة في كل الصفحات.' : 'حالة قديمة غير مرتبطة بطلب.'}</span>
                              </div>
                            )}
                            {expanded?.panel === 'status' && (
                              <StatusChanger
                                inline
                                title="أين القطع الآن؟"
                                // Once the pieces arrived and were checked, they cannot go back to "with the customer".
                                options={c.received ? RETURN_STATUSES.filter((s) => s.id === 'received' || s.id === 'closed') : RETURN_STATUSES}
                                value={c.status}
                                onChange={(id) => {
                                  const to = id as ReturnStatus;
                                  if (!c.received && (to === 'received' || to === 'closed')) setInspect({ c, status: to });
                                  else {
                                    void setReturnStatus(c, to).then((error) => {
                                      if (error) return reportFailure(error);
                                      notify.success(statusOf(to).label, { description: c.orderNumber });
                                    });
                                  }
                                }}
                              />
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
        <TablePagination page={safePage} totalPages={totalPages} onPage={setPage} shown={pageRows.length} total={filtered.length} noun="حالة" />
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

      <ConfirmDialog
        open={confirmBulkDelete}
        destructive
        title={`حذف ${selection.count} حالة`}
        description={<>سيتم حذف {selection.count} حالة من السجل نهائياً. لا تتأثر التوالف المسجلة منها. لا يمكن التراجع عن هذا الإجراء.</>}
        confirmLabel={`حذف ${selection.count} حالة`}
        onConfirm={() => {
          // Each case is deleted through the API like a single delete (it only left the screen before).
          const chosen = cases.filter((c) => selection.selectedIds.has(c.id));
          void Promise.all(chosen.map((c) => deleteReturnCase(c))).then((results) => reportFailure(results.find((r) => r)));
          selection.clear();
          setConfirmBulkDelete(false);
        }}
        onCancel={() => setConfirmBulkDelete(false)}
      />
      <ConfirmDialog
        open={deleting !== null}
        destructive
        title={`حذف حالة الطلب ${deleting?.orderNumber ?? ''}`}
        description={<>سيتم حذف هذه الحالة من السجل نهائياً. لا تتأثر التوالف المسجلة منها. لا يمكن التراجع عن هذا الإجراء.</>}
        confirmLabel="حذف الحالة"
        onConfirm={() => {
          if (!deleting) return;
          void deleteReturnCase(deleting).then(reportFailure);
          if (selection.isSelected(deleting.id)) selection.toggle(deleting.id);
          setDeleting(null);
        }}
        onCancel={() => setDeleting(null)}
      />
      <ReturnWizardModal request={wizard} onClose={() => setWizard(null)} />
      <InspectReturnDialog request={inspect} onClose={() => setInspect(null)} />
      <CaseMoneyDialog request={moneyRequest} onClose={() => setMoneyRequest(null)} />
      <ConfirmDialog
        open={waiving !== null}
        destructive
        title={`التنازل عن ${money(Math.abs(waiving ? customerBalance(waiving) : 0))}`}
        description={<>المبلغ المستحق على العميل {waiving?.customerName} في الطلب {waiving?.orderNumber} يُسجَّل خسارة ولن يُطلب منه.</>}
        confirmLabel="تنازل عن المبلغ"
        doneMessage="تم التنازل عن المبلغ"
        onConfirm={() => {
          if (waiving) void settleReturnCase(waiving, 'waive', undefined, currentActor()).then(reportFailure);
          setWaiving(null);
        }}
        onCancel={() => setWaiving(null)}
      />
    </div>
  );
};

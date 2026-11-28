import { urlSearch } from '@/lib/record-numbers';
import { AttentionStrip } from '@/components/data-table/attention-strip';
import { ATTENTION_LABEL, ATTENTION_TAB, returnAttention, openedOnAttention } from '@/lib/attention';
import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, Plus, Scale, Trash2, Undo2, Wallet } from 'lucide-react';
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
import { MONEY_STATUSES, RETURN_STATUSES, RETURN_TYPES, customerBalance, returnsStore, type ReturnCase } from '@/lib/returns-store';
import { ReturnWizardModal, type ReturnWizardRequest } from './wizard/ReturnWizardModal';
import { InspectReturnDialog, type InspectRequest } from './InspectReturnDialog';
import { CaseMoneyDialog, type CaseMoneyRequest } from './CaseMoneyDialog';
import { deleteReturnCase, settleReturnCase } from '@/lib/api/returns-api';
import { reportFailure } from '@/lib/api/records';
import { currentActor } from '@/components/common/PinGate';
import { PAGE_SIZE, RETURN_CSV_COLUMNS, matchesReturn, money, type ReturnPanel } from './returns-list-config';
import { ReturnRow } from './ReturnRow';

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
  // The sidebar counter opens the attention tab (?tab=attention).
  const [activeTab, setActiveTab] = useState(() => (openedOnAttention() ? ATTENTION_TAB : 'all'));
  const { open: expanded, isOpen, toggle } = useRowAccordion<ReturnPanel>();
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

  const filtered = useMemo(
    () => cases.filter((c) => (activeTab === ATTENTION_TAB ? !!returnAttention(c) : true) && matchesReturn(c, { tab: activeTab === ATTENTION_TAB ? 'all' : activeTab, type: typeFilter, money: moneyFilter, fault: faultFilter, search: searchQuery })),
    [cases, activeTab, typeFilter, moneyFilter, faultFilter, searchQuery],
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const selection = useRowSelection({ pageRows, availableRows: filtered, getId: (c: ReturnCase) => c.id });

  // Summary over the filtered cases
  const shippingTotal = filtered.reduce((s, c) => s + c.shippingCost, 0);
  const customerShareTotal = filtered.reduce((s, c) => s + c.customerShare, 0);
  const owedToCustomers = filtered.filter((c) => c.moneyStatus === 'refund_pending').reduce((s, c) => s + Math.max(customerBalance(c), 0), 0);
  const owedByCustomers = filtered.filter((c) => c.moneyStatus === 'collect_pending').reduce((s, c) => s + Math.max(-customerBalance(c), 0), 0);

  const stamp = () => new Date().toISOString().slice(0, 10);
  const selectionActions: TableAction[] = [
    { id: 'export', label: 'تصدير المحدد', icon: Download, variant: 'primary', onRun: () => exportToCsv(selection.selectedRows, RETURN_CSV_COLUMNS, `returns-selected-${stamp()}`) },
    { id: 'delete', label: 'حذف', icon: Trash2, variant: 'destructive', onRun: () => setConfirmBulkDelete(true) },
  ];
  const filterActions: TableAction[] = [
    { id: 'export-filtered', label: `تصدير كل النتائج (${filtered.length})`, icon: Download, onRun: () => exportToCsv(filtered, RETURN_CSV_COLUMNS, `returns-filtered-${stamp()}`) },
  ];

  return (
    <div className="space-y-3 pb-4 w-full max-w-full">
      <DataTableToolbar
        search={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="ابحث برقم الطلب أو اسم العميل أو الموبايل..."
        primaryAction={{ label: 'تسجيل مرتجع', icon: Plus, onClick: () => setWizard({}) }}
      />

      <section className="motion-enter bg-white rounded-surface border border-[#C8C8C8] shadow-xs p-3 sm:p-4">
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
        tabs={[{ id: 'all', label: 'الكل', count: cases.length }, { id: ATTENTION_TAB, label: ATTENTION_LABEL, count: cases.filter((c) => !!returnAttention(c)).length, attention: true }, ...RETURN_STATUSES.map((s) => ({ id: s.id, label: s.label, count: cases.filter((c) => c.status === s.id).length }))]}
      />

      <div className="w-full bg-white rounded-icon border-y border-[#C8C8C8] shadow-xs overflow-hidden">
        <table className="even-cols w-full text-center table-auto border-collapse">
          <thead>
            <tr className="bg-[#EAF7F0] border-b border-[#A8A8A8] text-[#333333] text-xs font-bold">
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
          <tbody className="divide-y divide-[#C8C8C8] text-xs">
            {pageRows.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-12 text-[#555555]">
                  لا توجد حالات مطابقة للبحث أو الفلاتر.
                </td>
              </tr>
            ) : (
              pageRows.map((c) => (
                <React.Fragment key={c.id}>
                <ReturnRow
                  c={c}
                  selected={selection.isSelected(c.id)}
                  onSelect={() => selection.toggle(c.id)}
                  isOpen={(panel) => isOpen(c.id, panel)}
                  openPanel={expanded?.panel}
                  onToggle={(panel) => toggle(c.id, panel)}
                  onEdit={() => setWizard({ editId: c.id })}
                  onOpenOrder={() => navigate(`/orders/${c.orderId}`)}
                  onDelete={() => setDeleting(c)}
                  onMoney={(mode) => setMoneyRequest({ c, mode })}
                  onWaive={() => setWaiving(c)}
                  onInspect={(status) => setInspect({ c, status })}
                />
                {activeTab === ATTENTION_TAB && <AttentionStrip reason={returnAttention(c)} colSpan={10} />}
                </React.Fragment>
              ))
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

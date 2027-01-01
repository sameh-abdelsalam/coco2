import { canEdit } from '@/lib/permissions';
import { countWords } from '@/lib/count-words';
import { todayISO } from '@/lib/order-dates';
import { Card } from '@/components/ui/card';
import { urlSearch } from '@/lib/record-numbers';
import { DataTable, EmptyTableRow } from '@/components/data-table';
import { AttentionStrip } from '@/components/data-table/attention-strip';
import { ATTENTION_LABEL, ATTENTION_TAB, openedOnAttention } from '@/lib/attention';
import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Download, Plus, Scale, Settings2, Trash2, Undo2, Wallet } from 'lucide-react';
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
  MONEY_STATUSES,
  RETURN_STATUSES,
  RETURN_TYPES,
  cachedReturnsPage,
  customerBalance,
  fetchReturnsPage,
  returnsChanged,
  returnsStore,
  type ReturnCase,
  type ReturnsPage,
} from '@/lib/returns-store';
import { useServerPage, type ServerList } from '@/hooks/use-server-page';
import { ReturnWizardModal, type ReturnWizardRequest } from './wizard/ReturnWizardModal';
import { InspectReturnDialog, type InspectRequest } from './InspectReturnDialog';
import { CaseMoneyDialog, type CaseMoneyRequest } from './CaseMoneyDialog';
import { deleteReturnCase, settleReturnCase } from '@/lib/api/returns-api';
import { reportFailure } from '@/lib/api/records';
import { errorMessage } from '@/lib/api/client';
import { notify } from '@/lib/notify';
import { PAGE_SIZE, RETURN_CSV_COLUMNS, money, returnsListQuery, type ReturnPanel } from './returns-list-config';
import { ReturnRow } from './ReturnRow';
import { ReturnWindowCard } from './ReturnWindowCard';
import { PageTabs } from '@/components/common/PageTabs';
import { currentUser } from '@/lib/api/session';

const RETURNS_LIST: ServerList<ReturnCase, ReturnsPage> = {
  store: returnsStore,
  fetchPage: fetchReturnsPage,
  cached: cachedReturnsPage,
  changed: returnsChanged,
  areas: ['returns'],
  errorTitle: 'تعذّر تحميل المرتجعات',
};

const ReturnsList: React.FC = () => {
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

  // The server filters, counts, sums and pages the cases (plan PLAN_server_calculations, phase 4);
  // the page number belongs to one set of filters, so changing a filter goes back to page 1.
  const filters = { tab: activeTab, type: typeFilter, money: moneyFilter, fault: faultFilter, search: searchQuery };
  const filterKey = returnsListQuery(filters, 1);
  const [pageState, setPageState] = useState({ key: filterKey, page: 1 });
  const currentPage = pageState.key === filterKey ? pageState.page : 1;
  const setPage = (page: number) => setPageState({ key: filterKey, page });
  const list = useServerPage(RETURNS_LIST, returnsListQuery(filters, currentPage), searchQuery);
  const pageRows = list.rows;
  const totalPages = Math.max(1, Math.ceil(list.total / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  // Deletes can leave the page past the end: the server answers that page empty, so go back to the
  // last page that has rows instead of showing an empty table under "page N of N-1".
  useEffect(() => {
    if (list.page && currentPage > totalPages) setPageState({ key: filterKey, page: totalPages });
  }, [list.page, currentPage, totalPages, filterKey]);
  // A selection may span pages (the rows stay in the cache) and is cleared when the filters change.
  const selection = useRowSelection({ pageRows, availableRows: cases, getId: (c: ReturnCase) => c.id });
  const clearSelection = selection.clear;
  useEffect(() => clearSelection(), [filterKey, clearSelection]);

  // Sums over the filtered cases, from the server.
  const sums = list.page?.summary;
  const shippingTotal = sums?.shipping ?? 0;
  const customerShareTotal = sums?.customerShare ?? 0;
  const owedToCustomers = sums?.owedToCustomers ?? 0;
  const owedByCustomers = sums?.owedByCustomers ?? 0;

  const stamp = () => todayISO();
  const selectionActions: TableAction[] = [
    {
      id: 'export',
      label: 'تصدير المحدد',
      icon: Download,
      variant: 'primary',
      onRun: () => exportToCsv(selection.selectedRows, RETURN_CSV_COLUMNS, `returns-selected-${stamp()}`),
    },
    { id: 'delete', hidden: !canEdit('returns'), label: 'حذف', icon: Trash2, variant: 'destructive', onRun: () => setConfirmBulkDelete(true) },
  ];
  const filterActions: TableAction[] = [
    {
      id: 'export-filtered',
      label: `تصدير كل النتائج (${list.total})`,
      icon: Download,
      onRun: async () => {
        const all: ReturnCase[] = [];
        try {
          for (let page = 1; ; page++) {
            const res = await fetchReturnsPage(returnsListQuery(filters, page, 200));
            all.push(...res.data);
            if (all.length >= res.total || res.data.length === 0) break;
          }
        } catch (e) {
          // A failed page never exports a partial file as if it were all the results.
          notify.error('تعذّر تصدير المرتجعات', { description: errorMessage(e) });
          return;
        }
        exportToCsv(all, RETURN_CSV_COLUMNS, `returns-filtered-${stamp()}`);
      },
    },
  ];

  return (
    <div className="space-y-3 pb-4 w-full max-w-full">
      <DataTableToolbar
        search={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="ابحث برقم الطلب أو اسم العميل أو الموبايل..."
        primaryAction={canEdit('returns') ? { label: 'تسجيل مرتجع', icon: Plus, onClick: () => setWizard({}) } : undefined}
      />

      <Card icon={Undo2} title="ملخص المرتجعات" description="تكلفة شحن المرتجعات في الفترة، ومن يتحملها، والمبالغ المستحقة لك وعليك." bodyClassName="p-3 sm:p-4">
        <div className="motion-stagger grid grid-cols-2 lg:grid-cols-4 gap-2">
          <Stat label="تكلفة شحن المرتجعات" value={sums ? money(shippingTotal) : '-'} />
          <Stat label="يتحملها العملاء" value={sums ? money(customerShareTotal) : '-'} sub={sums ? `ويتحمل المتجر ${money(shippingTotal - customerShareTotal)}` : undefined} />
          <Stat label="مستحق للعملاء" value={sums ? money(owedToCustomers) : '-'} tone="text-amber-600" />
          <Stat label="مستحق على العملاء" value={sums ? money(owedByCustomers) : '-'} tone="text-rose-600" />
        </div>
      </Card>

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
        tabs={[
          { id: 'all', label: 'الكل', count: list.tabCounts.all ?? 0 },
          { id: ATTENTION_TAB, label: ATTENTION_LABEL, count: list.tabCounts[ATTENTION_TAB] ?? 0, attention: true },
          ...RETURN_STATUSES.map((s) => ({ id: s.id, label: s.label, count: list.tabCounts[s.id] ?? 0 })),
        ]}
      />

      <div className={TABLE_CARD}>
        <DataTable chosen={selection.count} className="even-cols w-full text-center table-auto border-collapse">
          <thead>
            <tr className="bg-[var(--c-brand-soft)] border-b border-[var(--c-line-strong)] text-[var(--c-text)] text-xs font-bold">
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
          <tbody className="divide-y divide-[var(--c-line)] text-xs">
            {list.loading || pageRows.length === 0 ? (
              <EmptyTableRow
                colSpan={10}
                loading={list.loading}
                failed={list.failed}
                filtered={hasActive}
                empty="لا توجد حالات مسجلة بعد."
                noMatch="لا توجد حالات مطابقة للبحث أو الفلاتر."
              />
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
                  {activeTab === ATTENTION_TAB && <AttentionStrip reason={c.attentionReason} colSpan={10} />}
                </React.Fragment>
              ))
            )}
          </tbody>
        </DataTable>
        <TablePagination page={safePage} totalPages={totalPages} onPage={setPage} shown={pageRows.length} total={list.total} noun="حالة" />
      </div>

      <FloatingActionBar
        selectedCount={selection.count}
        onClearSelection={selection.clear}
        onSelectPage={selection.selectPage}
        selectionActions={selectionActions}
        activeFilterCount={activeCount}
        onClearFilters={reset}
        filterActions={filterActions}
        filteredCount={list.total}
      />

      <ConfirmDialog
        open={confirmBulkDelete}
        destructive
        title={`حذف ${countWords(selection.count, 'case', true)}`}
        description={<>سيتم حذف {countWords(selection.count, 'case', true)} من السجل نهائيًا، ويعود كل طلب إلى ما كان عليه قبل تسجيلها. لا يمكن التراجع عن هذا الإجراء.</>}
        confirmLabel={`حذف ${countWords(selection.count, 'case', true)}`}
        doneMessage={false}
        onConfirm={() => {
          // Each case is deleted through the API like a single delete (it only left the screen before);
          // done is said only after the server deleted them all.
          const chosen = cases.filter((c) => selection.selectedIds.has(c.id));
          void Promise.all(chosen.map((c) => deleteReturnCase(c))).then((results) => {
            const failed = results.filter((r) => r);
            if (failed.length === chosen.length) return reportFailure(failed[0]!);
            if (failed.length)
              return void notify.warning(`تم حذف ${countWords(chosen.length - failed.length, 'case', true)}، ولم تُحذف ${failed.length}`, { description: failed[0] });
            notify.success(`تم حذف ${countWords(chosen.length, 'case', true)}`);
          });
          selection.clear();
          setConfirmBulkDelete(false);
        }}
        onCancel={() => setConfirmBulkDelete(false)}
      />
      <ConfirmDialog
        open={deleting !== null}
        destructive
        title={`حذف حالة الطلب ${deleting?.orderNumber ?? ''}`}
        description={<>سيتم حذف هذه الحالة من السجل نهائيًا، ويعود الطلب إلى ما كان عليه قبل تسجيلها. لا يمكن التراجع عن هذا الإجراء.</>}
        confirmLabel="حذف الحالة"
        doneMessage={false}
        onConfirm={() => {
          if (!deleting) return;
          void deleteReturnCase(deleting).then((error) => {
            if (error) return reportFailure(error);
            notify.success('تم حذف الحالة');
          });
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
        description={
          <>
            المبلغ المستحق على العميل {waiving?.customerName} في الطلب {waiving?.orderNumber} يُسجَّل خسارة ولن يُطلب منه.
          </>
        }
        confirmLabel="تنازل عن المبلغ"
        doneMessage={false}
        onConfirm={() => {
          if (waiving)
            void settleReturnCase(waiving, 'waive', undefined).then((error) => {
              if (error) return reportFailure(error);
              notify.success('تم التنازل عن المبلغ');
            });
          setWaiving(null);
        }}
        onCancel={() => setWaiving(null)}
      />
    </div>
  );
};

const RETURNS_TABS = [
  { id: 'list', to: '/returns', label: 'المرتجعات', icon: Undo2 },
  { id: 'settings', to: '/returns?view=settings', label: 'الإعدادات', icon: Settings2, about: 'المدة المسموح فيها بالمرتجع والاستبدال.' },
] as const;

/** Returns, with the return window as a settings tab (owner, 2026-12-17; the owner only saves settings). */
export const ReturnsManagementPage: React.FC = () => {
  const [params] = useSearchParams();
  if (currentUser()?.role !== 'owner') return <ReturnsList />;
  const tab = params.get('view') === 'settings' ? 'settings' : 'list';
  return (
    <div className="space-y-3">
      <PageTabs tabs={RETURNS_TABS} active={tab} label="أقسام المرتجعات" />
      <div key={tab}>{tab === 'settings' ? <ReturnWindowCard /> : <ReturnsList />}</div>
    </div>
  );
};

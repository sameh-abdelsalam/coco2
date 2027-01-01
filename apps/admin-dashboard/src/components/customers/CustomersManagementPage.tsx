import { canEdit } from '@/lib/permissions';
import { countWords } from '@/lib/count-words';
import { todayISO } from '@/lib/order-dates';
import { urlSearch } from '@/lib/record-numbers';
import { DataTable, EmptyTableRow } from '@/components/data-table';
import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Download, Mail, MapPin, Plus, Settings2, Trash2, UsersRound } from 'lucide-react';
import { PageTabs } from '@/components/common/PageTabs';
import { CustomerSettings } from './CustomerSettings';
import { NewsletterList } from './NewsletterList';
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
import { FiltersCard, StatusTabs, TablePagination } from '@/components/common/ModulePage';
import { useCollection } from '@/lib/collection';
import { customersChanged, customersStore, deleteCustomers, fetchCustomersPage, cachedCustomersPage, type Customer, type CustomersPage } from '@/lib/customers-store';
import { useServerPage, type ServerList } from '@/hooks/use-server-page';
import { reportFailure } from '@/lib/api/records';
import { errorMessage } from '@/lib/api/client';
import { notify } from '@/lib/notify';
import { BLOCKED_TAB, PAGE_SIZE, TIERS, CUSTOMER_CSV_COLUMNS, getCustomerId, customerListQuery, type CustomerPanel, type CustomerTab } from './customers-list-config';
import { CustomerRow } from './CustomerRow';

const CUSTOMERS_LIST: ServerList<Customer, CustomersPage> = {
  store: customersStore,
  fetchPage: fetchCustomersPage,
  cached: cachedCustomersPage,
  changed: customersChanged,
  areas: ['customers'],
  errorTitle: 'تعذّر تحميل العملاء',
};

const CustomersList: React.FC = () => {
  const navigate = useNavigate();
  const [customers] = useCollection(customersStore);

  // A number opened from elsewhere (?q=CU-1001) fills the search (unified numbering).
  const [searchQuery, setSearchQuery] = useState(urlSearch);
  const [governorateFilter, setGovernorateFilter] = useState('all');
  const [activeTab, setActiveTab] = useState<CustomerTab>('all');
  const { open: expanded, isOpen, toggle } = useRowAccordion<CustomerPanel>();

  const [deleting, setDeleting] = useState<Customer | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  const { activeCount: activeFilterCount, hasActive: hasActiveFilters } = useActiveFilters([
    { key: 'tab', value: activeTab, defaultValue: 'all' },
    { key: 'governorate', value: governorateFilter, defaultValue: 'all' },
    { key: 'search', value: searchQuery, defaultValue: '' },
  ]);

  const handleResetFilters = () => {
    setSearchQuery('');
    setGovernorateFilter('all');
    setActiveTab('all');
  };

  // The page number belongs to one set of filters: changing a filter goes back to page 1.
  const filters = { tab: activeTab, governorate: governorateFilter, search: searchQuery };
  const filterKey = customerListQuery(filters, 1);
  const [pageState, setPageState] = useState({ key: filterKey, page: 1 });
  const currentPage = pageState.key === filterKey ? pageState.page : 1;
  const setCurrentPage = (page: number) => setPageState({ key: filterKey, page });
  const list = useServerPage(CUSTOMERS_LIST, customerListQuery(filters, currentPage), searchQuery);
  const pageRows = list.rows;
  const governorates = list.page?.governorates ?? [];
  const totalPages = Math.max(1, Math.ceil(list.total / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  // Deletes can leave the page past the end: the server answers that page empty, so go back to the
  // last page that has rows instead of showing an empty table under "page N of N-1".
  useEffect(() => {
    if (list.page && currentPage > totalPages) setPageState({ key: filterKey, page: totalPages });
  }, [list.page, currentPage, totalPages, filterKey]);

  // A selection may span pages (the rows stay in the cache) and is cleared when the filters change.
  const selection = useRowSelection({ pageRows, availableRows: customers, getId: getCustomerId });
  const clearSelection = selection.clear;
  useEffect(() => clearSelection(), [filterKey, clearSelection]);

  const stamp = () => todayISO();

  const selectionActions: TableAction[] = [
    {
      id: 'export-selected',
      label: 'تصدير المحدد',
      icon: Download,
      variant: 'primary',
      onRun: () => exportToCsv(selection.selectedRows, CUSTOMER_CSV_COLUMNS, `customers-selected-${stamp()}`),
    },
    { id: 'delete', hidden: !canEdit('customers'), label: 'حذف', icon: Trash2, variant: 'destructive', onRun: () => setConfirmBulkDelete(true) },
  ];
  const filterActions: TableAction[] = [
    {
      id: 'export-filtered',
      label: `تصدير كل النتائج (${list.total})`,
      icon: Download,
      onRun: async () => {
        try {
          const all: Customer[] = [];
          for (let page = 1; ; page++) {
            const res = await fetchCustomersPage(customerListQuery(filters, page, 200));
            all.push(...res.data);
            if (all.length >= res.total || res.data.length === 0) break;
          }
          exportToCsv(all, CUSTOMER_CSV_COLUMNS, `customers-filtered-${stamp()}`);
        } catch (e) {
          notify.error('تعذّر تصدير العملاء', { description: errorMessage(e) });
        }
      },
    },
  ];

  const tabCount = (id: CustomerTab) => list.tabCounts[id] ?? 0;

  return (
    <div className="space-y-3 pb-4 w-full max-w-full">
      <DataTableToolbar
        search={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="ابحث باسم العميل أو رقم الموبايل أو المحافظة..."
        primaryAction={canEdit('customers') ? { label: 'إضافة عميل', icon: Plus, onClick: () => navigate('/customers/new') } : undefined}
      />

      {/* Filters card */}
      <FiltersCard
        title="فلاتر العملاء"
        hint="صفِّ العملاء حسب المحافظة ونسبة الاستلام."
        filters={[
          {
            id: 'governorate',
            label: 'المحافظة',
            panelLabel: 'تحديد المحافظة',
            icon: MapPin,
            value: governorateFilter,
            options: [{ id: 'all', label: 'الكل' }, ...governorates.map((g) => ({ id: g, label: g }))],
            onChange: setGovernorateFilter,
          },
        ]}
        hasActive={hasActiveFilters}
        onReset={handleResetFilters}
      />

      {/* Delivery-rate tabs */}
      <StatusTabs
        tabs={[{ id: 'all' as const, label: 'الكل' }, ...TIERS, BLOCKED_TAB].map((t) => ({ id: t.id, label: t.label, count: tabCount(t.id) }))}
        value={activeTab}
        onChange={setActiveTab}
      />

      {/* Customers table */}
      <div className={TABLE_CARD}>
        <DataTable chosen={selection.count} className="even-cols w-full text-center table-auto border-collapse">
          <thead>
            <tr className="bg-[var(--c-brand-soft)] border-b border-[var(--c-line-strong)] text-[var(--c-text)] text-xs font-bold">
              <th className="py-3 px-1 text-center">
                <SelectionCheckbox state={selection.headerState} onChange={selection.togglePage} label="تحديد كل عملاء هذه الصفحة" />
              </th>
              {['العميل', 'التواصل', 'العنوان', 'التقييم', 'الطلبات', 'إجمالي المشتريات', 'آخر طلب', 'إجراءات'].map((h) => (
                <th key={h} className="py-3 px-1.5 text-center font-bold leading-tight">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--c-line)] text-xs">
            {list.loading || pageRows.length === 0 ? (
              <EmptyTableRow
                colSpan={9}
                loading={list.loading}
                failed={list.failed}
                filtered={hasActiveFilters}
                empty="لا يوجد عملاء مضافون بعد."
                noMatch="لا يوجد عملاء مطابقون للبحث أو الفلاتر."
              />
            ) : (
              pageRows.map((c) => (
                <CustomerRow
                  key={c.id}
                  c={c}
                  selected={selection.isSelected(c.id)}
                  onSelect={() => selection.toggle(c.id)}
                  isOpen={(panel) => isOpen(c.id, panel)}
                  openPanel={expanded?.panel}
                  onToggle={(panel) => toggle(c.id, panel)}
                  onEdit={() => navigate(`/customers/${c.id}/edit`)}
                  onView={() => navigate(`/customers/${c.id}`)}
                  onDelete={() => setDeleting(c)}
                />
              ))
            )}
          </tbody>
        </DataTable>

        <TablePagination
          page={safePage}
          totalPages={totalPages}
          onPage={setCurrentPage}
          shown={pageRows.length}
          total={list.total}
          noun="عميل"
          suffix={hasActiveFilters && <> (الإجمالي {list.tabCounts.all ?? 0})</>}
          summaryClassName="text-center sm:text-right"
        />
      </div>

      <FloatingActionBar
        selectedCount={selection.count}
        onClearSelection={selection.clear}
        onSelectPage={selection.selectPage}
        selectionActions={selectionActions}
        activeFilterCount={activeFilterCount}
        onClearFilters={handleResetFilters}
        filterActions={filterActions}
        filteredCount={list.total}
      />

      <ConfirmDialog
        open={confirmBulkDelete}
        destructive
        title={`حذف ${countWords(selection.count, 'customer', true)}`}
        description={<>سيتم حذف {countWords(selection.count, 'customer', true)} نهائياً، وتبقى طلباتهم كما هي. لا يمكن التراجع عن هذا الإجراء.</>}
        confirmLabel={`حذف ${countWords(selection.count, 'customer', true)}`}
        doneMessage={false}
        onConfirm={() => {
          const ids = selection.selectedIds;
          void deleteCustomers([...ids]).then((e) => {
            if (e) reportFailure(e);
            else notify.success(`تم حذف ${countWords(ids.size, 'customer', true)}`);
          });
          selection.clear();
          setConfirmBulkDelete(false);
        }}
        onCancel={() => setConfirmBulkDelete(false)}
      />

      <ConfirmDialog
        open={deleting !== null}
        destructive
        title={`حذف ${deleting?.name ?? ''}`}
        description={<>سيتم حذف العميل {deleting?.name} نهائياً، وتبقى طلباته كما هي. لا يمكن التراجع عن هذا الإجراء.</>}
        confirmLabel="حذف العميل"
        doneMessage={false}
        onConfirm={() => {
          if (!deleting) return;
          const id = deleting.id;
          void deleteCustomers([id]).then((e) => {
            if (e) reportFailure(e);
            else notify.success('تم حذف العميل');
          });
          if (selection.isSelected(id)) selection.toggle(id);
          setDeleting(null);
        }}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
};

const TABS = [
  { id: 'list', to: '/customers', label: 'العملاء', icon: UsersRound },
  { id: 'newsletter', to: '/customers?view=newsletter', label: 'النشرة البريدية', icon: Mail, about: 'من اشتركوا ببريدهم من المتجر.' },
  { id: 'settings', to: '/customers?view=settings', label: 'الإعدادات', icon: Settings2, about: 'متى يُعد العميل جيدًا أو موثوقًا أو كثير الرفض.' },
] as const;

/** Customers as tabs (owner, 2026-12-09): the list, and every customer rule of the store. */
export const CustomersManagementPage: React.FC = () => {
  const [params] = useSearchParams();
  const view = params.get('view');
  const tab = view === 'settings' || view === 'newsletter' ? view : 'list'; // 'tab' is the list's own status filter;
  return (
    <div className="space-y-3">
      <PageTabs tabs={TABS} active={tab} label="أقسام العملاء" />
      <div key={tab}>{tab === 'settings' ? <CustomerSettings /> : tab === 'newsletter' ? <NewsletterList /> : <CustomersList />}</div>
    </div>
  );
};

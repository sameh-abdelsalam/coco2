import { urlSearch } from '@/lib/record-numbers';
import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, MapPin, Plus, Trash2 } from 'lucide-react';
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
import { FiltersCard, StatusTabs, TablePagination } from '@/components/common/ModulePage';
import { useCollection } from '@/lib/collection';
import { customersStore, deleteCustomers, type Customer } from '@/lib/customers-store';
import { reportFailure } from '@/lib/api/records';
import { ordersStore } from '@/lib/orders-store';
import { normalizePhone } from '@/lib/order-catalog';
import type { FullOrder } from '@/types';
import { BLOCKED_TAB, PAGE_SIZE, TIERS, customerCsvColumns, getCustomerId, matchesCustomer, type CustomerPanel, type CustomerTab } from './customers-list-config';
import { settingsStore } from '@/lib/settings-store';
import { CustomerRow } from './CustomerRow';
import { CustomerPreviewDialog } from './CustomerPreviewDialog';

export const CustomersManagementPage: React.FC = () => {
  const navigate = useNavigate();
  const [customers] = useCollection(customersStore);
  const [orders] = useCollection(ordersStore);

  // A number opened from elsewhere (?q=CU-1001) fills the search (unified numbering).
  const [searchQuery, setSearchQuery] = useState(urlSearch);
  const [governorateFilter, setGovernorateFilter] = useState('all');
  const [activeTab, setActiveTab] = useState<CustomerTab>('all');
  const [settings] = useCollection(settingsStore);
  const autoBlockRefusals = settings[0]?.orderFlow.autoBlockRefusals ?? 0;
  const { open: expanded, isOpen, toggle } = useRowAccordion<CustomerPanel>();
  const [currentPage, setCurrentPage] = useState(1);

  const [viewing, setViewing] = useState<Customer | null>(null);
  const [deleting, setDeleting] = useState<Customer | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  // Orders per customer, computed once per render of the orders list.
  const ordersByPhone = useMemo(() => {
    const map = new Map<string, FullOrder[]>();
    orders.forEach((o) => {
      const k = normalizePhone(o.customerPhone);
      map.set(k, [...(map.get(k) ?? []), o]);
    });
    return map;
  }, [orders]);
  const ordersOf = (c: Customer) => ordersByPhone.get(normalizePhone(c.phone)) ?? [];
  const totalSpent = (c: Customer) => ordersOf(c).reduce((s, o) => s + o.total, 0);

  const governorates = useMemo(() => [...new Set(customers.map((c) => c.governorate).filter(Boolean))], [customers]);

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

  const filtered = useMemo(
    () => customers.filter((c) => matchesCustomer(c, { tab: activeTab, governorate: governorateFilter, search: searchQuery, autoBlockRefusals })),
    [customers, activeTab, governorateFilter, searchQuery, autoBlockRefusals],
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pageRows = useMemo(() => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE), [filtered, safePage]);

  const selection = useRowSelection({ pageRows, availableRows: filtered, getId: getCustomerId });

  const csvColumns = customerCsvColumns((c) => ordersOf(c).length, totalSpent);
  const stamp = () => new Date().toISOString().slice(0, 10);

  const selectionActions: TableAction[] = [
    {
      id: 'export-selected',
      label: 'تصدير المحدد',
      icon: Download,
      variant: 'primary',
      onRun: () => exportToCsv(selection.selectedRows, csvColumns, `customers-selected-${stamp()}`),
    },
    { id: 'delete', label: 'حذف', icon: Trash2, variant: 'destructive', onRun: () => setConfirmBulkDelete(true) },
  ];
  const filterActions: TableAction[] = [
    {
      id: 'export-filtered',
      label: `تصدير كل النتائج (${filtered.length})`,
      icon: Download,
      onRun: () => exportToCsv(filtered, csvColumns, `customers-filtered-${stamp()}`),
    },
  ];

  const tabCount = (id: CustomerTab) => customers.filter((c) => matchesCustomer(c, { tab: id, governorate: 'all', search: '', autoBlockRefusals })).length;

  return (
    <div className="space-y-3 pb-4 w-full max-w-full">
      <DataTableToolbar
        search={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="ابحث باسم العميل أو رقم الموبايل أو المحافظة..."
        primaryAction={{ label: 'إضافة عميل', icon: Plus, onClick: () => navigate('/customers/new') }}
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
      <div className="w-full bg-white rounded-icon border-y border-[#C8C8C8] shadow-xs overflow-hidden">
        <table className="even-cols w-full text-center table-auto border-collapse">
          <thead>
            <tr className="bg-[#EAF7F0] border-b border-[#A8A8A8] text-[#333333] text-xs font-bold">
              <th className="py-3 px-1 text-center">
                <SelectionCheckbox state={selection.headerState} onChange={selection.togglePage} label="تحديد كل عملاء هذه الصفحة" />
              </th>
              {['العميل', 'التواصل', 'العنوان', 'نسبة الاستلام', 'الطلبات', 'إجمالي المشتريات', 'آخر طلب', 'إجراءات'].map((h) => (
                <th key={h} className="py-3 px-1.5 text-center font-bold leading-tight">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#C8C8C8] text-xs">
            {pageRows.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-12 text-center text-[#555555]">
                  لا يوجد عملاء مطابقون للبحث أو الفلاتر.
                </td>
              </tr>
            ) : (
              pageRows.map((c) => (
                <CustomerRow
                  key={c.id}
                  c={c}
                  orders={ordersOf(c)}
                  totalSpent={totalSpent(c)}
                  selected={selection.isSelected(c.id)}
                  onSelect={() => selection.toggle(c.id)}
                  isOpen={(panel) => isOpen(c.id, panel)}
                  openPanel={expanded?.panel}
                  onToggle={(panel) => toggle(c.id, panel)}
                  onEdit={() => navigate(`/customers/${c.id}/edit`)}
                  onView={() => setViewing(c)}
                  onDelete={() => setDeleting(c)}
                />
              ))
            )}
          </tbody>
        </table>

        <TablePagination
          page={safePage}
          totalPages={totalPages}
          onPage={setCurrentPage}
          shown={pageRows.length}
          total={filtered.length}
          noun="عميل"
          suffix={hasActiveFilters && <> (الإجمالي {customers.length})</>}
          summaryClassName="text-center sm:text-right"
        />
      </div>

      <FloatingActionBar
        selectedCount={selection.count}
        onClearSelection={selection.clear}
        selectionActions={selectionActions}
        activeFilterCount={activeFilterCount}
        onClearFilters={handleResetFilters}
        filterActions={filterActions}
        filteredCount={filtered.length}
      />

      <ConfirmDialog
        open={confirmBulkDelete}
        destructive
        title={`حذف ${selection.count} عميل`}
        description={<>سيتم حذف {selection.count} عميل محدد نهائياً، وتبقى طلباتهم كما هي. لا يمكن التراجع عن هذا الإجراء.</>}
        confirmLabel={`حذف ${selection.count} عميل`}
        onConfirm={() => {
          const ids = selection.selectedIds;
          void deleteCustomers([...ids]).then(reportFailure);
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
        onConfirm={() => {
          if (!deleting) return;
          const id = deleting.id;
          void deleteCustomers([id]).then(reportFailure);
          if (selection.isSelected(id)) selection.toggle(id);
          setDeleting(null);
        }}
        onCancel={() => setDeleting(null)}
      />

      <CustomerPreviewDialog customer={viewing} orders={orders} totalSpent={totalSpent} onClose={() => setViewing(null)} />
    </div>
  );
};

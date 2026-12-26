import { countWords } from '@/lib/count-words';
import { todayISO } from '@/lib/order-dates';
import { urlSearch } from '@/lib/record-numbers';
import { DataTable, EmptyTableRow } from '@/components/data-table';
import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Download, Percent, Plus, RotateCcw, Trash2 } from 'lucide-react';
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
} from '@/components/data-table';
import { FiltersCard, StatusTabs, TablePagination } from '@/components/common/ModulePage';
import { useCollection } from '@/lib/collection';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { reportFailure } from '@/lib/api/records';
import { notify } from '@/lib/notify';
import { DISCOUNT_STATES, discountStateOf, deleteDiscounts, discountsStore, setDiscountsActive, type Discount, type DiscountState, type DiscountType } from '@/lib/discounts-store';
import { DISCOUNT_CSV_COLUMNS, PAGE_SIZE, getDiscountId, matchesDiscount, typeLabel } from './discounts-list-config';
import { DiscountRow } from './DiscountRow';

export const DiscountsManagementPage: React.FC = () => {
  const navigate = useNavigate();
  const [discounts] = useCollection(discountsStore);

  // A number opened from elsewhere (?q=CU-1001) fills the search (unified numbering).
  const [searchQuery, setSearchQuery] = useState(urlSearch);
  const [typeFilter, setTypeFilter] = useState<'all' | DiscountType>('all');
  const [activeTab, setActiveTab] = useState<'all' | DiscountState>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  // The page number belongs to one set of filters: changing a filter goes back to page 1.
  const filterKey = `${activeTab}|${typeFilter}|${searchQuery}`;
  const [pageState, setPageState] = useState({ key: filterKey, page: 1 });
  const currentPage = pageState.key === filterKey ? pageState.page : 1;
  const setCurrentPage = (page: number) => setPageState({ key: filterKey, page });
  const { copy: copyToClipboard, isCopied } = useCopyToClipboard();

  const [deleting, setDeleting] = useState<Discount | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  const { activeCount: activeFilterCount, hasActive: hasActiveFilters } = useActiveFilters([
    { key: 'tab', value: activeTab, defaultValue: 'all' },
    { key: 'type', value: typeFilter, defaultValue: 'all' },
    { key: 'search', value: searchQuery, defaultValue: '' },
  ]);

  const handleResetFilters = () => {
    setSearchQuery('');
    setTypeFilter('all');
    setActiveTab('all');
  };

  const filtered = useMemo(() => discounts.filter((d) => matchesDiscount(d, activeTab, typeFilter, searchQuery)), [discounts, activeTab, typeFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pageRows = useMemo(() => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE), [filtered, safePage]);

  const selection = useRowSelection({ pageRows, availableRows: filtered, getId: getDiscountId });

  const csvColumns = DISCOUNT_CSV_COLUMNS;
  const stamp = () => todayISO();

  const setActiveFor = (ids: Set<string>, active: boolean) =>
    setDiscountsActive([...ids], active).then((error) => {
      if (error) return reportFailure(error);
      notify.success(active ? `تم تفعيل ${countWords(ids.size, 'code', true)}` : `تم إيقاف ${countWords(ids.size, 'code', true)}`);
    });
  // A delete says it is done only after the server deleted (the dialog's own message came first).
  const removeCodes = (ids: string[], done: string) =>
    void deleteDiscounts(ids).then((error) => {
      if (error) return reportFailure(error);
      notify.success(done);
    });

  const selectionActions: TableAction[] = [
    {
      id: 'export-selected',
      label: 'تصدير المحدد',
      icon: Download,
      variant: 'primary',
      onRun: () => exportToCsv(selection.selectedRows, csvColumns, `discounts-selected-${stamp()}`),
    },
    { id: 'activate', label: 'تشغيل', icon: Check, onRun: () => setActiveFor(selection.selectedIds, true) },
    { id: 'stop', label: 'إيقاف', icon: RotateCcw, onRun: () => setActiveFor(selection.selectedIds, false) },
    { id: 'delete', label: 'حذف', icon: Trash2, variant: 'destructive', onRun: () => setConfirmBulkDelete(true) },
  ];
  const filterActions: TableAction[] = [
    {
      id: 'export-filtered',
      label: `تصدير كل النتائج (${filtered.length})`,
      icon: Download,
      onRun: () => exportToCsv(filtered, csvColumns, `discounts-filtered-${stamp()}`),
    },
  ];

  const tabCount = (id: 'all' | DiscountState) => (id === 'all' ? discounts.length : discounts.filter((d) => discountStateOf(d) === id).length);

  const copyCode = (d: Discount) => copyToClipboard(d.code, d.id);

  return (
    <div className="space-y-3 pb-4 w-full max-w-full">
      <DataTableToolbar
        search={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="ابحث بالكود..."
        primaryAction={{ label: 'إضافة كود خصم', icon: Plus, onClick: () => navigate('/discounts/new') }}
      />

      {/* Filters card */}
      <FiltersCard
        title="فلاتر أكواد الخصم"
        hint="صفِّ الأكواد حسب نوع الخصم وحالتها."
        filters={[
          {
            id: 'type',
            label: 'نوع الخصم',
            icon: Percent,
            value: typeFilter,
            options: [
              { id: 'all', label: 'الكل' },
              { id: 'percent', label: typeLabel('percent') },
              { id: 'fixed', label: typeLabel('fixed') },
            ],
            onChange: (id) => setTypeFilter(id as 'all' | DiscountType),
          },
        ]}
        hasActive={hasActiveFilters}
        onReset={handleResetFilters}
      />

      {/* State tabs */}
      <StatusTabs
        tabs={[{ id: 'all' as const, label: 'الكل' }, ...DISCOUNT_STATES].map((t) => ({ id: t.id, label: t.label, count: tabCount(t.id) }))}
        value={activeTab}
        onChange={setActiveTab}
      />

      {/* Discounts table */}
      <div className={TABLE_CARD}>
        <DataTable chosen={selection.count} className="even-cols w-full text-center table-auto border-collapse">
          <thead>
            <tr className="bg-[var(--c-brand-soft)] border-b border-[var(--c-line-strong)] text-[var(--c-text)] text-xs font-bold">
              <th className="py-3 px-1 text-center">
                <SelectionCheckbox state={selection.headerState} onChange={selection.togglePage} label="تحديد كل أكواد هذه الصفحة" />
              </th>
              {['الكود', 'نوع الخصم', 'قيمة الخصم', 'الاستخدام', 'المدة', 'الحالة', 'تشغيل', 'إجراءات'].map((h) => (
                <th key={h} className="py-3 px-1.5 text-center font-bold leading-tight">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--c-line)] text-xs">
            {pageRows.length === 0 ? (
              <EmptyTableRow colSpan={9} filtered={hasActiveFilters} empty="لا توجد أكواد خصم مضافة بعد." noMatch="لا توجد أكواد خصم مطابقة للبحث أو الفلاتر." />
            ) : (
              pageRows.map((d) => (
                <DiscountRow
                  key={d.id}
                  d={d}
                  selected={selection.isSelected(d.id)}
                  onSelect={() => selection.toggle(d.id)}
                  expanded={expandedId === d.id}
                  onToggle={() => setExpandedId(expandedId === d.id ? null : d.id)}
                  copied={isCopied(d.id)}
                  onCopy={() => copyCode(d)}
                  onEdit={() => navigate(`/discounts/${d.id}/edit`)}
                  onDelete={() => setDeleting(d)}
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
          total={filtered.length}
          noun="كود"
          suffix={hasActiveFilters && <> (الإجمالي {discounts.length})</>}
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
        filteredCount={filtered.length}
      />

      <ConfirmDialog
        open={confirmBulkDelete}
        destructive
        title={`حذف ${countWords(selection.count, 'code', true)}`}
        description={<>سيتم حذف {countWords(selection.count, 'code', true)} نهائياً، ولن يتمكن العملاء من استخدامها. لا يمكن التراجع عن هذا الإجراء.</>}
        confirmLabel={`حذف ${countWords(selection.count, 'code', true)}`}
        doneMessage={false}
        onConfirm={() => {
          removeCodes([...selection.selectedIds], `تم حذف ${countWords(selection.count, 'code', true)}`);
          selection.clear();
          setConfirmBulkDelete(false);
        }}
        onCancel={() => setConfirmBulkDelete(false)}
      />

      <ConfirmDialog
        open={deleting !== null}
        destructive
        title={`حذف الكود ${deleting?.code ?? ''}`}
        description={<>سيتم حذف كود الخصم {deleting?.code} نهائياً، ولن يتمكن العملاء من استخدامه. لا يمكن التراجع عن هذا الإجراء.</>}
        confirmLabel="حذف الكود"
        doneMessage={false}
        onConfirm={() => {
          if (!deleting) return;
          removeCodes([deleting.id], 'تم حذف الكود');
          if (selection.isSelected(deleting.id)) selection.toggle(deleting.id);
          setDeleting(null);
        }}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
};

import { canEdit } from '@/lib/permissions';
import { countWords } from '@/lib/count-words';
import { CatalogTabs } from '@/components/products/CatalogTabs';
import { todayISO } from '@/lib/order-dates';
import { urlSearch } from '@/lib/record-numbers';
import { DataTable, EmptyTableRow } from '@/components/data-table';
import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, Eye, Plus, Trash2 } from 'lucide-react';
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
import { settingsStore } from '@/lib/settings-store';
import { categoriesStore, deleteCategories, type Category, type CategoryStatus } from '@/lib/categories-store';
import { productsStore } from '@/lib/products-store';
import { reportFailure } from '@/lib/api/records';
import { notify } from '@/lib/notify';
import { PAGE_SIZE, STATUSES, categoryCsvColumns, getCategoryId, matchesCategory } from './categories-list-config';
import { CategoryRow } from './CategoryRow';
import { CategoryPreviewDialog } from './CategoryPreviewDialog';

export const CategoriesManagementPage: React.FC = () => {
  const navigate = useNavigate();
  const [categories] = useCollection(categoriesStore);
  const [products] = useCollection(productsStore);
  useCollection(settingsStore); // the low stock limit lives there: redraw when it changes

  // A number opened from elsewhere (?q=CU-1001) fills the search (unified numbering).
  const [searchQuery, setSearchQuery] = useState(urlSearch);
  const [statusFilter, setStatusFilter] = useState<'all' | CategoryStatus>('all');
  const [activeTab, setActiveTab] = useState<'all' | CategoryStatus>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  // The page number belongs to one set of filters: changing a filter or the search goes back to page 1.
  const filterKey = `${activeTab}|${statusFilter}|${searchQuery}`;
  const [pageState, setPageState] = useState({ key: filterKey, page: 1 });
  const currentPage = pageState.key === filterKey ? pageState.page : 1;
  const setCurrentPage = (page: number) => setPageState({ key: filterKey, page });

  const [viewing, setViewing] = useState<Category | null>(null);
  const [deleting, setDeleting] = useState<Category | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  const byCategory = useMemo(() => {
    const map = new Map<string, typeof products>();
    for (const p of products) {
      const list = map.get(p.category);
      if (list) list.push(p);
      else map.set(p.category, [p]);
    }
    return map;
  }, [products]);
  const productsOf = (c: Category) => byCategory.get(c.name) ?? [];

  const { activeCount: activeFilterCount, hasActive: hasActiveFilters } = useActiveFilters([
    { key: 'tab', value: activeTab, defaultValue: 'all' },
    { key: 'status', value: statusFilter, defaultValue: 'all' },
    { key: 'search', value: searchQuery, defaultValue: '' },
  ]);

  const handleResetFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setActiveTab('all');
  };

  const filtered = useMemo(() => categories.filter((c) => matchesCategory(c, activeTab, statusFilter, searchQuery)), [categories, activeTab, statusFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pageRows = useMemo(() => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE), [filtered, safePage]);

  const selection = useRowSelection({ pageRows, availableRows: filtered, getId: getCategoryId });

  const csvColumns = categoryCsvColumns((c) => productsOf(c).length);
  const stamp = () => todayISO();

  const selectionActions: TableAction[] = [
    {
      id: 'export-selected',
      label: 'تصدير المحدد',
      icon: Download,
      variant: 'primary',
      onRun: () => exportToCsv(selection.selectedRows, csvColumns, `categories-selected-${stamp()}`),
    },
    { id: 'delete', hidden: !canEdit('categories'), label: 'حذف', icon: Trash2, variant: 'destructive', onRun: () => setConfirmBulkDelete(true) },
  ];
  const filterActions: TableAction[] = [
    {
      id: 'export-filtered',
      label: `تصدير كل النتائج (${filtered.length})`,
      icon: Download,
      onRun: () => exportToCsv(filtered, csvColumns, `categories-filtered-${stamp()}`),
    },
  ];

  const tabCount = (id: 'all' | CategoryStatus) => (id === 'all' ? categories.length : categories.filter((c) => c.status === id).length);
  const selectedProductsCount = selection.selectedRows.reduce((s, c) => s + productsOf(c).length, 0);

  return (
    <div className="space-y-3 pb-4 w-full max-w-full">
      <CatalogTabs active="categories" />
      <DataTableToolbar
        search={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="ابحث باسم الفئة أو الرابط..."
        primaryAction={canEdit('categories') ? { label: 'إضافة فئة', icon: Plus, onClick: () => navigate('/categories/new') } : undefined}
      />

      {/* Filters card */}
      <FiltersCard
        title="فلاتر الفئات"
        hint="صفِّ الفئات حسب ظهورها في المتجر."
        filters={[
          {
            id: 'status',
            label: 'الحالة',
            panelLabel: 'حالة الفئة',
            icon: Eye,
            value: statusFilter,
            options: [{ id: 'all', label: 'الكل' }, ...STATUSES],
            onChange: (id) => setStatusFilter(id as 'all' | CategoryStatus),
          },
        ]}
        hasActive={hasActiveFilters}
        onReset={handleResetFilters}
      />

      {/* Status tabs */}
      <StatusTabs
        tabs={[{ id: 'all' as const, label: 'الكل' }, ...STATUSES].map((t) => ({ id: t.id, label: t.label, count: tabCount(t.id) }))}
        value={activeTab}
        onChange={setActiveTab}
      />

      {/* Categories table */}
      <div className={TABLE_CARD}>
        <DataTable chosen={selection.count} className="even-cols w-full text-center table-auto border-collapse">
          <thead>
            <tr className="bg-[var(--c-brand-soft)] border-b border-[var(--c-line-strong)] text-[var(--c-text)] text-xs font-bold">
              <th className="py-3 px-1 text-center">
                <SelectionCheckbox state={selection.headerState} onChange={selection.togglePage} label="تحديد كل فئات هذه الصفحة" />
              </th>
              {['الصورة', 'الفئة', 'الرابط', 'المنتجات', 'الحالة', 'إجراءات'].map((h) => (
                <th key={h} className="py-3 px-1.5 text-center font-bold leading-tight">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--c-line)] text-xs">
            {pageRows.length === 0 ? (
              <EmptyTableRow colSpan={7} filtered={hasActiveFilters} empty="لا توجد فئات مضافة بعد." noMatch="لا توجد فئات مطابقة للبحث أو الفلاتر." />
            ) : (
              pageRows.map((c) => (
                <CategoryRow
                  key={c.id}
                  c={c}
                  items={productsOf(c)}
                  selected={selection.isSelected(c.id)}
                  onSelect={() => selection.toggle(c.id)}
                  expanded={expandedId === c.id}
                  onToggle={() => setExpandedId(expandedId === c.id ? null : c.id)}
                  onEdit={() => navigate(`/categories/${c.id}/edit`)}
                  onView={() => setViewing(c)}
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
          total={filtered.length}
          noun="فئة"
          suffix={hasActiveFilters && <> (الإجمالي {categories.length})</>}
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
        title={`حذف ${countWords(selection.count, 'category', true)}`}
        description={
          <>
            سيتم حذف {countWords(selection.count, 'category', true)} نهائياً، وتنتقل منتجاتها ({countWords(selectedProductsCount, 'product', true)}) إلى «بدون تصنيف». لا يمكن
            التراجع عن هذا الإجراء.
          </>
        }
        confirmLabel={`حذف ${countWords(selection.count, 'category', true)}`}
        doneMessage={false}
        onConfirm={() => {
          const count = selection.count;
          void deleteCategories([...selection.selectedIds]).then((error) => (error ? reportFailure(error) : notify.success(`تم حذف ${countWords(count, 'category', true)}`)));
          selection.clear();
          setConfirmBulkDelete(false);
        }}
        onCancel={() => setConfirmBulkDelete(false)}
      />

      <ConfirmDialog
        open={deleting !== null}
        destructive
        title={`حذف ${deleting?.name ?? ''}`}
        description={
          <>
            سيتم حذف الفئة {deleting?.name} نهائياً، وتنتقل منتجاتها ({countWords(deleting ? productsOf(deleting).length : 0, 'product')}) إلى «بدون تصنيف». لا يمكن التراجع عن هذا
            الإجراء.
          </>
        }
        confirmLabel="حذف الفئة"
        doneMessage={false}
        onConfirm={() => {
          if (!deleting) return;
          void deleteCategories([deleting.id]).then((error) => (error ? reportFailure(error) : notify.success('تم حذف الفئة')));
          if (selection.isSelected(deleting.id)) selection.toggle(deleting.id);
          setDeleting(null);
        }}
        onCancel={() => setDeleting(null)}
      />

      <CategoryPreviewDialog category={viewing} productsCount={(c) => productsOf(c).length} onClose={() => setViewing(null)} />
    </div>
  );
};

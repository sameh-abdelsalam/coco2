import { canEdit } from '@/lib/permissions';
import { countWords } from '@/lib/count-words';
import { CatalogTabs } from '@/components/products/CatalogTabs';
import { LowStockCard } from '@/components/products/LowStockCard';
import { currentUser } from '@/lib/api/session';
import { todayISO } from '@/lib/order-dates';
import { urlSearch } from '@/lib/record-numbers';
import { DataTable, EmptyTableRow } from '@/components/data-table';
import { ImportButton } from '@/components/common/ImportDialog';
import { PRODUCT_IMPORT } from './product-import';
import React, { useEffect, useMemo, useState } from 'react';
import { Download, Layers, Plus, Tag, Trash2 } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { deleteProducts, productsStore } from '@/lib/products-store';
import { reportFailure } from '@/lib/api/records';
import { notify } from '@/lib/notify';
import { useCollection } from '@/lib/collection';
import { settingsStore } from '@/lib/settings-store';
import { useCategories } from '@/lib/categories-store';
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
import { STOCK_STATUSES, productStock, stockStatusOf, type Product, type StockStatus } from '@/lib/products-data';
import { PAGE_SIZE, PRODUCT_CSV_COLUMNS, getProductId, matchesProduct } from './products-list-config';
import { ProductRow } from './ProductRow';

const ProductsList: React.FC = () => {
  const navigate = useNavigate();
  const [products] = useCollection(productsStore);
  const [settings] = useCollection(settingsStore); // holds the low stock limit the tabs and rows read
  const categories = useCategories();

  // Filters
  // A number opened from elsewhere (?q=CU-1001) fills the search (unified numbering).
  const [searchQuery, setSearchQuery] = useState(urlSearch);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [stockFilter, setStockFilter] = useState<'all' | StockStatus>('all');
  const [activeTab, setActiveTab] = useState<'all' | StockStatus>('all');

  // Rows
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);

  // Dialogs
  const [deleting, setDeleting] = useState<Product | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  const { activeCount: activeFilterCount, hasActive: hasActiveFilters } = useActiveFilters([
    { key: 'tab', value: activeTab, defaultValue: 'all' },
    { key: 'category', value: categoryFilter, defaultValue: 'all' },
    { key: 'stock', value: stockFilter, defaultValue: 'all' },
    { key: 'search', value: searchQuery, defaultValue: '' },
  ]);

  const handleResetFilters = () => {
    setSearchQuery('');
    setCategoryFilter('all');
    setStockFilter('all');
    setActiveTab('all');
  };

  // A new search or filter starts from the first page, like every other list.
  useEffect(() => setCurrentPage(1), [searchQuery, categoryFilter, stockFilter, activeTab]);

  const filteredProducts = useMemo(
    () => products.filter((p) => matchesProduct(p, { tab: activeTab, stock: stockFilter, category: categoryFilter, search: searchQuery })),
    [products, settings, activeTab, stockFilter, categoryFilter, searchQuery],
  );

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pageProducts = useMemo(() => filteredProducts.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE), [filteredProducts, safePage]);

  const selection = useRowSelection({ pageRows: pageProducts, availableRows: filteredProducts, getId: getProductId });

  const stamp = () => todayISO();

  const selectionActions: TableAction[] = [
    {
      id: 'export-selected',
      label: 'تصدير المحدد',
      icon: Download,
      variant: 'primary',
      onRun: () => exportToCsv(selection.selectedRows, PRODUCT_CSV_COLUMNS, `products-selected-${stamp()}`),
    },
    { id: 'delete', hidden: !canEdit('products'), label: 'حذف', icon: Trash2, variant: 'destructive', onRun: () => setConfirmBulkDelete(true) },
  ];

  const filterActions: TableAction[] = [
    {
      id: 'export-filtered',
      label: `تصدير كل النتائج (${filteredProducts.length})`,
      icon: Download,
      onRun: () => exportToCsv(filteredProducts, PRODUCT_CSV_COLUMNS, `products-filtered-${stamp()}`),
    },
  ];

  const handleDeleteSelected = () => {
    const ids = selection.selectedIds;
    void deleteProducts([...ids]).then((e) => {
      if (e) reportFailure(e);
      else notify.success(`تم حذف ${countWords(ids.size, 'product', true)}`);
    });
    selection.clear();
    setConfirmBulkDelete(false);
  };

  const handleDeleteOne = () => {
    if (!deleting) return;
    const id = deleting.id;
    void deleteProducts([id]).then((e) => {
      if (e) reportFailure(e);
      else notify.success('تم حذف المنتج');
    });
    if (selection.isSelected(id)) selection.toggle(id);
    setDeleting(null);
  };

  const tabCount = (id: 'all' | StockStatus) => (id === 'all' ? products.length : products.filter((p) => stockStatusOf(productStock(p)) === id).length);

  return (
    <div className="space-y-3 pb-4 w-full max-w-full">
      <CatalogTabs active="products" />
      {/* Search toolbar: first card after the page heading */}
      <DataTableToolbar
        search={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="ابحث باسم المنتج أو كود المنتج أو كود المتغير..."
        primaryAction={canEdit('products') ? { label: 'إضافة منتج', icon: Plus, onClick: () => navigate('/products/new') } : undefined}
      >
        {canEdit('products') && <ImportButton spec={PRODUCT_IMPORT} />}
      </DataTableToolbar>

      {/* Filters card with in-card options panel */}
      <FiltersCard
        title="فلاتر المنتجات"
        hint="صفِّ المنتجات حسب الفئة وحالة المخزون."
        filters={[
          {
            id: 'category',
            label: 'الفئة',
            panelLabel: 'تحديد الفئة',
            icon: Tag,
            value: categoryFilter,
            options: [{ id: 'all', label: 'كل الفئات' }, ...categories.map((c) => ({ id: c.name, label: c.name }))],
            onChange: setCategoryFilter,
          },
          {
            id: 'stock',
            label: 'المخزون',
            panelLabel: 'حالة المخزون',
            icon: Layers,
            value: stockFilter,
            options: [{ id: 'all', label: 'الكل' }, ...STOCK_STATUSES],
            onChange: (id) => setStockFilter(id as 'all' | StockStatus),
          },
        ]}
        hasActive={hasActiveFilters}
        onReset={handleResetFilters}
      />

      {/* Stock tabs with live counters */}
      <StatusTabs
        tabs={[{ id: 'all' as const, label: 'الكل' }, ...STOCK_STATUSES].map((t) => ({ id: t.id, label: t.label, count: tabCount(t.id) }))}
        value={activeTab}
        onChange={setActiveTab}
      />

      {/* Products table */}
      <div className={TABLE_CARD}>
        <DataTable chosen={selection.count} className="even-cols w-full text-center table-auto border-collapse">
          <thead>
            <tr className="bg-[var(--c-brand-soft)] border-b border-[var(--c-line-strong)] text-[var(--c-text)] text-xs font-bold">
              <th className="py-3 px-1 text-center">
                <SelectionCheckbox state={selection.headerState} onChange={selection.togglePage} label="تحديد كل منتجات هذه الصفحة" />
              </th>
              {['الصورة', 'المنتج', 'كود المنتج', 'الفئة', 'سعر البيع', 'المخزون', 'المتغيرات', 'إجراءات'].map((h) => (
                <th key={h} className="py-3 px-1.5 text-center font-bold leading-tight">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--c-line)] text-xs">
            {pageProducts.length === 0 ? (
              <EmptyTableRow colSpan={9} filtered={hasActiveFilters} empty="لا توجد منتجات مضافة بعد." noMatch="لا توجد منتجات مطابقة للبحث أو الفلاتر." />
            ) : (
              pageProducts.map((p) => (
                <ProductRow
                  key={p.id}
                  p={p}
                  selected={selection.isSelected(p.id)}
                  onSelect={() => selection.toggle(p.id)}
                  expanded={expandedId === p.id}
                  onToggle={() => setExpandedId(expandedId === p.id ? null : p.id)}
                  onEdit={() => navigate(`/products/${p.id}/edit`)}
                  onView={() => navigate(`/products/${p.id}`)}
                  onDelete={() => setDeleting(p)}
                />
              ))
            )}
          </tbody>
        </DataTable>

        {/* Pagination */}
        <TablePagination
          page={safePage}
          totalPages={totalPages}
          onPage={setCurrentPage}
          shown={pageProducts.length}
          total={filteredProducts.length}
          noun="منتج"
          suffix={hasActiveFilters && <> (الإجمالي {products.length})</>}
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
        filteredCount={filteredProducts.length}
      />

      <ConfirmDialog
        open={confirmBulkDelete}
        destructive
        title={`حذف ${countWords(selection.count, 'product', true)}`}
        description={<>سيتم حذف {countWords(selection.count, 'product', true)} نهائياً. لا يمكن التراجع عن هذا الإجراء.</>}
        confirmLabel={`حذف ${countWords(selection.count, 'product', true)}`}
        doneMessage={false}
        onConfirm={handleDeleteSelected}
        onCancel={() => setConfirmBulkDelete(false)}
      />

      <ConfirmDialog
        open={deleting !== null}
        destructive
        title={`حذف ${deleting?.name ?? ''}`}
        description={<>سيتم حذف المنتج {deleting?.name} وكل متغيراته نهائياً. لا يمكن التراجع عن هذا الإجراء.</>}
        confirmLabel="حذف المنتج"
        doneMessage={false}
        onConfirm={handleDeleteOne}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
};

/** Products, with the stock settings as a tab (owner, 2026-12-17; the owner only saves settings). */
export const ProductsManagementPage: React.FC = () => {
  const [params] = useSearchParams();
  if (params.get('view') !== 'settings' || currentUser()?.role !== 'owner') return <ProductsList />;
  return (
    <div className="space-y-3 pb-4">
      <CatalogTabs active="settings" />
      <LowStockCard />
    </div>
  );
};

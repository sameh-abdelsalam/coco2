import { RecordNo } from '@/components/data-table/record-no';
import { numberMatches, urlSearch } from '@/lib/record-numbers';
import React, { useMemo, useState } from 'react';
import { ChevronDown, Download, Eye, Layers, Package, Pencil, Plus, Tag, Trash2, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { deleteProducts, productsStore } from '@/lib/products-store';
import { reportFailure } from '@/lib/api/records';
import { useCollection } from '@/lib/collection';
import { useCategories } from '@/lib/categories-store';
import { cn } from 'cn';
import {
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
  VariantTag,
} from '@/components/data-table';
import { FiltersCard, StatusTabs, TablePagination } from '@/components/common/ModulePage';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { usePresence } from '@/hooks/use-presence';
import {
  STOCK_STATUSES,
  STOCK_TEXT_COLOR,
  productPriceRange,
  productStock,
  stockStatusOf,
  type Product,
  type StockStatus,
} from '@/lib/products-data';
import { formatMoney as money } from '@/lib/money';

const PAGE_SIZE = 10;
const getProductId = (p: Product) => p.id;

/** Shown instead of a price when the variants of a product do not share one price. */
const PER_VARIANT = 'لكل متغير سعر';

/** The piece price of a product, or undefined when its variants have different prices. */
const piecePrice = (p: Product) => {
  const { min, max } = productPriceRange(p);
  if (min !== max) return undefined;
  const before = p.variants.find((x) => x.compareAtPrice && x.compareAtPrice > min)?.compareAtPrice;
  return { price: min, before };
};
const priceLabel = (p: Product) => {
  const x = piecePrice(p);
  return x ? money(x.price) : PER_VARIANT;
};

/** Sale price of one piece, with the price before discount struck through under it. */
const PriceCell = ({ p }: { p: Product }) => {
  const x = piecePrice(p);
  if (!x) return <span className="text-xs font-bold text-[#526174]">{PER_VARIANT}</span>;
  const { price, before } = x;
  return (
    <span className="inline-flex flex-col items-center leading-tight">
      <span className="font-bold text-[#17212F]">{money(price)}</span>
      {before !== undefined && <span className="text-[11px] text-[#68778A] line-through">{money(before)}</span>}
    </span>
  );
};

const PRODUCT_CSV_COLUMNS: CsvColumn<Product>[] = [
  { header: 'المنتج', value: (p) => p.name },
  { header: 'كود المنتج', value: (p) => p.code },
  { header: 'الفئة', value: (p) => p.category },
  { header: 'سعر البيع', value: (p) => priceLabel(p) },
  { header: 'المخزون', value: (p) => productStock(p) },
  { header: 'المتغيرات', value: (p) => p.variants.map((x) => `${x.name} (${x.sku})`).join(' | ') },
];

const ProductThumb: React.FC<{ src?: string; alt: string }> = ({ src, alt }) =>
  src ? (
    <img src={src} alt={alt} className="w-9 h-9 rounded-icon object-cover border border-[#C5CED9] mx-auto" />
  ) : (
    <div className="w-9 h-9 rounded-icon bg-[#F1F4F7] border border-[#C5CED9] flex items-center justify-center mx-auto" aria-hidden="true">
      <Package className="w-4 h-4 text-[#68778A]" />
    </div>
  );

export const ProductsManagementPage: React.FC = () => {
  const navigate = useNavigate();
  const [products] = useCollection(productsStore);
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
  const [viewing, setViewing] = useState<Product | null>(null);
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

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      const status = stockStatusOf(productStock(p));
      if (activeTab !== 'all' && status !== activeTab) return false;
      if (stockFilter !== 'all' && status !== stockFilter) return false;
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (q) {
        const hit =
          numberMatches(p.number, q) ||
          p.name.toLowerCase().includes(q) ||
          p.code.toLowerCase().includes(q) ||
          p.variants.some((x) => x.sku.toLowerCase().includes(q) || x.name.toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });
  }, [products, activeTab, stockFilter, categoryFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pageProducts = useMemo(
    () => filteredProducts.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredProducts, safePage],
  );

  const selection = useRowSelection({ pageRows: pageProducts, availableRows: filteredProducts, getId: getProductId });

  const stamp = () => new Date().toISOString().slice(0, 10);

  const selectionActions: TableAction[] = [
    {
      id: 'export-selected',
      label: 'تصدير المحدد',
      icon: Download,
      variant: 'primary',
      onRun: () => exportToCsv(selection.selectedRows, PRODUCT_CSV_COLUMNS, `products-selected-${stamp()}`),
    },
    { id: 'delete', label: 'حذف', icon: Trash2, variant: 'destructive', onRun: () => setConfirmBulkDelete(true) },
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
    void deleteProducts([...ids]).then(reportFailure);
    selection.clear();
    setConfirmBulkDelete(false);
  };

  const handleDeleteOne = () => {
    if (!deleting) return;
    const id = deleting.id;
    void deleteProducts([id]).then(reportFailure);
    if (selection.isSelected(id)) selection.toggle(id);
    setDeleting(null);
  };

  const openEdit = (p: Product) => navigate(`/products/${p.id}/edit`);

  const viewPresence = usePresence(viewing);
  const shown = viewPresence.value;

  const tabCount = (id: 'all' | StockStatus) =>
    id === 'all' ? products.length : products.filter((p) => stockStatusOf(productStock(p)) === id).length;

  return (
    <div className="space-y-3 pb-4 w-full max-w-full">
      {/* Search toolbar: first card after the page heading */}
      <DataTableToolbar
        search={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="ابحث باسم المنتج أو كود المنتج أو كود المتغير..."
        primaryAction={{ label: 'إضافة منتج', icon: Plus, onClick: () => navigate('/products/new') }}
      />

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
      <div className="w-full bg-white rounded-[5px] border border-[#C5CED9] shadow-xs overflow-hidden">
        <table className="w-full text-center table-auto border-collapse">
          <thead>
            <tr className="bg-[#F1F4F7] border-b border-[#AAB6C5] text-[#17212F] text-xs font-bold">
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
          <tbody className="divide-y divide-[#C5CED9] text-xs">
            {pageProducts.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-12 text-center text-[#526174]">
                  لا توجد منتجات مطابقة للبحث أو الفلاتر.
                </td>
              </tr>
            ) : (
              pageProducts.map((p) => {
                const stock = productStock(p);
                const status = stockStatusOf(stock);
                const expanded = expandedId === p.id;
                return (
                  <React.Fragment key={p.id}>
                    <tr
                      aria-selected={selection.isSelected(p.id)}
                      className={cn(
                        'transition-colors group cursor-default',
                        selection.isSelected(p.id)
                          ? selectedRowClass
                          : expanded
                            ? 'bg-[#E5F5EB] [&>td:first-child]:shadow-[inset_-3px_0_0_#00A844]'
                            : '',
                      )}
                    >
                      <td className="py-3 px-1 text-center align-middle">
                        <SelectionCheckbox state={selection.isSelected(p.id)} onChange={() => selection.toggle(p.id)} label={`تحديد ${p.name}`} />
                      </td>
                      <td className="py-2 px-1.5 align-middle">
                        <ProductThumb src={p.image} alt={p.name} />
                      </td>
                      <td className="py-3 px-1.5 align-middle font-bold text-[#17212F]">{p.name}<RecordNo number={p.number} /></td>
                      <td className="py-3 px-1.5 align-middle font-mono text-[11px] text-[#526174] whitespace-nowrap">{p.code}</td>
                      <td className="py-3 px-1.5 align-middle text-[#17212F]">{p.category}</td>
                      <td className="py-3 px-1.5 align-middle whitespace-nowrap"><PriceCell p={p} /></td>
                      <td className={cn('py-3 px-1.5 align-middle font-bold whitespace-nowrap', STOCK_TEXT_COLOR[status])}>
                        {status === 'out_of_stock' ? 'نفد المخزون' : `${stock} قطعة`}
                      </td>
                      <td className="py-3 px-1 align-middle whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setExpandedId(expanded ? null : p.id)}
                          aria-expanded={expanded}
                          aria-controls={'variants-' + p.id}
                          title="عرض المتغيرات"
                          className="motion-micro inline-flex items-center gap-1 px-1.5 py-0.5 rounded-control cursor-pointer"
                        >
                          <span className="font-bold text-[#17212F]">{p.variants.length} متغيرات</span>
                          <ChevronDown className={cn('w-3.5 h-3.5 text-[#526174] shrink-0 transition-transform duration-200', expanded && 'rotate-180 text-[#00A844]')} />
                        </button>
                      </td>
                      <td className="py-3 px-2 text-center align-middle whitespace-nowrap">
                        <div className="inline-flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            title="تعديل المنتج"
                            aria-label={`تعديل ${p.name}`}
                            className="motion-micro p-1.5 rounded-icon bg-white text-[#17212F] border border-[#C5CED9] cursor-pointer shrink-0"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setViewing(p)}
                            title="معاينة المنتج"
                            aria-label={`معاينة ${p.name}`}
                            className="motion-micro p-1.5 rounded-icon bg-white text-[#17212F] border border-[#C5CED9] cursor-pointer shrink-0"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleting(p)}
                            title="حذف المنتج"
                            aria-label={`حذف ${p.name}`}
                            className="motion-micro p-1.5 rounded-icon bg-white text-rose-600 border border-rose-200 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>

                    {expanded && (
                      <tr id={'variants-' + p.id} className="bg-[#F3FAF6] [&>td]:shadow-[inset_-3px_0_0_#00A844]">
                        <td colSpan={9} className="px-3 py-2.5">
                          {/* w-0 + min-w-full: the details never widen the table columns */}
                          <div className="w-0 min-w-full">
                            <div className="motion-enter w-full text-xs text-center">
                              <div className="grid grid-cols-[4rem_2fr_2fr_1fr_1fr_1fr] gap-x-4 text-[11px] text-[#526174] pb-2 mb-1 border-b border-[#00A844]/30">
                                {['الصورة', 'المتغير', 'الكود (SKU)', 'سعر البيع', 'سعر الشراء', 'المخزون'].map((h) => (
                                  <span key={h} className="whitespace-nowrap">{h}</span>
                                ))}
                              </div>
                              {p.variants.map((x) => {
                                const vs = stockStatusOf(x.stock);
                                return (
                                  <div key={x.id} className="grid grid-cols-[4rem_2fr_2fr_1fr_1fr_1fr] gap-x-4 items-center py-1.5 border-b border-[#00A844]/15 last:border-b-0">
                                    <ProductThumb src={x.image ?? p.image} alt={x.name} />
                                    <VariantTag name={x.name} />
                                    <span className="font-mono text-[11px] text-[#526174] break-all">{x.sku}</span>
                                    <span className="font-bold text-[#17212F] whitespace-nowrap">{money(x.price)}</span>
                                    <span className="font-bold text-[#526174] whitespace-nowrap">{x.costPrice !== undefined ? money(x.costPrice) : "غير مسجل"}</span>
                                    <span className={cn('font-bold whitespace-nowrap', STOCK_TEXT_COLOR[vs])}>
                                      {vs === 'out_of_stock' ? 'نفد' : x.stock}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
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
        selectionActions={selectionActions}
        activeFilterCount={activeFilterCount}
        onClearFilters={handleResetFilters}
        filterActions={filterActions}
        filteredCount={filteredProducts.length}
      />

      <ConfirmDialog
        open={confirmBulkDelete}
        destructive
        title={`حذف ${selection.count} منتج`}
        description={<>سيتم حذف {selection.count} منتج محدد نهائياً. لا يمكن التراجع عن هذا الإجراء.</>}
        confirmLabel={`حذف ${selection.count} منتج`}
        onConfirm={handleDeleteSelected}
        onCancel={() => setConfirmBulkDelete(false)}
      />

      <ConfirmDialog
        open={deleting !== null}
        destructive
        title={`حذف ${deleting?.name ?? ''}`}
        description={<>سيتم حذف المنتج {deleting?.name} وكل متغيراته نهائياً. لا يمكن التراجع عن هذا الإجراء.</>}
        confirmLabel="حذف المنتج"
        onConfirm={handleDeleteOne}
        onCancel={() => setDeleting(null)}
      />

      {/* Preview product dialog */}
      {viewPresence.mounted && (
        <ModalOverlay>
          <div data-state={viewPresence.state} className="motion-backdrop fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 z-[100] backdrop-blur-sm">
            <div role="dialog" aria-modal="true" aria-labelledby="view-product-title" data-state={viewPresence.state} className="motion-dialog bg-white rounded-surface border border-[#C5CED9] shadow-2xl max-w-lg w-full overflow-hidden">
              <div className="p-5 border-b border-[#C5CED9] flex items-center justify-between bg-[#F1F4F7]">
                <div className="flex items-center gap-3">
                  <ProductThumb src={shown.image} alt={shown.name} />
                  <div>
                    <h3 id="view-product-title" className="text-base font-bold text-[#17212F]">{shown.name}</h3>
                    <span className="text-xs text-[#526174]">
                      {shown.category} - <span className="font-mono">{shown.code}</span>
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setViewing(null)}
                  aria-label="إغلاق"
                  className="w-8 h-8 rounded-icon bg-white hover:bg-[#F1F4F7] border border-[#C5CED9] flex items-center justify-center text-[#17212F] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-3 p-3 rounded-container bg-[#F1F4F7] border border-[#C5CED9] text-center">
                  <div>
                    <span className="text-[#526174] block">سعر البيع</span>
                    <span className="font-bold text-[#17212F] block mt-0.5">{priceLabel(shown)}</span>
                  </div>
                  <div>
                    <span className="text-[#526174] block">المخزون</span>
                    <span className={cn('font-bold block mt-0.5', STOCK_TEXT_COLOR[stockStatusOf(productStock(shown))])}>
                      {productStock(shown)} قطعة
                    </span>
                  </div>
                </div>
                <div className="rounded-container border border-[#C5CED9] divide-y divide-[#E1E7EE]">
                  {shown.variants.map((x) => (
                    <div key={x.id} className="flex items-center justify-between gap-3 px-3 py-2">
                      <VariantTag name={x.name} />
                      <span className="font-mono text-[11px] text-[#526174]">{x.sku}</span>
                      <span className="font-bold text-[#17212F]">{money(x.price)}</span>
                      <span className={cn('font-bold', STOCK_TEXT_COLOR[stockStatusOf(x.stock)])}>{x.stock}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="p-4 border-t border-[#C5CED9] bg-[#F1F4F7] flex justify-end">
                <button
                  onClick={() => setViewing(null)}
                  className="px-4 py-2 bg-white text-[#17212F] hover:bg-[#F1F4F7] border border-[#C5CED9] font-bold rounded-control cursor-pointer"
                >
                  إغلاق
                </button>
              </div>
            </div>
          </div>
        </ModalOverlay>
      )}
    </div>
  );
};

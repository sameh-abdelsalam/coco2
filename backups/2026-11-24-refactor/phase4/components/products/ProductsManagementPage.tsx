import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Download, Eye, Filter, Layers, Package, Pencil, Plus, RotateCcw, Tag, Trash2, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { productsStore } from '@/lib/products-store';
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
} from '@/components/data-table';
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination';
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

const PAGE_SIZE = 10;
const CURRENCY = 'ج.م';
const money = (n: number) => `${n.toLocaleString('en-US')} ${CURRENCY}`;
const getProductId = (p: Product) => p.id;

const priceLabel = (p: Product) => {
  const { min, max } = productPriceRange(p);
  return min === max ? money(min) : `${min.toLocaleString('en-US')} - ${money(max)}`;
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

type FilterTab = 'category' | 'stock';

export const ProductsManagementPage: React.FC = () => {
  const navigate = useNavigate();
  const [products, setProducts] = useCollection(productsStore);
  const categories = useCategories();

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [stockFilter, setStockFilter] = useState<'all' | StockStatus>('all');
  const [activeTab, setActiveTab] = useState<'all' | StockStatus>('all');
  const [activeFilterTab, setActiveFilterTab] = useState<FilterTab | null>(null);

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

  // Close the filters panel on an outside click, unless one of its filters is applied.
  const filtersCardRef = useRef<HTMLDivElement>(null);
  const cardFiltersApplied = categoryFilter !== 'all' || stockFilter !== 'all';
  useEffect(() => {
    if (!activeFilterTab || cardFiltersApplied) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (!target || filtersCardRef.current?.contains(target)) return;
      if (target.closest('[data-radix-popper-content-wrapper], [role="dialog"]')) return;
      setActiveFilterTab(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [activeFilterTab, cardFiltersApplied]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      const status = stockStatusOf(productStock(p));
      if (activeTab !== 'all' && status !== activeTab) return false;
      if (stockFilter !== 'all' && status !== stockFilter) return false;
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (q) {
        const hit =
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
    setProducts((prev) => prev.filter((p) => !ids.has(p.id)));
    selection.clear();
    setConfirmBulkDelete(false);
  };

  const handleDeleteOne = () => {
    if (!deleting) return;
    const id = deleting.id;
    setProducts((prev) => prev.filter((p) => p.id !== id));
    if (selection.isSelected(id)) selection.toggle(id);
    setDeleting(null);
  };

  const openEdit = (p: Product) => navigate(`/products/${p.id}/edit`);

  const viewPresence = usePresence(viewing);
  const shown = viewPresence.value;

  const tabCount = (id: 'all' | StockStatus) =>
    id === 'all' ? products.length : products.filter((p) => stockStatusOf(productStock(p)) === id).length;

  const filterButton = (tab: FilterTab, icon: React.ReactNode, label: string, value: string) => (
    <button
      type="button"
      onClick={() => setActiveFilterTab(activeFilterTab === tab ? null : tab)}
      className={cn(
        'p-2 rounded-control border text-xs font-bold transition flex items-center justify-between gap-1.5 cursor-pointer text-right',
        activeFilterTab === tab
          ? 'bg-[#E5F5EB] border-[#00A844] text-[#007E33] shadow-xs'
          : 'bg-white hover:bg-[#F1F4F7] border-[#C5CED9] text-[#17212F]',
      )}
    >
      <div className="flex items-center gap-1.5 truncate">
        {icon}
        <span className="truncate">
          {label}: <span className="font-normal text-[11px] text-[#526174]">{value}</span>
        </span>
      </div>
      <ChevronDown className={cn('w-3.5 h-3.5 transition-transform shrink-0', activeFilterTab === tab && 'rotate-180 text-[#00A844]')} />
    </button>
  );

  const optionChip = (active: boolean, label: string, onClick: () => void) => (
    <button
      key={label}
      type="button"
      onClick={onClick}
      className={cn(
        'px-3 py-1 text-xs font-bold rounded-control transition cursor-pointer',
        active ? 'bg-[#00A844] text-white border border-[#00A844] shadow-xs' : 'bg-white text-[#17212F] hover:bg-white/80 border border-[#C5CED9]',
      )}
    >
      {label}
    </button>
  );

  const stockLabel = (id: string) => STOCK_STATUSES.find((s) => s.id === id)?.label ?? 'الكل';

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
      <div ref={filtersCardRef} className="bg-white rounded-surface p-3 sm:p-3.5 border border-[#C5CED9] shadow-xs space-y-2.5">
        <div className="flex items-center justify-between pb-2 border-b border-[#C5CED9]">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-icon bg-[#E5F5EB] text-[#00A844] flex items-center justify-center">
              <Filter className="w-3.5 h-3.5" />
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-[#17212F] leading-tight">فلاتر المنتجات</h3>
              <p className="text-[10px] sm:text-[11px] text-[#526174]">صفِّ المنتجات حسب الفئة وحالة المخزون.</p>
            </div>
          </div>
          {hasActiveFilters && (
            <button
              onClick={handleResetFilters}
              className="text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 px-2.5 py-1 rounded-control border border-rose-300 transition flex items-center gap-1 font-bold cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>إعادة ضبط</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-1.5">
          {filterButton('category', <Tag className="w-3.5 h-3.5 text-[#00A844] shrink-0" />, 'الفئة', categoryFilter === 'all' ? 'كل الفئات' : categoryFilter)}
          {filterButton('stock', <Layers className="w-3.5 h-3.5 text-[#00A844] shrink-0" />, 'المخزون', stockLabel(stockFilter))}
        </div>

        {activeFilterTab && (
          <div key={activeFilterTab} className="motion-enter p-2.5 rounded-container bg-[#F1F4F7] border border-[#C5CED9]">
            {activeFilterTab === 'category' && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold text-[#526174] ml-1">تحديد الفئة:</span>
                {optionChip(categoryFilter === 'all', 'كل الفئات', () => setCategoryFilter('all'))}
                {categories.map((c) => optionChip(categoryFilter === c.name, c.name, () => setCategoryFilter(c.name)))}
              </div>
            )}
            {activeFilterTab === 'stock' && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold text-[#526174] ml-1">حالة المخزون:</span>
                {optionChip(stockFilter === 'all', 'الكل', () => setStockFilter('all'))}
                {STOCK_STATUSES.map((s) => optionChip(stockFilter === s.id, s.label, () => setStockFilter(s.id)))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Stock tabs with live counters */}
      <div className="flex flex-wrap items-center gap-1.5 py-0.5">
        {([{ id: 'all' as const, label: 'الكل' }, ...STOCK_STATUSES]).map((t) => {
          const isSelected = activeTab === t.id;
          const count = tabCount(t.id);
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={cn(
                'px-2.5 py-1 rounded-control text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs border',
                isSelected ? 'bg-[#00A844] text-white border-[#00A844] shadow-xs' : 'bg-white text-[#17212F] hover:bg-[#F1F4F7] border-[#C5CED9] hover:border-[#AAB6C5]',
              )}
            >
              <span>{t.label}</span>
              <span
                className={cn(
                  'text-[10px] min-w-[17px] h-[17px] px-1 rounded-badge flex items-center justify-center font-bold',
                  isSelected ? 'bg-white/25 text-white' : count > 0 ? 'bg-[#E5F5EB] text-[#007E33] border border-[#00A844]/30' : 'bg-[#F1F4F7] text-[#526174]',
                )}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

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
                            : 'hover:bg-[#F1F4F7]/60',
                      )}
                    >
                      <td className="py-3 px-1 text-center align-middle">
                        <SelectionCheckbox state={selection.isSelected(p.id)} onChange={() => selection.toggle(p.id)} label={`تحديد ${p.name}`} />
                      </td>
                      <td className="py-2 px-1.5 align-middle">
                        <ProductThumb src={p.image} alt={p.name} />
                      </td>
                      <td className="py-3 px-1.5 align-middle font-bold text-[#17212F]">{p.name}</td>
                      <td className="py-3 px-1.5 align-middle font-mono text-[11px] text-[#526174] whitespace-nowrap">{p.code}</td>
                      <td className="py-3 px-1.5 align-middle text-[#17212F]">{p.category}</td>
                      <td className="py-3 px-1.5 align-middle font-bold text-[#17212F] whitespace-nowrap">{priceLabel(p)}</td>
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
                          className="motion-micro inline-flex items-center gap-1 px-1.5 py-0.5 rounded-control hover:bg-[#F1F4F7] cursor-pointer"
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
                            className="motion-micro p-1.5 rounded-icon bg-white text-[#17212F] hover:bg-[#F1F4F7] border border-[#C5CED9] cursor-pointer shrink-0"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setViewing(p)}
                            title="معاينة المنتج"
                            aria-label={`معاينة ${p.name}`}
                            className="motion-micro p-1.5 rounded-icon bg-white text-[#17212F] hover:bg-[#F1F4F7] border border-[#C5CED9] cursor-pointer shrink-0"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleting(p)}
                            title="حذف المنتج"
                            aria-label={`حذف ${p.name}`}
                            className="motion-micro p-1.5 rounded-icon bg-white text-rose-600 hover:bg-rose-50 border border-rose-200 cursor-pointer shrink-0"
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
                              <div className="grid grid-cols-[4rem_2fr_2fr_1fr_1fr] gap-x-4 text-[11px] text-[#526174] pb-2 mb-1 border-b border-[#00A844]/30">
                                {['الصورة', 'المتغير', 'الكود (SKU)', 'سعر البيع', 'المخزون'].map((h) => (
                                  <span key={h} className="whitespace-nowrap">{h}</span>
                                ))}
                              </div>
                              {p.variants.map((x) => {
                                const vs = stockStatusOf(x.stock);
                                return (
                                  <div key={x.id} className="grid grid-cols-[4rem_2fr_2fr_1fr_1fr] gap-x-4 items-center py-1.5 border-b border-[#00A844]/15 last:border-b-0">
                                    <ProductThumb src={x.image ?? p.image} alt={x.name} />
                                    <span className="font-bold text-[#17212F]">{x.name}</span>
                                    <span className="font-mono text-[11px] text-[#526174] break-all">{x.sku}</span>
                                    <span className="font-bold text-[#17212F] whitespace-nowrap">{money(x.price)}</span>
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
        <div className="p-3.5 border-t border-[#AAB6C5] bg-[#F1F4F7] flex flex-col sm:flex-row items-center justify-between text-xs text-[#526174] gap-3">
          <span className="text-center sm:text-right">
            عرض {pageProducts.length} من أصل {filteredProducts.length} منتج
            {hasActiveFilters && <> (الإجمالي {products.length})</>}
          </span>
          <Pagination className="mx-0 w-auto justify-center sm:justify-end">
            <PaginationContent>
              <PaginationItem>
                <PaginationPrevious
                  href="#"
                  onClick={(e) => {
                    e.preventDefault();
                    if (safePage > 1) setCurrentPage(safePage - 1);
                  }}
                  className={safePage === 1 ? 'pointer-events-none opacity-40 cursor-not-allowed' : ''}
                />
              </PaginationItem>
              {Array.from({ length: totalPages }, (_, i) => i + 1)
                .filter((n) => totalPages <= 5 || n === 1 || n === totalPages || Math.abs(n - safePage) <= 1)
                .map((n, i, arr) => (
                  <React.Fragment key={n}>
                    {i > 0 && n - arr[i - 1] > 1 && (
                      <PaginationItem>
                        <PaginationEllipsis />
                      </PaginationItem>
                    )}
                    <PaginationItem>
                      <PaginationLink
                        href="#"
                        isActive={safePage === n}
                        onClick={(e) => {
                          e.preventDefault();
                          setCurrentPage(n);
                        }}
                      >
                        {n}
                      </PaginationLink>
                    </PaginationItem>
                  </React.Fragment>
                ))}
              <PaginationItem>
                <PaginationNext
                  href="#"
                  onClick={(e) => {
                    e.preventDefault();
                    if (safePage < totalPages) setCurrentPage(safePage + 1);
                  }}
                  className={safePage === totalPages ? 'pointer-events-none opacity-40 cursor-not-allowed' : ''}
                />
              </PaginationItem>
            </PaginationContent>
          </Pagination>
        </div>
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
                      <span className="font-bold text-[#17212F]">{x.name}</span>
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

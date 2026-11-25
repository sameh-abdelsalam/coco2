import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, Download, Eye, Filter, FolderTree, Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react';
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
import { useCollection } from '@/lib/collection';
import { categoriesStore, deleteCategories, type Category, type CategoryStatus } from '@/lib/categories-store';
import { productsStore } from '@/lib/products-store';
import { STOCK_TEXT_COLOR, productPriceRange, productStock, stockStatusOf, type Product } from '@/lib/products-data';

const PAGE_SIZE = 10;
const CURRENCY = 'ج.م';
const getCategoryId = (c: Category) => c.id;

const STATUSES: { id: CategoryStatus; label: string; color: string }[] = [
  { id: 'published', label: 'ظاهرة في المتجر', color: 'text-[#007E33]' },
  { id: 'hidden', label: 'مخفية', color: 'text-[#68778A]' },
];
const statusOf = (id: CategoryStatus) => STATUSES.find((s) => s.id === id)!;

const priceLabel = (p: Product) => {
  const { min, max } = productPriceRange(p);
  return min === max ? `${min.toLocaleString('en-US')} ${CURRENCY}` : `${min.toLocaleString('en-US')} - ${max.toLocaleString('en-US')} ${CURRENCY}`;
};

const Thumb: React.FC<{ src?: string; alt: string }> = ({ src, alt }) =>
  src ? (
    <img src={src} alt={alt} className="w-9 h-9 rounded-icon object-cover border border-[#C5CED9] mx-auto" />
  ) : (
    <div className="w-9 h-9 rounded-icon bg-[#F1F4F7] border border-[#C5CED9] flex items-center justify-center mx-auto" aria-hidden="true">
      <FolderTree className="w-4 h-4 text-[#68778A]" />
    </div>
  );

export const CategoriesManagementPage: React.FC = () => {
  const navigate = useNavigate();
  const [categories] = useCollection(categoriesStore);
  const [products] = useCollection(productsStore);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | CategoryStatus>('all');
  const [activeTab, setActiveTab] = useState<'all' | CategoryStatus>('all');
  const [filterOpen, setFilterOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);

  const [viewing, setViewing] = useState<Category | null>(null);
  const [deleting, setDeleting] = useState<Category | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  const productsOf = (c: Category) => products.filter((p) => p.category === c.name);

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

  // Close the filters panel on an outside click, unless its filter is applied.
  const filtersCardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!filterOpen || statusFilter !== 'all') return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (!target || filtersCardRef.current?.contains(target)) return;
      if (target.closest('[data-radix-popper-content-wrapper], [role="dialog"]')) return;
      setFilterOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [filterOpen, statusFilter]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return categories.filter((c) => {
      if (activeTab !== 'all' && c.status !== activeTab) return false;
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (q && !c.name.toLowerCase().includes(q) && !c.slug.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [categories, activeTab, statusFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pageRows = useMemo(() => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE), [filtered, safePage]);

  const selection = useRowSelection({ pageRows, availableRows: filtered, getId: getCategoryId });

  const csvColumns: CsvColumn<Category>[] = [
    { header: 'الفئة', value: (c) => c.name },
    { header: 'الرابط', value: (c) => c.slug },
    { header: 'عدد المنتجات', value: (c) => productsOf(c).length },
    { header: 'الحالة', value: (c) => statusOf(c.status).label },
  ];
  const stamp = () => new Date().toISOString().slice(0, 10);

  const selectionActions: TableAction[] = [
    {
      id: 'export-selected',
      label: 'تصدير المحدد',
      icon: Download,
      variant: 'primary',
      onRun: () => exportToCsv(selection.selectedRows, csvColumns, `categories-selected-${stamp()}`),
    },
    { id: 'delete', label: 'حذف', icon: Trash2, variant: 'destructive', onRun: () => setConfirmBulkDelete(true) },
  ];
  const filterActions: TableAction[] = [
    {
      id: 'export-filtered',
      label: `تصدير كل النتائج (${filtered.length})`,
      icon: Download,
      onRun: () => exportToCsv(filtered, csvColumns, `categories-filtered-${stamp()}`),
    },
  ];

  const viewPresence = usePresence(viewing);
  const shown = viewPresence.value;

  const tabCount = (id: 'all' | CategoryStatus) => (id === 'all' ? categories.length : categories.filter((c) => c.status === id).length);
  const selectedProductsCount = selection.selectedRows.reduce((s, c) => s + productsOf(c).length, 0);

  return (
    <div className="space-y-3 pb-4 w-full max-w-full">
      <DataTableToolbar
        search={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="ابحث باسم الفئة أو الرابط..."
        primaryAction={{ label: 'إضافة فئة', icon: Plus, onClick: () => navigate('/categories/new') }}
      />

      {/* Filters card */}
      <div ref={filtersCardRef} className="bg-white rounded-surface p-3 sm:p-3.5 border border-[#C5CED9] shadow-xs space-y-2.5">
        <div className="flex items-center justify-between pb-2 border-b border-[#C5CED9]">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-icon bg-[#E5F5EB] text-[#00A844] flex items-center justify-center">
              <Filter className="w-3.5 h-3.5" />
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-[#17212F] leading-tight">فلاتر الفئات</h3>
              <p className="text-[10px] sm:text-[11px] text-[#526174]">صفِّ الفئات حسب ظهورها في المتجر.</p>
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
          <button
            type="button"
            onClick={() => setFilterOpen((o) => !o)}
            className={cn(
              'p-2 rounded-control border text-xs font-bold transition flex items-center justify-between gap-1.5 cursor-pointer text-right',
              filterOpen ? 'bg-[#E5F5EB] border-[#00A844] text-[#007E33] shadow-xs' : 'bg-white hover:bg-[#F1F4F7] border-[#C5CED9] text-[#17212F]',
            )}
          >
            <div className="flex items-center gap-1.5 truncate">
              <Eye className="w-3.5 h-3.5 text-[#00A844] shrink-0" />
              <span className="truncate">
                الحالة: <span className="font-normal text-[11px] text-[#526174]">{statusFilter === 'all' ? 'الكل' : statusOf(statusFilter).label}</span>
              </span>
            </div>
            <ChevronDown className={cn('w-3.5 h-3.5 transition-transform shrink-0', filterOpen && 'rotate-180 text-[#00A844]')} />
          </button>
        </div>
        {filterOpen && (
          <div className="motion-enter p-2.5 rounded-container bg-[#F1F4F7] border border-[#C5CED9] flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-[#526174] ml-1">حالة الفئة:</span>
            {[{ id: 'all' as const, label: 'الكل' }, ...STATUSES].map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStatusFilter(s.id)}
                className={cn(
                  'px-3 py-1 text-xs font-bold rounded-control transition cursor-pointer',
                  statusFilter === s.id ? 'bg-[#00A844] text-white border border-[#00A844] shadow-xs' : 'bg-white text-[#17212F] hover:bg-white/80 border border-[#C5CED9]',
                )}
              >
                {s.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Status tabs */}
      <div className="flex flex-wrap items-center gap-1.5 py-0.5">
        {[{ id: 'all' as const, label: 'الكل' }, ...STATUSES].map((t) => {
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

      {/* Categories table */}
      <div className="w-full bg-white rounded-[5px] border border-[#C5CED9] shadow-xs overflow-hidden">
        <table className="w-full text-center table-auto border-collapse">
          <thead>
            <tr className="bg-[#F1F4F7] border-b border-[#AAB6C5] text-[#17212F] text-xs font-bold">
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
          <tbody className="divide-y divide-[#C5CED9] text-xs">
            {pageRows.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-12 text-center text-[#526174]">
                  لا توجد فئات مطابقة للبحث أو الفلاتر.
                </td>
              </tr>
            ) : (
              pageRows.map((c) => {
                const items = productsOf(c);
                const expanded = expandedId === c.id;
                return (
                  <React.Fragment key={c.id}>
                    <tr
                      aria-selected={selection.isSelected(c.id)}
                      className={cn(
                        'transition-colors group cursor-default',
                        selection.isSelected(c.id)
                          ? selectedRowClass
                          : expanded
                            ? 'bg-[#E5F5EB] [&>td:first-child]:shadow-[inset_-3px_0_0_#00A844]'
                            : 'hover:bg-[#F1F4F7]/60',
                      )}
                    >
                      <td className="py-3 px-1 text-center align-middle">
                        <SelectionCheckbox state={selection.isSelected(c.id)} onChange={() => selection.toggle(c.id)} label={`تحديد ${c.name}`} />
                      </td>
                      <td className="py-2 px-1.5 align-middle">
                        <Thumb src={c.image} alt={c.name} />
                      </td>
                      <td className="py-3 px-1.5 align-middle font-bold text-[#17212F]">{c.name}</td>
                      <td className="py-3 px-1.5 align-middle font-mono text-[11px] text-[#526174] whitespace-nowrap" dir="ltr">
                        /{c.slug}
                      </td>
                      <td className="py-3 px-1 align-middle whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setExpandedId(expanded ? null : c.id)}
                          aria-expanded={expanded}
                          aria-controls={'cat-products-' + c.id}
                          title="عرض منتجات الفئة"
                          className="motion-micro inline-flex items-center gap-1 px-1.5 py-0.5 rounded-control hover:bg-[#F1F4F7] cursor-pointer"
                        >
                          <span className="font-bold text-[#17212F]">{items.length} منتج</span>
                          <ChevronDown className={cn('w-3.5 h-3.5 text-[#526174] shrink-0 transition-transform duration-200', expanded && 'rotate-180 text-[#00A844]')} />
                        </button>
                      </td>
                      <td className={cn('py-3 px-1.5 align-middle font-bold whitespace-nowrap', statusOf(c.status).color)}>{statusOf(c.status).label}</td>
                      <td className="py-3 px-2 text-center align-middle whitespace-nowrap">
                        <div className="inline-flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => navigate(`/categories/${c.id}/edit`)}
                            title="تعديل الفئة"
                            aria-label={`تعديل ${c.name}`}
                            className="motion-micro p-1.5 rounded-icon bg-white text-[#17212F] hover:bg-[#F1F4F7] border border-[#C5CED9] cursor-pointer shrink-0"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setViewing(c)}
                            title="معاينة الفئة"
                            aria-label={`معاينة ${c.name}`}
                            className="motion-micro p-1.5 rounded-icon bg-white text-[#17212F] hover:bg-[#F1F4F7] border border-[#C5CED9] cursor-pointer shrink-0"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleting(c)}
                            title="حذف الفئة"
                            aria-label={`حذف ${c.name}`}
                            className="motion-micro p-1.5 rounded-icon bg-white text-rose-600 hover:bg-rose-50 border border-rose-200 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>

                    {expanded && (
                      <tr id={'cat-products-' + c.id} className="bg-[#F3FAF6] [&>td]:shadow-[inset_-3px_0_0_#00A844]">
                        <td colSpan={7} className="px-3 py-2.5">
                          {/* w-0 + min-w-full: the details never widen the table columns */}
                          <div className="w-0 min-w-full">
                            <div className="motion-enter w-full text-xs text-center">
                              {items.length === 0 ? (
                                <p className="py-2 text-[#68778A]">لا توجد منتجات في هذه الفئة.</p>
                              ) : (
                                <>
                                  <div className="grid grid-cols-[4rem_2fr_1.5fr_1fr_1fr] gap-x-4 text-[11px] text-[#526174] pb-2 mb-1 border-b border-[#00A844]/30">
                                    {['الصورة', 'المنتج', 'كود المنتج', 'سعر البيع', 'المخزون'].map((h) => (
                                      <span key={h} className="whitespace-nowrap">{h}</span>
                                    ))}
                                  </div>
                                  {items.map((p) => {
                                    const st = productStock(p);
                                    const ss = stockStatusOf(st);
                                    return (
                                      <div key={p.id} className="grid grid-cols-[4rem_2fr_1.5fr_1fr_1fr] gap-x-4 items-center py-1.5 border-b border-[#00A844]/15 last:border-b-0">
                                        <Thumb src={p.image} alt={p.name} />
                                        <span className="font-bold text-[#17212F]">{p.name}</span>
                                        <span className="font-mono text-[11px] text-[#526174] break-all">{p.code}</span>
                                        <span className="font-bold text-[#17212F] whitespace-nowrap">{priceLabel(p)}</span>
                                        <span className={cn('font-bold whitespace-nowrap', STOCK_TEXT_COLOR[ss])}>{ss === 'out_of_stock' ? 'نفد' : st}</span>
                                      </div>
                                    );
                                  })}
                                </>
                              )}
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

        <div className="p-3.5 border-t border-[#AAB6C5] bg-[#F1F4F7] flex flex-col sm:flex-row items-center justify-between text-xs text-[#526174] gap-3">
          <span className="text-center sm:text-right">
            عرض {pageRows.length} من أصل {filtered.length} فئة
            {hasActiveFilters && <> (الإجمالي {categories.length})</>}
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
        filteredCount={filtered.length}
      />

      <ConfirmDialog
        open={confirmBulkDelete}
        destructive
        title={`حذف ${selection.count} فئة`}
        description={
          <>
            سيتم حذف {selection.count} فئة نهائياً، وتنتقل منتجاتها ({selectedProductsCount} منتج) إلى «بدون تصنيف». لا يمكن التراجع عن هذا الإجراء.
          </>
        }
        confirmLabel={`حذف ${selection.count} فئة`}
        onConfirm={() => {
          deleteCategories([...selection.selectedIds]);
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
            سيتم حذف الفئة {deleting?.name} نهائياً، وتنتقل منتجاتها ({deleting ? productsOf(deleting).length : 0} منتج) إلى «بدون تصنيف». لا يمكن التراجع عن هذا الإجراء.
          </>
        }
        confirmLabel="حذف الفئة"
        onConfirm={() => {
          if (!deleting) return;
          deleteCategories([deleting.id]);
          if (selection.isSelected(deleting.id)) selection.toggle(deleting.id);
          setDeleting(null);
        }}
        onCancel={() => setDeleting(null)}
      />

      {viewPresence.mounted && (
        <ModalOverlay>
          <div data-state={viewPresence.state} className="motion-backdrop fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 z-[100] backdrop-blur-sm">
            <div role="dialog" aria-modal="true" aria-labelledby="view-category-title" data-state={viewPresence.state} className="motion-dialog bg-white rounded-surface border border-[#C5CED9] shadow-2xl max-w-lg w-full overflow-hidden">
              <div className="p-5 border-b border-[#C5CED9] flex items-center justify-between bg-[#F1F4F7]">
                <div className="flex items-center gap-3">
                  <Thumb src={shown.image} alt={shown.name} />
                  <div>
                    <h3 id="view-category-title" className="text-base font-bold text-[#17212F]">{shown.name}</h3>
                    <span className="text-xs text-[#526174] font-mono" dir="ltr">/{shown.slug}</span>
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
                    <span className="text-[#526174] block">المنتجات</span>
                    <span className="font-bold text-[#17212F] block mt-0.5">{productsOf(shown).length} منتج</span>
                  </div>
                  <div>
                    <span className="text-[#526174] block">الحالة</span>
                    <span className={cn('font-bold block mt-0.5', statusOf(shown.status).color)}>{statusOf(shown.status).label}</span>
                  </div>
                </div>
                {shown.description && <p className="text-[#17212F] leading-relaxed">{shown.description}</p>}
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

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, ChevronDown, Copy, Download, Filter, Pencil, Percent, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { cn } from 'cn';
import {
  ConfirmDialog,
  DataTableToolbar,
  AccordionFields,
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
import { Switch } from '@/components/ui/switch';
import { useCollection } from '@/lib/collection';
import {
  DISCOUNT_STATES,
  discountStateOf,
  discountValueLabel,
  discountsStore,
  type Discount,
  type DiscountState,
  type DiscountType,
} from '@/lib/discounts-store';

const PAGE_SIZE = 10;
const getDiscountId = (d: Discount) => d.id;
const stateOf = (d: Discount) => DISCOUNT_STATES.find((s) => s.id === discountStateOf(d))!;
const typeLabel = (t: DiscountType) => (t === 'percent' ? 'نسبة مئوية' : 'مبلغ ثابت');
const dateLabel = (iso?: string) => (iso ? new Date(`${iso}T00:00:00`).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const periodLabel = (d: Discount) => (d.startsAt || d.endsAt ? `${dateLabel(d.startsAt) || 'الآن'} - ${dateLabel(d.endsAt) || 'بلا نهاية'}` : 'دائم');

export const DiscountsManagementPage: React.FC = () => {
  const navigate = useNavigate();
  const [discounts, setDiscounts] = useCollection(discountsStore);

  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | DiscountType>('all');
  const [activeTab, setActiveTab] = useState<'all' | DiscountState>('all');
  const [filterOpen, setFilterOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [copiedId, setCopiedId] = useState<string | null>(null);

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

  const filtersCardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!filterOpen || typeFilter !== 'all') return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (!target || filtersCardRef.current?.contains(target)) return;
      if (target.closest('[data-radix-popper-content-wrapper], [role="dialog"]')) return;
      setFilterOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [filterOpen, typeFilter]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toUpperCase();
    return discounts.filter((d) => {
      if (activeTab !== 'all' && discountStateOf(d) !== activeTab) return false;
      if (typeFilter !== 'all' && d.type !== typeFilter) return false;
      if (q && !d.code.includes(q)) return false;
      return true;
    });
  }, [discounts, activeTab, typeFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pageRows = useMemo(() => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE), [filtered, safePage]);

  const selection = useRowSelection({ pageRows, availableRows: filtered, getId: getDiscountId });

  const csvColumns: CsvColumn<Discount>[] = [
    { header: 'الكود', value: (d) => d.code },
    { header: 'نوع الخصم', value: (d) => typeLabel(d.type) },
    { header: 'قيمة الخصم', value: (d) => discountValueLabel(d) },
    { header: 'أقل قيمة للمنتجات', value: (d) => d.minSubtotal ?? '' },
    { header: 'مرات الاستخدام', value: (d) => d.used },
    { header: 'أقصى استخدام', value: (d) => d.maxUses ?? 'بلا حد' },
    { header: 'المدة', value: (d) => periodLabel(d) },
    { header: 'الحالة', value: (d) => stateOf(d).label },
  ];
  const stamp = () => new Date().toISOString().slice(0, 10);

  const setActiveFor = (ids: Set<string>, active: boolean) => setDiscounts((prev) => prev.map((d) => (ids.has(d.id) ? { ...d, active } : d)));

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

  const copyCode = (d: Discount) => {
    navigator.clipboard?.writeText(d.code);
    setCopiedId(d.id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="space-y-3 pb-4 w-full max-w-full">
      <DataTableToolbar
        search={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="ابحث بالكود..."
        primaryAction={{ label: 'إضافة كود خصم', icon: Plus, onClick: () => navigate('/discounts/new') }}
      />

      {/* Filters card */}
      <div ref={filtersCardRef} className="bg-white rounded-surface p-3 sm:p-3.5 border border-[#C5CED9] shadow-xs space-y-2.5">
        <div className="flex items-center justify-between pb-2 border-b border-[#C5CED9]">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-icon bg-[#E5F5EB] text-[#00A844] flex items-center justify-center">
              <Filter className="w-3.5 h-3.5" />
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-[#17212F] leading-tight">فلاتر أكواد الخصم</h3>
              <p className="text-[10px] sm:text-[11px] text-[#526174]">صفِّ الأكواد حسب نوع الخصم وحالتها.</p>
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
              <Percent className="w-3.5 h-3.5 text-[#00A844] shrink-0" />
              <span className="truncate">
                نوع الخصم: <span className="font-normal text-[11px] text-[#526174]">{typeFilter === 'all' ? 'الكل' : typeLabel(typeFilter)}</span>
              </span>
            </div>
            <ChevronDown className={cn('w-3.5 h-3.5 transition-transform shrink-0', filterOpen && 'rotate-180 text-[#00A844]')} />
          </button>
        </div>
        {filterOpen && (
          <div className="motion-enter p-2.5 rounded-container bg-[#F1F4F7] border border-[#C5CED9] flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-[#526174] ml-1">نوع الخصم:</span>
            {(['all', 'percent', 'fixed'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={cn(
                  'px-3 py-1 text-xs font-bold rounded-control transition cursor-pointer',
                  typeFilter === t ? 'bg-[#00A844] text-white border border-[#00A844] shadow-xs' : 'bg-white text-[#17212F] hover:bg-white/80 border border-[#C5CED9]',
                )}
              >
                {t === 'all' ? 'الكل' : typeLabel(t)}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* State tabs */}
      <div className="flex flex-wrap items-center gap-1.5 py-0.5">
        {[{ id: 'all' as const, label: 'الكل' }, ...DISCOUNT_STATES].map((t) => {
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

      {/* Discounts table */}
      <div className="w-full bg-white rounded-[5px] border border-[#C5CED9] shadow-xs overflow-hidden">
        <table className="w-full text-center table-auto border-collapse">
          <thead>
            <tr className="bg-[#F1F4F7] border-b border-[#AAB6C5] text-[#17212F] text-xs font-bold">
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
          <tbody className="divide-y divide-[#C5CED9] text-xs">
            {pageRows.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-12 text-center text-[#526174]">
                  لا توجد أكواد خصم مطابقة للبحث أو الفلاتر.
                </td>
              </tr>
            ) : (
              pageRows.map((d) => {
                const expanded = expandedId === d.id;
                const st = stateOf(d);
                return (
                  <React.Fragment key={d.id}>
                    <tr
                      aria-selected={selection.isSelected(d.id)}
                      className={cn(
                        'transition-colors group cursor-default',
                        selection.isSelected(d.id)
                          ? selectedRowClass
                          : expanded
                            ? 'bg-[#E5F5EB] [&>td:first-child]:shadow-[inset_-3px_0_0_#00A844]'
                            : 'hover:bg-[#F1F4F7]/60',
                      )}
                    >
                      <td className="py-3 px-1 text-center align-middle">
                        <SelectionCheckbox state={selection.isSelected(d.id)} onChange={() => selection.toggle(d.id)} label={`تحديد ${d.code}`} />
                      </td>
                      <td className="py-3 px-1.5 align-middle whitespace-nowrap">
                        <span className="inline-flex items-center gap-1">
                          <span className="font-bold font-mono text-[#17212F]" dir="ltr">{d.code}</span>
                          <button
                            type="button"
                            onClick={() => copyCode(d)}
                            title="نسخ الكود"
                            aria-label={`نسخ الكود ${d.code}`}
                            className="motion-micro w-6 h-6 rounded-icon hover:bg-[#F1F4F7] text-[#526174] flex items-center justify-center cursor-pointer"
                          >
                            {copiedId === d.id ? <Check className="w-3.5 h-3.5 text-[#00A844]" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                        </span>
                      </td>
                      <td className="py-3 px-1.5 align-middle text-[#17212F]">{typeLabel(d.type)}</td>
                      <td className="py-3 px-1.5 align-middle font-bold text-[#007E33] whitespace-nowrap">{discountValueLabel(d)}</td>
                      <td className="py-3 px-1 align-middle whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setExpandedId(expanded ? null : d.id)}
                          aria-expanded={expanded}
                          title="عرض تفاصيل الكود"
                          className="motion-micro inline-flex items-center gap-1 px-1.5 py-0.5 rounded-control hover:bg-[#F1F4F7] cursor-pointer"
                        >
                          <span className="font-bold text-[#17212F]">
                            {d.used} {d.maxUses !== undefined ? `من ${d.maxUses}` : 'مرة'}
                          </span>
                          <ChevronDown className={cn('w-3.5 h-3.5 text-[#526174] shrink-0 transition-transform duration-200', expanded && 'rotate-180 text-[#00A844]')} />
                        </button>
                      </td>
                      <td className="py-3 px-1.5 align-middle text-[#526174]">{periodLabel(d)}</td>
                      <td className={cn('py-3 px-1.5 align-middle font-bold whitespace-nowrap', st.color)}>{st.label}</td>
                      <td className="py-3 px-1.5 align-middle">
                        <div className="inline-flex">
                          <Switch
                            checked={d.active}
                            onChange={(on) => discountsStore.update(d.id, { active: on })}
                            label={d.active ? `إيقاف ${d.code}` : `تشغيل ${d.code}`}
                            className="[&>span:first-child]:sr-only"
                          />
                        </div>
                      </td>
                      <td className="py-3 px-2 text-center align-middle whitespace-nowrap">
                        <div className="inline-flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => navigate(`/discounts/${d.id}/edit`)}
                            title="تعديل الكود"
                            aria-label={`تعديل ${d.code}`}
                            className="motion-micro p-1.5 rounded-icon bg-white text-[#17212F] hover:bg-[#F1F4F7] border border-[#C5CED9] cursor-pointer shrink-0"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleting(d)}
                            title="حذف الكود"
                            aria-label={`حذف ${d.code}`}
                            className="motion-micro p-1.5 rounded-icon bg-white text-rose-600 hover:bg-rose-50 border border-rose-200 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>

                    {expanded && (
                      <tr className="bg-[#F3FAF6] [&>td]:shadow-[inset_-3px_0_0_#00A844]">
                        <td colSpan={9} className="px-3 py-2.5">
                          {/* w-0 + min-w-full: the details never widen the table columns */}
                          <div className="w-0 min-w-full">
                            <AccordionFields
                              fields={[
                                { label: 'مرات الاستخدام', value: String(d.used) },
                                { label: 'أقصى عدد استخدامات', value: d.maxUses !== undefined ? String(d.maxUses) : 'بلا حد' },
                                { label: 'المتبقي', value: d.maxUses !== undefined ? String(Math.max(d.maxUses - d.used, 0)) : 'بلا حد' },
                                { label: 'أقل قيمة للمنتجات', value: d.minSubtotal !== undefined ? `${d.minSubtotal.toLocaleString('en-US')} ج.م` : 'بلا حد أدنى' },
                                { label: 'المدة', value: periodLabel(d) },
                              ]}
                            />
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
            عرض {pageRows.length} من أصل {filtered.length} كود
            {hasActiveFilters && <> (الإجمالي {discounts.length})</>}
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
        title={`حذف ${selection.count} كود خصم`}
        description={<>سيتم حذف {selection.count} كود خصم نهائياً، ولن يتمكن العملاء من استخدامها. لا يمكن التراجع عن هذا الإجراء.</>}
        confirmLabel={`حذف ${selection.count} كود`}
        onConfirm={() => {
          discountsStore.remove([...selection.selectedIds]);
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
        onConfirm={() => {
          if (!deleting) return;
          discountsStore.remove([deleting.id]);
          if (selection.isSelected(deleting.id)) selection.toggle(deleting.id);
          setDeleting(null);
        }}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
};

import { RecordNo } from '@/components/data-table/record-no';
import { numberMatches, urlSearch } from '@/lib/record-numbers';
import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, ChevronDown, Copy, Download, Pencil, Percent, Plus, RotateCcw, Trash2 } from 'lucide-react';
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
import { FiltersCard, StatusTabs, TablePagination } from '@/components/common/ModulePage';
import { Switch } from '@/components/ui/switch';
import { useCollection } from '@/lib/collection';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { notify } from '@/lib/notify';
import { reportFailure } from '@/lib/api/records';
import {
  DISCOUNT_STATES,
  discountStateOf,
  discountValueLabel,
  deleteDiscounts,
  discountsStore,
  setDiscountsActive,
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
  const [discounts] = useCollection(discountsStore);

  // A number opened from elsewhere (?q=CU-1001) fills the search (unified numbering).
  const [searchQuery, setSearchQuery] = useState(urlSearch);
  const [typeFilter, setTypeFilter] = useState<'all' | DiscountType>('all');
  const [activeTab, setActiveTab] = useState<'all' | DiscountState>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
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

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toUpperCase();
    return discounts.filter((d) => {
      if (activeTab !== 'all' && discountStateOf(d) !== activeTab) return false;
      if (typeFilter !== 'all' && d.type !== typeFilter) return false;
      if (q && !numberMatches(d.number, q) && !d.code.includes(q)) return false;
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

  const setActiveFor = (ids: Set<string>, active: boolean) => void setDiscountsActive([...ids], active).then(reportFailure);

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
                            : '',
                      )}
                    >
                      <td className="py-3 px-1 text-center align-middle">
                        <SelectionCheckbox state={selection.isSelected(d.id)} onChange={() => selection.toggle(d.id)} label={`تحديد ${d.code}`} />
                      </td>
                      <td className="py-3 px-1.5 align-middle whitespace-nowrap">
                        <span className="inline-flex items-center gap-1">
                          <span className="font-bold font-mono text-[#17212F]" dir="ltr">{d.code}</span>
                          <RecordNo number={d.number} />
                          <button
                            type="button"
                            onClick={() => copyCode(d)}
                            title="نسخ الكود"
                            aria-label={`نسخ الكود ${d.code}`}
                            className="motion-micro w-6 h-6 rounded-icon text-[#526174] flex items-center justify-center cursor-pointer"
                          >
                            {isCopied(d.id) ? <Check className="w-3.5 h-3.5 text-[#00A844]" /> : <Copy className="w-3.5 h-3.5" />}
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
                          className="motion-micro inline-flex items-center gap-1 px-1.5 py-0.5 rounded-control cursor-pointer"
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
                            onChange={(on) => {
                              void setDiscountsActive([d.id], on).then((error) => {
                                if (error) return reportFailure(error);
                                notify.success(on ? `تم تفعيل الكود ${d.code}` : `تم إيقاف الكود ${d.code}`);
                              });
                            }}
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
                            className="motion-micro p-1.5 rounded-icon bg-white text-[#17212F] border border-[#C5CED9] cursor-pointer shrink-0"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleting(d)}
                            title="حذف الكود"
                            aria-label={`حذف ${d.code}`}
                            className="motion-micro p-1.5 rounded-icon bg-white text-rose-600 border border-rose-200 cursor-pointer shrink-0"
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
          void deleteDiscounts([...selection.selectedIds]).then(reportFailure);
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
          void deleteDiscounts([deleting.id]).then(reportFailure);
          if (selection.isSelected(deleting.id)) selection.toggle(deleting.id);
          setDeleting(null);
        }}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
};

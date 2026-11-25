import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, Download, Eye, Filter, MapPin, Pencil, Phone, PhoneForwarded, Plus, RotateCcw, ShieldCheck, Trash2, X } from 'lucide-react';
import { cn } from 'cn';
import { SiWhatsapp } from 'react-icons/si';
import {
  ConfirmDialog,
  DataTableToolbar,
  AccordionFields,
  type AccordionField,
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
import { renderRateCircle, getDeliveryAdvice } from '@/components/common/delivery-rate';
import { useCollection } from '@/lib/collection';
import { customersStore, deliveryRateOf, ordersOfCustomer, type Customer } from '@/lib/customers-store';
import { ordersStore } from '@/lib/orders-store';
import { normalizePhone } from '@/lib/order-catalog';
import type { FullOrder } from '@/types';

const PAGE_SIZE = 10;
const CURRENCY = 'ج.م';
const money = (n: number) => `${n.toLocaleString('en-US')} ${CURRENCY}`;
const getCustomerId = (c: Customer) => c.id;

type Tier = 'trusted' | 'average' | 'risky';
const TIERS: { id: Tier; label: string }[] = [
  { id: 'trusted', label: 'موثوق (90% فأكثر)' },
  { id: 'average', label: 'متوسط (75% - 89%)' },
  { id: 'risky', label: 'مخاطرة (أقل من 75%)' },
];
const tierOf = (rate: number): Tier => (rate >= 90 ? 'trusted' : rate >= 75 ? 'average' : 'risky');

type Panel = 'contact' | 'address' | 'delivery';

/** International phone format for tel: and wa.me links. */
const telLink = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;
const waLink = (phone: string) => {
  const digits = phone.replace(/\D/g, '');
  const intl = digits.startsWith('0') && digits.length === 11 ? '2' + digits : digits;
  return `https://wa.me/${intl}`;
};

export const CustomersManagementPage: React.FC = () => {
  const navigate = useNavigate();
  const [customers, setCustomers] = useCollection(customersStore);
  const [orders] = useCollection(ordersStore);

  const [searchQuery, setSearchQuery] = useState('');
  const [governorateFilter, setGovernorateFilter] = useState('all');
  const [activeTab, setActiveTab] = useState<'all' | Tier>('all');
  const [filterOpen, setFilterOpen] = useState(false);
  const [expanded, setExpanded] = useState<{ id: string; panel: Panel } | null>(null);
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

  const filtersCardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!filterOpen || governorateFilter !== 'all') return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (!target || filtersCardRef.current?.contains(target)) return;
      if (target.closest('[data-radix-popper-content-wrapper], [role="dialog"]')) return;
      setFilterOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [filterOpen, governorateFilter]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return customers.filter((c) => {
      if (activeTab !== 'all' && tierOf(deliveryRateOf(c)) !== activeTab) return false;
      if (governorateFilter !== 'all' && c.governorate !== governorateFilter) return false;
      if (q) {
        const hit =
          c.name.toLowerCase().includes(q) ||
          c.phone.replace(/\D/g, '').includes(q.replace(/\D/g, '') || '\u0000') ||
          (c.altPhone ?? '').replace(/\D/g, '').includes(q.replace(/\D/g, '') || '\u0000') ||
          c.governorate.includes(q) ||
          c.address.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [customers, activeTab, governorateFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pageRows = useMemo(() => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE), [filtered, safePage]);

  const selection = useRowSelection({ pageRows, availableRows: filtered, getId: getCustomerId });

  const csvColumns: CsvColumn<Customer>[] = [
    { header: 'العميل', value: (c) => c.name },
    { header: 'الموبايل', value: (c) => c.phone },
    { header: 'موبايل إضافي', value: (c) => c.altPhone ?? '' },
    { header: 'المحافظة', value: (c) => c.governorate },
    { header: 'العنوان', value: (c) => c.address },
    { header: 'نسبة الاستلام', value: (c) => `${deliveryRateOf(c)}%` },
    { header: 'الطلبات', value: (c) => ordersOf(c).length },
    { header: 'إجمالي المشتريات', value: (c) => totalSpent(c) },
  ];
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

  const isOpen = (id: string, panel?: Panel) => expanded?.id === id && (!panel || expanded.panel === panel);
  const toggle = (id: string, panel: Panel) => setExpanded(isOpen(id, panel) ? null : { id, panel });

  const viewPresence = usePresence(viewing);
  const shown = viewPresence.value;

  const tabCount = (id: 'all' | Tier) => (id === 'all' ? customers.length : customers.filter((c) => tierOf(deliveryRateOf(c)) === id).length);

  const chevron = (open: boolean) => (
    <ChevronDown className={cn('w-3.5 h-3.5 text-[#526174] shrink-0 transition-transform duration-200', open && 'rotate-180 text-[#00A844]')} />
  );

  const detailsGrid = (fields: AccordionField[]) => <AccordionFields fields={fields} />;

  return (
    <div className="space-y-3 pb-4 w-full max-w-full">
      <DataTableToolbar
        search={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="ابحث باسم العميل أو رقم الموبايل أو المحافظة..."
        primaryAction={{ label: 'إضافة عميل', icon: Plus, onClick: () => navigate('/customers/new') }}
      />

      {/* Filters card */}
      <div ref={filtersCardRef} className="bg-white rounded-surface p-3 sm:p-3.5 border border-[#C5CED9] shadow-xs space-y-2.5">
        <div className="flex items-center justify-between pb-2 border-b border-[#C5CED9]">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-icon bg-[#E5F5EB] text-[#00A844] flex items-center justify-center">
              <Filter className="w-3.5 h-3.5" />
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-[#17212F] leading-tight">فلاتر العملاء</h3>
              <p className="text-[10px] sm:text-[11px] text-[#526174]">صفِّ العملاء حسب المحافظة ونسبة الاستلام.</p>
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
              <MapPin className="w-3.5 h-3.5 text-[#00A844] shrink-0" />
              <span className="truncate">
                المحافظة: <span className="font-normal text-[11px] text-[#526174]">{governorateFilter === 'all' ? 'الكل' : governorateFilter}</span>
              </span>
            </div>
            {chevron(filterOpen)}
          </button>
        </div>
        {filterOpen && (
          <div className="motion-enter p-2.5 rounded-container bg-[#F1F4F7] border border-[#C5CED9] flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-[#526174] ml-1">تحديد المحافظة:</span>
            {['all', ...governorates].map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGovernorateFilter(g)}
                className={cn(
                  'px-3 py-1 text-xs font-bold rounded-control transition cursor-pointer',
                  governorateFilter === g ? 'bg-[#00A844] text-white border border-[#00A844] shadow-xs' : 'bg-white text-[#17212F] hover:bg-white/80 border border-[#C5CED9]',
                )}
              >
                {g === 'all' ? 'الكل' : g}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Delivery-rate tabs */}
      <div className="flex flex-wrap items-center gap-1.5 py-0.5">
        {[{ id: 'all' as const, label: 'الكل' }, ...TIERS].map((t) => {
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

      {/* Customers table */}
      <div className="w-full bg-white rounded-[5px] border border-[#C5CED9] shadow-xs overflow-hidden">
        <table className="w-full text-center table-auto border-collapse">
          <thead>
            <tr className="bg-[#F1F4F7] border-b border-[#AAB6C5] text-[#17212F] text-xs font-bold">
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
          <tbody className="divide-y divide-[#C5CED9] text-xs">
            {pageRows.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-12 text-center text-[#526174]">
                  لا يوجد عملاء مطابقون للبحث أو الفلاتر.
                </td>
              </tr>
            ) : (
              pageRows.map((c) => {
                const list = ordersOf(c);
                const rate = deliveryRateOf(c);
                const open = isOpen(c.id);
                return (
                  <React.Fragment key={c.id}>
                    <tr
                      aria-selected={selection.isSelected(c.id)}
                      className={cn(
                        'transition-colors group cursor-default',
                        selection.isSelected(c.id)
                          ? selectedRowClass
                          : open
                            ? 'bg-[#E5F5EB] [&>td:first-child]:shadow-[inset_-3px_0_0_#00A844]'
                            : 'hover:bg-[#F1F4F7]/60',
                      )}
                    >
                      <td className="py-3 px-1 text-center align-middle">
                        <SelectionCheckbox state={selection.isSelected(c.id)} onChange={() => selection.toggle(c.id)} label={`تحديد ${c.name}`} />
                      </td>
                      <td className="py-3 px-1.5 align-middle font-bold text-[#17212F]">{c.name}</td>

                      {/* Contact: call and WhatsApp icons, details in the accordion */}
                      <td className="py-3 px-1 align-middle whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <a
                            href={telLink(c.phone)}
                            title={`اتصال: ${c.phone}`}
                            aria-label={`اتصال بالعميل ${c.name}`}
                            className="motion-micro w-7 h-7 rounded-icon border border-[#C5CED9] bg-white text-[#17212F] hover:bg-[#F1F4F7] flex items-center justify-center"
                          >
                            <Phone className="w-3.5 h-3.5" />
                          </a>
                          {c.hasWhatsApp && (
                            <a
                              href={waLink(c.phone)}
                              target="_blank"
                              rel="noreferrer"
                              title="مراسلة عبر واتساب"
                              aria-label={`مراسلة ${c.name} عبر واتساب`}
                              className="motion-micro w-7 h-7 rounded-icon border border-[#00A844]/30 bg-[#E5F5EB] text-[#007E33] hover:bg-[#D6F0DE] flex items-center justify-center"
                            >
                              <SiWhatsapp className="w-3.5 h-3.5 text-[#25D366]" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => toggle(c.id, 'contact')}
                            aria-expanded={isOpen(c.id, 'contact')}
                            aria-label="عرض بيانات التواصل"
                            className="motion-micro w-6 h-7 rounded-icon hover:bg-[#F1F4F7] flex items-center justify-center cursor-pointer"
                          >
                            {chevron(isOpen(c.id, 'contact'))}
                          </button>
                        </div>
                      </td>

                      {/* Address: governorate only, details in the accordion */}
                      <td className="py-3 px-1 align-middle whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => toggle(c.id, 'address')}
                          aria-expanded={isOpen(c.id, 'address')}
                          title="عرض العنوان بالتفصيل"
                          className="motion-micro inline-flex items-center gap-1 px-1.5 py-0.5 rounded-control hover:bg-[#F1F4F7] cursor-pointer"
                        >
                          <span className="font-bold text-[#17212F]">{c.governorate || 'غير محدد'}</span>
                          {chevron(isOpen(c.id, 'address'))}
                        </button>
                      </td>

                      {/* Delivery rate */}
                      <td className="py-3 px-0.5 align-middle whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => toggle(c.id, 'delivery')}
                          aria-expanded={isOpen(c.id, 'delivery')}
                          title="عرض تفاصيل نسبة الاستلام"
                          className="motion-micro inline-flex items-center gap-0.5 px-1 py-0.5 rounded-control hover:bg-[#F1F4F7] cursor-pointer"
                        >
                          {renderRateCircle(rate)}
                          {chevron(isOpen(c.id, 'delivery'))}
                        </button>
                      </td>

                      <td className="py-3 px-1.5 align-middle font-bold text-[#17212F] whitespace-nowrap">{list.length}</td>
                      <td className="py-3 px-1.5 align-middle font-bold text-[#17212F] whitespace-nowrap">{money(totalSpent(c))}</td>
                      <td className="py-3 px-1.5 align-middle text-[#526174] whitespace-nowrap">{list[0]?.date ?? 'لا يوجد'}</td>
                      <td className="py-3 px-2 text-center align-middle whitespace-nowrap">
                        <div className="inline-flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => navigate(`/customers/${c.id}/edit`)}
                            title="تعديل العميل"
                            aria-label={`تعديل ${c.name}`}
                            className="motion-micro p-1.5 rounded-icon bg-white text-[#17212F] hover:bg-[#F1F4F7] border border-[#C5CED9] cursor-pointer shrink-0"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setViewing(c)}
                            title="معاينة العميل"
                            aria-label={`معاينة ${c.name}`}
                            className="motion-micro p-1.5 rounded-icon bg-white text-[#17212F] hover:bg-[#F1F4F7] border border-[#C5CED9] cursor-pointer shrink-0"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleting(c)}
                            title="حذف العميل"
                            aria-label={`حذف ${c.name}`}
                            className="motion-micro p-1.5 rounded-icon bg-white text-rose-600 hover:bg-rose-50 border border-rose-200 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>

                    {open && (
                      <tr className="bg-[#F3FAF6] [&>td]:shadow-[inset_-3px_0_0_#00A844]">
                        <td colSpan={9} className="px-3 py-2.5">
                          {/* w-0 + min-w-full: the details never widen the table columns */}
                          <div className="w-0 min-w-full">
                            {expanded?.panel === 'contact' &&
                              detailsGrid([
                                { label: 'الموبايل', value: c.phone, ltr: true },
                                { label: 'موبايل إضافي', value: c.altPhone, ltr: true },
                                { label: 'واتساب', value: c.hasWhatsApp ? 'متاح على الرقم الأساسي' : 'غير متاح' },
                                {
                                  label: 'تواصل سريع',
                                  value: (
                                    <span className="inline-flex gap-1.5 justify-center">
                                      <a
                                        href={telLink(c.phone)}
                                        title="اتصال"
                                        aria-label={`اتصال بالعميل ${c.name}`}
                                        className="motion-micro w-8 h-8 rounded-icon border border-[#C5CED9] bg-white text-[#17212F] hover:bg-[#F1F4F7] flex items-center justify-center"
                                      >
                                        <Phone className="w-4 h-4" />
                                      </a>
                                      {c.hasWhatsApp && (
                                        <a
                                          href={waLink(c.phone)}
                                          target="_blank"
                                          rel="noreferrer"
                                          title="واتساب"
                                          aria-label={`مراسلة ${c.name} عبر واتساب`}
                                          className="motion-micro w-8 h-8 rounded-icon border border-[#00A844]/30 bg-[#E5F5EB] text-[#007E33] hover:bg-[#D6F0DE] flex items-center justify-center"
                                        >
                                          <SiWhatsapp className="w-4 h-4 text-[#25D366]" />
                                        </a>
                                      )}
                                      {c.altPhone && (
                                        <a
                                          href={telLink(c.altPhone)}
                                          title="اتصال بالرقم الإضافي"
                                          aria-label={`اتصال بالرقم الإضافي للعميل ${c.name}`}
                                          className="motion-micro w-8 h-8 rounded-icon border border-[#C5CED9] bg-white text-[#526174] hover:bg-[#F1F4F7] flex items-center justify-center"
                                        >
                                          <PhoneForwarded className="w-4 h-4" />
                                        </a>
                                      )}
                                    </span>
                                  ),
                                },
                                { label: 'ملاحظات', value: c.notes },
                              ])}
                            {expanded?.panel === 'address' &&
                              detailsGrid([
                                { label: 'المحافظة', value: c.governorate },
                                { label: 'العنوان بالتفصيل', value: c.address },
                              ])}
                            {expanded?.panel === 'delivery' &&
                              detailsGrid([
                                { label: 'نسبة الاستلام', value: `${rate}%` },
                                { label: 'استلم', value: String(c.deliveredOrders) },
                                { label: 'رفض', value: String(c.refusedOrders) },
                                { label: 'ملغي أو قيد التنفيذ', value: String(c.openOrders) },
                                { label: 'نصيحة', value: getDeliveryAdvice(rate) },
                              ])}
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
            عرض {pageRows.length} من أصل {filtered.length} عميل
            {hasActiveFilters && <> (الإجمالي {customers.length})</>}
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
        title={`حذف ${selection.count} عميل`}
        description={<>سيتم حذف {selection.count} عميل محدد نهائياً، وتبقى طلباتهم كما هي. لا يمكن التراجع عن هذا الإجراء.</>}
        confirmLabel={`حذف ${selection.count} عميل`}
        onConfirm={() => {
          const ids = selection.selectedIds;
          setCustomers((prev) => prev.filter((c) => !ids.has(c.id)));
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
          setCustomers((prev) => prev.filter((c) => c.id !== id));
          if (selection.isSelected(id)) selection.toggle(id);
          setDeleting(null);
        }}
        onCancel={() => setDeleting(null)}
      />

      {viewPresence.mounted && (
        <ModalOverlay>
          <div data-state={viewPresence.state} className="motion-backdrop fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 z-[100] backdrop-blur-sm">
            <div role="dialog" aria-modal="true" aria-labelledby="view-customer-title" data-state={viewPresence.state} className="motion-dialog bg-white rounded-surface border border-[#C5CED9] shadow-2xl max-w-lg w-full overflow-hidden">
              <div className="p-5 border-b border-[#C5CED9] flex items-center justify-between bg-[#F1F4F7]">
                <div>
                  <h3 id="view-customer-title" className="text-base font-bold text-[#17212F]">{shown.name}</h3>
                  <span className="text-xs text-[#526174]" dir="ltr">{shown.phone}</span>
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
                <div className="grid grid-cols-3 gap-3 p-3 rounded-container bg-[#F1F4F7] border border-[#C5CED9] text-center">
                  <div>
                    <span className="text-[#526174] block">الطلبات</span>
                    <span className="font-bold text-[#17212F] block mt-0.5">{ordersOfCustomer(shown, orders).length}</span>
                  </div>
                  <div>
                    <span className="text-[#526174] block">إجمالي المشتريات</span>
                    <span className="font-bold text-[#17212F] block mt-0.5">{money(totalSpent(shown))}</span>
                  </div>
                  <div>
                    <span className="text-[#526174] block">نسبة الاستلام</span>
                    <span className="font-bold text-[#007E33] block mt-0.5 inline-flex items-center gap-1 justify-center">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {deliveryRateOf(shown)}%
                    </span>
                  </div>
                </div>
                <p className="text-[#17212F]">
                  <span className="text-[#526174]">العنوان: </span>
                  {shown.governorate}، {shown.address || 'غير متوفر'}
                </p>
                <div className="rounded-container border border-[#C5CED9] divide-y divide-[#E1E7EE]">
                  {ordersOfCustomer(shown, orders).length === 0 ? (
                    <p className="px-3 py-3 text-center text-[#68778A]">لا توجد طلبات لهذا العميل بعد.</p>
                  ) : (
                    ordersOfCustomer(shown, orders).map((o) => (
                      <div key={o.id} className="flex items-center justify-between gap-3 px-3 py-2">
                        <span className="font-bold font-mono text-[#17212F]">{o.orderNumber}</span>
                        <span className="text-[#526174]">{o.date}</span>
                        <span className="font-bold text-[#17212F]">{money(o.total)}</span>
                        <span className="text-[#526174]">{o.deliveryStatusLabel}</span>
                      </div>
                    ))
                  )}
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

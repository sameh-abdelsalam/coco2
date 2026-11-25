import React, { useState, useMemo, useEffect, useRef } from 'react';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { usePresence } from '@/hooks/use-presence';
import type { FullOrder, LiveOrder } from '@/types';
import {
  Printer,
  RotateCcw,
  Filter,
  Download,
  Eye,
  Copy,
  Check,
  Calendar as CalendarIcon,
  ChevronDown,
  Undo2,
  Pencil,
  Package,
  CreditCard,
  Wallet,
  UserCheck,
  Users,
  AlertCircle,
  Store,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  SiMeta,
  SiTiktok,
  SiGoogle,
  SiWhatsapp,
  SiSnapchat,
} from 'react-icons/si';
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination';
import { WhatsAppConfirmModal } from './WhatsAppConfirmModal';
import { ShippingCarriersModal } from '../shipping/ShippingCarriersModal';
import { FloatingRangeCalendar, formatDateRange } from '@/components/ui/floating-range-calendar';
import type { DateRange } from 'react-day-picker';
import { subDays, startOfMonth, endOfMonth, format } from 'date-fns';
import { cn } from 'cn';
import { renderRateCircle, getDeliveryAdvice } from '@/components/common/delivery-rate';
import { useNavigate } from 'react-router-dom';
import { ordersStore } from '@/lib/orders-store';
import { useCollection } from '@/lib/collection';
import { PAYMENT_STATUSES, getPaymentStatus, isPaymentReceived } from '@/lib/payment-status';
import type { PaymentStatus } from '@/lib/payment-status';
import {
  useRowSelection,
  useActiveFilters,
  exportToCsv,
  SelectionCheckbox,
  selectedRowClass,
  DataTableToolbar,
  AccordionFields,
  FloatingActionBar,
  ConfirmDialog,
  ActionResultDialog,
  type ActionResult,
  type CsvColumn,
  type TableAction,
} from '@/components/data-table';

const PAGE_SIZE = 10;

const ORDER_CSV_COLUMNS: CsvColumn<FullOrder>[] = [
  { header: 'رقم الطلب', value: (o) => o.orderNumber },
  { header: 'التاريخ', value: (o) => o.date },
  { header: 'المصدر', value: (o) => o.sourceLabel },
  { header: 'العميل', value: (o) => o.customerName },
  { header: 'الهاتف', value: (o) => o.customerPhone },
  { header: 'المدينة', value: (o) => o.customerCity },
  { header: 'نسبة الاستلام', value: (o) => `${o.deliverySuccessRate}%` },
  { header: 'المنتجات', value: (o) => o.itemsSummary },
  { header: 'الإجمالي', value: (o) => `${o.total} ${o.currency}` },
  { header: 'حالة الدفع', value: (o) => getPaymentStatus(o.paymentStatus).label },
  { header: 'حالة التوصيل', value: (o) => o.deliveryStatusLabel },
  { header: 'شركة الشحن', value: (o) => o.carrierLabel },
  { header: 'رقم التتبع', value: (o) => o.trackingNumber },
];

/** A shipping label can only be printed for an order that has a tracking number and is not closed. */
const labelIneligibleReason = (o: FullOrder): string | null => {
  if (!o.trackingNumber) return 'لا يوجد رقم تتبع';
  if (o.deliveryStatus === 'delivered') return 'تم توصيل الطلب';
  if (o.deliveryStatus === 'returned') return 'الطلب مرتجع';
  return null;
};

const getOrderId = (o: FullOrder) => o.id;

// Statuses list requested by user with exact counts and labels
interface OrderStatusDef {
  id: string;
  label: string;
  defaultCount: number;
}

const ORDER_STATUS_DEFINITIONS: OrderStatusDef[] = [
  { id: 'all', label: 'الكل', defaultCount: 1 },
  { id: 'needs_action', label: 'يحتاج إلى إجراء', defaultCount: 0 },
  { id: 'waiting_payment', label: 'في انتظار الدفع من المتجر', defaultCount: 0 },
  { id: 'new', label: 'جديد', defaultCount: 0 },
  { id: 'confirmed', label: 'تم التأكيد', defaultCount: 1 },
  { id: 'processing', label: 'قيد التجهيز', defaultCount: 0 },
  { id: 'with_courier', label: 'مع المندوب', defaultCount: 0 },
  { id: 'delivered', label: 'تم التوصيل', defaultCount: 0 },
  { id: 'postponed', label: 'مؤجّل', defaultCount: 0 },
  { id: 'cancelled_before_ship', label: 'ملغي قبل الشحن', defaultCount: 0 },
  { id: 'delivery_refused', label: 'رفض الاستلام', defaultCount: 0 },
  { id: 'partial_return', label: 'مرتجع جزئي', defaultCount: 0 },
  { id: 'full_return', label: 'مرتجع كامل', defaultCount: 0 },
  { id: 'exchanged', label: 'تم الاستبدال', defaultCount: 0 },
];

// Delivery statuses an order can be moved to, with their badge styles.
const DELIVERY_STATUS_BADGES: Record<string, string> = {
  waiting_payment: 'bg-amber-50 text-amber-900 border border-amber-300',
  new: 'bg-sky-50 text-sky-900 border border-sky-300',
  confirmed: 'bg-emerald-50 text-emerald-900 border border-emerald-300',
  processing: 'bg-indigo-50 text-indigo-900 border border-indigo-300',
  with_courier: 'bg-blue-50 text-blue-900 border border-blue-300',
  delivered: 'bg-[#E5F5EB] text-[#007E33] border border-[#00A844]/30',
  postponed: 'bg-orange-50 text-orange-900 border border-orange-300',
  cancelled_before_ship: 'bg-slate-100 text-slate-700 border border-slate-300',
  delivery_refused: 'bg-rose-50 text-rose-800 border border-rose-300',
  partial_return: 'bg-pink-50 text-pink-900 border border-pink-300',
  full_return: 'bg-red-50 text-red-900 border border-red-300',
  exchanged: 'bg-violet-50 text-violet-900 border border-violet-300',
};
// Solid background used for the selected status inside the change accordion.
const DELIVERY_STATUS_SOLID: Record<string, string> = {
  waiting_payment: 'bg-amber-500',
  new: 'bg-sky-600',
  confirmed: 'bg-emerald-600',
  processing: 'bg-indigo-600',
  with_courier: 'bg-blue-600',
  delivered: 'bg-[#00A844]',
  postponed: 'bg-orange-500',
  cancelled_before_ship: 'bg-slate-500',
  delivery_refused: 'bg-rose-600',
  partial_return: 'bg-pink-600',
  full_return: 'bg-red-700',
  exchanged: 'bg-violet-600',
};
const DELIVERY_STATUSES = ORDER_STATUS_DEFINITIONS.filter((s) => s.id in DELIVERY_STATUS_BADGES);

/**
 * Status text whose width never changes when its label changes: every possible label is
 * stacked invisibly in the same grid cell, so the widest one reserves the space.
 */
const StableBadge: React.FC<{ label: string; labels: readonly string[]; colorClass?: string }> = ({ label, labels, colorClass }) => (
  <span className={cn('inline-grid max-w-[7.5rem] text-xs font-bold text-center leading-tight', colorClass ?? 'text-[#17212F]')}>
    {labels.map((l) => (
      <span key={l} aria-hidden="true" className="invisible [grid-area:1/1] whitespace-normal">{l}</span>
    ))}
    <span className="[grid-area:1/1] whitespace-normal self-center">{label}</span>
  </span>
);
const PAYMENT_LABELS = PAYMENT_STATUSES.map((p) => p.label);
/** Turns a status solid background (bg-X) into the matching text color (text-X). */
const textColorOf = (solid?: string) => solid?.replace(/^bg-/, 'text-');
const getDeliveryTextColor = (label: string) => {
  const def = ORDER_STATUS_DEFINITIONS.find((d) => d.label === label);
  return textColorOf(def ? DELIVERY_STATUS_SOLID[def.id] : undefined);
};

// Platform Icon Renderer for Source column
const renderSourceIcon = (source: string, label: string) => {
  switch (source) {
    case 'meta':
      return (
        <div
          title={label}
          className="w-7 h-7 rounded-icon bg-[#F1F4F7] hover:bg-blue-50 border border-[#C5CED9] hover:border-blue-400 flex items-center justify-center mx-auto transition cursor-default shadow-2xs"
        >
          <SiMeta className="w-3.5 h-3.5 text-[#0081FB]" />
        </div>
      );
    case 'tiktok':
      return (
        <div
          title={label}
          className="w-7 h-7 rounded-icon bg-[#F1F4F7] hover:bg-slate-100 border border-[#C5CED9] hover:border-[#17212F] flex items-center justify-center mx-auto transition cursor-default shadow-2xs"
        >
          <SiTiktok className="w-3.5 h-3.5 text-[#000000]" />
        </div>
      );
    case 'google':
      return (
        <div
          title={label}
          className="w-7 h-7 rounded-icon bg-[#F1F4F7] hover:bg-red-50 border border-[#C5CED9] hover:border-red-400 flex items-center justify-center mx-auto transition cursor-default shadow-2xs"
        >
          <SiGoogle className="w-3.5 h-3.5 text-[#EA4335]" />
        </div>
      );
    case 'whatsapp':
      return (
        <div
          title={label}
          className="w-7 h-7 rounded-icon bg-[#F1F4F7] hover:bg-emerald-50 border border-[#C5CED9] hover:border-[#00A844] flex items-center justify-center mx-auto transition cursor-default shadow-2xs"
        >
          <SiWhatsapp className="w-3.5 h-3.5 text-[#25D366]" />
        </div>
      );
    case 'snapchat':
      return (
        <div
          title={label}
          className="w-7 h-7 rounded-icon bg-[#F1F4F7] hover:bg-yellow-50 border border-[#C5CED9] hover:border-yellow-400 flex items-center justify-center mx-auto transition cursor-default shadow-2xs"
        >
          <SiSnapchat className="w-3.5 h-3.5 text-[#FFFC00]" />
        </div>
      );
    case 'direct':
    default:
      return (
        <div
          title={label}
          className="w-7 h-7 rounded-icon bg-[#F1F4F7] hover:bg-emerald-50 border border-[#C5CED9] hover:border-[#00A844] flex items-center justify-center mx-auto transition cursor-default shadow-2xs"
        >
          <Store className="w-3.5 h-3.5 text-[#00A844]" />
        </div>
      );
  }
};

// Render circular delivery success rate indicator (دائرة دون نصوص وبها النسبة المئوية داخلها)

// Orders Dataset tailored with exact status mapping

export const OrdersManagementPage: React.FC = () => {
  const navigate = useNavigate();
  const [orders, setOrders] = useCollection(ordersStore);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // 1. Status Filter Tab (Active from the 14 statuses)
  const [activeStatusId, setActiveStatusId] = useState<string>('all');

  // 2. The 5 Main Filters requested by the user
  const [periodFilter, setPeriodFilter] = useState<string>('today');
  const [selectedDateRange, setSelectedDateRange] = useState<DateRange | undefined>({
    from: new Date(),
    to: new Date(),
  });
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<string>('all');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<string>('all');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('all');
  const [customerStatusFilter, setCustomerStatusFilter] = useState<string>('all');

  // In-Card Active Filter Bar State
  const [activeFilterTab, setActiveFilterTab] = useState<'period' | 'paymentStatus' | 'paymentMethod' | 'assignee' | 'customerStatus' | null>(null);

  // Search & Copy states
  const [searchQuery, setSearchQuery] = useState('');
  type RowPanel = 'customer' | 'delivery' | 'products' | 'payment' | 'shipping';
  // One open accordion at a time: customer details or delivery-rate details.
  const [expandedRow, setExpandedRow] = useState<{ id: string; panel: RowPanel } | null>(null);
  const isExpanded = (id: string, panel?: RowPanel) =>
    expandedRow?.id === id && (!panel || expandedRow.panel === panel);
  const toggleExpanded = (id: string, panel: RowPanel) =>
    setExpandedRow(isExpanded(id, panel) ? null : { id, panel });

  const updatePaymentStatus = (id: string, status: PaymentStatus) => {
    setOrders((prev) =>
      prev.map((o) =>
        o.id === id ? { ...o, paymentStatus: status, paymentStatusLabel: getPaymentStatus(status).label } : o,
      ),
    );
  };

  const updateDeliveryStatus = (id: string, label: string) => {
    setOrders((prev) => prev.map((o) => (o.id === id ? { ...o, deliveryStatusLabel: label } : o)));
  };

  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Modals state
  const [isWhatsAppOpen, setIsWhatsAppOpen] = useState(false);
  const [isShippingOpen, setIsShippingOpen] = useState(false);
  const [selectedOrderForModal, setSelectedOrderForModal] = useState<LiveOrder | null>(null);
  const [viewingOrder, setViewingOrder] = useState<FullOrder | null>(null);
  const orderPresence = usePresence(viewingOrder);
  const shownOrder = orderPresence.value;

  // Helper: Binary name format (اسم ثنائي فقط)
  const formatTwoPartName = (name: string): string => {
    if (!name) return '';
    const parts = name.trim().split(/\s+/);
    if (parts.length <= 2) return name;
    if (parts[0] === 'عبد' && parts.length >= 3) {
      return `${parts[0]} ${parts[1]} ${parts[parts.length - 1]}`;
    }
    return `${parts[0]} ${parts[parts.length - 1]}`;
  };

  const getPeriodLabel = (p: string, range?: DateRange) => {
    if (p === 'today') return 'اليوم';
    if (p === 'yesterday') return 'أمس';
    if (p === 'last_7_days') return 'آخر 7 أيام';
    if (p === 'this_month') return 'هذا الشهر';
    if (p === 'last_30_days') return 'آخر 30 يوم';
    if (p === 'custom' && range?.from) {
      return formatDateRange(range);
    }
    return 'اليوم';
  };

  const getPaymentStatusLabel = (s: string) => {
    if (s !== 'all') return getPaymentStatus(s).label;
    return 'الكل';
  };

  const getPaymentMethodLabel = (m: string) => {
    if (m === 'cod') return 'عند الاستلام (COD)';
    if (m === 'online') return 'إلكتروني (مدى/فيزا)';
    if (m === 'apple_pay') return 'Apple Pay';
    if (m === 'tamara') return 'تمارا';
    if (m === 'bank_transfer') return 'تحويل بنكي';
    return 'الكل';
  };

  const getAssigneeLabel = (a: string) => {
    if (a === 'ops_team') return 'فريق العمليات';
    if (a === 'tariq') return 'طارق عبد الله';
    if (a === 'mona') return 'منى القحطاني';
    if (a === 'unassigned') return 'غير مسند';
    return 'كل المسؤولين';
  };

  const getCustomerStatusLabel = (c: string) => {
    if (c === 'high_delivery') return 'استلام عالي (90%+)';
    if (c === 'vip') return 'عميل VIP';
    if (c === 'new') return 'عميل جديد';
    if (c === 'risky') return 'مخاطرة مرتفعة';
    return 'كل الحالات';
  };

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleOpenWhatsApp = (order: FullOrder) => {
    const liveOrderFormat: LiveOrder = {
      id: order.id,
      orderNumber: order.orderNumber,
      customerName: order.customerName,
      customerEmail: order.customerPhone,
      total: order.total,
      currency: order.currency,
      itemsCount: order.itemsCount,
      status: order.deliveryStatus === 'delivered' ? 'completed' : 'pending',
      paymentStatus: isPaymentReceived(order.paymentStatus) ? 'paid' : 'pending',
      createdAt: order.date,
    };
    setSelectedOrderForModal(liveOrderFormat);
    setIsWhatsAppOpen(true);
  };

  // Reset all filters back to default
  const handleResetFilters = () => {
    setActiveStatusId('all');
    setPeriodFilter('today');
    setSelectedDateRange({ from: new Date(), to: new Date() });
    setPaymentStatusFilter('all');
    setPaymentMethodFilter('all');
    setAssigneeFilter('all');
    setCustomerStatusFilter('all');
    setSearchQuery('');
  };

  const { activeCount: activeFilterCount, hasActive: hasActiveFilters } = useActiveFilters([
    { key: 'status', value: activeStatusId, defaultValue: 'all' },
    { key: 'period', value: periodFilter, defaultValue: 'today' },
    { key: 'paymentStatus', value: paymentStatusFilter, defaultValue: 'all' },
    { key: 'paymentMethod', value: paymentMethodFilter, defaultValue: 'all' },
    { key: 'assignee', value: assigneeFilter, defaultValue: 'all' },
    { key: 'customerStatus', value: customerStatusFilter, defaultValue: 'all' },
    { key: 'search', value: searchQuery, defaultValue: '' },
  ]);

  // Close the advanced-filters panel on an outside click, unless one of its filters is applied.
  const filtersCardRef = useRef<HTMLDivElement>(null);
  const cardFiltersApplied =
    periodFilter !== 'today' ||
    paymentStatusFilter !== 'all' ||
    paymentMethodFilter !== 'all' ||
    assigneeFilter !== 'all' ||
    customerStatusFilter !== 'all';
  useEffect(() => {
    if (!activeFilterTab || cardFiltersApplied) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (!target || filtersCardRef.current?.contains(target)) return;
      // Floating layers opened from the card (the calendar popover) live in a portal: ignore them.
      if (target.closest('[data-radix-popper-content-wrapper], [role="dialog"]')) return;
      setActiveFilterTab(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [activeFilterTab, cardFiltersApplied]);

  // Filtered orders list
  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      // 1. Status Filter (from 14 tabs)
      if (activeStatusId !== 'all') {
        const currentDef = ORDER_STATUS_DEFINITIONS.find((s) => s.id === activeStatusId);
        if (currentDef && order.deliveryStatusLabel !== currentDef.label) {
          return false;
        }
      }

      // 2. Payment Status filter
      if (paymentStatusFilter !== 'all') {
        if (order.paymentStatus !== paymentStatusFilter) return false;
      }

      // 3. Payment Method filter
      if (paymentMethodFilter !== 'all') {
        if (paymentMethodFilter === 'cod' && order.paymentMethod !== 'cod') return false;
        if (paymentMethodFilter === 'online' && order.paymentMethod !== 'online') return false;
      }

      // 4. Customer Status filter
      if (customerStatusFilter !== 'all') {
        if (customerStatusFilter === 'high_delivery' && order.deliverySuccessRate < 90) return false;
        if (customerStatusFilter === 'risky' && order.deliverySuccessRate >= 75) return false;
      }

      // 5. Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchNumber = order.orderNumber.toLowerCase().includes(q);
        const matchName = order.customerName.toLowerCase().includes(q);
        const matchPhone = order.customerPhone.includes(q);
        const matchCity = order.customerCity.toLowerCase().includes(q);
        const matchTracking = order.trackingNumber.toLowerCase().includes(q);
        if (!matchNumber && !matchName && !matchPhone && !matchCity && !matchTracking) {
          return false;
        }
      }

      return true;
    });
  }, [
    orders,
    activeStatusId,
    paymentStatusFilter,
    paymentMethodFilter,
    customerStatusFilter,
    searchQuery,
  ]);

  // Pagination (page is clamped when the filtered result shrinks)
  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pageOrders = useMemo(
    () => filteredOrders.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredOrders, safePage],
  );

  // Shared selection: select-all covers the current page, filtered-out rows are pruned
  const selection = useRowSelection({ pageRows: pageOrders, availableRows: filteredOrders, getId: getOrderId });

  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingOrder, setDeletingOrder] = useState<FullOrder | null>(null);
  const openEditOrder = (order: FullOrder) => navigate(`/orders/${order.id}/edit`);

  const handleDeleteOne = () => {
    if (!deletingOrder) return;
    const id = deletingOrder.id;
    setOrders((prev) => prev.filter((o) => o.id !== id));
    if (selection.isSelected(id)) selection.toggle(id);
    setDeletingOrder(null);
  };
  const [actionResult, setActionResult] = useState<ActionResult | null>(null);

  const stamp = () => format(new Date(), 'yyyy-MM-dd');

  const handlePrintLabels = () => {
    const result: ActionResult = { title: 'طباعة بوالص الشحن', succeeded: [], failed: [] };
    selection.selectedRows.forEach((o) => {
      const reason = labelIneligibleReason(o);
      if (reason) result.failed.push({ id: o.id, label: o.orderNumber, reason });
      else result.succeeded.push({ id: o.id, label: `${o.orderNumber} - ${o.carrierLabel} ${o.trackingNumber}` });
    });
    setActionResult(result);
  };

  const handleDeleteSelected = () => {
    const ids = selection.selectedIds;
    setOrders((prev) => prev.filter((o) => !ids.has(o.id)));
    selection.clear();
    setConfirmDeleteOpen(false);
  };

  const selectionActions: TableAction[] = [
    { id: 'print', label: 'طباعة البوالص', icon: Printer, variant: 'primary', onRun: handlePrintLabels },
    {
      id: 'export-selected',
      label: 'تصدير المحدد',
      icon: Download,
      onRun: () => exportToCsv(selection.selectedRows, ORDER_CSV_COLUMNS, `orders-selected-${stamp()}`),
    },
    { id: 'delete', label: 'حذف', icon: Trash2, variant: 'destructive', onRun: () => setConfirmDeleteOpen(true) },
  ];

  const filterActions: TableAction[] = [
    {
      id: 'export-filtered',
      label: `تصدير كل النتائج (${filteredOrders.length})`,
      icon: Download,
      onRun: () => exportToCsv(filteredOrders, ORDER_CSV_COLUMNS, `orders-filtered-${stamp()}`),
    },
  ];

  return (
    <div className="space-y-3 font-['flat-jooza'] pb-4 w-full max-w-full">
      {/* Search toolbar: first card after the page heading */}
      <DataTableToolbar
        search={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="ابحث برقم الطلب، اسم العميل، الهاتف، أو كود التتبع..."
        primaryAction={{ label: 'إنشاء طلب', icon: Plus, onClick: () => navigate('/orders/new') }}
      />

      {/* =========================================================================
          CARD 1: THE 5 MAIN FILTERS WITH IN-CARD OPTIONS BAR (بار الفلاتر المدمج داخل الكارت)
          - بدون فتح أي قوائم منسدلة (Native Selects)
          - الضغط على أي فلتر يفتح بار الخيارات داخل نفس الكارت مباشرة
          - تحديد الفترة المخصصة يستخدم مكون Calendar النقي مع captionLayout="dropdown"
      ========================================================================== */}
      <div ref={filtersCardRef} className="bg-white rounded-surface p-3 sm:p-3.5 border border-[#C5CED9] shadow-xs space-y-2.5">
        <div className="flex items-center justify-between pb-2 border-b border-[#C5CED9]">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-icon bg-[#E5F5EB] text-[#00A844] flex items-center justify-center">
              <Filter className="w-3.5 h-3.5" />
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-[#17212F] leading-tight">فلاتر الطلبات المتقدمة</h3>
              <p className="text-[10px] sm:text-[11px] text-[#526174]">تصفية فورية دقيقة بدون قوائم منسدلة منبثقة عبر بار الخيارات المدمج داخل الكارت.</p>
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

        {/* 1. Filter Category Buttons */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-1.5">
          {/* الفترة */}
          <button
            type="button"
            onClick={() => setActiveFilterTab(activeFilterTab === 'period' ? null : 'period')}
            className={cn(
              "p-2 rounded-control border text-xs font-bold transition flex items-center justify-between gap-1.5 cursor-pointer text-right",
              activeFilterTab === 'period'
                ? "bg-[#E5F5EB] border-[#00A844] text-[#007E33] shadow-xs"
                : "bg-white hover:bg-[#F1F4F7] border-[#C5CED9] text-[#17212F]"
            )}
          >
            <div className="flex items-center gap-1.5 truncate">
              <CalendarIcon className="w-3.5 h-3.5 text-[#00A844] shrink-0" />
              <span className="truncate">الفترة: <span className="font-normal text-[11px] text-[#526174]">{getPeriodLabel(periodFilter, selectedDateRange)}</span></span>
            </div>
            <ChevronDown className={cn("w-3.5 h-3.5 transition-transform shrink-0", activeFilterTab === 'period' && "rotate-180 text-[#00A844]")} />
          </button>

          {/* حالة الدفع */}
          <button
            type="button"
            onClick={() => setActiveFilterTab(activeFilterTab === 'paymentStatus' ? null : 'paymentStatus')}
            className={cn(
              "p-2 rounded-control border text-xs font-bold transition flex items-center justify-between gap-1.5 cursor-pointer text-right",
              activeFilterTab === 'paymentStatus'
                ? "bg-[#E5F5EB] border-[#00A844] text-[#007E33] shadow-xs"
                : "bg-white hover:bg-[#F1F4F7] border-[#C5CED9] text-[#17212F]"
            )}
          >
            <div className="flex items-center gap-1.5 truncate">
              <CreditCard className="w-3.5 h-3.5 text-[#00A844] shrink-0" />
              <span className="truncate">حالة الدفع: <span className="font-normal text-[11px] text-[#526174]">{getPaymentStatusLabel(paymentStatusFilter)}</span></span>
            </div>
            <ChevronDown className={cn("w-3.5 h-3.5 transition-transform shrink-0", activeFilterTab === 'paymentStatus' && "rotate-180 text-[#00A844]")} />
          </button>

          {/* طريقة الدفع */}
          <button
            type="button"
            onClick={() => setActiveFilterTab(activeFilterTab === 'paymentMethod' ? null : 'paymentMethod')}
            className={cn(
              "p-2 rounded-control border text-xs font-bold transition flex items-center justify-between gap-1.5 cursor-pointer text-right",
              activeFilterTab === 'paymentMethod'
                ? "bg-[#E5F5EB] border-[#00A844] text-[#007E33] shadow-xs"
                : "bg-white hover:bg-[#F1F4F7] border-[#C5CED9] text-[#17212F]"
            )}
          >
            <div className="flex items-center gap-1.5 truncate">
              <Wallet className="w-3.5 h-3.5 text-[#00A844] shrink-0" />
              <span className="truncate">طريقة الدفع: <span className="font-normal text-[11px] text-[#526174]">{getPaymentMethodLabel(paymentMethodFilter)}</span></span>
            </div>
            <ChevronDown className={cn("w-3.5 h-3.5 transition-transform shrink-0", activeFilterTab === 'paymentMethod' && "rotate-180 text-[#00A844]")} />
          </button>

          {/* المسؤول */}
          <button
            type="button"
            onClick={() => setActiveFilterTab(activeFilterTab === 'assignee' ? null : 'assignee')}
            className={cn(
              "p-2 rounded-control border text-xs font-bold transition flex items-center justify-between gap-1.5 cursor-pointer text-right",
              activeFilterTab === 'assignee'
                ? "bg-[#E5F5EB] border-[#00A844] text-[#007E33] shadow-xs"
                : "bg-white hover:bg-[#F1F4F7] border-[#C5CED9] text-[#17212F]"
            )}
          >
            <div className="flex items-center gap-1.5 truncate">
              <UserCheck className="w-3.5 h-3.5 text-[#00A844] shrink-0" />
              <span className="truncate">المسؤول: <span className="font-normal text-[11px] text-[#526174]">{getAssigneeLabel(assigneeFilter)}</span></span>
            </div>
            <ChevronDown className={cn("w-3.5 h-3.5 transition-transform shrink-0", activeFilterTab === 'assignee' && "rotate-180 text-[#00A844]")} />
          </button>

          {/* حالة العميل */}
          <button
            type="button"
            onClick={() => setActiveFilterTab(activeFilterTab === 'customerStatus' ? null : 'customerStatus')}
            className={cn(
              "p-2 rounded-control border text-xs font-bold transition flex items-center justify-between gap-1.5 cursor-pointer text-right col-span-2 sm:col-span-1",
              activeFilterTab === 'customerStatus'
                ? "bg-[#E5F5EB] border-[#00A844] text-[#007E33] shadow-xs"
                : "bg-white hover:bg-[#F1F4F7] border-[#C5CED9] text-[#17212F]"
            )}
          >
            <div className="flex items-center gap-1.5 truncate">
              <Users className="w-3.5 h-3.5 text-[#00A844] shrink-0" />
              <span className="truncate">حالة العميل: <span className="font-normal text-[11px] text-[#526174]">{getCustomerStatusLabel(customerStatusFilter)}</span></span>
            </div>
            <ChevronDown className={cn("w-3.5 h-3.5 transition-transform shrink-0", activeFilterTab === 'customerStatus' && "rotate-180 text-[#00A844]")} />
          </button>
        </div>

        {/* 2. In-Card Active Filter Options Bar (بار الخيارات داخل نفس الكارت) */}
        {activeFilterTab && (
          <div key={activeFilterTab} className="motion-enter p-2.5 rounded-container bg-[#F1F4F7] border border-[#C5CED9]">
            {activeFilterTab === 'period' && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold text-[#526174] ml-1">تحديد الفترة:</span>
                  {[
                    { id: 'today', label: 'اليوم' },
                    { id: 'yesterday', label: 'أمس' },
                    { id: 'last_7_days', label: 'آخر 7 أيام' },
                    { id: 'this_month', label: 'هذا الشهر' },
                    { id: 'last_30_days', label: 'آخر 30 يوم' },
                  ].map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setPeriodFilter(preset.id);
                        if (preset.id !== 'custom') {
                          const today = new Date();
                          if (preset.id === 'today') setSelectedDateRange({ from: today, to: today });
                          else if (preset.id === 'yesterday') setSelectedDateRange({ from: subDays(today, 1), to: subDays(today, 1) });
                          else if (preset.id === 'last_7_days') setSelectedDateRange({ from: subDays(today, 6), to: today });
                          else if (preset.id === 'this_month') setSelectedDateRange({ from: startOfMonth(today), to: endOfMonth(today) });
                          else if (preset.id === 'last_30_days') setSelectedDateRange({ from: subDays(today, 29), to: today });
                        }
                      }}
                      className={cn(
                        "px-2.5 py-1 text-xs font-bold rounded-control transition cursor-pointer",
                        periodFilter === preset.id
                          ? "bg-[#00A844] text-white border border-[#00A844] shadow-xs"
                          : "bg-white text-[#17212F] hover:bg-white/80 border border-[#C5CED9]"
                      )}
                    >
                      {preset.label}
                    </button>
                  ))}
                  <FloatingRangeCalendar
                    value={periodFilter === 'custom' ? selectedDateRange : undefined}
                    onApply={(range) => {
                      setSelectedDateRange(range);
                      setPeriodFilter('custom');
                    }}
                  >
                    <button
                      type="button"
                      className={cn(
                        "px-2.5 py-1 text-xs font-bold rounded-control transition cursor-pointer flex items-center gap-1.5",
                        periodFilter === 'custom'
                          ? "bg-[#00A844] text-white border border-[#00A844] shadow-xs"
                          : "bg-white text-[#17212F] hover:bg-white/80 border border-[#C5CED9]"
                      )}
                    >
                      <CalendarIcon className="w-3.5 h-3.5" />
                      <span>
                        {periodFilter === 'custom' && selectedDateRange?.from
                          ? formatDateRange(selectedDateRange)
                          : 'فترة مخصصة'}
                      </span>
                    </button>
                  </FloatingRangeCalendar>
                </div>
              </div>
            )}

            {activeFilterTab === 'paymentStatus' && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold text-[#526174] ml-1">تحديد حالة الدفع:</span>
                {[
                  { id: 'all', label: 'الكل' },
                  ...PAYMENT_STATUSES.map((p) => ({ id: p.id, label: p.label })),
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPaymentStatusFilter(opt.id)}
                    className={cn(
                      "px-3 py-1 text-xs font-bold rounded-control transition cursor-pointer",
                      paymentStatusFilter === opt.id
                        ? "bg-[#00A844] text-white border border-[#00A844] shadow-xs"
                        : "bg-white text-[#17212F] hover:bg-white/80 border border-[#C5CED9]"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {activeFilterTab === 'paymentMethod' && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold text-[#526174] ml-1">تحديد طريقة الدفع:</span>
                {[
                  { id: 'all', label: 'الكل' },
                  { id: 'cod', label: 'الدفع عند الاستلام (COD)' },
                  { id: 'online', label: 'الدفع الإلكتروني (مدى / فيزا)' },
                  { id: 'apple_pay', label: 'Apple Pay' },
                  { id: 'tamara', label: 'تمارا تقسيط' },
                  { id: 'bank_transfer', label: 'تحويل بنكي' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPaymentMethodFilter(opt.id)}
                    className={cn(
                      "px-3 py-1 text-xs font-bold rounded-control transition cursor-pointer",
                      paymentMethodFilter === opt.id
                        ? "bg-[#00A844] text-white border border-[#00A844] shadow-xs"
                        : "bg-white text-[#17212F] hover:bg-white/80 border border-[#C5CED9]"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {activeFilterTab === 'assignee' && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold text-[#526174] ml-1">تحديد المسؤول:</span>
                {[
                  { id: 'all', label: 'كل المسؤولين' },
                  { id: 'ops_team', label: 'فريق العمليات والتأكيد' },
                  { id: 'tariq', label: 'طارق عبد الله' },
                  { id: 'mona', label: 'منى القحطاني' },
                  { id: 'unassigned', label: 'غير مسند لأحد' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAssigneeFilter(opt.id)}
                    className={cn(
                      "px-3 py-1 text-xs font-bold rounded-control transition cursor-pointer",
                      assigneeFilter === opt.id
                        ? "bg-[#00A844] text-white border border-[#00A844] shadow-xs"
                        : "bg-white text-[#17212F] hover:bg-white/80 border border-[#C5CED9]"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {activeFilterTab === 'customerStatus' && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold text-[#526174] ml-1">تحديد حالة العميل:</span>
                {[
                  { id: 'all', label: 'كل الحالات' },
                  { id: 'high_delivery', label: 'نسبة استلام عالية (90%+)' },
                  { id: 'vip', label: 'عميل VIP متكرر' },
                  { id: 'new', label: 'عميل جديد' },
                  { id: 'risky', label: 'مخاطرة مرتفعة' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setCustomerStatusFilter(opt.id)}
                    className={cn(
                      "px-3 py-1 text-xs font-bold rounded-control transition cursor-pointer",
                      customerStatusFilter === opt.id
                        ? "bg-[#00A844] text-white border border-[#00A844] shadow-xs"
                        : "bg-white text-[#17212F] hover:bg-white/80 border border-[#C5CED9]"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* =========================================================================
          14 STATUS BUTTONS SIDE-BY-SIDE WITHOUT CONTAINER (أزرار بجوار بعضها دون حاوية)
          الكل (1) | يحتاج إلى إجراء (0) | في انتظار الدفع من المتجر (0) | جديد (0) |
          تم التأكيد (1) | قيد التجهيز (0) | مع المندوب (0) | تم التوصيل (0) |
          مؤجّل (0) | ملغي قبل الشحن (0) | رفض الاستلام (0) | مرتجع جزئي (0) |
          مرتجع كامل (0) | تم الاستبدال (0)
      ========================================================================== */}
      <div className="flex flex-wrap items-center gap-1.5 py-0.5">
        {ORDER_STATUS_DEFINITIONS.map((status) => {
          const isSelected = activeStatusId === status.id;
          const count =
            status.id === 'all' ? orders.length : orders.filter((o) => o.deliveryStatusLabel === status.label).length;

          return (
            <button
              key={status.id}
              type="button"
              onClick={() => setActiveStatusId(status.id)}
              className={`px-2.5 py-1 rounded-control text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs border ${
                isSelected
                  ? 'bg-[#00A844] text-white border-[#00A844] shadow-xs'
                  : 'bg-white text-[#17212F] hover:bg-[#F1F4F7] border-[#C5CED9] hover:border-[#AAB6C5]'
              }`}
            >
              <span>{status.label}</span>
              <span
                className={`text-[10px] min-w-[17px] h-[17px] px-1 rounded-badge flex items-center justify-center font-bold ${
                  isSelected
                    ? 'bg-white/25 text-white'
                    : count > 0
                    ? 'bg-[#E5F5EB] text-[#007E33] border border-[#00A844]/30'
                    : 'bg-[#F1F4F7] text-[#526174]'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* =========================================================================
          CARD 4: THE STANDALONE ORDERS TABLE (بطاقة الجدول المستقلة بالكامل)
          - Content-based column sizing: Short-content columns are compact, flexible column (العميل) absorbs surplus space
          - Responsive horizontal scrolling when viewport is narrower than 940px
      ========================================================================== */}
      <div className="w-full bg-white rounded-[5px] border border-[#C5CED9] shadow-xs overflow-hidden">
        {/* Table Head & Content: Content-aware sizing with responsive horizontal scrolling */}
        <div className="w-full">
          <table className="w-full text-center table-auto border-collapse">
            <thead>
              <tr className="bg-[#F1F4F7] border-b border-[#AAB6C5] text-[#17212F] text-xs font-bold">
                <th className="py-3 px-1 text-center">
                  <SelectionCheckbox
                    state={selection.headerState}
                    onChange={selection.togglePage}
                    label="تحديد كل طلبات هذه الصفحة"
                  />
                </th>
                {/* 1. رقم الطلب - content-sized */}
                <th className="py-3 px-1.5 text-center font-bold leading-tight">رقم الطلب</th>
                {/* 2. المصدر - content-sized */}
                <th className="py-3 px-1 text-center font-bold leading-tight">المصدر</th>
                {/* 3. العميل - content-sized */}
                <th className="py-3 px-1.5 text-center font-bold leading-tight">العميل</th>
                {/* 4. نسبة الاستلام - content-sized */}
                <th className="py-3 px-1.5 text-center font-bold leading-tight">نسبة الاستلام</th>
                {/* 5. المنتجات - content-sized */}
                <th className="py-3 px-1.5 text-center font-bold leading-tight">المنتجات</th>
                {/* 6. الإجمالي - content-sized */}
                <th className="py-3 px-1.5 text-center font-bold leading-tight">الإجمالي</th>
                {/* 7. حالة الدفع - content-sized */}
                <th className="py-3 px-1.5 text-center font-bold leading-tight">حالة الدفع</th>
                {/* 8. حالة التوصيل - content-sized */}
                <th className="py-3 px-1.5 text-center font-bold leading-tight">حالة التوصيل</th>
                {/* 9. شركة الشحن - content-sized */}
                <th className="py-3 px-1.5 text-center font-bold leading-tight">شركة الشحن</th>
                {/* 10. إجراءات - content-sized */}
                <th className="py-3 px-1 text-center font-bold leading-tight">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#C5CED9] text-xs">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-12 text-center text-[#526174]">
                    <div className="flex flex-col items-center justify-center gap-2 mx-auto">
                      <AlertCircle className="w-6 h-6 text-[#68778A]" />
                      <span>لا توجد طلبات مطابقة للفلاتر المحددة حالياً.</span>
                      <button
                        onClick={handleResetFilters}
                        className="text-xs text-[#00A844] font-bold hover:underline cursor-pointer"
                      >
                        عرض جميع الطلبات
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                pageOrders.map((order) => {


                  return (
                    <React.Fragment key={order.id}>
                    <tr
                      aria-selected={selection.isSelected(order.id)}
                      className={cn(
                        'transition-colors group cursor-default',
                        selection.isSelected(order.id)
                          ? selectedRowClass
                          : isExpanded(order.id)
                            ? 'bg-[#E5F5EB] [&>td:first-child]:shadow-[inset_-3px_0_0_#00A844]'
                            : 'hover:bg-[#F1F4F7]/60',
                      )}
                    >
                      <td className="py-3 px-1 text-center align-middle">
                        <SelectionCheckbox
                          state={selection.isSelected(order.id)}
                          onChange={() => selection.toggle(order.id)}
                          label={`تحديد الطلب ${order.orderNumber}`}
                        />
                      </td>
                      {/* 1. رقم الطلب */}
                      <td className="py-3 px-1 text-center align-middle">
                        <div className="flex items-center justify-center gap-1 mx-auto">
                          <span className="font-bold text-[#17212F] font-mono text-[11px]">
                            {order.orderNumber}
                          </span>
                          <button
                            onClick={() => handleCopy(order.orderNumber, order.id)}
                            title="نسخ رقم الطلب"
                            className="p-0.5 hover:bg-[#F1F4F7] text-[#68778A] hover:text-[#17212F] rounded-icon transition cursor-pointer"
                          >
                            {copiedId === order.id ? (
                              <Check className="w-3 h-3 text-[#00A844]" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                        <span className="text-[10px] text-[#526174] block text-center">
                          {order.date}
                        </span>
                      </td>

                      {/* 2. المصدر */}
                      <td className="py-3 px-1 text-center align-middle">
                        {renderSourceIcon(order.source, order.sourceLabel)}
                      </td>

                      {/* 3. العميل (اسم ثنائي فقط) */}
                      <td className="py-3 px-1.5 text-center align-middle whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => toggleExpanded(order.id, 'customer')}
                          aria-expanded={isExpanded(order.id, 'customer')}
                          aria-controls={"row-details-" + order.id}
                          title="عرض بيانات العميل"
                          className="motion-micro inline-flex items-center gap-1 px-1.5 py-0.5 rounded-control hover:bg-[#F1F4F7] cursor-pointer"
                        >
                          <span className="text-right">
                            <span className="font-bold text-[#17212F] text-xs block">
                              {formatTwoPartName(order.customerName)}
                            </span>
                          </span>
                          <ChevronDown
                            className={cn(
                              'w-3.5 h-3.5 text-[#526174] shrink-0 transition-transform duration-200',
                              isExpanded(order.id, 'customer') && 'rotate-180 text-[#00A844]',
                            )}
                          />
                        </button>
                      </td>

                      {/* 4. نسبة الاستلام (دائرة دون نصوص وبها النسبة داخلها) */}
                      <td className="py-3 px-0.5 text-center align-middle whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => toggleExpanded(order.id, 'delivery')}
                          aria-expanded={isExpanded(order.id, 'delivery')}
                          aria-controls={"row-details-" + order.id}
                          title="عرض تفاصيل نسبة الاستلام"
                          className="motion-micro inline-flex items-center gap-0.5 px-1 py-0.5 rounded-control hover:bg-[#F1F4F7] cursor-pointer"
                        >
                          {renderRateCircle(order.deliverySuccessRate)}
                          <ChevronDown
                            className={cn(
                              'w-3.5 h-3.5 text-[#526174] shrink-0 transition-transform duration-200',
                              isExpanded(order.id, 'delivery') && 'rotate-180 text-[#00A844]',
                            )}
                          />
                        </button>
                      </td>

                      {/* 5. المنتجات */}
                      <td className="py-3 px-1 text-center align-middle whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => toggleExpanded(order.id, 'products')}
                          aria-expanded={isExpanded(order.id, 'products')}
                          aria-controls={"row-details-" + order.id}
                          title={order.itemsSummary}
                          className="motion-micro inline-flex items-center gap-1 px-1.5 py-0.5 rounded-control hover:bg-[#F1F4F7] cursor-pointer"
                        >
                          <span className="font-bold text-[#17212F] text-xs">
                            {order.itemsCount === 1 ? '1 منتج' : `${order.itemsCount} منتجات`}
                          </span>
                          <ChevronDown
                            className={cn(
                              'w-3.5 h-3.5 text-[#526174] shrink-0 transition-transform duration-200',
                              isExpanded(order.id, 'products') && 'rotate-180 text-[#00A844]',
                            )}
                          />
                        </button>
                      </td>

                      {/* 6. الإجمالي */}
                      <td className="py-3 px-1 text-center align-middle">
                        <span className="font-bold text-[#17212F] text-xs block text-center">
                          {order.total.toLocaleString()} {order.currency}
                        </span>
                      </td>

                      {/* 7. حالة الدفع */}
                      <td className="py-3 px-1 text-center align-middle whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => toggleExpanded(order.id, 'payment')}
                          aria-expanded={isExpanded(order.id, 'payment')}
                          aria-controls={"row-details-" + order.id}
                          title="تغيير حالة الدفع"
                          className="motion-micro inline-flex items-center gap-1 px-1 py-0.5 rounded-control hover:bg-[#F1F4F7] cursor-pointer"
                        >
                          <StableBadge
                            label={getPaymentStatus(order.paymentStatus).label}
                            labels={PAYMENT_LABELS}
                            colorClass={textColorOf(getPaymentStatus(order.paymentStatus).solid)}
                          />
                          <ChevronDown
                            className={cn(
                              'w-3.5 h-3.5 text-[#526174] shrink-0 transition-transform duration-200',
                              isExpanded(order.id, 'payment') && 'rotate-180 text-[#00A844]',
                            )}
                          />
                        </button>
                      </td>

                      {/* 8. حالة التوصيل */}
                      <td className="py-3 px-1 text-center align-middle whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => toggleExpanded(order.id, 'shipping')}
                          aria-expanded={isExpanded(order.id, 'shipping')}
                          aria-controls={"row-details-" + order.id}
                          title="تغيير حالة التوصيل"
                          className="motion-micro inline-flex items-center gap-1 px-1 py-0.5 rounded-control hover:bg-[#F1F4F7] cursor-pointer"
                        >
                          <StableBadge
                            label={order.deliveryStatusLabel}
                            labels={ORDER_STATUS_DEFINITIONS.map((d) => d.label)}
                            colorClass={getDeliveryTextColor(order.deliveryStatusLabel)}
                          />
                          <ChevronDown
                            className={cn(
                              'w-3.5 h-3.5 text-[#526174] shrink-0 transition-transform duration-200',
                              isExpanded(order.id, 'shipping') && 'rotate-180 text-[#00A844]',
                            )}
                          />
                        </button>
                      </td>

                      {/* 9. شركة الشحن (اسم الشركة فقط) */}
                      <td className="py-3 px-1 text-center align-middle">
                        <span className="font-bold text-[#17212F] text-xs block text-center truncate">
                          {order.carrierLabel}
                        </span>
                      </td>

                      {/* 10. إجراءات */}
                      <td className="py-3 px-2 text-center align-middle whitespace-nowrap">
                        <div className="inline-flex items-center justify-center gap-1 mx-auto">
                          {/* تعديل */}
                          <button
                            type="button"
                            onClick={() => openEditOrder(order)}
                            title="تعديل الطلب"
                            aria-label={`تعديل الطلب ${order.orderNumber}`}
                            className="motion-micro p-1.5 rounded-icon bg-white text-[#17212F] hover:bg-[#F1F4F7] border border-[#C5CED9] cursor-pointer shrink-0"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {/* معاينة */}
                          <button
                            type="button"
                            onClick={() => setViewingOrder(order)}
                            title="معاينة الطلب"
                            aria-label={`معاينة الطلب ${order.orderNumber}`}
                            className="motion-micro p-1.5 rounded-icon bg-white text-[#17212F] hover:bg-[#F1F4F7] border border-[#C5CED9] cursor-pointer shrink-0"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          {/* حذف */}
                          <button
                            type="button"
                            onClick={() => setDeletingOrder(order)}
                            title="حذف الطلب"
                            aria-label={`حذف الطلب ${order.orderNumber}`}
                            className="motion-micro p-1.5 rounded-icon bg-white text-rose-600 hover:bg-rose-50 border border-rose-200 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                    {isExpanded(order.id) && (
                      <tr id={"row-details-" + order.id} className="bg-[#F3FAF6] [&>td]:shadow-[inset_-3px_0_0_#00A844]">
                        <td colSpan={11} className="px-3 py-2.5">
                          {/* w-0 + min-w-full: the details never widen the table columns */}
                          <div className="w-0 min-w-full">
                          {expandedRow?.panel === 'shipping' ? (
                            <div className="motion-enter w-full text-xs text-center">
                              <p className="text-[11px] text-[#526174] pb-1.5 mb-2.5 border-b border-[#00A844]/30">تغيير حالة التوصيل</p>
                              <div role="radiogroup" aria-label="حالة التوصيل" className="flex flex-wrap justify-center gap-1.5">
                                {DELIVERY_STATUSES.map((d) => {
                                  const active = order.deliveryStatusLabel === d.label;
                                  return (
                                    <button
                                      key={d.id}
                                      type="button"
                                      role="radio"
                                      aria-checked={active}
                                      onClick={() => updateDeliveryStatus(order.id, d.label)}
                                      className={cn(
                                        'motion-micro motion-press px-3 py-1.5 rounded-control text-xs font-bold border cursor-pointer inline-flex items-center gap-1.5',
                                        active ? DELIVERY_STATUS_SOLID[d.id] + ' text-white border-transparent' : 'bg-white text-[#17212F] border-[#C5CED9] hover:bg-[#F1F4F7]',
                                      )}
                                    >
                                      {active && <Check className="w-3.5 h-3.5" />}
                                      {d.label}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          ) : expandedRow?.panel === 'payment' ? (
                            <div className="motion-enter w-full text-xs text-center">
                              <p className="text-[11px] text-[#526174] pb-1.5 mb-2.5 border-b border-[#00A844]/30">تغيير حالة الدفع</p>
                              <div role="radiogroup" aria-label="حالة الدفع" className="flex flex-wrap justify-center gap-1.5">
                                {PAYMENT_STATUSES.map((p) => {
                                  const active = order.paymentStatus === p.id;
                                  return (
                                    <button
                                      key={p.id}
                                      type="button"
                                      role="radio"
                                      aria-checked={active}
                                      onClick={() => updatePaymentStatus(order.id, p.id)}
                                      className={cn(
                                        'motion-micro motion-press px-3 py-1.5 rounded-control text-xs font-bold border cursor-pointer inline-flex items-center gap-1.5',
                                        active ? p.solid + ' text-white border-transparent' : 'bg-white text-[#17212F] border-[#C5CED9] hover:bg-[#F1F4F7]',
                                      )}
                                    >
                                      {active && <Check className="w-3.5 h-3.5" />}
                                      {p.label}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          ) : expandedRow?.panel === 'products' ? (
                            <div className="motion-enter w-full text-xs text-center">
                              {/* Same layout as the other accordions: labels on top, values below, spread over the full width */}
                              <div className="grid grid-cols-[4rem_2fr_1fr_1fr_1fr_1fr] gap-x-4 text-[11px] text-[#526174] pb-2 mb-1 border-b border-[#00A844]/30">
                                {['الصورة', 'المنتج', 'المتغير', 'الكمية', 'سعر القطعة', 'الإجمالي'].map((h) => (
                                  <span key={h} className="whitespace-nowrap">{h}</span>
                                ))}
                              </div>
                              {(order.items ?? []).map((item, i) => (
                                <div
                                  key={i}
                                  className="grid grid-cols-[4rem_2fr_1fr_1fr_1fr_1fr] gap-x-4 items-center py-1.5 border-b border-[#00A844]/15 last:border-b-0"
                                >
                                  {item.image ? (
                                    <img src={item.image} alt={item.name} className="w-9 h-9 rounded-icon object-cover border border-[#C5CED9] mx-auto" />
                                  ) : (
                                    <div className="w-9 h-9 rounded-icon bg-white border border-[#C5CED9] flex items-center justify-center mx-auto" aria-hidden="true">
                                      <Package className="w-4 h-4 text-[#68778A]" />
                                    </div>
                                  )}
                                  <span className="font-bold text-[#17212F] break-words">{item.name}</span>
                                  <span className="text-[#526174]">{item.variant || '-'}</span>
                                  <span className="font-bold text-[#17212F]">{item.quantity}</span>
                                  <span className="text-[#17212F] whitespace-nowrap">{item.unitPrice.toLocaleString('en-US')} {order.currency}</span>
                                  <span className="font-bold text-[#007E33] whitespace-nowrap">{(item.unitPrice * item.quantity).toLocaleString('en-US')} {order.currency}</span>
                                </div>
                              ))}
                              {!order.items?.length && (
                                <p className="py-2 text-[#68778A]">لا توجد تفاصيل منتجات</p>
                              )}
                              {/* Notes sit under the product list, not inside its grid */}
                              <div className="mt-3">
                                <span className="block text-[11px] text-[#526174] pb-1.5 mb-1.5 border-b border-[#00A844]/30">ملاحظات الطلب</span>
                                <p data-no-tatweel className="mt-0.5 font-bold text-[#17212F] whitespace-pre-line break-words">
                                  {order.notes || <span className="font-normal text-[#68778A]">لا توجد ملاحظات</span>}
                                </p>
                              </div>
                            </div>
                          ) : (
                          <AccordionFields
                            fields={expandedRow?.panel === 'delivery'
                              ? [
                                  { label: 'نسبة الاستلام', value: order.deliverySuccessRate + '%' },
                                  { label: 'استلم', value: order.customerDeliveredOrders?.toString() },
                                  { label: 'رفض', value: order.customerRefusedOrders?.toString() },
                                  { label: 'ملغي أو قيد التنفيذ', value: order.customerOpenOrders?.toString() },
                                  { label: 'نصيحة', value: getDeliveryAdvice(order.deliverySuccessRate) },
                                ]
                              : [
                              { label: 'الاسم', value: order.customerName },
                              { label: 'الموبايل', value: order.customerPhone, ltr: true },
                              { label: 'موبايل إضافي', value: order.customerAltPhone, ltr: true },
                              { label: 'المحافظة', value: order.customerGovernorate ?? order.customerCity },
                              { label: 'العنوان بالتفصيل', value: order.customerAddress },
                                ]
                            }
                          />
                          )}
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
        </div>

        {/* Table Footer Pagination */}
        <div className="p-3.5 border-t border-[#AAB6C5] bg-[#F1F4F7] flex flex-col sm:flex-row items-center justify-between text-xs text-[#526174] gap-3">
          <span className="text-center sm:text-right">
            عرض {pageOrders.length} من أصل {filteredOrders.length} طلب
            {hasActiveFilters && <> (الإجمالي {orders.length})</>}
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
        filteredCount={filteredOrders.length}
      />

      <ConfirmDialog
        open={confirmDeleteOpen}
        destructive
        title={`حذف ${selection.count} طلب`}
        description={<>سيتم حذف {selection.count} طلب محدد نهائياً. لا يمكن التراجع عن هذا الإجراء.</>}
        confirmLabel={`حذف ${selection.count} طلب`}
        onConfirm={handleDeleteSelected}
        onCancel={() => setConfirmDeleteOpen(false)}
      />

      <ConfirmDialog
        open={deletingOrder !== null}
        destructive
        title={`حذف الطلب ${deletingOrder?.orderNumber ?? ''}`}
        description={<>سيتم حذف الطلب {deletingOrder?.orderNumber} الخاص بالعميل {deletingOrder?.customerName} نهائياً. لا يمكن التراجع عن هذا الإجراء.</>}
        confirmLabel="حذف الطلب"
        onConfirm={handleDeleteOne}
        onCancel={() => setDeletingOrder(null)}
      />

      <ActionResultDialog result={actionResult} onClose={() => setActionResult(null)} />

      {/* Order Details Drawer / Modal */}
      {orderPresence.mounted && (
        <ModalOverlay>
<div data-state={orderPresence.state} className="motion-backdrop fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 z-[100] backdrop-blur-sm">
          <div className="bg-white rounded-surface border border-[#C5CED9] shadow-2xl max-w-lg w-full overflow-hidden motion-dialog" data-state={orderPresence.state}>
            <div className="p-5 border-b border-[#C5CED9] flex items-center justify-between bg-[#F1F4F7]">
              <div>
                <h3 className="text-base font-bold text-[#17212F]">
                  تفاصيل الطلب {shownOrder.orderNumber}
                </h3>
                <span className="text-xs text-[#526174]">{shownOrder.date}</span>
              </div>
              <button
                onClick={() => setViewingOrder(null)}
                className="w-8 h-8 rounded-icon bg-white hover:bg-[#F1F4F7] border border-[#C5CED9] flex items-center justify-center text-[#17212F] cursor-pointer transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs text-center">
              <div className="grid grid-cols-2 gap-3 p-3 rounded-container bg-[#F1F4F7] border border-[#C5CED9]">
                <div className="text-center">
                  <span className="text-[#526174] block">العميل</span>
                  <span className="font-bold text-[#17212F] block mt-0.5">{shownOrder.customerName}</span>
                  <span className="font-mono text-[#526174] block">{shownOrder.customerPhone}</span>
                </div>
                <div className="text-center">
                  <span className="text-[#526174] block">العنوان</span>
                  <span className="font-bold text-[#17212F] block mt-0.5">{shownOrder.customerCity}</span>
                  <span className="text-[#007E33] font-bold block">نسبة الاستلام: {shownOrder.deliverySuccessRate}%</span>
                </div>
              </div>

              <div className="p-3.5 rounded-container bg-white border border-[#C5CED9] text-center">
                <span className="text-[#526174] block font-medium">المنتجات المطلوبة:</span>
                <p className="font-bold text-[#17212F] mt-1">{shownOrder.itemsSummary}</p>
                <div className="flex items-center justify-between mt-3 pt-3 border-t border-[#C5CED9]">
                  <span className="text-[#526174]">الإجمالي المستحق:</span>
                  <span className="text-base font-bold text-[#17212F]">{shownOrder.total} {shownOrder.currency}</span>
                </div>
              </div>

              <div className="flex items-center justify-between p-3 rounded-container bg-[#F1F4F7] border border-[#C5CED9]">
                <div className="text-right">
                  <span className="text-[#526174] block">شركة الشحن والتتبع</span>
                  <span className="font-bold text-[#17212F]">{shownOrder.carrierLabel}</span>
                  <span className="text-[11px] font-mono text-[#526174] block">{shownOrder.trackingNumber}</span>
                </div>
                <button
                  onClick={() => {
                    setViewingOrder(null);
                    setIsShippingOpen(true);
                  }}
                  className="px-3 py-2 bg-[#00A844] text-white rounded-control font-bold hover:bg-[#008F3A] transition cursor-pointer"
                >
                  طباعة البوليصة
                </button>
              </div>
            </div>

            <div className="p-4 border-t border-[#C5CED9] bg-[#F1F4F7] flex flex-wrap justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  const id = shownOrder.id;
                  setViewingOrder(null);
                  navigate(`/returns/new?order=${id}`);
                }}
                className="px-4 py-2 bg-white text-[#17212F] hover:bg-[#F1F4F7] border border-[#C5CED9] font-bold rounded-control cursor-pointer inline-flex items-center gap-1.5"
              >
                <Undo2 className="w-4 h-4 text-rose-600" />
                تسجيل رفض أو مرتجع أو استبدال
              </button>
              <button
                type="button"
                onClick={() => {
                  const o = shownOrder;
                  setViewingOrder(null);
                  handleOpenWhatsApp(o);
                }}
                className="px-4 py-2 bg-[#E5F5EB] text-[#007E33] hover:bg-[#d6f0de] border border-[#00A844]/30 font-bold rounded-control cursor-pointer inline-flex items-center gap-1.5"
              >
                <SiWhatsapp className="w-4 h-4" />
                إرسال تأكيد واتساب
              </button>
              <button
                onClick={() => setViewingOrder(null)}
                className="px-4 py-2 bg-white text-[#17212F] hover:bg-[#F1F4F7] border border-[#C5CED9] font-bold rounded-control transition cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
</ModalOverlay>
      )}

      {/* WhatsApp Modal */}
      <WhatsAppConfirmModal
        isOpen={isWhatsAppOpen}
        onClose={() => setIsWhatsAppOpen(false)}
        order={selectedOrderForModal}
      />

      {/* Shipping Modal */}
      <ShippingCarriersModal
        isOpen={isShippingOpen}
        onClose={() => setIsShippingOpen(false)}
      />
    </div>
  );
};

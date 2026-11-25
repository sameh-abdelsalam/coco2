import React, { useMemo, useState } from 'react';
import { AlertTriangle, CalendarDays, ChevronDown, Download, MessageSquareText, ShoppingCart, Trash2 } from 'lucide-react';
import { SiWhatsapp } from 'react-icons/si';
import type { DateRange } from 'react-day-picker';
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
import { Switch } from '@/components/ui/switch';
import { FloatingRangeCalendar, formatDateRange } from '@/components/ui/floating-range-calendar';
import { useCollection } from '@/lib/collection';
import {
  CART_STATUSES,
  WHATSAPP_CONNECTED,
  abandonedCartsStore,
  cartValue,
  recoverySettingsStore,
  type AbandonedCart,
  type CartStatus,
  type RecoverySettings,
} from '@/lib/abandoned-carts-store';
import { discountStateOf, discountValueLabel, discountsStore } from '@/lib/discounts-store';

const money = (n: number) => `${n.toLocaleString('en-US')} ج.م`;
const getCartId = (c: AbandonedCart) => c.id;
const statusOf = (id: CartStatus) => CART_STATUSES.find((s) => s.id === id)!;

const PERIODS = [
  { id: 'today', label: 'اليوم', days: 1 },
  { id: '7', label: 'آخر 7 أيام', days: 7 },
  { id: '30', label: 'آخر 30 يومًا', days: 30 },
  { id: 'all', label: 'كل الفترات', days: 0 },
] as const;
type PeriodId = (typeof PERIODS)[number]['id'] | 'custom';

const activityLabel = (iso: string) =>
  new Date(iso).toLocaleString('ar-EG', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });

const waLink = (phone: string) => {
  const digits = phone.replace(/\D/g, '');
  return `https://wa.me/${digits.startsWith('0') && digits.length === 11 ? '2' + digits : digits}`;
};

const inputCls =
  'motion-micro h-10 w-full px-3 rounded-control border border-[#C5CED9] bg-white text-sm text-[#17212F] placeholder:text-[#68778A] focus:outline-none focus:border-[#00A844] focus:ring-1 focus:ring-[#00A844] disabled:bg-[#F1F4F7] disabled:cursor-not-allowed';

const Stat: React.FC<{ label: string; value: React.ReactNode; sub?: string; tone?: string }> = ({ label, value, sub, tone }) => (
  <div className="rounded-container bg-[#F7F9FB] border border-[#E1E7EE] p-3 text-center">
    <span className="block text-[11px] text-[#526174] pb-1.5 mb-1.5 border-b border-[#00A844]/20">{label}</span>
    <span className={cn('block text-lg font-bold text-[#17212F]', tone)}>{value}</span>
    {sub && <span className="block text-[11px] font-bold text-[#526174] mt-0.5">{sub}</span>}
  </div>
);

const DEFAULT_FIRST = 'مرحبًا {name}، لاحظنا أنك تركت منتجات في سلتك في {store}. أكمل طلبك من هنا: {link}';
const DEFAULT_SECOND = 'مرحبًا {name}، ما زالت منتجاتك محجوزة لك في {store}. أكمل طلبك الآن: {link}';

export const AbandonedCartsPage: React.FC = () => {
  const [carts, setCarts] = useCollection(abandonedCartsStore);
  const [discounts] = useCollection(discountsStore);
  const [settingsList] = useCollection(recoverySettingsStore);
  const saved = settingsList[0];

  const [period, setPeriod] = useState<PeriodId>('30');
  const [customRange, setCustomRange] = useState<DateRange | undefined>();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'all' | CartStatus>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<AbandonedCart | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  // Message settings draft
  const [draft, setDraft] = useState<RecoverySettings>(saved);
  const [savedNote, setSavedNote] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const activeCoupons = discounts.filter((d) => discountStateOf(d) === 'active');

  const inPeriod = (c: AbandonedCart) => {
    const t = new Date(c.lastActivity).getTime();
    if (period === 'custom') {
      if (!customRange?.from) return true;
      const from = new Date(customRange.from).setHours(0, 0, 0, 0);
      const to = new Date(customRange.to ?? customRange.from).setHours(23, 59, 59, 999);
      return t >= from && t <= to;
    }
    const days = PERIODS.find((p) => p.id === period)!.days;
    if (!days) return true;
    const start = days === 1 ? new Date().setHours(0, 0, 0, 0) : Date.now() - days * 86400_000;
    return t >= start;
  };

  const periodCarts = useMemo(() => carts.filter(inPeriod), [carts, period, customRange]); // eslint-disable-line react-hooks/exhaustive-deps

  // Summary for the period
  const sum = (list: AbandonedCart[]) => list.reduce((s, c) => s + cartValue(c), 0);
  const stillAbandoned = periodCarts.filter((c) => c.status === 'abandoned');
  const byWhatsApp = periodCarts.filter((c) => c.status === 'recovered_whatsapp');
  const bySelf = periodCarts.filter((c) => c.status === 'recovered_self');
  const recovered = [...byWhatsApp, ...bySelf];
  const recoveryRate = periodCarts.length ? Math.round((recovered.length / periodCarts.length) * 100) : 0;

  const { activeCount: activeFilterCount } = useActiveFilters([
    { key: 'tab', value: activeTab, defaultValue: 'all' },
    { key: 'period', value: period, defaultValue: '30' },
    { key: 'search', value: searchQuery, defaultValue: '' },
  ]);
  const handleResetFilters = () => {
    setActiveTab('all');
    setPeriod('30');
    setCustomRange(undefined);
    setSearchQuery('');
  };

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return periodCarts.filter((c) => {
      if (activeTab !== 'all' && c.status !== activeTab) return false;
      if (q && !c.customerName.toLowerCase().includes(q) && !c.phone.includes(q.replace(/\D/g, '') || '\u0000')) return false;
      return true;
    });
  }, [periodCarts, activeTab, searchQuery]);

  const selection = useRowSelection({ pageRows: filtered, availableRows: filtered, getId: getCartId });

  const csvColumns: CsvColumn<AbandonedCart>[] = [
    { header: 'العميل', value: (c) => c.customerName },
    { header: 'الموبايل', value: (c) => c.phone },
    { header: 'القيمة', value: (c) => cartValue(c) },
    { header: 'المصدر', value: (c) => c.source ?? '' },
    { header: 'آخر نشاط', value: (c) => activityLabel(c.lastActivity) },
    { header: 'الحالة', value: (c) => statusOf(c.status).label },
  ];
  const stamp = () => new Date().toISOString().slice(0, 10);
  const selectionActions: TableAction[] = [
    { id: 'export', label: 'تصدير المحدد', icon: Download, variant: 'primary', onRun: () => exportToCsv(selection.selectedRows, csvColumns, `carts-selected-${stamp()}`) },
    { id: 'delete', label: 'حذف', icon: Trash2, variant: 'destructive', onRun: () => setConfirmBulkDelete(true) },
  ];
  const filterActions: TableAction[] = [
    { id: 'export-filtered', label: `تصدير كل النتائج (${filtered.length})`, icon: Download, onRun: () => exportToCsv(filtered, csvColumns, `carts-filtered-${stamp()}`) },
  ];

  const tabCount = (id: 'all' | CartStatus) => (id === 'all' ? periodCarts.length : periodCarts.filter((c) => c.status === id).length);

  const setMessage = (which: 'first' | 'second', patch: Partial<RecoverySettings['first']>) =>
    setDraft((d) => ({ ...d, [which]: { ...d[which], ...patch } }));

  const saveSettings = () => {
    recoverySettingsStore.update('default', draft);
    setSavedNote(true);
    setTimeout(() => setSavedNote(false), 2000);
  };

  const chip = (active: boolean) =>
    cn(
      'motion-micro px-3 py-1.5 rounded-control text-xs font-bold border cursor-pointer inline-flex items-center gap-1.5',
      active ? 'bg-[#00A844] text-white border-transparent' : 'bg-white text-[#17212F] border-[#C5CED9] hover:bg-[#F1F4F7]',
    );

  return (
    <div className="space-y-3 pb-4 w-full max-w-full">
      {/* Summary */}
      <section className="motion-enter bg-white rounded-surface border border-[#C5CED9] shadow-xs p-4 sm:p-5 space-y-4">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-icon bg-[#E5F5EB] text-[#00A844] flex items-center justify-center shrink-0">
              <ShoppingCart className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#17212F]">الملخص</h2>
              <p className="text-xs text-[#526174] mt-0.5">تُحسب الأرقام من كل السلات التي سُجّلت في الفترة المحددة.</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {PERIODS.map((p) => (
              <button key={p.id} type="button" onClick={() => setPeriod(p.id)} className={chip(period === p.id)}>
                {p.label}
              </button>
            ))}
            <FloatingRangeCalendar
              value={period === 'custom' ? customRange : undefined}
              onApply={(r) => {
                setCustomRange(r);
                setPeriod('custom');
              }}
            >
              <button type="button" className={chip(period === 'custom')}>
                <CalendarDays className="w-3.5 h-3.5" />
                {period === 'custom' && customRange?.from ? formatDateRange(customRange) : 'فترة مخصصة'}
              </button>
            </FloatingRangeCalendar>
          </div>
        </header>
        <div className="motion-stagger grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2">
          <Stat label="سلات سُجّلت" value={periodCarts.length} />
          <Stat label="ما زالت متروكة" value={stillAbandoned.length} sub={money(sum(stillAbandoned))} tone="text-amber-600" />
          <Stat label="عادت وتحولت إلى طلب" value={recovered.length} sub={money(sum(recovered))} tone="text-[#007E33]" />
          <Stat label="نسبة الاسترجاع" value={`${recoveryRate}%`} tone="text-[#007E33]" />
          <Stat label="عادت بعد رسالة واتساب" value={byWhatsApp.length} sub={money(sum(byWhatsApp))} />
          <Stat label="عادت تلقائيًا" value={bySelf.length} sub={money(sum(bySelf))} />
        </div>
      </section>

      <DataTableToolbar search={searchQuery} onSearchChange={setSearchQuery} searchPlaceholder="ابحث باسم العميل أو رقم الموبايل..." />

      {/* Status tabs */}
      <div className="flex flex-wrap items-center gap-1.5 py-0.5">
        {[{ id: 'all' as const, label: 'الكل' }, ...CART_STATUSES].map((t) => {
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

      {/* Carts table */}
      <div className="w-full bg-white rounded-[5px] border border-[#C5CED9] shadow-xs overflow-hidden">
        <table className="w-full text-center table-auto border-collapse">
          <thead>
            <tr className="bg-[#F1F4F7] border-b border-[#AAB6C5] text-[#17212F] text-xs font-bold">
              <th className="py-3 px-1 text-center">
                <SelectionCheckbox state={selection.headerState} onChange={selection.togglePage} label="تحديد كل السلات" />
              </th>
              {['العميل', 'الموبايل', 'القيمة', 'المصدر', 'آخر نشاط', 'الحالة', 'إجراءات'].map((h) => (
                <th key={h} className="py-3 px-1.5 text-center font-bold leading-tight">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#C5CED9] text-xs">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-12 text-center text-[#526174]">
                  لا توجد سلات متروكة في هذه الفترة.
                </td>
              </tr>
            ) : (
              filtered.map((c) => {
                const expanded = expandedId === c.id;
                const st = statusOf(c.status);
                return (
                  <React.Fragment key={c.id}>
                    <tr
                      aria-selected={selection.isSelected(c.id)}
                      className={cn(
                        'transition-colors cursor-default',
                        selection.isSelected(c.id)
                          ? selectedRowClass
                          : expanded
                            ? 'bg-[#E5F5EB] [&>td:first-child]:shadow-[inset_-3px_0_0_#00A844]'
                            : 'hover:bg-[#F1F4F7]/60',
                      )}
                    >
                      <td className="py-3 px-1 align-middle">
                        <SelectionCheckbox state={selection.isSelected(c.id)} onChange={() => selection.toggle(c.id)} label={`تحديد سلة ${c.customerName}`} />
                      </td>
                      <td className="py-3 px-1.5 align-middle font-bold text-[#17212F]">{c.customerName}</td>
                      <td className="py-3 px-1.5 align-middle font-mono text-[#526174] whitespace-nowrap" dir="ltr">
                        {c.phone}
                      </td>
                      <td className="py-3 px-1 align-middle whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setExpandedId(expanded ? null : c.id)}
                          aria-expanded={expanded}
                          title="عرض محتوى السلة"
                          className="motion-micro inline-flex items-center gap-1 px-1.5 py-0.5 rounded-control hover:bg-[#F1F4F7] cursor-pointer"
                        >
                          <span className="font-bold text-[#17212F]">{money(cartValue(c))}</span>
                          <ChevronDown className={cn('w-3.5 h-3.5 text-[#526174] transition-transform duration-200', expanded && 'rotate-180 text-[#00A844]')} />
                        </button>
                      </td>
                      <td className="py-3 px-1.5 align-middle text-[#526174]">{c.source ?? 'غير معروف'}</td>
                      <td className="py-3 px-1.5 align-middle text-[#526174] whitespace-nowrap">{activityLabel(c.lastActivity)}</td>
                      <td className={cn('py-3 px-1.5 align-middle font-bold leading-tight', st.color)}>{st.label}</td>
                      <td className="py-3 px-2 align-middle whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <a
                            href={waLink(c.phone)}
                            target="_blank"
                            rel="noreferrer"
                            title="مراسلة العميل عبر واتساب"
                            aria-label={`مراسلة ${c.customerName} عبر واتساب`}
                            className="motion-micro p-1.5 rounded-icon bg-[#E5F5EB] text-[#25D366] hover:bg-[#D6F0DE] border border-[#00A844]/30"
                          >
                            <SiWhatsapp className="w-3.5 h-3.5" />
                          </a>
                          <button
                            type="button"
                            onClick={() => setDeleting(c)}
                            title="حذف السلة"
                            aria-label={`حذف سلة ${c.customerName}`}
                            className="motion-micro p-1.5 rounded-icon bg-white text-rose-600 hover:bg-rose-50 border border-rose-200 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                    {expanded && (
                      <tr className="bg-[#F3FAF6] [&>td]:shadow-[inset_-3px_0_0_#00A844]">
                        <td colSpan={8} className="px-3 py-2.5">
                          <div className="w-0 min-w-full">
                            <div className="motion-enter w-full text-xs text-center">
                              <div className="grid grid-cols-[2fr_1.5fr_1fr_1fr_1fr] gap-x-4 text-[11px] text-[#526174] pb-2 mb-1 border-b border-[#00A844]/30">
                                {['المنتج', 'المتغير', 'الكمية', 'سعر القطعة', 'الإجمالي'].map((h) => (
                                  <span key={h}>{h}</span>
                                ))}
                              </div>
                              {c.items.map((it, i) => (
                                <div key={i} className="grid grid-cols-[2fr_1.5fr_1fr_1fr_1fr] gap-x-4 items-center py-1.5 border-b border-[#00A844]/15 last:border-b-0">
                                  <span className="font-bold text-[#17212F]">{it.name}</span>
                                  <span className="text-[#526174]">{it.variant || '-'}</span>
                                  <span className="font-bold">{it.quantity}</span>
                                  <span>{money(it.unitPrice)}</span>
                                  <span className="font-bold text-[#007E33]">{money(it.unitPrice * it.quantity)}</span>
                                </div>
                              ))}
                              {c.orderNumber && (
                                <p className="mt-2 text-[#526174]">
                                  تحوّلت إلى الطلب <span className="font-bold font-mono text-[#17212F]">{c.orderNumber}</span>
                                </p>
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
      </div>

      {/* WhatsApp recovery messages */}
      <section className="motion-enter bg-white rounded-surface border border-[#C5CED9] shadow-xs p-4 sm:p-5 space-y-4">
        <header className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-icon bg-[#E5F5EB] text-[#25D366] flex items-center justify-center shrink-0">
            <SiWhatsapp className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#17212F]">رسائل واتساب لاسترجاع السلة</h2>
            <p className="text-xs text-[#526174] mt-0.5 leading-relaxed">
              تُرسل من رقم واتساب المتجر المربوط، وتتوقف إذا طلب العميل أو أرسل كلمة «إيقاف». يجب أن يكون رقم واتساب مربوطًا ومفعّلًا.
            </p>
          </div>
        </header>

        {!WHATSAPP_CONNECTED && (
          <div role="note" className="flex items-start gap-2 p-3 rounded-container bg-amber-50 border border-amber-300 text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>واتساب غير مربوط بعد، لذلك المفاتيح متوقفة. اربط رقم واتساب المتجر ثم عد إلى هنا لتشغيل الرسائل.</span>
          </div>
        )}

        <Switch
          checked={draft.enabled}
          onChange={(v) => setDraft((d) => ({ ...d, enabled: v }))}
          disabled={!WHATSAPP_CONNECTED}
          label="تشغيل الرسائل"
          description="تُرسل الرسالتان تلقائيًا لكل سلة متروكة بحسب التوقيت المحدد."
          className="p-3 rounded-container bg-[#F7F9FB] border border-[#E1E7EE]"
        />

        {(['first', 'second'] as const).map((which) => {
          const m = draft[which];
          const isSecond = which === 'second';
          return (
            <div key={which} className="rounded-container border border-[#C5CED9] p-3 space-y-3">
              <h3 className="text-xs font-bold text-[#17212F] flex items-center gap-1.5 pb-1.5 border-b border-[#00A844]/30">
                <MessageSquareText className="w-4 h-4 text-[#00A844]" />
                {isSecond ? 'الرسالة الثانية' : 'الرسالة الأولى'}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-[14rem_1fr] gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-bold text-[#526174]">تُرسل بعد آخر نشاط بـ</span>
                  <div className="relative">
                    <input
                      value={String(m.delayMinutes)}
                      onChange={(e) => setMessage(which, { delayMinutes: Number(e.target.value.replace(/\D/g, '')) || 0 })}
                      inputMode="numeric"
                      className={cn(inputCls, 'pl-14')}
                    />
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#526174]">دقيقة</span>
                  </div>
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-bold text-[#526174]">نص الرسالة</span>
                  <textarea
                    value={m.text}
                    onChange={(e) => setMessage(which, { text: e.target.value })}
                    rows={3}
                    placeholder={isSecond ? DEFAULT_SECOND : DEFAULT_FIRST}
                    className={cn(inputCls, 'h-auto py-2 resize-y leading-relaxed')}
                  />
                  <span className="text-[11px] text-[#68778A]">
                    {isSecond
                      ? 'يُضاف سطر الخصم تلقائيًا في نهاية النص، فلا داعي لكتابة {coupon}. '
                      : 'اتركه فارغًا لاستخدام النص الجاهز. '}
                    يمكنك استخدام: <span dir="ltr" className="font-mono">{'{name} {store} {link}'}</span>
                  </span>
                </label>
              </div>

              {isSecond && (
                <div className="space-y-2">
                  <Switch
                    checked={draft.sendCoupon}
                    onChange={(v) => setDraft((d) => ({ ...d, sendCoupon: v, couponId: v ? d.couponId ?? activeCoupons[0]?.id : d.couponId }))}
                    disabled={!WHATSAPP_CONNECTED}
                    label="إرسال كود خصم مع الرسالة الثانية"
                    description="عند تشغيله تختار كودًا من أكواد الخصم، وتُعدَّل الرسالة تلقائيًا لتخبر العميل بالخصم وقيمته."
                    className="p-3 rounded-container bg-[#F7F9FB] border border-[#E1E7EE]"
                  />
                  {draft.sendCoupon && (
                    <div role="radiogroup" aria-label="كود الخصم" className="motion-enter flex flex-wrap gap-1.5">
                      {activeCoupons.length === 0 ? (
                        <span className="text-xs text-[#68778A]">لا توجد أكواد خصم نشطة. أضف كودًا من صفحة أكواد الخصم.</span>
                      ) : (
                        activeCoupons.map((d) => (
                          <button key={d.id} type="button" role="radio" aria-checked={draft.couponId === d.id} onClick={() => setDraft((s) => ({ ...s, couponId: d.id }))} className={chip(draft.couponId === d.id)}>
                            <span className="font-mono" dir="ltr">{d.code}</span>
                            <span className="opacity-80">({discountValueLabel(d)})</span>
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        <div className="flex items-center justify-end gap-3">
          {savedNote && <span className="motion-enter text-xs font-bold text-[#007E33]">تم حفظ الإعدادات.</span>}
          <button
            type="button"
            onClick={saveSettings}
            disabled={!dirty}
            className="motion-micro motion-press px-6 py-2.5 bg-[#00A844] text-white hover:bg-[#008F3A] text-sm font-bold rounded-control cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            حفظ إعدادات الرسائل
          </button>
        </div>
      </section>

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
        title={`حذف ${selection.count} سلة`}
        description={<>سيتم حذف {selection.count} سلة محددة من القائمة نهائياً. لا يمكن التراجع عن هذا الإجراء.</>}
        confirmLabel={`حذف ${selection.count} سلة`}
        onConfirm={() => {
          const ids = selection.selectedIds;
          setCarts((prev) => prev.filter((c) => !ids.has(c.id)));
          selection.clear();
          setConfirmBulkDelete(false);
        }}
        onCancel={() => setConfirmBulkDelete(false)}
      />
      <ConfirmDialog
        open={deleting !== null}
        destructive
        title={`حذف سلة ${deleting?.customerName ?? ''}`}
        description={<>سيتم حذف هذه السلة من القائمة نهائياً. لا يمكن التراجع عن هذا الإجراء.</>}
        confirmLabel="حذف السلة"
        onConfirm={() => {
          if (!deleting) return;
          const id = deleting.id;
          setCarts((prev) => prev.filter((c) => c.id !== id));
          if (selection.isSelected(id)) selection.toggle(id);
          setDeleting(null);
        }}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
};

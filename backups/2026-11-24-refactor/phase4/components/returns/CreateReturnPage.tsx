import React, { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { cn } from 'cn';
import { useCollection } from '@/lib/collection';
import { ordersStore } from '@/lib/orders-store';
import { productsStore } from '@/lib/products-store';
import { isPaymentReceived } from '@/lib/payment-status';
import { MoneyInput } from '@/components/shipping/ShippingPolicies';
import {
  MONEY_STATUSES,
  RETURN_STATUSES,
  RETURN_TYPES,
  customerBalance,
  defaultMoneyStatus,
  returnsStore,
  saveReturnCase,
  suggestShipping,
  type ItemCondition,
  type MoneyStatus,
  type ReturnStatus,
  type ReturnType,
} from '@/lib/returns-store';
import type { FullOrder } from '@/types';

const inputCls =
  'motion-micro h-10 w-full px-3 rounded-control border border-[#C5CED9] bg-white text-sm text-[#17212F] placeholder:text-[#68778A] focus:outline-none focus:border-[#00A844] focus:ring-1 focus:ring-[#00A844]';
const money = (n: number) => `${Math.abs(n).toLocaleString('en-US')} ج.م`;

const Step: React.FC<{ n: number; title: string; hint: string; children: React.ReactNode; className?: string }> = ({ n, title, hint, children, className }) => (
  <section className={cn('motion-enter relative bg-white rounded-surface border border-[#C5CED9] shadow-xs p-4 sm:p-5 space-y-4', className)}>
    <header className="flex items-start gap-3">
      <span className="w-8 h-8 shrink-0 rounded-icon bg-[#00A844] text-white text-sm font-bold flex items-center justify-center">{n}</span>
      <div>
        <h2 className="text-sm sm:text-base font-bold text-[#17212F]">{title}</h2>
        <p className="text-xs text-[#526174] mt-0.5">{hint}</p>
      </div>
    </header>
    {children}
  </section>
);

const Chips: React.FC<{ label: string; options: { id: string; label: string }[]; value: string; onChange: (id: string) => void }> = ({ label, options, value, onChange }) => (
  <div className="space-y-2">
    <span className="block text-xs font-bold text-[#526174]">{label}</span>
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn(
            'motion-micro motion-press px-3 py-2 rounded-control text-xs font-bold border cursor-pointer',
            value === o.id ? 'bg-[#00A844] text-white border-transparent' : 'bg-white text-[#17212F] border-[#C5CED9] hover:bg-[#F1F4F7]',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  </div>
);

interface LineDraft {
  name: string;
  variant?: string;
  ordered: number;
  unitPrice: number;
  include: boolean;
  quantity: number;
  condition: ItemCondition;
}

const linesFromOrder = (o: FullOrder | undefined, all: boolean): LineDraft[] =>
  (o?.items ?? []).map((i) => ({ name: i.name, variant: i.variant, ordered: i.quantity, unitPrice: i.unitPrice, include: all, quantity: i.quantity, condition: 'good' }));

/** Register a refusal, return or exchange from an order, or edit one when `editId` is given. */
export const CreateReturnPage: React.FC<{ editId?: string }> = ({ editId }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [orders] = useCollection(ordersStore);
  const existing = editId ? returnsStore.get(editId) : undefined;
  const fromQuery = new URLSearchParams(location.search).get('order') ?? undefined;

  const [orderId, setOrderId] = useState<string | undefined>(existing?.orderId ?? fromQuery);
  const order = orders.find((o) => o.id === orderId);
  const [orderQuery, setOrderQuery] = useState('');
  const governorate = existing?.governorate ?? order?.customerGovernorate ?? order?.customerCity ?? '';

  const [type, setType] = useState<ReturnType>(existing?.type ?? 'refusal');
  const [faultBy, setFaultBy] = useState<'customer' | 'store'>(existing?.faultBy ?? 'customer');
  const [reason, setReason] = useState(existing?.reason ?? '');
  const [lines, setLines] = useState<LineDraft[]>(() =>
    existing
      ? existing.items.map((i) => ({ ...i, ordered: i.quantity, include: true }))
      : linesFromOrder(order, true),
  );

  const suggestion = suggestShipping(type, governorate, faultBy);
  const [shippingCost, setShippingCost] = useState<number | undefined>(existing?.shippingCost);
  const [customerShare, setCustomerShare] = useState<number | undefined>(existing?.customerShare);
  const [paidByCustomer, setPaidByCustomer] = useState<number | undefined>(existing?.paidByCustomer);
  const [status, setStatus] = useState<ReturnStatus>(existing?.status ?? 'awaiting');
  const [moneyStatus, setMoneyStatus] = useState<MoneyStatus | undefined>(existing?.moneyStatus);
  const [errors, setErrors] = useState<string[]>([]);

  const chosen = lines.filter((l) => l.include && l.quantity > 0);
  const chosenValue = chosen.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  // Defaults follow the order and the default shipping method until the merchant types a value.
  const effShipping = shippingCost ?? suggestion.cost;
  const effShare = customerShare ?? suggestion.customerShare;
  const effPaid = paidByCustomer ?? (type !== 'exchange' && order && isPaymentReceived(order.paymentStatus) ? chosenValue : 0);
  const balance = customerBalance({ paidByCustomer: effPaid, customerShare: effShare });
  const effMoneyStatus = moneyStatus ?? defaultMoneyStatus(balance);

  const orderResults = useMemo(() => {
    const q = orderQuery.trim().toLowerCase();
    if (!q) return [];
    return orders.filter((o) => o.orderNumber.toLowerCase().includes(q) || o.customerName.toLowerCase().includes(q) || o.customerPhone.includes(q)).slice(0, 6);
  }, [orderQuery, orders]);

  if (editId && !existing) {
    return (
      <div className="bg-white rounded-surface border border-[#C5CED9] p-8 text-center space-y-3">
        <p className="text-sm font-bold text-[#17212F]">هذه الحالة غير موجودة. ربما حُذفت.</p>
        <button type="button" onClick={() => navigate('/returns')} className="px-4 py-2 bg-[#00A844] text-white font-bold rounded-control text-xs cursor-pointer">
          العودة إلى المرتجعات
        </button>
      </div>
    );
  }

  const pickOrder = (o: FullOrder) => {
    setOrderId(o.id);
    setOrderQuery('');
    setLines(linesFromOrder(o, type === 'refusal'));
  };

  const unitCostOf = (name: string, variant?: string) => {
    const p = productsStore.getAll().find((x) => x.name === name);
    const v = p?.variants.find((x) => x.name === variant) ?? p?.variants[0];
    return v?.costPrice ?? 0;
  };

  const handleSave = () => {
    const list: string[] = [];
    if (!existing && !order) list.push('اختر الطلب أولًا.');
    if (chosen.length === 0) list.push('اختر قطعة واحدة على الأقل.');
    if (effShare > effShipping && effShipping > 0) list.push('ما يدفعه العميل من الشحن لا يزيد على تكلفة الشحن.');
    setErrors(list);
    if (list.length) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const c = {
      id: existing?.id ?? `rt_${Date.now()}`,
      type,
      orderId: order?.id ?? existing?.orderId,
      orderNumber: order?.orderNumber ?? existing!.orderNumber,
      customerName: order?.customerName ?? existing!.customerName,
      customerPhone: order?.customerPhone ?? existing!.customerPhone,
      governorate,
      items: chosen.map(({ name, variant, quantity, unitPrice, condition }) => ({ name, variant, quantity, unitPrice, condition })),
      faultBy,
      reason: reason.trim() || undefined,
      shippingCost: effShipping,
      customerShare: effShare,
      paidByCustomer: effPaid,
      status,
      moneyStatus: effMoneyStatus,
      date: existing?.date ?? new Date().toISOString().slice(0, 10),
    };
    saveReturnCase(c, !existing, unitCostOf);
    navigate('/returns');
  };

  return (
    <div className="space-y-3 pb-8">
      {errors.length > 0 && (
        <div role="alert" className="motion-enter rounded-container border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800 space-y-1">
          <p className="font-bold">أكمل البيانات التالية قبل الحفظ:</p>
          <ul className="list-disc pr-5 space-y-0.5">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}

      <Step n={1} className="z-20" title="الطلب" hint="اختر الطلب الذي رُفض أو أُرجع أو سيُستبدل.">
        {!existing && (
          <div className="relative max-w-md">
            <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#68778A]" />
            <input value={orderQuery} onChange={(e) => setOrderQuery(e.target.value)} placeholder="ابحث برقم الطلب أو اسم العميل أو الموبايل" className={cn(inputCls, 'pr-9')} />
            {orderResults.length > 0 && (
              <ul className="motion-enter absolute z-10 mt-1 w-full bg-white border border-[#C5CED9] rounded-container shadow-lg overflow-hidden">
                {orderResults.map((o) => (
                  <li key={o.id}>
                    <button type="button" onClick={() => pickOrder(o)} className="motion-micro w-full flex items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-[#F1F4F7] cursor-pointer">
                      <span className="font-bold font-mono text-[#17212F]">{o.orderNumber}</span>
                      <span className="text-[#526174]">{o.customerName}</span>
                      <span className="font-bold">{money(o.total)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {(order || existing) && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs text-center rounded-container bg-[#F7F9FB] border border-[#E1E7EE] p-3">
            {[
              ['رقم الطلب', order?.orderNumber ?? existing?.orderNumber],
              ['العميل', order?.customerName ?? existing?.customerName],
              ['المحافظة', governorate || 'غير محددة'],
              ['الدفع', order ? (isPaymentReceived(order.paymentStatus) ? 'مدفوع' : 'غير مدفوع') : '-'],
            ].map(([l, v]) => (
              <div key={l}>
                <span className="block text-[11px] text-[#526174] pb-1 mb-1 border-b border-[#00A844]/20">{l}</span>
                <span className="font-bold text-[#17212F]">{v}</span>
              </div>
            ))}
          </div>
        )}
      </Step>

      <Step n={2} title="نوع الحالة والسبب" hint="حدد ما حدث، ومن المسؤول عنه.">
        <Chips label="النوع" options={RETURN_TYPES} value={type} onChange={(v) => setType(v as ReturnType)} />
        <p className="text-[11px] text-[#68778A] -mt-2">{RETURN_TYPES.find((t) => t.id === type)!.hint}</p>
        {type !== 'refusal' && (
          <Chips
            label="المسؤولية"
            options={[
              { id: 'customer', label: 'على العميل' },
              { id: 'store', label: 'خطأ من المتجر (عيب أو قطعة خاطئة)' },
            ]}
            value={faultBy}
            onChange={(v) => setFaultBy(v as 'customer' | 'store')}
          />
        )}
        <label className="flex flex-col gap-1.5 max-w-2xl">
          <span className="text-xs font-bold text-[#526174]">السبب (اختياري)</span>
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="مثل: المقاس غير مناسب" className={inputCls} />
        </label>
      </Step>

      <Step n={3} title="القطع" hint="اختر القطع الراجعة وكميتها، وحدد هل هي سليمة أم تالفة. التالف يُسجّل تلقائيًا في صفحة التوالف.">
        {lines.length === 0 ? (
          <p className="text-xs text-[#68778A] text-center py-3">اختر الطلب لتظهر قطعه هنا.</p>
        ) : (
          <div className="space-y-2">
            {lines.map((l, i) => (
              <div key={i} className={cn('grid grid-cols-[auto_1fr] md:grid-cols-[auto_2fr_8rem_auto] gap-3 items-center p-2.5 rounded-container border', l.include ? 'bg-[#F3FAF6] border-[#00A844]/30' : 'bg-[#F7F9FB] border-[#E1E7EE]')}>
                <input
                  type="checkbox"
                  checked={l.include}
                  onChange={(e) => setLines((prev) => prev.map((x, j) => (j === i ? { ...x, include: e.target.checked } : x)))}
                  aria-label={`إرجاع ${l.name}`}
                  className="w-4 h-4 accent-[#00A844] cursor-pointer"
                />
                <span className="text-xs">
                  <span className="font-bold text-[#17212F]">{l.name}</span>
                  {l.variant && <span className="text-[#526174]"> - {l.variant}</span>}
                  <span className="text-[#68778A]"> (في الطلب {l.ordered})</span>
                </span>
                <input
                  value={String(l.quantity)}
                  onChange={(e) => {
                    const q = Math.min(Number(e.target.value.replace(/\D/g, '')) || 0, l.ordered);
                    setLines((prev) => prev.map((x, j) => (j === i ? { ...x, quantity: q } : x)));
                  }}
                  disabled={!l.include}
                  inputMode="numeric"
                  aria-label={`الكمية الراجعة من ${l.name}`}
                  className={cn(inputCls, 'h-9 text-xs disabled:bg-[#F1F4F7]')}
                />
                <div role="radiogroup" aria-label={`حالة ${l.name}`} className="flex gap-1">
                  {(['good', 'damaged'] as const).map((cnd) => (
                    <button
                      key={cnd}
                      type="button"
                      role="radio"
                      aria-checked={l.condition === cnd}
                      disabled={!l.include}
                      onClick={() => setLines((prev) => prev.map((x, j) => (j === i ? { ...x, condition: cnd } : x)))}
                      className={cn(
                        'motion-micro px-3 py-1.5 rounded-control text-xs font-bold border cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
                        l.condition === cnd ? (cnd === 'damaged' ? 'bg-rose-600 text-white border-transparent' : 'bg-[#00A844] text-white border-transparent') : 'bg-white text-[#17212F] border-[#C5CED9]',
                      )}
                    >
                      {cnd === 'good' ? 'سليم' : 'تالف'}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Step>

      <Step n={4} title="الشحن وفلوس العميل" hint="تُحسب الأرقام تلقائيًا من طريقة الشحن الافتراضية وسياساتها، ويمكنك تعديلها.">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-bold text-[#526174]">تكلفة الشحن على المتجر</span>
            <MoneyInput value={shippingCost} onChange={setShippingCost} label="تكلفة الشحن" placeholder={String(suggestion.cost)} />
            <span className="text-[11px] text-[#68778A]">{suggestion.methodName ? `من أسعار ${suggestion.methodName}.` : 'لا توجد طريقة شحن افتراضية بأسعار.'}</span>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-bold text-[#526174]">يدفعها العميل من الشحن</span>
            <MoneyInput value={customerShare} onChange={setCustomerShare} label="ما يدفعه العميل من الشحن" placeholder={String(suggestion.customerShare)} />
            <span className="text-[11px] text-[#68778A]">حسب سياسة طريقة الشحن. خطأ المتجر مجاني للعميل.</span>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-bold text-[#526174]">دفعه العميل في القطع الراجعة</span>
            <MoneyInput value={paidByCustomer} onChange={setPaidByCustomer} label="ما دفعه العميل في القطع" placeholder={String(effPaid)} />
            <span className="text-[11px] text-[#68778A]">يُرد للعميل إذا كان قد دفع ثمنها.</span>
          </label>
        </div>

        <div className={cn('rounded-container p-3 text-center text-sm font-bold', balance > 0 ? 'bg-amber-50 text-amber-800' : balance < 0 ? 'bg-rose-50 text-rose-700' : 'bg-[#F1F4F7] text-[#526174]')}>
          {balance > 0 ? `مستحق للعميل: ${money(balance)}` : balance < 0 ? `مستحق على العميل: ${money(balance)}` : 'لا توجد مبالغ بين المتجر والعميل'}
        </div>

        <Chips label="حالة الفلوس" options={MONEY_STATUSES} value={effMoneyStatus} onChange={(v) => setMoneyStatus(v as MoneyStatus)} />
        <Chips label="حالة المرتجع" options={RETURN_STATUSES} value={status} onChange={(v) => setStatus(v as ReturnStatus)} />
      </Step>

      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={() => navigate(-1)} className="motion-micro motion-press px-5 py-2.5 bg-white text-[#17212F] hover:bg-[#F1F4F7] border border-[#C5CED9] text-sm font-bold rounded-control cursor-pointer">
          إلغاء
        </button>
        <button type="button" onClick={handleSave} className="motion-micro motion-press px-6 py-2.5 bg-[#00A844] text-white hover:bg-[#008F3A] text-sm font-bold rounded-control cursor-pointer">
          {existing ? 'حفظ التعديلات' : 'تسجيل الحالة'}
        </button>
      </div>
    </div>
  );
};

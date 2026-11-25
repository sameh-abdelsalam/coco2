import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Minus, Package, Plus, Search, Trash2, UserCheck } from 'lucide-react';
import { cn } from 'cn';
import { GovernorateSelect } from '@/components/common/GovernorateSelect';
import type { FullOrder, OrderItem } from '@/types';
import { getPaymentStatus, type PaymentStatus } from '@/lib/payment-status';
import {
  PAYMENT_CHANNELS,
  toCatalog,
  findKnownCustomer,
  getShippingPrice,
  type PaymentChannel,
} from '@/lib/order-catalog';
import { ordersStore } from '@/lib/orders-store';
import { productsStore } from '@/lib/products-store';
import { useCollection } from '@/lib/collection';

const CURRENCY = 'ج.م';
const money = (n: number) => `${Math.round(n).toLocaleString('en-US')} ${CURRENCY}`;

/** Payment statuses offered when creating an order, with a short explanation. */
const PAYMENT_OPTIONS: { id: PaymentStatus; hint: string }[] = [
  { id: 'unpaid', hint: 'لم يدفع العميل أي مبلغ، وسيدفع الطلب كاملًا للمندوب عند الاستلام.' },
  { id: 'awaiting_confirmation', hint: 'أخبرنا العميل أنه حوّل المبلغ، ونحتاج إلى التأكد من وصوله.' },
  { id: 'paid', hint: 'الطلب مدفوع بالكامل، ولن يحصّل المندوب أي مبلغ.' },
  { id: 'partially_paid', hint: 'دفع العميل جزءًا من المبلغ (عربونًا أو مصاريف الشحن). اكتب المبلغ المدفوع، وسيحصّل المندوب الباقي.' },
];

const START_STATUSES: string[] = ['جديد', 'تم التأكيد', 'قيد التجهيز'];

interface CartLine extends OrderItem {
  productId: string;
  variants: string[];
}

const inputCls =
  'motion-micro h-10 w-full px-3 rounded-control border border-[#C5CED9] bg-white text-sm text-[#17212F] placeholder:text-[#68778A] focus:outline-none focus:border-[#00A844] focus:ring-1 focus:ring-[#00A844]';

const chipCls = (active: boolean) =>
  cn(
    'motion-micro motion-press px-3 py-2 rounded-control text-xs font-bold border cursor-pointer',
    active ? 'bg-[#00A844] text-white border-transparent' : 'bg-white text-[#17212F] border-[#C5CED9] hover:bg-[#F1F4F7]',
  );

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

const Field: React.FC<{ label: string; children: React.ReactNode; className?: string }> = ({ label, children, className }) => (
  <label className={cn('flex flex-col gap-1.5', className)}>
    <span className="text-xs font-bold text-[#526174]">{label}</span>
    {children}
  </label>
);

/** Create an order, or edit one when `editId` is given. */
export const CreateOrderPage: React.FC<{ editId?: string }> = ({ editId }) => {
  const navigate = useNavigate();
  const [products] = useCollection(productsStore);
  const catalog = useMemo(() => toCatalog(products), [products]);
  const existing = editId ? ordersStore.get(editId) : undefined;
  const existingGov = existing?.customerGovernorate ?? existing?.customerCity ?? '';

  // Step 1: customer
  const [phone, setPhone] = useState(existing?.customerPhone ?? '');
  const [hasWhatsApp, setHasWhatsApp] = useState(existing?.customerHasWhatsApp ?? true);
  const [name, setName] = useState(existing?.customerName ?? '');
  const [governorate, setGovernorate] = useState(existingGov);
  const [address, setAddress] = useState(existing?.customerAddress ?? '');
  const [knownCustomer, setKnownCustomer] = useState(false);

  // Step 2: products
  const [productQuery, setProductQuery] = useState('');
  const [lines, setLines] = useState<CartLine[]>(() =>
    (existing?.items ?? []).map((it) => {
      const p = catalog.find((x) => x.name === it.name);
      const variants = p?.variants ?? [];
      return {
        ...it,
        productId: p?.id ?? it.name,
        variants: it.variant && !variants.includes(it.variant) ? [it.variant, ...variants] : variants,
      };
    }),
  );

  // Step 3: payment
  const [channel, setChannel] = useState<PaymentChannel>(
    () => PAYMENT_CHANNELS.find((c) => c.label === existing?.paymentChannel)?.id ?? 'cash',
  );
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>(existing?.paymentStatus ?? 'unpaid');
  const [partialAmount, setPartialAmount] = useState(
    existing?.paymentStatus === 'partially_paid' && existing.paidAmount ? String(existing.paidAmount) : '',
  );

  // Step 4: delivery
  const [startStatus, setStartStatus] = useState<string>(existing?.deliveryStatusLabel ?? 'جديد');
  // When editing, keep the order's current status selectable even if it is not a start status.
  const statusOptions = existing && !START_STATUSES.includes(existing.deliveryStatusLabel) ? [existing.deliveryStatusLabel, ...START_STATUSES] : START_STATUSES;

  // Step 5: shipping (auto-filled from the governorate, editable)
  const [shipping, setShipping] = useState(existing?.shippingFee !== undefined ? String(existing.shippingFee) : existingGov ? String(getShippingPrice(existingGov)) : '');
  const [shippingEdited, setShippingEdited] = useState(existing?.shippingFee !== undefined);

  const [notes, setNotes] = useState(existing?.notes ?? '');

  const [errors, setErrors] = useState<string[]>([]);

  const handlePhoneChange = (value: string) => {
    setPhone(value);
    const found = findKnownCustomer(value);
    if (found) {
      setName(found.name);
      setHasWhatsApp(found.hasWhatsApp);
      setGovernorate(found.governorate);
      setAddress(found.address);
      if (!shippingEdited) setShipping(String(getShippingPrice(found.governorate)));
      setKnownCustomer(true);
    } else if (knownCustomer) {
      setKnownCustomer(false);
    }
  };

  const handleGovernorateChange = (value: string) => {
    setGovernorate(value);
    if (!shippingEdited) setShipping(String(getShippingPrice(value)));
  };

  const searchResults = useMemo(() => {
    const q = productQuery.trim();
    if (!q) return [];
    return catalog.filter((p) => p.name.includes(q)).slice(0, 6);
  }, [productQuery, catalog]);

  const addProduct = (productId: string) => {
    const p = catalog.find((x) => x.id === productId);
    if (!p) return;
    setLines((prev) => [
      ...prev,
      { productId: p.id, name: p.name, variants: p.variants, variant: p.variants[0], quantity: 1, unitPrice: p.price, image: p.image },
    ]);
    setProductQuery('');
  };

  const updateLine = (index: number, patch: Partial<CartLine>) =>
    setLines((prev) => prev.map((l, i) => (i === index ? { ...l, ...patch } : l)));

  const productsTotal = lines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0);
  const shippingFee = Number(shipping) || 0;
  const grandTotal = productsTotal + shippingFee;
  const paidAmount =
    paymentStatus === 'paid' || paymentStatus === 'awaiting_confirmation'
      ? grandTotal
      : paymentStatus === 'partially_paid'
        ? Math.min(Number(partialAmount) || 0, grandTotal)
        : 0;
  const dueOnDelivery = Math.max(grandTotal - paidAmount, 0);

  const validate = () => {
    const list: string[] = [];
    if (!/^01\d{9}$/.test(phone.replace(/\D/g, ''))) list.push('اكتب رقم موبايل صحيحًا من 11 رقمًا يبدأ بالرقم 01.');
    if (!name.trim()) list.push('اكتب اسم العميل.');
    if (!governorate) list.push('اختر المحافظة.');
    if (!address.trim()) list.push('اكتب العنوان بالتفصيل.');
    if (!lines.length) list.push('أضف منتجًا واحدًا على الأقل.');
    if (paymentStatus === 'partially_paid' && !(Number(partialAmount) > 0)) list.push('اكتب المبلغ الذي دفعه العميل.');
    return list;
  };

  const handleSave = () => {
    const list = validate();
    setErrors(list);
    if (list.length) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const now = new Date();
    const order: FullOrder = {
      // Editing keeps the order's identity, source, carrier and history fields.
      ...existing,
      id: existing?.id ?? `ord_${now.getTime()}`,
      orderNumber: existing?.orderNumber ?? `#ORD-${String(now.getTime()).slice(-5)}`,
      date: existing?.date ?? now.toLocaleString('ar-EG'),
      source: existing?.source ?? 'direct',
      sourceLabel: existing?.sourceLabel ?? 'إدخال يدوي',
      sourceColor: existing?.sourceColor ?? '#00A844',
      customerName: name.trim(),
      customerPhone: phone.trim(),
      customerCity: governorate,
      customerGovernorate: governorate,
      customerAddress: address.trim(),
      customerHasWhatsApp: hasWhatsApp,
      deliverySuccessRate: existing?.deliverySuccessRate ?? 100,
      items: lines.map(({ name: n, variant, quantity, unitPrice, image }) => ({ name: n, variant, quantity, unitPrice, image })),
      itemsCount: lines.reduce((s, l) => s + l.quantity, 0),
      itemsSummary: lines.map((l) => l.name).join(' + '),
      total: grandTotal,
      currency: CURRENCY,
      paymentMethod: channel === 'cash' ? 'cod' : 'online',
      paymentChannel: PAYMENT_CHANNELS.find((c) => c.id === channel)?.label,
      paymentStatus,
      paymentStatusLabel: getPaymentStatus(paymentStatus).label,
      paidAmount,
      shippingFee,
      deliveryStatus: existing?.deliveryStatus ?? 'processing',
      deliveryStatusLabel: startStatus,
      notes: notes.trim() || undefined,
      carrier: existing?.carrier ?? 'bosta',
      carrierLabel: existing?.carrierLabel ?? 'بوسطة',
      trackingNumber: existing?.trackingNumber ?? '-',
    };
    if (existing) ordersStore.update(existing.id, order);
    else ordersStore.add(order);
    navigate('/orders');
  };

  if (editId && !existing) {
    return (
      <div className="bg-white rounded-surface border border-[#C5CED9] p-8 text-center space-y-3">
        <p className="text-sm font-bold text-[#17212F]">هذا الطلب غير موجود. ربما حُذف.</p>
        <button type="button" onClick={() => navigate('/orders')} className="px-4 py-2 bg-[#00A844] text-white font-bold rounded-control text-xs cursor-pointer">
          العودة إلى الطلبات
        </button>
      </div>
    );
  }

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

      {/* Step 1: customer */}
      <Step n={1} className="z-30" title="بيانات العميل" hint="إذا كان الرقم لعميل سابق، تظهر بياناته تلقائيًا.">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="رقم الموبايل">
            <input
              value={phone}
              onChange={(e) => handlePhoneChange(e.target.value)}
              inputMode="tel"
              dir="ltr"
              placeholder="01012345678"
              className={cn(inputCls, 'text-right')}
            />
          </Field>
          <Field label="اسم العميل">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="محمد أحمد" className={inputCls} />
          </Field>
        </div>

        {knownCustomer && (
          <p className="motion-enter flex items-center gap-1.5 text-xs font-bold text-[#007E33]">
            <UserCheck className="w-4 h-4" />
            عميل سابق، تمت تعبئة بياناته تلقائيًا ويمكنك تعديلها.
          </p>
        )}

        <label className="inline-flex items-center gap-2 text-xs font-bold text-[#17212F] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={hasWhatsApp}
            onChange={(e) => setHasWhatsApp(e.target.checked)}
            className="w-4 h-4 accent-[#00A844] cursor-pointer"
          />
          هذا الرقم عليه واتساب
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field label="المحافظة">
            <GovernorateSelect value={governorate} onChange={handleGovernorateChange} />
          </Field>
          <Field label="العنوان بالتفصيل" className="sm:col-span-2">
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="المنطقة، الشارع، رقم العمارة، الدور، الشقة"
              className={inputCls}
            />
          </Field>
        </div>
      </Step>

      {/* Step 2: products */}
      <Step n={2} className="z-20" title="منتجات الطلب" hint="اختر المنتجات وحدد الكمية لكل منتج.">
        <div className="relative">
          <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#68778A]" />
          <input
            value={productQuery}
            onChange={(e) => setProductQuery(e.target.value)}
            placeholder="ابحث عن منتج لإضافته"
            className={cn(inputCls, 'pr-9')}
          />
          {searchResults.length > 0 && (
            <ul className="motion-enter absolute z-10 mt-1 w-full bg-white border border-[#C5CED9] rounded-container shadow-lg overflow-hidden">
              {searchResults.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => addProduct(p.id)}
                    className="motion-micro w-full flex items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-[#F1F4F7] cursor-pointer"
                  >
                    <span className="font-bold text-[#17212F]">{p.name}</span>
                    <span className="text-[#526174]">{money(p.price)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {productQuery.trim() && searchResults.length === 0 && (
            <p className="mt-1.5 text-xs text-[#68778A]">لا يوجد منتج بهذا الاسم.</p>
          )}
        </div>

        {lines.length === 0 ? (
          <p className="text-xs text-[#68778A] text-center py-3">لم تتم إضافة منتجات بعد.</p>
        ) : (
          <div className="space-y-2">
            {lines.map((l, i) => (
              <div key={i} className="grid grid-cols-[2.5rem_1fr] sm:grid-cols-[2.5rem_2fr_1fr_auto_auto_auto] gap-2 sm:gap-3 items-center p-2 rounded-container bg-[#F7F9FB] border border-[#E1E7EE]">
                <div className="w-10 h-10 rounded-icon bg-white border border-[#C5CED9] flex items-center justify-center" aria-hidden="true">
                  <Package className="w-4 h-4 text-[#68778A]" />
                </div>
                <span className="text-xs font-bold text-[#17212F]">{l.name}</span>
                <select
                  value={l.variant}
                  onChange={(e) => updateLine(i, { variant: e.target.value })}
                  aria-label="المتغير"
                  className={cn(inputCls, 'h-9 text-xs cursor-pointer col-span-2 sm:col-span-1')}
                >
                  {l.variants.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
                <div className="inline-flex items-center gap-1" aria-label="الكمية">
                  <button
                    type="button"
                    onClick={() => updateLine(i, { quantity: Math.max(1, l.quantity - 1) })}
                    aria-label="تقليل الكمية"
                    className="motion-micro w-8 h-8 rounded-icon border border-[#C5CED9] bg-white flex items-center justify-center cursor-pointer hover:bg-[#F1F4F7]"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-8 text-center text-sm font-bold">{l.quantity}</span>
                  <button
                    type="button"
                    onClick={() => updateLine(i, { quantity: l.quantity + 1 })}
                    aria-label="زيادة الكمية"
                    className="motion-micro w-8 h-8 rounded-icon border border-[#C5CED9] bg-white flex items-center justify-center cursor-pointer hover:bg-[#F1F4F7]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
                <span className="text-xs font-bold text-[#007E33] whitespace-nowrap">{money(l.unitPrice * l.quantity)}</span>
                <button
                  type="button"
                  onClick={() => setLines((prev) => prev.filter((_, j) => j !== i))}
                  aria-label={`حذف ${l.name}`}
                  className="motion-micro w-8 h-8 rounded-icon border border-rose-200 bg-white text-rose-600 flex items-center justify-center cursor-pointer hover:bg-rose-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
        <Field label="ملاحظات الطلب">
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            placeholder="مثل: تغليف هدية، أو الاتصال قبل التوصيل"
            className={cn(inputCls, 'h-auto py-2 resize-y leading-relaxed')}
          />
        </Field>
      </Step>

      {/* Step 3: payment */}
      <Step n={3} title="الدفع" hint="اختر طريقة الدفع، وحدد هل دفع العميل أم لا.">
        <div className="space-y-2">
          <span className="text-xs font-bold text-[#526174]">طريقة الدفع</span>
          <div role="radiogroup" aria-label="طريقة الدفع" className="flex flex-wrap gap-1.5">
            {PAYMENT_CHANNELS.map((c) => (
              <button key={c.id} type="button" role="radio" aria-checked={channel === c.id} onClick={() => setChannel(c.id)} className={chipCls(channel === c.id)}>
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <span className="text-xs font-bold text-[#526174]">حالة الدفع</span>
          <div role="radiogroup" aria-label="حالة الدفع" className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {PAYMENT_OPTIONS.map((o) => {
              const active = paymentStatus === o.id;
              return (
                <button
                  key={o.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setPaymentStatus(o.id)}
                  className={cn(
                    'motion-micro text-right p-3 rounded-container border cursor-pointer',
                    active ? 'bg-[#E5F5EB] border-[#00A844]' : 'bg-white border-[#C5CED9] hover:bg-[#F7F9FB]',
                  )}
                >
                  <span className={cn('block text-sm font-bold', active ? 'text-[#007E33]' : 'text-[#17212F]')}>
                    {getPaymentStatus(o.id).label}
                  </span>
                  <span className="block text-xs text-[#526174] mt-1 leading-relaxed">{o.hint}</span>
                </button>
              );
            })}
          </div>
        </div>

        {paymentStatus === 'partially_paid' && (
          <Field label="المبلغ المدفوع" className="motion-enter max-w-xs">
            <div className="relative">
              <input
                value={partialAmount}
                onChange={(e) => setPartialAmount(e.target.value.replace(/[^\d.]/g, ''))}
                inputMode="decimal"
                placeholder="0"
                className={cn(inputCls, 'pl-12')}
              />
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#526174]">{CURRENCY}</span>
            </div>
          </Field>
        )}
      </Step>

      {/* Step 4: delivery */}
      <Step n={4} title="حالة التوصيل" hint="اختر المرحلة التي يبدأ منها الطلب.">
        <div role="radiogroup" aria-label="حالة التوصيل" className="flex flex-wrap gap-1.5">
          {statusOptions.map((s) => (
            <button key={s} type="button" role="radio" aria-checked={startStatus === s} onClick={() => setStartStatus(s)} className={chipCls(startStatus === s)}>
              {s}
            </button>
          ))}
        </div>
      </Step>

      {/* Step 5: totals */}
      <Step n={5} title="حساب الطلب" hint="راجع الحساب قبل حفظ الطلب.">
        <Field label="سعر الشحن" className="max-w-xs">
          <div className="relative">
            <input
              value={shipping}
              onChange={(e) => {
                setShipping(e.target.value.replace(/[^\d.]/g, ''));
                setShippingEdited(true);
              }}
              inputMode="decimal"
              placeholder="0"
              className={cn(inputCls, 'pl-12')}
            />
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#526174]">{CURRENCY}</span>
          </div>
          <span className="text-[11px] text-[#68778A]">يُحسب تلقائيًا حسب المحافظة، ويمكنك تغييره.</span>
        </Field>

        <dl className="rounded-container border border-[#C5CED9] divide-y divide-[#E1E7EE] text-sm">
          {[
            { label: 'المنتجات', value: productsTotal },
            { label: 'الشحن', value: shippingFee },
            { label: 'الإجمالي', value: grandTotal, strong: true },
            { label: 'المدفوع', value: paidAmount },
          ].map((row) => (
            <div key={row.label} className="flex items-center justify-between px-3 py-2.5">
              <dt className={cn('text-[#526174]', row.strong && 'font-bold text-[#17212F]')}>{row.label}</dt>
              <dd className={cn('font-bold', row.strong ? 'text-[#17212F] text-base' : 'text-[#17212F]')}>{money(row.value)}</dd>
            </div>
          ))}
          <div className="flex items-center justify-between px-3 py-3 bg-[#E5F5EB] rounded-b-container">
            <dt className="font-bold text-[#007E33]">المبلغ المتبقي عند الاستلام</dt>
            <dd className="font-bold text-lg text-[#007E33]">{money(dueOnDelivery)}</dd>
          </div>
        </dl>
      </Step>

      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={() => navigate('/orders')}
          className="motion-micro motion-press px-5 py-2.5 bg-white text-[#17212F] hover:bg-[#F1F4F7] border border-[#C5CED9] text-sm font-bold rounded-control cursor-pointer"
        >
          إلغاء
        </button>
        <button
          type="button"
          onClick={handleSave}
          className="motion-micro motion-press px-6 py-2.5 bg-[#00A844] text-white hover:bg-[#008F3A] text-sm font-bold rounded-control cursor-pointer"
        >
          {existing ? 'حفظ التعديلات' : 'حفظ الطلب'}
        </button>
      </div>
    </div>
  );
};

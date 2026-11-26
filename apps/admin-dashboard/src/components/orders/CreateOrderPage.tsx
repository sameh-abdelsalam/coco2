import { changeOrder } from '@/lib/order-history';
import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Minus, Package, Plus, Search, Trash2, UserCheck } from 'lucide-react';
import { cn } from 'cn';
import { GovernorateSelect } from '@/components/common/GovernorateSelect';
import type { FullOrder, OrderItem } from '@/types';
import { withDerived } from '@/lib/order-flow/derive';
import { confirmOrder } from '@/lib/order-flow/engine';
import { startConfirmation } from '@/lib/order-flow/confirmation';
import { isShipped } from '@/lib/order-flow/rules';
import { holdStock, releaseStock, stockShortages } from '@/lib/order-flow/stock';
import { currentActor } from '@/components/common/PinGate';
import { useOrderPayment } from './use-order-payment';
import { OrderPaymentSteps } from './OrderPaymentSteps';
import {
  toCatalog,
} from '@/lib/order-catalog';
import { ordersStore } from '@/lib/orders-store';
import { findKnownCustomer } from '@/lib/customers-store';
import { productsStore } from '@/lib/products-store';
import { useCollection } from '@/lib/collection';
import { Chips, Field, FieldError, FormActions, RecordNotFound, Step, inputCls, scrollToFirstError, type FieldErrors } from '@/components/common/form';
import { PHONE_ERROR, isEgyptMobile } from '@/lib/phone';
import { CURRENCY, formatMoney } from '@/lib/money';
import { AD_SOURCES, sourceFields, type AdSourceId } from '@/lib/order-sources';
import { shippingAreas } from '@/lib/order-flow/payment-options';
import { countDiscountUse } from '@/lib/discounts-store';
import { carriedForPhone, customerBalance, returnsStore } from '@/lib/returns-store';
import { normalizePhone } from '@/lib/order-catalog';
import { notify } from '@/lib/notify';
import { ApiError, errorMessage, isApiMode } from '@/lib/api/client';
import { createOrder, updateOrder } from '@/lib/api/orders-api';

/** Amounts are shown rounded to whole pounds. */
const money = (n: number) => formatMoney(Math.round(n));

interface CartLine extends OrderItem {
  productId: string;
  variants: string[];
}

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
  // Area inside the governorate, when the chosen shipping method prices areas separately.
  const [area, setArea] = useState(existing?.customerArea ?? '');
  const [knownCustomer, setKnownCustomer] = useState(false);
  // A manual order has no ad tracking, so the user says which platform brought the customer.
  const [adSource, setAdSource] = useState<AdSourceId>(existing?.source ?? 'direct');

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

  const [notes, setNotes] = useState(existing?.notes ?? '');

  const [errors, setErrors] = useState<FieldErrors>({});

  const handlePhoneChange = (value: string) => {
    setPhone(value);
    const found = findKnownCustomer(value);
    if (found) {
      setName(found.name);
      setHasWhatsApp(found.hasWhatsApp);
      setGovernorate(found.governorate);
      setAddress(found.address);
      setArea('');
      setKnownCustomer(true);
    } else if (knownCustomer) {
      // The number no longer belongs to the customer who filled the form, so their details go too.
      setName('');
      setHasWhatsApp(true);
      setGovernorate('');
      setAddress('');
      setArea('');
      setKnownCustomer(false);
    }
  };

  const handleGovernorateChange = (value: string) => {
    setGovernorate(value);
    setArea('');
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
  // Amounts the customer owes from earlier returns, waiting for their next order.
  const owedCases = existing ? [] : carriedForPhone(phone, normalizePhone);
  const owed = owedCases.reduce((s, c) => s + Math.abs(customerBalance(c)), 0);
  const [addOwed, setAddOwed] = useState(true);
  const pay = useOrderPayment(existing, governorate, productsTotal, area || undefined, owed > 0 && addOwed ? owed : 0);
  const areas = shippingAreas(pay.carrier, governorate);
  const locked = !!existing && isShipped(existing);

  const validate = () => {
    const e: FieldErrors = {};
    if (!isEgyptMobile(phone)) e.phone = PHONE_ERROR;
    if (!name.trim()) e.name = 'اكتب اسم العميل.';
    if (!governorate) e.governorate = 'اختر المحافظة.';
    if (!address.trim()) e.address = 'اكتب العنوان بالتفصيل.';
    if (!lines.length) e.products = 'أضف منتجًا واحدًا على الأقل.';
    pay.validate(e);
    return e;
  };

  const items = lines.map(({ name: n, variant, quantity, unitPrice, image }) => ({ name: n, variant, quantity, unitPrice, image }));
  const itemsChanged = !!existing && JSON.stringify(existing.items ?? []) !== JSON.stringify(items);

  const handleSave = () => {
    const list = validate();
    // Pieces of an order that holds stock are swapped in the stock, so the new pieces must be available.
    if (existing?.stockHeld && itemsChanged) {
      releaseStock(existing.items ?? []);
      const short = stockShortages(items);
      holdStock(existing.items ?? []);
      if (short.length) list.products = `المخزون لا يكفي: ${short.join('، ')}`;
    }
    if (locked && itemsChanged) list.products = 'خرج الطلب للشحن، فلا يمكن تغيير منتجاته. سجّل مرتجعًا أو استبدالًا بدلًا من ذلك.';
    setErrors(list);
    if (Object.keys(list).length) {
      scrollToFirstError();
      return;
    }
    const now = new Date();
    const order: FullOrder = withDerived({
      // Editing keeps the order's identity, statuses, money ledger, carrier and history.
      ...existing,
      id: existing?.id ?? `ord_${now.getTime()}`,
      orderNumber: existing?.orderNumber ?? `#ORD-${String(now.getTime()).slice(-5)}`,
      date: existing?.date ?? now.toLocaleString('ar-EG'),
      channel: existing?.channel ?? 'manual',
      ...(existing?.channel === 'store' ? { source: existing.source, sourceLabel: existing.sourceLabel, sourceColor: existing.sourceColor } : sourceFields(adSource)),
      customerName: name.trim(),
      customerPhone: phone.trim(),
      customerCity: governorate,
      customerGovernorate: governorate,
      customerArea: area || undefined,
      customerAddress: address.trim(),
      customerHasWhatsApp: hasWhatsApp,
      deliverySuccessRate: existing?.deliverySuccessRate ?? 100,
      items,
      itemsCount: lines.reduce((s, l) => s + l.quantity, 0),
      itemsSummary: lines.map((l) => l.name).join(' + '),
      total: pay.total,
      currency: CURRENCY,
      paymentMethod: existing?.paymentMethod ?? 'cod',
      paymentStatus: existing?.paymentStatus ?? 'unpaid',
      paymentStatusLabel: '',
      deliveryStatus: existing?.deliveryStatus ?? 'new',
      deliveryStatusLabel: '',
      notes: notes.trim() || undefined,
      trackingNumber: existing?.trackingNumber ?? '-',
      carrier: existing?.carrier ?? '',
      carrierLabel: existing?.carrierLabel ?? '',
      ...pay.build(),
    });
    if (isApiMode) return void saveOnApi(order);
    if (existing) {
      if (existing.stockHeld && itemsChanged) {
        releaseStock(existing.items ?? []);
        holdStock(items);
      }
      changeOrder(existing.id, order, { kind: 'edit', text: `تم تعديل بيانات الطلب (${currentActor().name})` });
      notify.success('تم حفظ تعديلات الطلب', { description: existing.orderNumber });
      navigate(`/orders/${existing.id}`);
      return;
    }
    ordersStore.add(order);
    if (order.discountCode) countDiscountUse(order.discountCode);
    if (order.previousDue) {
      owedCases.forEach((c) => returnsStore.update(c.id, { carriedToOrder: order.orderNumber }));
      changeOrder(order.id, {}, { kind: 'money', text: `أُضيف ${formatMoney(order.previousDue)} مستحق على العميل من مرتجع سابق (${owedCases.map((c) => c.orderNumber).join('، ')})` });
    }
    // A transfer that has not arrived yet holds the confirmation until it does.
    if (!pay.startConfirmed || confirmOrder(order.id, { allowShortage: true, channel: 'phone' }, currentActor())) startConfirmation(order.id);
    notify.success('تم إنشاء الطلب', { description: `${order.orderNumber} - ${order.customerName}` });
    navigate(`/orders/${order.id}`);
  };

  /** On the API the server checks the order again, numbers it, holds stock and starts its confirmation. */
  const saveOnApi = async (order: FullOrder) => {
    try {
      const saved = existing ? await updateOrder(order) : await createOrder(order, pay.startConfirmed);
      notify.success(existing ? 'تم حفظ تعديلات الطلب' : 'تم إنشاء الطلب', { description: existing ? saved.orderNumber : `${saved.orderNumber} - ${saved.customerName}` });
      navigate(`/orders/${saved.id}`);
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.fields).length) {
        setErrors(e.fields);
        scrollToFirstError();
      } else notify.error('تعذّر حفظ الطلب', { description: errorMessage(e) });
    }
  };

  if (editId && !existing) {
    return (
      <RecordNotFound message="هذا الطلب غير موجود. ربما حُذف." backLabel="العودة إلى الطلبات" onBack={() => navigate('/orders')} />
    );
  }

  return (
    <div className="space-y-3 pb-8">

      {/* Step 1: customer */}
      <Step n={1} className="z-30" title="بيانات العميل" hint="إذا كان الرقم لعميل سابق، تظهر بياناته تلقائيًا.">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="رقم الموبايل" error={errors.phone}>
            <input
              value={phone}
              onChange={(e) => handlePhoneChange(e.target.value)}
              inputMode="tel"
              dir="ltr"
              placeholder="01012345678"
              className={cn(inputCls, 'text-right')}
            />
          </Field>
          <Field label="اسم العميل" error={errors.name}>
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
          <Field label="المحافظة" error={errors.governorate}>
            <GovernorateSelect value={governorate} onChange={handleGovernorateChange} />
          </Field>
          <Field label="العنوان بالتفصيل" error={errors.address} className="sm:col-span-2">
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="المنطقة، الشارع، رقم العمارة، الدور، الشقة"
              className={inputCls}
            />
          </Field>
        </div>
        {areas.length > 0 && (
          <Chips
            label="المنطقة (لشركة الشحن أسعار خاصة بها)"
            options={[{ id: '', label: 'منطقة أخرى' }, ...areas.map((a) => ({ id: a, label: a }))]}
            value={areas.includes(area) ? area : ''}
            onChange={setArea}
          />
        )}
        {owed > 0 && (
          <label className="flex items-start gap-2 rounded-container bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 cursor-pointer">
            <input type="checkbox" checked={addOwed} onChange={(e) => setAddOwed(e.target.checked)} className="mt-0.5 w-4 h-4 accent-[#00A844] cursor-pointer" />
            <span>
              على هذا العميل <b>{formatMoney(owed)}</b> من مرتجع سابق ({owedCases.map((c) => c.orderNumber).join('، ')}). أضفها على هذا الطلب ليحصّلها المندوب.
            </span>
          </label>
        )}
        {existing?.channel === 'store' ? (
          <p className="text-xs text-[#526174]">مصدر الطلب من تتبع إعلانات المتجر: {existing.sourceLabel}</p>
        ) : (
          <Chips label="من أين جاء العميل؟" options={AD_SOURCES.map((a) => ({ id: a.id, label: a.label }))} value={adSource} onChange={(v) => setAdSource(v as AdSourceId)} />
        )}
      </Step>

      {/* Step 2: products */}
      <Step n={2} className="z-20" title="منتجات الطلب" hint="اختر المنتجات وحدد الكمية لكل منتج.">
        <div className="relative">
          <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#68778A]" />
          <input
            value={productQuery}
            onChange={(e) => setProductQuery(e.target.value)}
            placeholder="ابحث عن منتج لإضافته"
            className={cn(inputCls, 'pr-9', errors.products && '!border-rose-400')}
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
        <FieldError message={errors.products} />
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

      <OrderPaymentSteps p={pay} existing={existing} productsTotal={productsTotal} errors={errors} />

      <FormActions saveLabel={existing ? 'حفظ التعديلات' : 'حفظ الطلب'} onSave={handleSave} onCancel={() => navigate('/orders')} />
    </div>
  );
};

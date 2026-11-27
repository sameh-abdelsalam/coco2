import { changeOrder } from '@/lib/order-history';
import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { FullOrder } from '@/types';
import { withDerived } from '@/lib/order-flow/derive';
import { confirmOrder } from '@/lib/order-flow/engine';
import { startConfirmation } from '@/lib/order-flow/confirmation';
import { isShipped } from '@/lib/order-flow/rules';
import { holdStock, releaseStock, stockShortages } from '@/lib/order-flow/stock';
import { currentActor } from '@/components/common/PinGate';
import { useOrderPayment } from './use-order-payment';
import { OrderPaymentSteps } from './OrderPaymentSteps';
import { useOrderCustomer } from './use-order-customer';
import { OrderCustomerStep } from './OrderCustomerStep';
import { OrderProductsStep, type CartLine } from './OrderProductsStep';
import { normalizePhone, toCatalog } from '@/lib/order-catalog';
import { ordersStore } from '@/lib/orders-store';
import { productsStore } from '@/lib/products-store';
import { useCollection } from '@/lib/collection';
import { FormActions, RecordNotFound, scrollToFirstError, type FieldErrors } from '@/components/common/form';
import { PHONE_ERROR, isEgyptMobile } from '@/lib/phone';
import { CURRENCY, formatMoney } from '@/lib/money';
import { sourceFields } from '@/lib/order-sources';
import { shippingAreas } from '@/lib/order-flow/payment-options';
import { countDiscountUse } from '@/lib/discounts-store';
import { carriedForPhone, customerBalance, returnsStore } from '@/lib/returns-store';
import { notify } from '@/lib/notify';
import { ApiError, errorMessage, isApiMode } from '@/lib/api/client';
import { createOrder, updateOrder } from '@/lib/api/orders-api';

/** Create an order, or edit one when `editId` is given. */
export const CreateOrderPage: React.FC<{ editId?: string }> = ({ editId }) => {
  const navigate = useNavigate();
  const [products] = useCollection(productsStore);
  const catalog = useMemo(() => toCatalog(products), [products]);
  const existing = editId ? ordersStore.get(editId) : undefined;

  // Step 1: customer
  const c = useOrderCustomer(existing);

  // Step 2: products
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

  const productsTotal = lines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0);
  // Amounts the customer owes from earlier returns, waiting for their next order.
  const owedCases = existing ? [] : carriedForPhone(c.phone, normalizePhone);
  const owed = owedCases.reduce((s, c) => s + Math.abs(customerBalance(c)), 0);
  const [addOwed, setAddOwed] = useState(true);
  const pay = useOrderPayment(existing, c.governorate, productsTotal, c.area || undefined, owed > 0 && addOwed ? owed : 0);
  const areas = shippingAreas(pay.carrier, c.governorate);
  const locked = !!existing && isShipped(existing);

  const validate = () => {
    const e: FieldErrors = {};
    if (!isEgyptMobile(c.phone)) e.phone = PHONE_ERROR;
    if (!c.name.trim()) e.name = 'اكتب اسم العميل.';
    if (!c.governorate) e.governorate = 'اختر المحافظة.';
    if (!c.address.trim()) e.address = 'اكتب العنوان بالتفصيل.';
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
      orderNumber: existing?.orderNumber ?? `OR-${String(now.getTime()).slice(-5)}`,
      date: existing?.date ?? now.toLocaleString('ar-EG-u-nu-latn'),
      channel: existing?.channel ?? 'manual',
      ...(existing?.channel === 'store' ? { source: existing.source, sourceLabel: existing.sourceLabel, sourceColor: existing.sourceColor } : sourceFields(c.adSource)),
      customerName: c.name.trim(),
      customerPhone: c.phone.trim(),
      customerCity: c.governorate,
      customerGovernorate: c.governorate,
      customerArea: c.area || undefined,
      customerAddress: c.address.trim(),
      customerHasWhatsApp: c.hasWhatsApp,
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
      <OrderCustomerStep c={c} existing={existing} areas={areas} owed={owed} owedCases={owedCases} addOwed={addOwed} setAddOwed={setAddOwed} errors={errors} />

      <OrderProductsStep catalog={catalog} lines={lines} setLines={setLines} notes={notes} setNotes={setNotes} errors={errors} />

      <OrderPaymentSteps p={pay} existing={existing} productsTotal={productsTotal} errors={errors} />

      <FormActions saveLabel={existing ? 'حفظ التعديلات' : 'حفظ الطلب'} onSave={handleSave} onCancel={() => navigate('/orders')} />
    </div>
  );
};

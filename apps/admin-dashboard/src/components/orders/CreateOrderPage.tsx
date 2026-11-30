import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { FullOrder } from '@/types';
import { isShipped } from '@/lib/order-flow/rules';
import { useOrderPayment } from './use-order-payment';
import { OrderPaymentSteps } from './OrderPaymentSteps';
import { useOrderCustomer } from './use-order-customer';
import { OrderCustomerStep } from './OrderCustomerStep';
import { OrderProductsStep, type CartLine } from './OrderProductsStep';
import { toCatalog } from '@/lib/order-catalog';
import { ordersStore } from '@/lib/orders-store';
import { productsStore } from '@/lib/products-store';
import { useCollection } from '@/lib/collection';
import { formatOrderDate } from '@/lib/order-dates';
import { FormActions, RecordNotFound, scrollToFirstError, type FieldErrors } from '@/components/common/form';
import { PHONE_ERROR, isEgyptMobile } from '@/lib/phone';
import { CURRENCY } from '@/lib/money';
import { sourceFields } from '@/lib/order-sources';
import { shippingAreas } from '@/lib/order-flow/payment-options';
import { notify } from '@/lib/notify';
import { ApiError, errorMessage } from '@/lib/api/client';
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

  const items = lines.map(({ name: n, variant, quantity, unitPrice, image }) => ({ name: n, variant, quantity, unitPrice, image }));
  // What the customer owes from earlier returns is added to this order unless the merchant unticks it.
  const [addOwed, setAddOwed] = useState(true);
  const pay = useOrderPayment(existing, { items, phone: c.phone, governorate: c.governorate, area: c.area || undefined, addCarried: addOwed });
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

  const itemsChanged = !!existing && JSON.stringify(existing.items ?? []) !== JSON.stringify(items);

  const handleSave = () => {
    const list = validate();
    if (locked && itemsChanged) list.products = 'خرج الطلب للشحن، فلا يمكن تغيير منتجاته. سجّل مرتجعًا أو استبدالًا بدلًا من ذلك.';
    setErrors(list);
    if (Object.keys(list).length) {
      scrollToFirstError();
      return;
    }
    const now = new Date();
    // The server derives the statuses and money of the saved order.
    const order: FullOrder = {
      // Editing keeps the order's identity, statuses, money ledger, carrier and history.
      ...existing,
      id: existing?.id ?? `ord_${now.getTime()}`,
      orderNumber: existing?.orderNumber ?? `OR-${String(now.getTime()).slice(-5)}`,
      date: existing?.date ?? formatOrderDate(now),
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
    };
    void saveOnApi(order);
  };

  /** On the API the server checks the order again, numbers it, holds stock and starts its confirmation. */
  const saveOnApi = async (order: FullOrder) => {
    try {
      const saved = existing ? await updateOrder(order) : await createOrder(order, { startConfirmed: pay.startConfirmed, shippingManual: pay.shippingManual, addCarried: addOwed });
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
      <OrderCustomerStep c={c} existing={existing} areas={areas} owed={existing ? 0 : pay.owed} owedOrders={pay.owedOrders} addOwed={addOwed} setAddOwed={setAddOwed} errors={errors} />

      <OrderProductsStep catalog={catalog} lines={lines} setLines={setLines} notes={notes} setNotes={setNotes} errors={errors} />

      <OrderPaymentSteps p={pay} existing={existing} errors={errors} />

      <FormActions saveLabel={existing ? 'حفظ التعديلات' : 'حفظ الطلب'} onSave={handleSave} onCancel={() => navigate('/orders')} />
    </div>
  );
};

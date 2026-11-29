import { useMemo, useState } from 'react';
import { useCollection } from '@/lib/collection';
import { integrationsStore } from '@/lib/integrations-store';
import { settingsStore } from '@/lib/settings-store';
import { formatMoney } from '@/lib/money';
import { newEntry } from '@/lib/order-flow/ledger';
import { activePaymentApps, activeShippingApps, paymentTerms, servingShippingApp, shippingQuote, suggestedDeposit } from '@/lib/order-flow/payment-options';
import type { FieldErrors } from '@/components/common/form';
import type { FullOrder, PaymentPlan } from '@/types';
import { discountAmount, discountBlocked, discountStateOf, discountsStore } from '@/lib/discounts-store';

/**
 * Payment and shipping of the create-order page, read from the installed payment and shipping apps:
 * the method and plan (cash on delivery, full transfer, or deposit), whether the transfer already
 * arrived, the shipping company and its price for the governorate, fees, discounts and limits.
 * When editing, the payment is kept as recorded (its money is changed from the order page).
 */
export function useOrderPayment(existing: FullOrder | undefined, governorate: string, productsTotal: number, area?: string, previousDue = 0) {
  const [apps] = useCollection(integrationsStore);
  const [discounts] = useCollection(discountsStore);
  const [settings] = useCollection(settingsStore);
  const flow = settings[0].orderFlow;
  const payApps = activePaymentApps(apps);
  const shipApps = activeShippingApps(apps);

  const [method, setMethod] = useState(existing?.transfer?.channel ?? (existing ? 'cod' : payApps[0]?.id ?? 'cod'));
  const [plan, setPlan] = useState<PaymentPlan>(existing?.paymentPlan ?? 'cod');
  const [deposit, setDeposit] = useState(existing?.depositAmount ? String(existing.depositAmount) : '');
  const [arrived, setArrived] = useState(false);
  const [reference, setReference] = useState('');
  // A new order ships with the method that serves its governorate until the merchant picks another.
  const [chosenCarrier, setCarrier] = useState(existing?.carrier ?? '');
  const carrier = chosenCarrier || servingShippingApp(governorate, apps)?.id || '';
  const [shipping, setShipping] = useState(existing?.shippingFee !== undefined ? String(existing.shippingFee) : '');
  const [shippingEdited, setShippingEdited] = useState(existing?.shippingFee !== undefined);
  const [startConfirmed, setStartConfirmed] = useState(false);

  const isWallet = method !== 'cod';
  const effPlan: PaymentPlan = existing ? plan : isWallet ? (plan === 'deposit' && flow.depositEnabled ? 'deposit' : 'wallet') : 'cod';
  const payOnDelivery = effPlan !== 'wallet';
  const quote = useMemo(() => shippingQuote(carrier, governorate, productsTotal, payOnDelivery, area), [carrier, governorate, productsTotal, payOnDelivery, area]);
  const shippingFee = shippingEdited ? Number(shipping) || 0 : quote.price;
  const terms = paymentTerms(method, productsTotal);
  const discount = !existing && effPlan === 'wallet' ? terms.discount : 0;
  // A discount code comes off the products; editing keeps the code saved with the order.
  const [discountCode, setDiscountCode] = useState(existing?.discountCode ?? '');
  const code = discountCode ? discounts.find((d) => d.code === discountCode) : undefined;
  const codeBlocked = !existing && code ? discountBlocked(code, productsTotal) : undefined;
  const codeDiscount = existing ? existing.codeDiscount ?? 0 : code && !codeBlocked ? discountAmount(code, productsTotal) : 0;
  const extraFee = !existing && isWallet ? terms.extraFee : 0;
  const codFee = !existing ? quote.codFee : 0;
  // What the customer owed from an earlier return is collected with this order.
  const carried = existing ? existing.previousDue ?? 0 : previousDue;
  const total = Math.max(productsTotal - codeDiscount - discount + shippingFee + codFee + extraFee, 0) + carried;
  const depositSuggested = suggestedDeposit(total, shippingFee);
  const depositAmount = effPlan === 'deposit' ? Math.min(deposit === '' ? depositSuggested : Number(deposit) || 0, total) : 0;
  const prepaidRequired = effPlan === 'wallet' ? total : depositAmount;
  const paidNow = !existing && isWallet && arrived ? prepaidRequired : 0;
  const dueOnDelivery = Math.max(total - (existing ? existing.paidAmount ?? 0 : paidNow), 0);

  const validate = (e: FieldErrors) => {
    if (existing) return;
    if (!carrier) e.carrier = shipApps.length ? 'لا توجد جهة شحن تشحن إلى هذه المحافظة. اخترها هنا أو فعّل المحافظة في إدارة الشحن.' : 'أضف جهة شحن من إدارة الشحن أولًا، ثم اخترها هنا.';
    else if (quote.missing && !(shippingEdited && shipping.trim() !== '')) e.shipping = `لا يوجد سعر شحن لهذه المحافظة عند ${quote.appName ?? 'طريقة الشحن'}. اكتب السعر هنا، أو أضفه من إدارة الشحن.`;
    if (isWallet && terms.overLimit) e.method = `هذه الطريقة متاحة للطلبات حتى ${formatMoney(terms.max ?? 0)} فقط.`;
    if (effPlan === 'deposit' && !(depositAmount > 0)) e.deposit = 'اكتب مبلغ الدفع الجزئي.';
    if (effPlan === 'deposit' && depositAmount >= total) e.deposit = 'الدفع الجزئي أقل من إجمالي الطلب. اختر «تحويل المبلغ كاملًا» إذا كان سيحوّل الكل.';
    if (isWallet && arrived && !reference.trim()) e.reference = 'اكتب رقم العملية كما يظهر في رسالة التحويل.';
    if (codeBlocked) e.coupon = codeBlocked;
  };

  /** Payment and shipping fields of the order being saved. */
  const build = (): Partial<FullOrder> => {
    const app = shipApps.find((a) => a.id === carrier);
    const shippingPart = { shippingFee, carrier, carrierLabel: app?.name ?? existing?.carrierLabel ?? '' };
    if (existing) return { ...shippingPart, carrier: existing.carrier, carrierLabel: existing.carrierLabel };
    const channelName = payApps.find((a) => a.id === method)?.name ?? 'كاش';
    const base: Partial<FullOrder> = {
      ...shippingPart,
      previousDue: carried || undefined,
      discountCode: code && !codeBlocked ? code.code : undefined,
      codeDiscount: codeDiscount || undefined,
      paymentPlan: effPlan,
      paymentMethod: effPlan === 'wallet' ? 'online' : 'cod',
      paymentChannel: channelName,
      depositAmount: effPlan === 'deposit' ? depositAmount : undefined,
      ledger: [],
    };
    if (!isWallet) return base;
    const deadline = new Date(Date.now() + flow.transferTimeoutMinutes * 60000).toISOString();
    return {
      ...base,
      transfer: { state: arrived ? 'matched' : 'awaiting', amount: prepaidRequired, channel: method, deadline, reference: arrived ? reference.trim() : undefined },
      ledger: arrived ? [newEntry({ kind: 'transfer', amount: prepaidRequired, channel: method, reference: reference.trim(), by: 'إدخال يدوي' })] : [],
    };
  };

  return {
    payApps,
    shipApps,
    flow,
    method,
    setMethod,
    plan: effPlan,
    setPlan,
    deposit,
    setDeposit,
    depositSuggested,
    arrived,
    setArrived,
    reference,
    setReference,
    carrier,
    setCarrier,
    shipping: shippingEdited ? shipping : quote.missing ? '' : String(quote.price),
    setShipping: (v: string) => {
      setShipping(v);
      setShippingEdited(true);
    },
    resetShipping: () => setShippingEdited(false),
    shippingEdited,
    quote,
    terms,
    isWallet,
    discount,
    /** Codes that can be picked now (active ones), with the order's saved code kept when editing. */
    activeCodes: discounts.filter((d) => discountStateOf(d) === 'active' || d.code === existing?.discountCode),
    discountCode,
    setDiscountCode,
    codeDiscount,
    codeBlocked,
    carried,
    extraFee,
    codFee,
    shippingFee,
    total,
    depositAmount,
    prepaidRequired,
    paidNow,
    dueOnDelivery,
    startConfirmed,
    setStartConfirmed,
    validate,
    build,
  };
}

export type OrderPayment = ReturnType<typeof useOrderPayment>;

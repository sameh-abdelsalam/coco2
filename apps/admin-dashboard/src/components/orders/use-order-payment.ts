import { shownAccounts } from '@/lib/coco-pay';
import { useState } from 'react';
import { useCollection } from '@/lib/collection';
import { integrationsStore } from '@/lib/integrations-store';
import { activePaymentApps, activeShippingApps } from '@/lib/order-flow/payment-options';
import type { FieldErrors } from '@/components/common/form';
import type { FullOrder, OrderItem, PaymentPlan } from '@/types';
import { discountStateOf, discountsStore } from '@/lib/discounts-store';
import { quoteOrder, type OrderQuoteRequest } from '@/lib/api/orders-api';
import { useServerQuote } from '@/hooks/use-server-quote';
import { isEgyptMobile, normalizePhone } from '@/lib/phone';

/** What the rest of the create page decides that the price depends on. */
export interface OrderDraft {
  items: OrderItem[];
  phone: string;
  governorate: string;
  area?: string;
  /** Collect what the customer owes from earlier returns with this order. */
  addCarried: boolean;
}

/**
 * Payment and shipping of the create-order page: the choices (payment method and plan, whether the
 * transfer already arrived, the shipping method, a typed shipping price or deposit, a discount
 * code) and the order's money. A new order's money is the server's answer for these choices
 * (`useServerQuote`), the same amounts it saves; the page computes none of it (plan
 * PLAN_server_calculations, phase 1). Editing keeps the payment as recorded (its money changes from
 * the order page) and the server recomputes the total when saving.
 */
export function useOrderPayment(existing: FullOrder | undefined, draft: OrderDraft) {
  const [apps] = useCollection(integrationsStore);
  const [discounts] = useCollection(discountsStore);
  const payApps = activePaymentApps(apps);
  const shipApps = activeShippingApps(apps);

  const [method, setMethod] = useState(existing?.transfer?.channel ?? (existing ? 'cod' : (payApps[0]?.id ?? 'cod')));
  const [plan, setPlan] = useState<PaymentPlan>(existing?.paymentPlan ?? 'cod');
  const [deposit, setDeposit] = useState(existing?.depositAmount ? String(existing.depositAmount) : '');
  const [arrived, setArrived] = useState(false);
  const [reference, setReference] = useState('');
  const [chosenCarrier, setCarrier] = useState(existing?.carrier ?? '');
  const [shipping, setShipping] = useState(existing?.shippingFee !== undefined ? String(existing.shippingFee) : '');
  const [shippingEdited, setShippingEdited] = useState(existing?.shippingFee !== undefined);
  const [startConfirmed, setStartConfirmed] = useState(false);
  // A discount code comes off the products; editing keeps the code saved with the order.
  const [discountCode, setDiscountCode] = useState(existing?.discountCode ?? '');

  const isWallet = method !== 'cod';
  // A merchant creating an order may always choose full or deposit; the store enforces the method's
  // mode, the dashboard does not (owner, 2026-12-02).
  const askedPlan: PaymentPlan = isWallet ? (plan === 'deposit' ? 'deposit' : 'wallet') : 'cod';
  const typedShipping = shippingEdited && shipping.trim() !== '';
  const request: OrderQuoteRequest | null = existing
    ? null
    : {
        items: draft.items.map(({ name, variant, quantity }) => ({ name, variant, quantity })),
        // The price asks again only when something that changes it changes (2026-12-02: every key
        // of the phone, the transaction number and the transfer answer used to ask again): the phone
        // counts once it is a whole number (it finds amounts owed from earlier returns).
        customerPhone: isEgyptMobile(normalizePhone(draft.phone)) ? normalizePhone(draft.phone) : '',
        customerGovernorate: draft.governorate,
        customerArea: draft.area,
        carrier: chosenCarrier,
        paymentPlan: askedPlan,
        transfer: isWallet ? { channel: method, arrived: false, reference: '' } : undefined,
        discountCode,
        shippingManual: typedShipping,
        shippingFee: typedShipping ? Number(shipping) || 0 : 0,
        depositAmount: askedPlan === 'deposit' ? Number(deposit) || 0 : 0,
        addCarried: draft.addCarried,
      };
  const { answer: quote, failed, pending } = useServerQuote(quoteOrder, request);
  const t = quote?.totals;

  // Editing: the saved amounts, with the shipping price the merchant may change.
  const productsTotal = draft.items.reduce((s, it) => s + it.unitPrice * it.quantity, 0);
  const editShipping = Number(shipping) || 0;
  // The agreed discounts and fees stay on an edit, and a percent code is counted on the new products
  // in whole pounds, as the server does (orders/edit.go, money.Percent).
  const kept = existing?.pricing;
  const keptCode = kept?.codePercent ? Math.round((productsTotal * kept.codePercent) / 100) : (existing?.codeDiscount ?? 0);
  const editTotal = existing
    ? Math.max(productsTotal - keptCode - (kept?.prepaidDiscount ?? 0) + editShipping + (kept?.codFee ?? 0) + (kept?.extraFee ?? 0), 0) + (existing.previousDue ?? 0)
    : 0;

  // The merchant's choice shows at once (owner, 2026-12-01: the buttons waited for the server's
  // answer and felt slow); the amounts under it still come from the server.
  const effPlan: PaymentPlan = existing ? plan : askedPlan;
  const carrier = existing ? existing.carrier : chosenCarrier || quote?.carrier || '';
  const total = existing ? editTotal : (t?.total ?? 0);
  const prepaidRequired = existing ? 0 : (t?.payNow ?? 0);
  const methodApp = payApps.find((a) => a.id === method);
  const appAccounts = shownAccounts(methodApp?.settings ?? {});
  // The transfer waiting time of the chosen method (its own prepay rule), for the note on the page.
  const transferTimeoutMinutes = methodApp?.settings.prepay?.timeoutMinutes ?? 30;

  /** The server's problems for the payment and shipping fields (a new order only). */
  const validate = (e: FieldErrors) => {
    // Clearing the shipping price on an edit is not free shipping: 0 must be typed on purpose.
    if (existing) {
      if (shipping.trim() === '') e.shipping = 'اكتب سعر الشحن، أو اكتب 0 إذا كان الشحن مجانيًا.';
      return;
    }
    if (!quote) {
      e.total = failed ? 'تعذّر حساب مبالغ الطلب. حاول مرة أخرى.' : 'جارٍ حساب مبالغ الطلب، انتظر لحظة ثم احفظ.';
      return;
    }
    for (const [k, msg] of Object.entries(quote.errors)) if (k !== 'products' || !e.products) e[k] = msg;
  };

  /** Payment and shipping fields of the order being saved; the server prices a new order again. */
  const build = (): Partial<FullOrder> => {
    if (existing) return { shippingFee: editShipping, carrier: existing.carrier, carrierLabel: existing.carrierLabel };
    return {
      shippingFee: typedShipping ? Number(shipping) || 0 : (t?.shipping ?? 0),
      carrier,
      discountCode: discountCode || undefined,
      paymentPlan: askedPlan,
      paymentMethod: askedPlan === 'wallet' ? 'online' : 'cod',
      depositAmount: askedPlan === 'deposit' ? Number(deposit) || 0 : undefined,
      transfer: isWallet
        ? { state: arrived ? 'matched' : 'awaiting', amount: prepaidRequired, channel: method, deadline: '', reference: arrived ? reference.trim() : undefined }
        : undefined,
      ledger: [],
    };
  };

  return {
    payApps,
    shipApps,
    transferTimeoutMinutes,
    method,
    setMethod,
    plan: effPlan,
    setPlan,
    deposit,
    setDeposit,
    depositSuggested: quote?.depositSuggested ?? 0,
    arrived,
    setArrived,
    reference,
    setReference,
    carrier,
    setCarrier,
    // Emptied by hand, the box stays empty (its hint shows the counted price), or the price jumped back mid-typing.
    shipping: existing || shippingEdited ? shipping : t && !quote.errors.shipping ? String(t.shipping) : '',
    setShipping: (v: string) => {
      setShipping(v);
      setShippingEdited(true);
    },
    resetShipping: () => setShippingEdited(false),
    shippingEdited,
    /** The merchant typed a shipping price; the server keeps it instead of the method's price. */
    shippingManual: typedShipping,
    /** Where the shipping price came from, for the note under it. */
    shippingSource: {
      isFree: !!t?.freeShipping && !typedShipping,
      fromApp: !!t && !typedShipping && !quote.errors.shipping,
      missing: !!quote?.errors.shipping && !typedShipping,
      appName: quote?.carrierLabel,
    },
    accounts: appAccounts,
    isWallet,
    discount: existing ? (kept?.prepaidDiscount ?? 0) : (t?.prepaidDiscount ?? 0),
    /** Codes that can be picked now (active ones), with the order's saved code kept when editing. */
    activeCodes: discounts.filter((d) => discountStateOf(d) === 'active' || d.code === existing?.discountCode),
    discountCode,
    /** Why the chosen code does nothing now (a minimum not reached yet), told at once and not only on save. */
    couponError: discountCode ? quote?.errors.coupon : undefined,
    setDiscountCode,
    codeDiscount: existing ? keptCode : (t?.codeDiscount ?? 0),
    carried: existing ? (existing.previousDue ?? 0) : (t?.carried ?? 0),
    /** What the customer owes from earlier returns (shown with the choice to add it). */
    owed: quote?.owed ?? 0,
    owedOrders: quote?.owedOrders ?? [],
    extraFee: existing ? (kept?.extraFee ?? 0) : (t?.extraFee ?? 0),
    codFee: existing ? (kept?.codFee ?? 0) : (t?.codFee ?? 0),
    shippingFee: existing ? editShipping : (t?.shipping ?? 0),
    productsTotal: existing ? productsTotal : (t?.products ?? 0),
    total,
    depositAmount: effPlan === 'deposit' ? (t?.payNow ?? 0) : 0,
    prepaidRequired,
    dueOnDelivery: existing ? Math.max(total - (existing.paidAmount ?? 0), 0) : (t?.payOnDelivery ?? 0),
    /** The server could not be asked; the totals on screen may be old. */
    quoteFailed: failed,
    /** A newer answer is on its way (the amounts on screen are the last ones). */
    quotePending: !existing && pending,
    startConfirmed,
    setStartConfirmed,
    validate,
    build,
  };
}

export type OrderPayment = ReturnType<typeof useOrderPayment>;

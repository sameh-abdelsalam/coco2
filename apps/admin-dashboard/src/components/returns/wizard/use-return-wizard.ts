import { todayISO } from '@/lib/order-dates';
import { useEffect, useMemo, useState } from 'react';
import { refreshOrder } from '@/lib/api/orders-api';
import { useCollection } from '@/lib/collection';
import { ordersStore } from '@/lib/orders-store';
import { scrollToFirstError, type FieldErrors } from '@/components/common/form';
import {
  customerBalance,
  defaultMoneyStatus,
  payerOf,
  payerShare,
  returnsStore,
  suggestShipping,
  type MoneyStatus,
  type ReturnCase,
  type ReturnStatus,
  type ReturnType as CaseType,
  type ShippingPayer,
} from '@/lib/returns-store';
import { returnedQuantities } from '@/lib/return-registration';
import { saveReturnCaseRemote } from '@/lib/api/returns-api';
import { refundCustomer } from '@/lib/order-flow/steps';
import { refundChannels } from '@/lib/order-flow/payment-options';
import type { FullOrder } from '@/types';
import { moneySummary } from '@/lib/order-flow/ledger';
import { currentActor } from '@/components/common/PinGate';
import { WIZARD_STEPS, caseTypeBlocked, daysSinceDelivery, exchangeDifference, linesFromCase, linesFromOrder, validateStep, type LineDraft, type WizardStepId } from './return-wizard-logic';
import { settingsStore } from '@/lib/settings-store';
import { notify } from '@/lib/notify';

/** What opens the window: a new case (optionally for an order) or an existing case to edit. */
export interface ReturnWizardRequest {
  orderId?: string;
  /** Case type to start from (the order page opens refusal, return or exchange directly). */
  type?: CaseType;
  editId?: string;
}

/** Everything the wizard steps read and change, plus navigation and saving. */
export function useReturnWizard(request: ReturnWizardRequest) {
  const [orders] = useCollection(ordersStore);
  const existing = request.editId ? returnsStore.get(request.editId) : undefined;

  const [orderId, setOrderId] = useState<string | undefined>(existing?.orderId ?? request.orderId);
  const order = orders.find((o) => o.id === orderId);
  // A case opened from the returns page may belong to an order the dashboard has not read yet.
  useEffect(() => {
    if (orderId && !ordersStore.get(orderId)) void refreshOrder(orderId);
  }, [orderId]);
  const governorate = existing?.governorate ?? order?.customerGovernorate ?? order?.customerCity ?? '';

  const [type, setType] = useState<CaseType>(existing?.type ?? request.type ?? 'refusal');
  const [faultBy, setFaultBy] = useState<'customer' | 'store'>(existing?.faultBy ?? 'customer');
  const [reason, setReason] = useState(existing?.reason ?? '');
  // Pieces already sent back in other cases of the order (never for a refusal, which brings back everything).
  const returnedOf = (o: FullOrder | undefined, t: CaseType) => (o && t !== 'refusal' ? returnedQuantities(o.id, existing?.id).byPiece : undefined);
  const [lines, setLines] = useState<LineDraft[]>(() =>
    existing ? linesFromCase(existing) : linesFromOrder(order, (request.type ?? 'refusal') === 'refusal', returnedOf(order, request.type ?? 'refusal')),
  );
  /** Refusal with money paid in advance: deduct the shipping and refund the rest, keep it all, or refund it all. */
  const [depositChoice, setDepositChoice] = useState<'deduct' | 'keep' | 'refund_all'>('deduct');

  const suggestion = suggestShipping(type, governorate, faultBy, order?.customerArea);
  const [shippingCost, setShippingCost] = useState<number | undefined>(existing?.shippingCost);
  /** Who pays the shipping; undefined follows the shipping policy until the user picks. */
  const [payer, setPayer] = useState<ShippingPayer | undefined>();
  /** The customer's part when "a set amount" is picked (and the saved share when editing). */
  const [customerShare, setCustomerShare] = useState<number | undefined>(existing?.customerShare);
  /** Extra amount on the customer for pieces they damaged. */
  const [surcharge, setSurcharge] = useState<number | undefined>(existing?.surcharge);
  /** Pay the customer back right now from this window, instead of leaving the amount owed. */
  const [refundNow, setRefundNow] = useState(false);
  const [refund, setRefund] = useState({ channel: '', to: '', reference: '' });
  const [paidByCustomer, setPaidByCustomer] = useState<number | undefined>(existing?.paidByCustomer);
  const [status, setStatus] = useState<ReturnStatus>(existing?.status ?? 'awaiting');
  const [returnTracking, setReturnTracking] = useState(existing?.returnTracking ?? '');
  const [moneyStatus, setMoneyStatus] = useState<MoneyStatus | undefined>(existing?.moneyStatus);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [stepIndex, setStepIndex] = useState(existing || request.orderId ? 1 : 0);
  const [saved, setSaved] = useState<{ caseId: string; newOrder?: FullOrder; refundError?: string } | null>(null);

  const chosen = lines.filter((l) => l.include && l.quantity > 0);
  const chosenValue = chosen.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  // Defaults follow the order and the default shipping method until the merchant types a value.
  const effShipping = shippingCost ?? suggestion.cost;
  const net = order ? moneySummary(order).net : 0;
  const difference = type === 'exchange' ? exchangeDifference(chosen) : 0;
  // What the customer already paid for these pieces, from the order's money ledger.
  const paidDefault = !order ? 0 : type === 'refusal' ? net : type === 'return' ? Math.min(chosenValue, net) : Math.max(-difference, 0);
  const effPaid = paidByCustomer ?? paidDefault;
  // Editing opens on the saved share; a new case opens on the shipping method's policy.
  const effPayer: ShippingPayer = payer ?? (existing ? payerOf(existing.customerShare, existing.shippingCost) : payerOf(suggestion.customerShare, effShipping));
  const payerAmount = payerShare(effPayer, effShipping, customerShare ?? (existing?.customerShare ?? suggestion.customerShare));
  // A refusal paid in advance: keep it all, refund it all, or deduct the customer's shipping part.
  const effShare = type === 'refusal' && effPaid > 0 ? (depositChoice === 'keep' ? effPaid : depositChoice === 'refund_all' ? 0 : payerAmount) : payerAmount;
  const hasCustomerDamage = chosen.some((l) => l.condition === 'customer_damaged');
  const effSurcharge = hasCustomerDamage ? surcharge ?? 0 : 0;
  const balance = customerBalance({ paidByCustomer: effPaid, customerShare: effShare, surcharge: effSurcharge });
  /** Exchange: what the replacement order collects at the door (diff + shipping share + surcharge), or 0 when the store owes. */
  const exchangeDue = type === 'exchange' ? Math.max(difference + effShare + effSurcharge - Math.max(-difference, 0), 0) : 0;
  const canRefundNow = balance > 0 && Boolean(order);
  const effMoneyStatus = moneyStatus ?? (type === 'exchange' ? (balance > 0 ? 'refund_pending' : 'none') : defaultMoneyStatus(balance));
  const refundChosen = refundNow && canRefundNow && !existing;

  // Returns and exchanges after the merchant's return window still save, with a warning.
  const limit = settingsStore.get('default')!.orderFlow.returnWindowDays;
  const since = type !== 'refusal' && !existing ? daysSinceDelivery(order) : undefined;
  const lateReturn = limit > 0 && since !== undefined && since > limit ? { days: since, limit } : undefined;

  const steps = useMemo(() => (existing ? WIZARD_STEPS.filter((s) => s.id !== 'order') : WIZARD_STEPS), [existing]);
  const step = steps[Math.min(stepIndex, steps.length - 1)];

  const pickOrder = (o: FullOrder) => {
    setOrderId(o.id);
    setLines(linesFromOrder(o, type === 'refusal', returnedOf(o, type)));
    setErrors({});
  };

  const changeType = (t: CaseType) => {
    setType(t);
    setCustomerShare(undefined);
    setPaidByCustomer(undefined);
    // A refusal sends back the whole order.
    if (!existing) setLines(linesFromOrder(order, t === 'refusal', returnedOf(order, t)));
  };

  const updateLine = (i: number, patch: Partial<LineDraft>) => setLines((prev) => prev.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  const check = (id: WizardStepId) => {
    const list = validateStep(id, {
      hasOrder: Boolean(order || existing),
      chosen,
      type,
      share: effPayer === 'fixed' ? effShare : 0,
      shipping: effShipping,
      typeBlocked: existing ? undefined : caseTypeBlocked(order, type),
      refundTo: refundChosen ? refund.to || order?.customerPhone || '' : undefined,
    });
    setErrors(list);
    if (Object.keys(list).length) {
      scrollToFirstError();
      return false;
    }
    return true;
  };

  const goTo = (i: number) => {
    // Moving forward checks every step on the way; moving back never blocks.
    for (let k = stepIndex; k < i; k++) if (!check(steps[k].id)) return setStepIndex(k);
    setErrors({});
    setStepIndex(i);
  };

  const next = () => goTo(stepIndex + 1);
  const back = () => goTo(Math.max(0, stepIndex - 1));

  /** Saves the case; `actor` comes from the PIN gate when the refund is paid now. */
  const save = async (actor = currentActor()) => {
    for (let k = 0; k < steps.length; k++) if (!check(steps[k].id)) return setStepIndex(k);
    const c: ReturnCase = {
      ...existing,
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
      surcharge: effSurcharge || undefined,
      returnTracking: returnTracking.trim() || undefined,
      status,
      // A refund paid now is recorded on the order right after the case is saved.
      moneyStatus: refundChosen ? 'refund_pending' : effMoneyStatus,
      date: existing?.date ?? todayISO(),
    };
    const replacements = chosen.map((l) => ({ name: l.newName, variant: l.newVariant.trim() || undefined, quantity: l.quantity, unitPrice: l.newPrice }));
    const { newOrder, error } = await saveReturnCaseRemote(c, !existing, replacements);
    if (error) return void notify.error('تعذّر حفظ الحالة', { description: error });
    const refundError = refundChosen && c.orderId ? await refundCustomer(c.orderId, { channel: refund.channel || refundChannels()[0], to: refund.to || order?.customerPhone || '', reference: refund.reference }, actor) : undefined;
    setSaved({ caseId: c.id, newOrder, refundError });
    if (refundError) notify.warning('سُجّلت الحالة، ولم يُسجَّل رد المبلغ', { description: refundError });
    else notify.success(existing ? 'تم حفظ تعديلات الحالة' : newOrder ? `تم تسجيل الاستبدال وإنشاء الطلب ${newOrder.orderNumber}` : 'تم تسجيل الحالة', { description: c.orderNumber });
  };

  return {
    existing,
    notFound: Boolean(request.editId && !existing),
    order,
    governorate,
    type,
    changeType,
    faultBy,
    setFaultBy,
    reason,
    setReason,
    lines,
    updateLine,
    chosen,
    chosenValue,
    suggestion,
    shippingCost,
    setShippingCost,
    customerShare,
    setCustomerShare,
    paidByCustomer,
    setPaidByCustomer,
    effShipping,
    effShare,
    effPaid,
    balance,
    effMoneyStatus,
    difference,
    exchangeDue,
    net,
    depositChoice,
    setDepositChoice,
    lateReturn,
    effPayer,
    setPayer,
    returnTracking,
    setReturnTracking,
    surcharge,
    setSurcharge,
    effSurcharge,
    hasCustomerDamage,
    refundNow,
    setRefundNow,
    refund,
    setRefund,
    canRefundNow,
    refundChosen,
    setLines,
    setMoneyStatus,
    status,
    setStatus,
    errors,
    steps,
    step,
    stepIndex,
    isLast: stepIndex === steps.length - 1,
    next,
    back,
    goTo,
    pickOrder,
    save,
    saved,
  };
}

export type ReturnWizard = ReturnType<typeof useReturnWizard>;

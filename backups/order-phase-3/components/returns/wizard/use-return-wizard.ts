import { useMemo, useState } from 'react';
import { useCollection } from '@/lib/collection';
import { ordersStore } from '@/lib/orders-store';
import { scrollToFirstError, type FieldErrors } from '@/components/common/form';
import {
  customerBalance,
  defaultMoneyStatus,
  returnsStore,
  suggestShipping,
  type MoneyStatus,
  type ReturnCase,
  type ReturnStatus,
  type ReturnType as CaseType,
} from '@/lib/returns-store';
import { registerReturnCase } from '@/lib/return-registration';
import type { FullOrder } from '@/types';
import { moneySummary } from '@/lib/order-flow/ledger';
import { currentActor } from '@/components/common/PinGate';
import { WIZARD_STEPS, caseTypeBlocked, exchangeDifference, linesFromCase, linesFromOrder, validateStep, type LineDraft, type WizardStepId } from './return-wizard-logic';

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
  const governorate = existing?.governorate ?? order?.customerGovernorate ?? order?.customerCity ?? '';

  const [type, setType] = useState<CaseType>(existing?.type ?? request.type ?? 'refusal');
  const [faultBy, setFaultBy] = useState<'customer' | 'store'>(existing?.faultBy ?? 'customer');
  const [reason, setReason] = useState(existing?.reason ?? '');
  const [lines, setLines] = useState<LineDraft[]>(() => (existing ? linesFromCase(existing) : linesFromOrder(order, (request.type ?? 'refusal') === 'refusal')));
  /** Refusal with money paid in advance: deduct the shipping and refund the rest, keep it all, or refund it all. */
  const [depositChoice, setDepositChoice] = useState<'deduct' | 'keep' | 'refund_all'>('deduct');
  /** Return: deduct the return shipping from the refund or not. */
  const [deductShipping, setDeductShipping] = useState(true);

  const suggestion = suggestShipping(type, governorate, faultBy);
  const [shippingCost, setShippingCost] = useState<number | undefined>(existing?.shippingCost);
  const [customerShare, setCustomerShare] = useState<number | undefined>(existing?.customerShare);
  const [paidByCustomer, setPaidByCustomer] = useState<number | undefined>(existing?.paidByCustomer);
  const [status, setStatus] = useState<ReturnStatus>(existing?.status ?? 'awaiting');
  const [moneyStatus, setMoneyStatus] = useState<MoneyStatus | undefined>(existing?.moneyStatus);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [stepIndex, setStepIndex] = useState(existing || request.orderId ? 1 : 0);
  const [saved, setSaved] = useState<{ caseId: string; newOrder?: FullOrder } | null>(null);

  const chosen = lines.filter((l) => l.include && l.quantity > 0);
  const chosenValue = chosen.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  // Defaults follow the order and the default shipping method until the merchant types a value.
  const effShipping = shippingCost ?? suggestion.cost;
  const net = order ? moneySummary(order).net : 0;
  const difference = type === 'exchange' ? exchangeDifference(chosen) : 0;
  // What the customer already paid for these pieces, from the order's money ledger.
  const paidDefault = !order ? 0 : type === 'refusal' ? net : type === 'return' ? Math.min(chosenValue, net) : Math.max(-difference, 0);
  const effPaid = paidByCustomer ?? paidDefault;
  const shareDefault =
    type === 'refusal' && effPaid > 0
      ? depositChoice === 'keep'
        ? effPaid
        : depositChoice === 'refund_all'
          ? 0
          : Math.min(suggestion.customerShare, effPaid)
      : type === 'return' && !deductShipping
        ? 0
        : suggestion.customerShare;
  const effShare = customerShare ?? shareDefault;
  const balance = customerBalance({ paidByCustomer: effPaid, customerShare: effShare });
  /** Exchange: what the replacement order collects at the door (diff + shipping share), or 0 when the store owes. */
  const exchangeDue = type === 'exchange' ? Math.max(difference + effShare - Math.max(-difference, 0), 0) : 0;
  const effMoneyStatus = moneyStatus ?? (type === 'exchange' ? (balance > 0 ? 'refund_pending' : 'none') : defaultMoneyStatus(balance));

  const steps = useMemo(() => (existing ? WIZARD_STEPS.filter((s) => s.id !== 'order') : WIZARD_STEPS), [existing]);
  const step = steps[Math.min(stepIndex, steps.length - 1)];

  const pickOrder = (o: FullOrder) => {
    setOrderId(o.id);
    setLines(linesFromOrder(o, type === 'refusal'));
    setErrors({});
  };

  const changeType = (t: CaseType) => {
    setType(t);
    setCustomerShare(undefined);
    setPaidByCustomer(undefined);
    // A refusal sends back the whole order.
    if (t === 'refusal' && !existing) setLines(linesFromOrder(order, true));
  };

  const updateLine = (i: number, patch: Partial<LineDraft>) => setLines((prev) => prev.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  const check = (id: WizardStepId) => {
    const list = validateStep(id, { hasOrder: Boolean(order || existing), chosen, type, share: effShare, shipping: effShipping, typeBlocked: existing ? undefined : caseTypeBlocked(order, type) });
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

  const save = () => {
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
      status,
      moneyStatus: effMoneyStatus,
      date: existing?.date ?? new Date().toISOString().slice(0, 10),
    };
    const replacements = chosen.map((l) => ({ name: l.newName, variant: l.newVariant.trim() || undefined, quantity: l.quantity, unitPrice: l.newPrice }));
    const newOrder = registerReturnCase(c, !existing, replacements, currentActor());
    setSaved({ caseId: c.id, newOrder });
  };

  return {
    existing,
    notFound: Boolean(request.editId && !existing),
    order,
    orders,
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
    deductShipping,
    setDeductShipping,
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

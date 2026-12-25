import { todayISO } from '@/lib/order-dates';
import { useEffect, useMemo, useRef, useState } from 'react';
import { refreshOrder } from '@/lib/api/orders-api';
import { useCollection } from '@/lib/collection';
import { ordersStore } from '@/lib/orders-store';
import { scrollToFirstError, type FieldErrors } from '@/components/common/form';
import { loadCasesOfOrder, payerOf, returnsStore, type ReturnCase, type ReturnStatus, type ReturnType as CaseType, type ShippingPayer } from '@/lib/returns-store';
import { returnedQuantities } from '@/lib/return-registration';
import { quoteReturnCase, saveReturnCaseRemote, type CaseMoneyChoices, type CaseQuoteRequest } from '@/lib/api/returns-api';
import { useServerQuote } from '@/hooks/use-server-quote';
import { refundCustomer } from '@/lib/order-flow/steps';
import { refundChannels } from '@/lib/order-flow/payment-options';
import type { FullOrder } from '@/types';
import { currentActor } from '@/components/common/PinGate';
import {
  WIZARD_STEPS,
  caseTypeBlocked,
  daysSinceDelivery,
  linesFromCase,
  linesFromOrder,
  mergeLines,
  startStatus,
  validateStep,
  type LineDraft,
  type WizardStepId,
} from './return-wizard-logic';
import { settingsStore } from '@/lib/settings-store';
import { notify } from '@/lib/notify';
import { errorMessage } from '@/lib/api/client';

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
  const [pickedStatus, setStatus] = useState<ReturnStatus | undefined>(existing?.status);
  const status = pickedStatus ?? startStatus(type);
  const [returnTracking, setReturnTracking] = useState(existing?.returnTracking ?? '');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [stepIndex, setStepIndex] = useState(existing || request.orderId ? 1 : 0);
  const [saved, setSaved] = useState<{ caseId: string; newOrder?: FullOrder; refundError?: string } | null>(null);

  const chosen = lines.filter((l) => l.include && l.quantity > 0);
  const chosenValue = chosen.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  // The money is the server's answer for the merchant's choices (plan PLAN_server_calculations,
  // phase 2): shipping cost and payer follow the shipping method until the merchant picks, what the
  // customer paid comes from the order's ledger (it can only be lowered), and the money status
  // follows the balance. Editing opens on the saved share.
  const editPayer: ShippingPayer | undefined = existing ? payerOf(existing.customerShare, existing.shippingCost) : undefined;
  const choices: CaseMoneyChoices = {
    shippingCost: shippingCost ?? null,
    payer: payer ?? editPayer ?? '',
    fixedShare: customerShare ?? existing?.customerShare ?? 0,
    paidOverride: existing ? null : (paidByCustomer ?? null),
    depositChoice,
    surcharge: surcharge ?? 0,
  };
  const replacements = chosen.map((l) => ({ name: l.newName, variant: l.newVariant.trim() || undefined, quantity: l.quantity, unitPrice: l.newPrice }));
  const quoteReq: CaseQuoteRequest | null =
    order || existing
      ? {
          case: {
            type,
            orderId: order?.id ?? existing?.orderId,
            governorate,
            faultBy,
            items: chosen.map(({ name, variant, quantity, unitPrice, condition }) => ({ name, variant, quantity, unitPrice, condition })),
          },
          replacements: type === 'exchange' ? replacements : [],
          money: choices,
          editId: existing?.id,
        }
      : null;
  const { answer, failed: moneyFailed } = useServerQuote(quoteReturnCase, quoteReq);
  const m = answer?.money;
  const suggestion = { cost: m?.suggestedCost ?? 0, customerShare: m?.suggestedShare ?? 0, methodName: m?.methodName };
  const effShipping = m?.shippingCost ?? shippingCost ?? 0;
  const effPaid = m?.paid ?? 0;
  const effPayer: ShippingPayer = payer ?? editPayer ?? m?.payer ?? 'store';
  const effShare = m?.customerShare ?? 0;
  const hasCustomerDamage = chosen.some((l) => l.condition === 'customer_damaged');
  const effSurcharge = m?.surcharge ?? 0;
  const balance = m?.balance ?? 0;
  const difference = m?.difference ?? 0;
  /** Exchange: what the replacement order collects at the door, or 0 when the store owes. */
  const exchangeDue = m?.exchangeDue ?? 0;
  const canRefundNow = balance > 0 && Boolean(order);
  const effMoneyStatus = m?.moneyStatus ?? existing?.moneyStatus ?? 'none';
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

  // The order's other cases are read from the server when the window opens on an order, so the pieces
  // already returned are left out (the dashboard holds only the cases it has shown).
  useEffect(() => {
    if (!orderId || existing) return;
    let live = true;
    loadCasesOfOrder(orderId).then(
      () => {
        const o = ordersStore.get(orderId);
        // Merged, so a choice made while the cases were loading is never wiped.
        if (live && o) setLines((prev) => mergeLines(linesFromOrder(o, type === 'refusal', returnedOf(o, type)), prev));
      },
      // The pieces already returned could not be read: said, never a silent list (the server still refuses a piece returned twice).
      (e) => {
        if (live) notify.error('تعذّر تحميل حالات الطلب', { description: errorMessage(e) });
      },
    );
    return () => {
      live = false;
    };
    // Only when the order changes: the type change sets its own lines.
  }, [orderId]);

  const changeType = (t: CaseType) => {
    // The server keeps a saved case's type (its order status, stock and replacement order were written for it).
    if (existing) return;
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

  // One save at a time: a second click while the first is on its way would register the case
  // (and an exchange's replacement order, or a refund) twice.
  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);

  /** Saves the case; `actor` comes from the PIN gate when the refund is paid now. */
  const save = async (actor = currentActor()) => {
    if (savingRef.current) return;
    for (let k = 0; k < steps.length; k++) if (!check(steps[k].id)) return setStepIndex(k);
    savingRef.current = true;
    setSaving(true);
    try {
      await saveCase(actor);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const saveCase = async (actor: ReturnType<typeof currentActor>) => {
    // An edit saves the amounts it sends, so they are the server's answer for the choices on screen
    // now, never a missing or older answer (that saved a zero or an outdated cost and share).
    // A new case's money is computed by the server from the choices themselves.
    let q = m;
    if (existing && quoteReq) {
      try {
        const fresh = await quoteReturnCase(quoteReq, new AbortController().signal);
        if (Object.keys(fresh.errors).length) {
          setErrors(fresh.errors);
          setStepIndex(steps.findIndex((s) => s.id === 'money'));
          return scrollToFirstError();
        }
        q = fresh.money;
      } catch (e) {
        return void notify.error('تعذّر حفظ الحالة', { description: errorMessage(e) });
      }
    }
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
      shippingCost: q?.shippingCost ?? effShipping,
      customerShare: q?.customerShare ?? effShare,
      paidByCustomer: q?.paid ?? effPaid,
      balance: q?.balance ?? 0, // shown until the server answers with the saved case
      surcharge: q?.surcharge || undefined,
      returnTracking: returnTracking.trim() || undefined,
      status,
      // A refund paid now is recorded on the order right after the case is saved.
      moneyStatus: refundChosen ? 'refund_pending' : (q?.moneyStatus ?? effMoneyStatus),
      date: existing?.date ?? todayISO(),
    };
    const { newOrder, error } = await saveReturnCaseRemote(c, !existing, replacements, choices);
    if (error) return void notify.error('تعذّر حفظ الحالة', { description: error });
    const refundError =
      refundChosen && c.orderId
        ? await refundCustomer(c.orderId, { channel: refund.channel || refundChannels()[0], to: refund.to || order?.customerPhone || '', reference: refund.reference }, actor)
        : undefined;
    setSaved({ caseId: c.id, newOrder, refundError });
    if (refundError) notify.warning('سُجّلت الحالة، ولم يُسجَّل رد المبلغ', { description: refundError });
    else
      notify.success(existing ? 'تم حفظ تعديلات الحالة' : newOrder ? `تم تسجيل الاستبدال وإنشاء الطلب ${newOrder.orderNumber}` : 'تم تسجيل الحالة', { description: c.orderNumber });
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
    /** The server could not be asked; the amounts on screen may be old. */
    moneyFailed,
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
    saving,
    saved,
  };
}

export type ReturnWizard = ReturnType<typeof useReturnWizard>;

import { useState } from 'react';
import { AccordionFields } from '@/components/data-table';
import { Chips, Field, FieldError, inputCls } from '@/components/common/form';
import { formatMoney } from '@/lib/money';
import { moneySummary } from '@/lib/order-flow/ledger';
import { refundDue } from '@/lib/order-flow/rules';
import { getIntegrationName, refundChannels } from '@/lib/order-flow/payment-options';
import * as engine from '@/lib/order-flow/steps';
import { errorsOrNone, type ActionFormProps } from './action-form';

export function ConfirmTransferForm({ order, errors, runRef }: ActionFormProps) {
  const missing = moneySummary(order).prepaidMissing;
  const [reference, setReference] = useState(order.transfer?.reference ?? '');
  const [amount, setAmount] = useState(String(missing));
  runRef.current = (actor) => {
    const e: Record<string, string> = {};
    if (!reference.trim()) e.reference = 'اكتب رقم العملية كما يظهر في رسالة التحويل.';
    const n = Number(amount);
    if (!(n > 0) || n > missing) e.amount = `اكتب مبلغًا من 1 إلى ${formatMoney(missing)}.`;
    return errorsOrNone(e) ?? engine.confirmTransfer(order.id, { amount: n, reference }, actor);
  };
  return (
    <div className="space-y-3 text-xs">
      <p className="text-[#555555]">
        راجع محفظتك أو حسابك على {getIntegrationName(order.transfer?.channel)}، ثم اكتب رقم العملية والمبلغ الذي وصل. المطلوب {formatMoney(missing)}.
      </p>
      <Field label="رقم العملية" error={errors.reference}>
        <input value={reference} onChange={(e) => setReference(e.target.value)} dir="ltr" className={inputCls} autoFocus />
      </Field>
      <Field label="المبلغ الذي وصل" error={errors.amount}>
        <input value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" className={inputCls} />
      </Field>
      <FieldError message={errors.form} />
    </div>
  );
}

export function RemindTransferForm({ order, errors, runRef }: ActionFormProps) {
  runRef.current = (actor) => engine.remindTransfer(order.id, actor);
  return (
    <div className="space-y-2 text-xs">
      <p className="text-[#555555]">تُرسل للعميل رسالة واتساب فيها المبلغ ({formatMoney(moneySummary(order).prepaidMissing)}) ورقم المحفظة، وتبدأ مهلة تحويل جديدة.</p>
      <FieldError message={errors.form} />
    </div>
  );
}

export function SwitchCodForm({ order, errors, runRef }: ActionFormProps) {
  const m = moneySummary(order);
  runRef.current = (actor) => engine.switchToCod(order.id, actor);
  return (
    <div className="space-y-2 text-xs">
      <p className="text-[#555555]">
        يدفع العميل {formatMoney(order.total - m.transferred)} للمندوب عند الاستلام{m.transferred > 0 ? `، والمبلغ الذي حوّله (${formatMoney(m.transferred)}) يُحسب دفعًا جزئيًا` : ''}. استخدمه بعد أن تتفق مع العميل.
      </p>
      <FieldError message={errors.form} />
    </div>
  );
}

export function RefundForm({ order, errors, runRef }: ActionFormProps) {
  const due = refundDue(order);
  const channels = refundChannels();
  const [channel, setChannel] = useState(channels[0]);
  const [to, setTo] = useState(order.customerPhone);
  const [reference, setReference] = useState('');
  const [fee, setFee] = useState('');
  runRef.current = (actor) => {
    const e: Record<string, string> = {};
    if (!to.trim()) e.to = 'اكتب الرقم أو الحساب الذي رددت إليه المبلغ.';
    return errorsOrNone(e) ?? engine.refundCustomer(order.id, { channel, to, reference, fee: Number(fee) || undefined }, actor);
  };
  return (
    <div className="space-y-3 text-xs">
      <div className="rounded-container bg-[#EEEBFF] text-[#2A06C4] p-3 text-center">
        <span className="block font-bold text-base">{formatMoney(due)}</span>
        <span className="block">يُرد المبلغ كاملًا مرة واحدة</span>
      </div>
      <Chips label="طريقة الرد" options={channels.map((c) => ({ id: c, label: c }))} value={channel} onChange={setChannel} />
      <Field label="الرقم أو الحساب المرسَل إليه" error={errors.to}>
        <input value={to} onChange={(e) => setTo(e.target.value)} dir="ltr" className={inputCls} />
      </Field>
      <Field label="رقم العملية أو الإيصال (اختياري)">
        <input value={reference} onChange={(e) => setReference(e.target.value)} dir="ltr" className={inputCls} />
      </Field>
      <Field label="رسوم التحويل على المتجر (اختياري)" hint="العميل يستلم المبلغ كاملًا، والرسوم تُسجَّل تكلفة على المتجر.">
        <input value={fee} onChange={(e) => setFee(e.target.value.replace(/[^d.]/g, ''))} inputMode="decimal" className={inputCls} />
      </Field>
      <FieldError message={errors.form} />
    </div>
  );
}

export function CompensationForm({ order, errors, runRef }: ActionFormProps) {
  const [amount, setAmount] = useState(String(order.total));
  const [reference, setReference] = useState('');
  runRef.current = (actor) => {
    const n = Number(amount);
    if (!(n > 0)) return { amount: 'اكتب مبلغ التعويض.' };
    return engine.recordCompensation(order.id, { amount: n, reference }, actor);
  };
  return (
    <div className="space-y-3 text-xs">
      <AccordionFields fields={[{ label: 'شركة الشحن', value: order.carrierLabel }, { label: 'قيمة الطلب', value: formatMoney(order.total) }]} />
      <Field label="مبلغ التعويض الذي وصل" error={errors.amount}>
        <input value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" className={inputCls} />
      </Field>
      <Field label="رقم التحويل أو الإيصال (اختياري)">
        <input value={reference} onChange={(e) => setReference(e.target.value)} dir="ltr" className={inputCls} />
      </Field>
      <FieldError message={errors.form} />
    </div>
  );
}

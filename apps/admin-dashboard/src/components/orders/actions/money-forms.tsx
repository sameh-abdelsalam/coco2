import { useState } from 'react';
import { AccordionFields } from '@/components/data-table';
import { Chips, Field, FieldError, decimalDigits, inputCls } from '@/components/common/form';
import { formatMoney } from '@/lib/money';
import { moneySummary } from '@/lib/order-flow/ledger';
import { refundDue } from '@/lib/order-flow/rules';
import { getIntegrationName, refundChannels, activeWallets } from '@/lib/order-flow/payment-options';
import { PHONE_ERROR, isEgyptMobile, normalizePhone } from '@/lib/phone';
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
      <p className="text-[var(--c-text-2)]">
        راجع محفظتك أو حسابك على {getIntegrationName(order.transfer?.channel)}، ثم اكتب رقم العملية والمبلغ الذي وصل. المطلوب {formatMoney(missing)}.
      </p>
      <Field label="رقم العملية" error={errors.reference}>
        <input value={reference} onChange={(e) => setReference(e.target.value)} dir="ltr" className={inputCls} autoFocus />
      </Field>
      <Field label="المبلغ الذي وصل" error={errors.amount}>
        <input value={amount} onChange={(e) => setAmount(decimalDigits(e.target.value))} inputMode="decimal" className={inputCls} />
      </Field>
      <FieldError message={errors.form} />
    </div>
  );
}

export function RemindTransferForm({ order, errors, runRef }: ActionFormProps) {
  runRef.current = (actor) => engine.remindTransfer(order.id, actor);
  return (
    <div className="space-y-2 text-xs">
      <p className="text-[var(--c-text-2)]">تُرسل للعميل رسالة واتساب فيها المبلغ ({formatMoney(moneySummary(order).prepaidMissing)}) ورقم المحفظة، وتبدأ مهلة تحويل جديدة.</p>
      <FieldError message={errors.form} />
    </div>
  );
}

export function SwitchCodForm({ order, errors, runRef }: ActionFormProps) {
  const m = moneySummary(order);
  runRef.current = (actor) => engine.switchToCod(order.id, actor);
  return (
    <div className="space-y-2 text-xs">
      <p className="text-[var(--c-text-2)]">
        يدفع العميل {formatMoney(order.total - m.transferred)} للمندوب عند الاستلام{m.transferred > 0 ? `، والمبلغ الذي حوّله (${formatMoney(m.transferred)}) يُحسب دفعًا جزئيًا` : ''}.
        استخدمه بعد أن تتفق مع العميل.
      </p>
      <FieldError message={errors.form} />
    </div>
  );
}

export function RequestPrepayForm({ order, errors, runRef }: ActionFormProps) {
  const wallets = activeWallets();
  const [amount, setAmount] = useState('');
  const [channel, setChannel] = useState(wallets[0]?.id ?? '');
  const [arrived, setArrived] = useState(false);
  const [reference, setReference] = useState('');
  const [senderPhone, setSenderPhone] = useState('');
  runRef.current = (actor) => {
    const e: Record<string, string> = {};
    const n = Number(amount);
    if (!(n > 0) || n > order.total) e.amount = `اكتب مبلغًا من 1 إلى ${formatMoney(order.total)}.`;
    if (!channel) e.channel = 'اختر طريقة التحويل.';
    if (arrived && !reference.trim()) e.reference = 'اكتب رقم العملية.';
    if (senderPhone.trim() && !isEgyptMobile(normalizePhone(senderPhone))) e.senderPhone = PHONE_ERROR;
    return (
      errorsOrNone(e) ??
      engine.requestPrepay(
        order.id,
        { amount: n, channel, arrived, reference: reference.trim() || undefined, senderPhone: senderPhone.trim() ? normalizePhone(senderPhone) : undefined },
        actor,
      )
    );
  };
  if (wallets.length === 0) {
    return <p className="text-xs text-amber-700">ثبّت طريقة تحويل (فودافون كاش أو انستا باي) من إدارة الدفع أولًا لتسجيل الدفع الجزئي.</p>;
  }
  return (
    <div className="space-y-3 text-xs">
      <p className="text-[var(--c-text-2)]">
        يتفق العميل على دفع جزء من المبلغ (الدفع الجزئي) أو الطلب كاملًا مقدمًا بالتحويل قبل الشحن، ويُحصَّل الباقي عند الاستلام. إجمالي الطلب {formatMoney(order.total)}.
      </p>
      <Field label="المبلغ المدفوع مقدمًا" hint="اكتب مبلغ الدفع الجزئي، أو إجمالي الطلب للدفع كاملًا مقدمًا." error={errors.amount}>
        <input value={amount} onChange={(e) => setAmount(decimalDigits(e.target.value))} inputMode="decimal" className={inputCls} autoFocus />
      </Field>
      <Chips label="طريقة التحويل" options={wallets.map((w) => ({ id: w.id, label: w.name }))} value={channel} onChange={setChannel} />
      <FieldError message={errors.channel} />
      <Chips
        label="هل وصل التحويل؟"
        options={[
          { id: 'no', label: 'لم يصل بعد، يُرسل للعميل رابط الدفع' },
          { id: 'yes', label: 'وصل، ويُكتب رقم العملية الآن' },
        ]}
        value={arrived ? 'yes' : 'no'}
        onChange={(v) => setArrived(v === 'yes')}
      />
      {arrived && (
        <Field label="رقم العملية" error={errors.reference}>
          <input value={reference} onChange={(e) => setReference(e.target.value)} dir="ltr" className={inputCls} />
        </Field>
      )}
      <Field label="رقم العميل الذي حوّل منه (اختياري)" hint="يساعد في مطابقة التحويل تلقائيًا." error={errors.senderPhone}>
        <input value={senderPhone} onChange={(e) => setSenderPhone(e.target.value)} dir="ltr" inputMode="tel" placeholder="مثال: 01012345678" className={inputCls} />
      </Field>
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
    if (!to.trim()) e.to = 'اكتب الرقم أو الحساب الذي رُدّ إليه المبلغ.';
    return errorsOrNone(e) ?? engine.refundCustomer(order.id, { channel, to, reference, fee: Number(fee) || undefined }, actor);
  };
  return (
    <div className="space-y-3 text-xs">
      <div className="rounded-container bg-[var(--c-brand-soft)] text-[var(--c-brand)] p-3 text-center">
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
        <input value={fee} onChange={(e) => setFee(decimalDigits(e.target.value))} inputMode="decimal" className={inputCls} />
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
      <AccordionFields
        fields={[
          { label: 'شركة الشحن', value: order.carrierLabel },
          { label: 'قيمة الطلب', value: formatMoney(order.total) },
        ]}
      />
      <Field label="مبلغ التعويض الذي وصل" error={errors.amount}>
        <input value={amount} onChange={(e) => setAmount(decimalDigits(e.target.value))} inputMode="decimal" className={inputCls} />
      </Field>
      <Field label="رقم التحويل أو الإيصال (اختياري)">
        <input value={reference} onChange={(e) => setReference(e.target.value)} dir="ltr" className={inputCls} />
      </Field>
      <FieldError message={errors.form} />
    </div>
  );
}

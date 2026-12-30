import { useRef, useState } from 'react';
import { CarrierShipButtons } from './CarrierShipButtons';
import { cn } from 'cn';
import { Chips, Field, FieldError, decimalDigits, inputCls } from '@/components/common/form';
import { Switch } from '@/components/ui/switch';
import { AccordionFields, StatusChanger } from '@/components/data-table';
import { formatMoney } from '@/lib/money';
import { moneySummary } from '@/lib/order-flow/ledger';
import { piecesCost, stockShortages } from '@/lib/order-flow/stock';
import { shippingQuote } from '@/lib/order-flow/payment-options';
import * as engine from '@/lib/order-flow/steps';
import { CONFIRMATION_LABELS } from '@/lib/order-flow/confirmation';
import { useCarrierOptions } from '../order-carriers';
import { errorsOrNone, type ActionFormProps } from './action-form';

const reasonChips = (list: string[]) => list.map((r) => ({ id: r, label: r }));

/** Reason chips plus "another reason" with a text field (also used by the bulk status window). */
/** Usual reasons for cancelling before shipping (one order or many). */
export const CANCEL_REASONS = ['العميل ألغى', 'طلب مكرر', 'المنتج غير متوفر', 'بيانات غير صحيحة'];

export function ReasonField({ label, options, value, onChange, error }: { label: string; options: string[]; value: string; onChange: (v: string) => void; error?: string }) {
  const custom = !!value && !options.includes(value);
  const [other, setOther] = useState(custom);
  return (
    <div className="space-y-2">
      <Chips
        label={label}
        options={[...reasonChips(options), { id: '__other', label: 'سبب آخر' }]}
        value={other ? '__other' : value}
        onChange={(v) => {
          setOther(v === '__other');
          onChange(v === '__other' ? '' : v);
        }}
      />
      {other && <input value={value} onChange={(e) => onChange(e.target.value)} placeholder="اكتب السبب" className={inputCls} autoFocus />}
      <FieldError message={error} />
    </div>
  );
}

export function ConfirmForm({ order, errors, runRef }: ActionFormProps) {
  const short = stockShortages(order.items ?? []);
  const [allow, setAllow] = useState(false);
  const [how, setHow] = useState<'phone' | 'manual'>('phone');
  const c = order.confirmation;
  runRef.current = (actor) => engine.confirmOrder(order.id, { allowShortage: allow, channel: how }, actor);
  return (
    <div className="space-y-3 text-xs">
      <AccordionFields
        fields={[
          { label: 'العميل', value: order.customerName },
          { label: 'الموبايل', value: order.customerPhone, ltr: true },
          { label: 'العنوان', value: [order.customerGovernorate, order.customerAddress].filter(Boolean).join('، ') },
        ]}
      />
      {c && c.state !== 'manual' && (
        <p className="rounded-container bg-[var(--c-brand-soft)] p-3 text-[var(--c-text)]">
          حالة التأكيد: <span className="font-bold">{CONFIRMATION_LABELS[c.state]}</span>
          {c.customerNote && <span className="block mt-1">ما كتبه العميل: {c.customerNote}</span>}
        </p>
      )}
      <Chips
        label="كيف أكد العميل؟"
        options={[
          { id: 'phone', label: 'أكد في مكالمة هاتفية' },
          { id: 'manual', label: 'أكد برسالة أو بطريقة أخرى' },
        ]}
        value={how}
        onChange={(v) => setHow(v as 'phone' | 'manual')}
      />
      <p className="text-[var(--c-text-2)]">تأكد أن العنوان صحيح. عند التأكيد تُحجز القطع من المخزون.</p>
      {short.length > 0 && (
        <div className="rounded-container bg-amber-50 text-amber-800 p-3 space-y-2">
          <p className="font-bold">المخزون لا يكفي:</p>
          {short.map((s) => (
            <p key={s}>{s}</p>
          ))}
          <Switch checked={allow} onChange={setAllow} label="تأكيد الطلب بدون حجز" description="تُوفَّر القطع قبل التجهيز." />
        </div>
      )}
      <FieldError message={errors.form} />
    </div>
  );
}

export function ProcessForm({ order, errors, runRef }: ActionFormProps) {
  runRef.current = (actor) => engine.startProcessing(order.id, actor);
  return (
    <div className="space-y-2 text-xs">
      <p className="text-[var(--c-text-2)]">يبدأ تجهيز الطلب وتغليفه. {order.stockHeld ? 'القطع محجوزة بالفعل.' : 'ستُحجز القطع من المخزون الآن.'}</p>
      <FieldError message={errors.form} />
    </div>
  );
}

export function ShipForm({ order, errors, runRef }: ActionFormProps) {
  const options = useCarrierOptions(order);
  const [carrier, setCarrier] = useState(options.some((o) => o.id === order.carrier) ? order.carrier : '');
  const [tracking, setTracking] = useState(order.trackingNumber === '-' ? '' : order.trackingNumber);
  const picked = options.find((o) => o.id === carrier);
  const quote = shippingQuote(carrier, order.customerGovernorate ?? order.customerCity, 0, false, order.customerArea);
  const due = moneySummary(order).dueOnDelivery;
  runRef.current = (actor) => {
    if (!picked) return { carrier: 'اختر شركة الشحن.' };
    return engine.handToCourier(order.id, { carrier: picked.id, carrierLabel: picked.label, trackingNumber: tracking }, actor);
  };
  return (
    <div className="space-y-3 text-xs">
      <StatusChanger title="شركات الشحن" options={options.filter((o) => o.group === 'company')} value={carrier} onChange={setCarrier} />
      <StatusChanger title="مناديب المتجر" options={options.filter((o) => o.group === 'courier')} value={carrier} onChange={setCarrier} />
      <FieldError message={errors.carrier} />
      {picked && quote.fromApp && (
        <p className="text-[var(--c-text-2)]">
          سعر {quote.appName} لمحافظة العميل: {formatMoney(quote.price)}.
        </p>
      )}
      <CarrierShipButtons
        orderId={order.id}
        tracking={tracking}
        // The company that made the shipment is the one the order goes out with.
        onTracking={(t, id) => {
          setTracking(t);
          if (options.some((o) => o.id === id)) setCarrier(id);
        }}
      />
      <Field label="رقم البوليصة أو التتبع (اختياري)">
        <input value={tracking} onChange={(e) => setTracking(e.target.value)} dir="ltr" className={inputCls} />
      </Field>
      <div className="rounded-container bg-[var(--c-brand-soft)] text-[var(--c-brand)] p-3 font-bold text-center">
        {due > 0 ? `يحصّل المندوب من العميل ${formatMoney(due)}` : 'الطلب مدفوع، ولا يحصّل المندوب أي مبلغ'}
      </div>
      <FieldError message={errors.form} />
    </div>
  );
}

export function DeliverForm({ order, errors, runRef }: ActionFormProps) {
  const due = moneySummary(order).dueOnDelivery;
  const [full, setFull] = useState(true);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  runRef.current = (actor) => {
    if (full || due === 0) return engine.markDelivered(order.id, { collected: due }, actor);
    const e: Record<string, string> = {};
    const n = Number(amount);
    if (amount === '' || Number.isNaN(n) || n < 0 || n >= due) e.amount = `اكتب مبلغًا أقل من ${formatMoney(due)}.`;
    if (!reason.trim()) e.reason = 'اختر سبب التحصيل الأقل.';
    return errorsOrNone(e) ?? engine.markDelivered(order.id, { collected: n, shortReason: reason }, actor);
  };
  if (due === 0)
    return (
      <div className="space-y-2 text-xs">
        <p className="text-[var(--c-text-2)]">الطلب مدفوع بالكامل، ولا يوجد مبلغ للتحصيل.</p>
        <FieldError message={errors.form} />
      </div>
    );
  return (
    <div className="space-y-3 text-xs">
      <Chips
        label={`هل حصّل المندوب ${formatMoney(due)} كاملة؟`}
        options={[
          { id: 'yes', label: 'نعم، حصّلها كاملة' },
          { id: 'no', label: 'حصّل مبلغًا أقل' },
        ]}
        value={full ? 'yes' : 'no'}
        onChange={(v) => setFull(v === 'yes')}
      />
      {!full && (
        <>
          <Field label="المبلغ الذي حصّله" error={errors.amount}>
            <input value={amount} onChange={(e) => setAmount(decimalDigits(e.target.value))} inputMode="decimal" className={inputCls} />
          </Field>
          <ReasonField label="السبب" options={['خصم متفق عليه مع العميل', 'قطعة ناقصة', 'العميل أخذ جزءًا من الطلب']} value={reason} onChange={setReason} error={errors.reason} />
        </>
      )}
      <p className="text-[var(--c-text-2)]">المبلغ يظهر في صفحة التحصيلات حتى تورّده شركة الشحن أو المندوب.</p>
      <FieldError message={errors.form} />
    </div>
  );
}

export function CancelForm({ order, errors, runRef }: ActionFormProps) {
  const [reason, setReason] = useState('');
  const paid = moneySummary(order).net;
  runRef.current = (actor) => (reason.trim() ? engine.cancelOrder(order.id, { reason }, actor) : { reason: 'اختر سبب الإلغاء.' });
  return (
    <div className="space-y-3 text-xs">
      <ReasonField label="لماذا أُلغي الطلب؟" options={CANCEL_REASONS} value={reason} onChange={setReason} error={errors.reason} />
      {order.stockHeld && <p className="text-[var(--c-text-2)]">ستعود القطع إلى المخزون.</p>}
      {paid > 0 && <p className="rounded-container bg-amber-50 text-amber-800 p-3 font-bold">دفع العميل {formatMoney(paid)}. بعد الإلغاء يظهر زر «رد المبلغ للعميل».</p>}
      <FieldError message={errors.form} />
    </div>
  );
}

/**
 * Lost or damaged by the carrier: what happened, the loss (purchase cost of the pieces and the
 * shipping), who bears it, and for a customer who paid in advance, resend the order or refund.
 */
export function LostForm({ order, errors, runRef }: ActionFormProps) {
  const [kind, setKind] = useState<'lost' | 'damaged'>('lost');
  const [bearer, setBearer] = useState<'carrier' | 'store' | 'split'>('carrier');
  const [carrierAmount, setCarrierAmount] = useState('');
  const [shipping, setShipping] = useState(String(order.shippingCost ?? 0));
  const paid = Math.max(moneySummary(order).net, 0);
  const [resolution, setResolution] = useState<'resend' | 'refund'>('resend');
  const [note, setNote] = useState('');
  const goods = piecesCost(order.items ?? []);
  const loss = goods + (Number(shipping) || 0);
  // Set once the loss is saved, so a retry after a failed resend only resends (the server refuses a second loss).
  const lostSaved = useRef<{ resend: boolean } | null>(null);
  runRef.current = async (actor) => {
    if (!lostSaved.current) {
      const amount = Number(carrierAmount) || 0;
      if (bearer === 'split' && !(amount > 0 && amount < loss)) return { carrierAmount: `اكتب مبلغًا بين صفر و${formatMoney(loss)}.` };
      const error = await engine.markLost(
        order.id,
        { kind, bearer, carrierAmount: amount, shippingCost: Number(shipping) || 0, resolution: paid > 0 ? resolution : undefined, note },
        actor,
      );
      if (error) return error;
      lostSaved.current = { resend: paid > 0 && resolution === 'resend' };
    }
    return lostSaved.current.resend ? engine.resendLostOrder(order.id) : undefined;
  };
  return (
    <div className="space-y-3 text-xs">
      <Chips
        label="ماذا حدث؟"
        options={[
          { id: 'lost', label: 'فُقدت الشحنة' },
          { id: 'damaged', label: 'وصلت تالفة' },
        ]}
        value={kind}
        onChange={(v) => setKind(v as typeof kind)}
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="قيمة القطع بسعر الشراء">
          <div className={cn(inputCls, 'bg-[var(--c-brand-soft)]')}>{formatMoney(goods)}</div>
        </Field>
        <Field label="مصاريف الشحن المدفوعة">
          <input value={shipping} onChange={(e) => setShipping(decimalDigits(e.target.value))} inputMode="decimal" className={inputCls} />
        </Field>
      </div>
      <Chips
        label={`الخسارة ${formatMoney(loss)}، على من؟`}
        options={[
          { id: 'carrier', label: 'شركة الشحن (مطالبة بالتعويض)' },
          { id: 'store', label: 'المتجر (تُسجَّل خسارة)' },
          { id: 'split', label: 'مقسومة بين الاثنين' },
        ]}
        value={bearer}
        onChange={(v) => setBearer(v as typeof bearer)}
      />
      {bearer === 'split' && (
        <Field label="ما تدفعه شركة الشحن" error={errors.carrierAmount} className="max-w-xs">
          <input value={carrierAmount} onChange={(e) => setCarrierAmount(decimalDigits(e.target.value))} inputMode="decimal" className={inputCls} />
        </Field>
      )}
      {paid > 0 && (
        <Chips
          label={`دفع العميل ${formatMoney(paid)} مقدمًا. ماذا تفعل؟`}
          options={[
            { id: 'resend', label: 'إعادة إرسال الطلب (قطع جديدة من المخزون)' },
            { id: 'refund', label: 'رد المبلغ للعميل' },
          ]}
          value={resolution}
          onChange={(v) => setResolution(v as typeof resolution)}
        />
      )}
      <Field label="ملاحظة (اختياري)">
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثل: رقم الشكوى لدى الشركة" className={inputCls} />
      </Field>
      <p className="text-[var(--c-text-2)]">
        تظهر القطع في صفحة البضاعة التالفة{bearer === 'store' ? ' مشطوبة كخسارة' : ' بانتظار التعويض، ويظهر زر لتسجيل التعويض عندما يصل'}.
        {paid > 0 && resolution === 'refund' && ' بعد الحفظ يظهر زر «رد المبلغ للعميل».'}
      </p>
      <FieldError message={errors.form} />
    </div>
  );
}

export function ReopenForm({ order, errors, runRef }: ActionFormProps) {
  const [reason, setReason] = useState('');
  runRef.current = (actor) => (actor.reason || reason.trim() ? engine.reopenOrder(order.id, { ...actor, reason: actor.reason || reason.trim() }) : { reason: 'اكتب السبب.' });
  return (
    <div className="space-y-3 text-xs">
      <p className="text-[var(--c-text-2)]">
        يعود الطلب إلى «جديد» ويبدأ تأكيده من جديد، فتُرسل رسالة التأكيد عبر واتساب إذا كان الإرسال التلقائي مفعّلًا. تُسجَّل الإعادة في سجل الطلب.
      </p>
      <Field label="السبب" error={errors.reason}>
        <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="مثل: العميل اتصل وطلب الطلب مرة أخرى" className={inputCls} />
      </Field>
      <FieldError message={errors.form} />
    </div>
  );
}

export function SendConfirmationForm({ order, errors, runRef }: ActionFormProps) {
  runRef.current = (actor) => engine.sendConfirmation(order.id, actor);
  return (
    <div className="space-y-2 text-xs">
      <p className="text-[var(--c-text-2)]">تُرسل للعميل رسالة واتساب فيها تفاصيل الطلب وزران: تأكيد الطلب أو إلغاؤه. ويتأكد الطلب تلقائيًا عندما يضغط العميل زر التأكيد.</p>
      <FieldError message={errors.form} />
    </div>
  );
}

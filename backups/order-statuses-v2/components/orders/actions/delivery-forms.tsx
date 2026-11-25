import { useState } from 'react';
import { Chips, Field, FieldError, inputCls } from '@/components/common/form';
import { Switch } from '@/components/ui/switch';
import { FloatingRangeCalendar, formatDateRange } from '@/components/ui/floating-range-calendar';
import { cn } from 'cn';
import { AccordionFields, StatusChanger } from '@/components/data-table';
import { useCollection } from '@/lib/collection';
import { settingsStore } from '@/lib/settings-store';
import { formatMoney } from '@/lib/money';
import { moneySummary } from '@/lib/order-flow/ledger';
import { stockShortages } from '@/lib/order-flow/stock';
import { shippingQuote } from '@/lib/order-flow/payment-options';
import * as engine from '@/lib/order-flow/engine';
import { CONFIRMATION_LABELS, sendConfirmation } from '@/lib/order-flow/confirmation';
import { useCarrierOptions } from '../order-carriers';
import { errorsOrNone, type ActionFormProps } from './action-form';

const reasonChips = (list: string[]) => list.map((r) => ({ id: r, label: r }));

/** Reason chips plus "another reason" with a text field. */
function ReasonField({ label, options, value, onChange, error }: { label: string; options: string[]; value: string; onChange: (v: string) => void; error?: string }) {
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
        <p className="rounded-container bg-[#F1F4F7] p-3 text-[#17212F]">
          حالة التأكيد: <span className="font-bold">{CONFIRMATION_LABELS[c.state]}</span>
          {c.customerNote && <span className="block mt-1">ما كتبه العميل: {c.customerNote}</span>}
        </p>
      )}
      <Chips
        label="كيف أكد العميل؟"
        options={[
          { id: 'phone', label: 'اتصلت به وأكد' },
          { id: 'manual', label: 'أكد برسالة أو بطريقة أخرى' },
        ]}
        value={how}
        onChange={(v) => setHow(v as 'phone' | 'manual')}
      />
      <p className="text-[#526174]">تأكد أن العنوان صحيح. عند التأكيد تُحجز القطع من المخزون.</p>
      {short.length > 0 && (
        <div className="rounded-container bg-amber-50 text-amber-800 p-3 space-y-2">
          <p className="font-bold">المخزون لا يكفي:</p>
          {short.map((s) => (
            <p key={s}>{s}</p>
          ))}
          <Switch checked={allow} onChange={setAllow} label="أؤكد الطلب بدون حجز" description="سأوفر القطع قبل التجهيز." />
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
      <p className="text-[#526174]">يبدأ تجهيز الطلب وتغليفه. {order.stockHeld ? 'القطع محجوزة بالفعل.' : 'ستُحجز القطع من المخزون الآن.'}</p>
      <FieldError message={errors.form} />
    </div>
  );
}

export function ShipForm({ order, errors, runRef }: ActionFormProps) {
  const options = useCarrierOptions(order);
  const [carrier, setCarrier] = useState(options.some((o) => o.id === order.carrier) ? order.carrier : '');
  const [tracking, setTracking] = useState(order.trackingNumber === '-' ? '' : order.trackingNumber);
  const picked = options.find((o) => o.id === carrier);
  const quote = shippingQuote(carrier, order.customerGovernorate ?? order.customerCity, 0, false);
  const due = moneySummary(order).dueOnDelivery;
  runRef.current = (actor) => {
    if (!picked) return { carrier: 'اختر شركة الشحن أو المندوب.' };
    return engine.handToCourier(order.id, { carrier: picked.id, carrierLabel: picked.label, trackingNumber: tracking }, actor);
  };
  return (
    <div className="space-y-3 text-xs">
      <StatusChanger title="شركات الشحن" options={options.filter((o) => o.group === 'company')} value={carrier} onChange={setCarrier} />
      <StatusChanger title="مناديب المتجر" options={options.filter((o) => o.group === 'courier')} value={carrier} onChange={setCarrier} />
      <FieldError message={errors.carrier} />
      {picked && quote.fromApp && <p className="text-[#526174]">سعر {quote.appName} لمحافظة العميل: {formatMoney(quote.price)}.</p>}
      <Field label="رقم البوليصة أو التتبع (اختياري)">
        <input value={tracking} onChange={(e) => setTracking(e.target.value)} dir="ltr" className={inputCls} />
      </Field>
      <div className="rounded-container bg-[#E5F5EB] text-[#007E33] p-3 font-bold text-center">{due > 0 ? `يحصّل المندوب من العميل ${formatMoney(due)}` : 'الطلب مدفوع، ولا يحصّل المندوب أي مبلغ'}</div>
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
        <p className="text-[#526174]">الطلب مدفوع بالكامل، ولا يوجد مبلغ للتحصيل.</p>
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
            <input value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" className={inputCls} />
          </Field>
          <ReasonField label="السبب" options={['خصم اتفقت عليه مع العميل', 'قطعة ناقصة', 'العميل أخذ جزءًا من الطلب']} value={reason} onChange={setReason} error={errors.reason} />
        </>
      )}
      <p className="text-[#526174]">المبلغ يظهر في صفحة التحصيلات حتى تورّده شركة الشحن أو المندوب.</p>
      <FieldError message={errors.form} />
    </div>
  );
}

export function FailAttemptForm({ order, errors, runRef }: ActionFormProps) {
  const [settings] = useCollection(settingsStore);
  const max = settings[0].orderFlow.maxDeliveryAttempts;
  const next = (order.deliveryAttempts ?? 0) + 1;
  const [reason, setReason] = useState('');
  runRef.current = (actor) => (reason.trim() ? engine.failAttempt(order.id, { reason }, actor) : { reason: 'اختر السبب.' });
  return (
    <div className="space-y-3 text-xs">
      <p className="font-bold text-[#17212F]">
        المحاولة {next} من {max}
      </p>
      <ReasonField label="ماذا حدث؟" options={['العميل لا يرد', 'العنوان غير واضح', 'العميل طلب موعدًا آخر', 'الهاتف مغلق']} value={reason} onChange={setReason} error={errors.reason} />
      {next >= max && <p className="rounded-container bg-amber-50 text-amber-800 p-3">هذه آخر محاولة. بعدها يمكنك تسجيل رفض الاستلام.</p>}
      <FieldError message={errors.form} />
    </div>
  );
}

export function RetryForm({ order, errors, runRef }: ActionFormProps) {
  runRef.current = (actor) => engine.retryDelivery(order.id, actor);
  return (
    <div className="space-y-2 text-xs">
      <p className="text-[#526174]">يعود الطلب «مع المندوب» لمحاولة توصيل جديدة.</p>
      <FieldError message={errors.form} />
    </div>
  );
}

export function PostponeForm({ order, errors, runRef }: ActionFormProps) {
  const [settings] = useCollection(settingsStore);
  const [indefinite, setIndefinite] = useState(false);
  const [date, setDate] = useState<Date | undefined>();
  const [reserve, setReserve] = useState(settings[0].orderFlow.reserveOnPostpone);
  const [reason, setReason] = useState('');
  const shipped = order.deliveryStatus === 'with_courier' || order.deliveryStatus === 'delivery_failed';
  runRef.current = (actor) => {
    const e: Record<string, string> = {};
    if (!indefinite && !date) e.date = 'اختر تاريخ التأجيل.';
    if (!reason.trim()) e.reason = 'اختر السبب.';
    const until = date ? new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10) : undefined;
    return errorsOrNone(e) ?? engine.postpone(order.id, { until, indefinite, reserve: shipped || reserve, reason }, actor);
  };
  return (
    <div className="space-y-3 text-xs">
      <Chips
        label="إلى متى؟"
        options={[
          { id: 'date', label: 'لتاريخ محدد' },
          { id: 'never', label: 'لأجل غير مسمى' },
        ]}
        value={indefinite ? 'never' : 'date'}
        onChange={(v) => setIndefinite(v === 'never')}
      />
      {!indefinite && (
        <div>
          <FloatingRangeCalendar title="اختر يوم التوصيل الجديد" allowFuture value={date ? { from: date, to: date } : undefined} onApply={(r) => setDate(r.from)}>
            <button type="button" className={cn(inputCls, 'text-right cursor-pointer', errors.date && '!border-rose-400')}>
              {date ? formatDateRange({ from: date, to: date }, 'd MMMM yyyy') : 'اختر التاريخ'}
            </button>
          </FloatingRangeCalendar>
          <FieldError message={errors.date} />
        </div>
      )}
      <ReasonField label="السبب" options={['العميل طلب التأجيل', 'العميل لا يرد', 'العنوان يحتاج تأكيدًا']} value={reason} onChange={setReason} error={errors.reason} />
      {!shipped && order.stockHeld && (
        <Switch
          className="rounded-container border border-[#C5CED9] p-3"
          checked={reserve}
          onChange={setReserve}
          label="احجز القطع لهذا الطلب"
          description={reserve ? 'لن تُباع لعميل آخر.' : 'ترجع للمخزون، ويُتأكد من توفرها عند الاستئناف.'}
        />
      )}
      <FieldError message={errors.form} />
    </div>
  );
}

export function ResumeForm({ order, errors, runRef }: ActionFormProps) {
  runRef.current = (actor) => engine.resumeOrder(order.id, actor);
  return (
    <div className="space-y-2 text-xs">
      <p className="text-[#526174]">يعود الطلب إلى حالته قبل التأجيل{order.stockHeld ? '.' : '، وتُحجز القطع من المخزون إن كانت متوفرة.'}</p>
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
      <ReasonField label="لماذا أُلغي الطلب؟" options={['العميل ألغى', 'طلب مكرر', 'المنتج غير متوفر', 'بيانات غير صحيحة']} value={reason} onChange={setReason} error={errors.reason} />
      {order.stockHeld && <p className="text-[#526174]">ستعود القطع إلى المخزون.</p>}
      {paid > 0 && <p className="rounded-container bg-amber-50 text-amber-800 p-3 font-bold">دفع العميل {formatMoney(paid)}. بعد الإلغاء يظهر زر «رد الفلوس للعميل».</p>}
      <FieldError message={errors.form} />
    </div>
  );
}

export function LostForm({ order, errors, runRef }: ActionFormProps) {
  const [note, setNote] = useState('');
  runRef.current = (actor) => engine.markLost(order.id, { note }, actor);
  return (
    <div className="space-y-3 text-xs">
      <p className="text-[#526174]">تُسجَّل الشحنة مفقودة أو تالفة لدى {order.carrierLabel}، ويظهر زر لتسجيل التعويض عندما يصل.</p>
      <Field label="ملاحظة (اختياري)">
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثل: رقم الشكوى لدى الشركة" className={inputCls} />
      </Field>
      <FieldError message={errors.form} />
    </div>
  );
}

export function ReopenForm({ order, errors, runRef }: ActionFormProps) {
  const [reason, setReason] = useState('');
  runRef.current = (actor) => (actor.reason || reason.trim() ? engine.reopenOrder(order.id, { ...actor, reason: actor.reason || reason.trim() }) : { reason: 'اكتب السبب.' });
  return (
    <div className="space-y-3 text-xs">
      <p className="text-[#526174]">يعود الطلب إلى «جديد» لتؤكده من جديد. تُسجَّل الإعادة في سجل الطلب.</p>
      <Field label="السبب" error={errors.reason}>
        <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="مثل: العميل اتصل وطلب الطلب مرة أخرى" className={inputCls} />
      </Field>
      <FieldError message={errors.form} />
    </div>
  );
}

export function SendConfirmationForm({ order, errors, runRef }: ActionFormProps) {
  runRef.current = () => {
    sendConfirmation(order.id);
  };
  return (
    <div className="space-y-2 text-xs">
      <p className="text-[#526174]">تُرسل للعميل رسالة واتساب فيها تفاصيل الطلب وأزرار: تأكيد، أو تعديل، أو إلغاء. ويتأكد الطلب تلقائيًا عندما يضغط العميل تأكيد.</p>
      <FieldError message={errors.form} />
    </div>
  );
}

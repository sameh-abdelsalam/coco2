import React, { useState } from 'react';
import { BellRing, MessagesSquare, Wallet } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Collapse } from '@/components/ui/collapse';
import { StatusNote } from '@/components/data-table';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { Chips, SectionActions, UnitInput } from '@/components/common/form';
import { CouponChips } from '@/components/common/CouponChips';
import { fetchWATemplates, resubmitWATemplates, type WATemplate } from '@/lib/api/whatsapp-api';
import { OwnWording } from './OwnWording';
import { useLastSeen } from '@/lib/last-seen';
import { reportFailure } from '@/lib/api/records';
import { notify } from '@/lib/notify';
import type { SectionOf } from '@/lib/section-save';
import type { WAMessages } from '@/lib/settings-store';

/** The customer's messages in the merchant's words (keys as on the API, metachannels/templates.go). */
const TITLES: Record<string, string> = {
  order_confirm: 'طلب التأكيد (الدفع عند الاستلام)',
  order_confirm_pay: 'طلب التأكيد مع الدفع المقدم',
  confirm_reminder: 'تذكير التأكيد',
  confirm_reminder_code: 'تذكير التأكيد مع كود خصم',
  confirm_reminder_short: 'تذكير التأكيد بدون الموعد',
  confirm_reminder_code_short: 'تذكير التأكيد مع كود بدون الموعد',
  payment_reminder: 'تذكير الدفع',
  payment_reminder_code: 'تذكير الدفع مع كود خصم',
  order_confirmed: 'تأكيد الطلب للعميل',
  payment_received: 'وصول المبلغ',
  order_cancelled: 'إلغاء الطلب',
  order_shipped: 'شحن الطلب',
  order_delivered: 'تسليم الطلب',
  cart_reminder_1: 'تذكير السلة',
  cart_reminder_2: 'تذكير السلة مع كود خصم',
  cart_reminder_3: 'آخر تذكير بالسلة',
};

/** Messages the merchant may turn off (orders.SwitchableMessages); the others follow the order. */
const SWITCHABLE = new Set(['order_confirmed', 'payment_received', 'order_cancelled', 'order_shipped', 'order_delivered']);

const REVIEW: Record<WATemplate['status'], { tone: 'success' | 'waiting' | 'danger'; text: string }> = {
  APPROVED: { tone: 'success', text: 'معتمدة من Meta' },
  PENDING: { tone: 'waiting', text: 'تنتظر موافقة Meta' },
  MISSING: { tone: 'waiting', text: 'لم تُرسل إلى Meta للمراجعة بعد' },
  REJECTED: { tone: 'danger', text: 'رفضتها Meta' },
  PAUSED: { tone: 'danger', text: 'أوقفتها Meta بسبب تقييم العملاء' },
  '': { tone: 'waiting', text: 'تُعتمد بعد ربط الرقم' },
};

const boxCls = 'p-3 rounded-container bg-[#F4FBF7] border border-[#C8C8C8]';
const btn =
  'motion-micro motion-press inline-flex items-center gap-2 px-4 py-2 rounded-control border border-[#C8C8C8] bg-white text-sm font-bold text-[#333333] cursor-pointer disabled:opacity-50';

type Props = { m: WAMessages; set: (p: Partial<WAMessages>) => void; section: SectionOf<WAMessages> };

/** Every message the customer gets: its text, Meta's review, and on/off for the optional ones. */
const MessagesCard: React.FC<Props> = ({ m, set, section }) => {
  const [again, setAgain] = useState(0);
  const [busy, setBusy] = useState(false);
  const state = useLastSeen('wa-templates', () => fetchWATemplates(), again).data;
  const off = new Set(m.off ?? []);
  const toggle = (key: string, on: boolean) => set({ off: on ? [...off].filter((k) => k !== key) : [...off, key] });
  const own = new Set(m.own ?? []);
  const choose = (key: string, on: boolean) => set({ own: on ? [...own, key] : [...own].filter((k) => k !== key) });
  const needsReview = state?.templates.some((t) => t.status === 'MISSING' || t.status === 'REJECTED');
  const resubmit = () => {
    setBusy(true);
    void resubmitWATemplates().then((error) => {
      setBusy(false);
      if (error) return reportFailure(error);
      notify.success('أُرسلت الرسائل إلى Meta للمراجعة');
      setAgain((n) => n + 1);
    });
  };
  return (
    <Card icon={MessagesSquare} title="رسائل العميل على واتساب" description="رسالة واضحة لكل مرحلة من الطلب، بنص ثابت أو بأسلوبك بعد موافقة Meta. الأزرار تفتح صفحات المتجر.">
      <Switch
        checked={m.freeText ?? true}
        onChange={(v) => set({ freeText: v })}
        label="إرسال رسائل التسويق نصًا مجانيًا داخل 24 ساعة"
        description="إذا راسل العميل المتجر خلال آخر 24 ساعة، تُرسل رسائل السلة والأكواد نصًا عاديًا بنفس الكلام دون تكلفة رسالة تسويق."
        className={boxCls}
      />
      {!state ? (
        <DotsSpinner />
      ) : (
        <div className="space-y-3">
          {state.templates.map((t) => {
            const review = REVIEW[t.status];
            return (
              <div key={t.key} className="rounded-container border border-[#C8C8C8] p-3 space-y-2">
                <div className="flex items-center justify-between gap-3 pb-1.5 border-b border-[#0F9D58]/30">
                  <h3 className="text-xs font-bold text-[#333333]">{TITLES[t.key] ?? t.key}</h3>
                  {SWITCHABLE.has(t.key) && <Switch checked={!off.has(t.key)} onChange={(v) => toggle(t.key, v)} label={`إرسال ${TITLES[t.key]}`} hideLabel />}
                </div>
                <StatusNote tone={review.tone} text={review.text + (t.reason ? `. السبب: ${t.reason}` : '')} />
                <p className="whitespace-pre-line text-xs leading-relaxed text-[#333333] bg-[#F4FBF7] rounded-container p-2">{t.preview}</p>
                {t.buttons.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {t.buttons.map((b) => (
                      <span key={b} className="px-2 py-0.5 rounded-badge border border-[#C8C8C8] text-[11px] text-[#0B5E3B]">
                        {b}
                      </span>
                    ))}
                  </div>
                )}
                <OwnWording
                  t={t}
                  connected={state.connected}
                  title={TITLES[t.key] ?? t.key}
                  chosen={own.has(t.key)}
                  onChoose={(on) => choose(t.key, on)}
                  onChanged={() => setAgain((n) => n + 1)}
                />
              </div>
            );
          })}
          {state.connected && needsReview && (
            <button type="button" className={btn} disabled={busy} onClick={resubmit}>
              إرسال الرسائل الناقصة إلى Meta للمراجعة
            </button>
          )}
        </div>
      )}
      <SectionActions saveLabel="حفظ الرسائل" section={section('messages', ['off', 'freeText', 'own'])} />
    </Card>
  );
};

/** Reminders of an unanswered confirmation request. */
const ConfirmReminderCard: React.FC<Props> = ({ m, set, section }) => {
  const r = m.confirmReminder;
  const setR = (p: Partial<WAMessages['confirmReminder']>) => set({ confirmReminder: { ...r, ...p } });
  const quiet = m.quiet ?? null;
  return (
    <Card icon={BellRing} title="تذكير التأكيد" description="يذكّر العميل الذي لم يرد على طلب التأكيد، قبل انتهاء مهلة الرد.">
      <Chips
        label="عدد التذكيرات"
        options={[
          { id: '0', label: 'بدون تذكير' },
          { id: '1', label: 'تذكير واحد' },
          { id: '2', label: 'تذكيران' },
        ]}
        value={String(r.count)}
        onChange={(id) => setR({ count: Number(id) })}
      />
      <Collapse open={r.count > 0} innerClassName="space-y-3">
        <label className="flex flex-col gap-1.5 max-w-sm">
          <span className="text-xs font-bold text-[#555555]">يُرسل بعد وصول طلب التأكيد بمدة</span>
          <UnitInput value={String(r.afterHours)} onChange={(v) => setR({ afterHours: Number(v) || 0 })} unit="ساعة" />
          <span className="text-[11px] text-[#737373]">من نصف ساعة إلى 48 ساعة، والتذكير الثاني بعد نفس المدة. اجعلها أقل من مهلة الرد.</span>
        </label>
        <Switch
          checked={r.showDeadline}
          onChange={(v) => setR({ showDeadline: v })}
          label="إظهار آخر موعد للتأكيد"
          description="يُضاف سطر بموعد انتهاء مهلة الرد، أو الإلغاء التلقائي إن كان مفعلًا."
          className={boxCls}
        />
        <CouponChips
          label="كود خصم للطلب القادم"
          value={r.discountId}
          onChange={(id) => setR({ discountId: id })}
          hint="يشجع العميل على التأكيد، ويظهر في الرسالة بقيمته مع زر نسخ الكود. رسالة الكود تُحسب رسالة تسويق."
        />
        <Switch
          checked={!!quiet}
          onChange={(v) => set({ quiet: v ? { from: 23, to: 9 } : null })}
          label="عدم إرسال التذكير ليلًا"
          description="التذكير المستحق في هذه الساعات يُرسل عند انتهائها."
          className={boxCls}
        />
        <Collapse open={!!quiet} innerClassName="grid grid-cols-2 gap-3 max-w-sm">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-bold text-[#555555]">من الساعة</span>
            <UnitInput value={String(quiet?.from ?? 23)} onChange={(v) => set({ quiet: { from: Number(v) || 0, to: quiet?.to ?? 9 } })} unit="(0 - 23)" integer />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-bold text-[#555555]">إلى الساعة</span>
            <UnitInput value={String(quiet?.to ?? 9)} onChange={(v) => set({ quiet: { from: quiet?.from ?? 23, to: Number(v) || 0 } })} unit="(0 - 23)" integer />
          </label>
        </Collapse>
      </Collapse>
      <SectionActions saveLabel="حفظ تذكير التأكيد" section={section('reminder', ['confirmReminder', 'quiet'])} />
    </Card>
  );
};

/** The prepaid orders: the transfer reminder's code and what happens when the money does not arrive. */
const PaymentCard: React.FC<Props> = ({ m, set, section }) => (
  <Card icon={Wallet} title="الدفع المقدم" description="الطلب المدفوع مقدمًا تصله رسالة واحدة فيها الدفع، ويتأكد وحده عند وصول المبلغ. موعد تذكير الدفع يُضبط في وسيلة الدفع.">
    <CouponChips
      label="كود خصم مع تذكير الدفع"
      value={m.paymentDiscountId}
      onChange={(id) => set({ paymentDiscountId: id })}
      hint="يظهر في التذكير بقيمته مع زر نسخ الكود. رسالة الكود تُحسب رسالة تسويق."
    />
    <Chips
      label="إذا لم يصل المبلغ قبل الموعد"
      options={[
        { id: '', label: 'يظهر الطلب في «يحتاج إجراء» مع السبب' },
        { id: 'cancel', label: 'يُلغى الطلب تلقائيًا' },
      ]}
      value={m.notPaid ?? ''}
      onChange={(id) => set({ notPaid: id as WAMessages['notPaid'] })}
    />
    <SectionActions saveLabel="حفظ الدفع المقدم" section={section('payment', ['paymentDiscountId', 'notPaid'])} />
  </Card>
);

/** The WhatsApp messages' cards on the official confirmation page. */
export const WAMessagesCards: React.FC<Props> = (p) => (
  <>
    <MessagesCard {...p} />
    <ConfirmReminderCard {...p} />
    <PaymentCard {...p} />
  </>
);

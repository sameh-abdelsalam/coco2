import React from 'react';
import { BellRing, Wallet } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Collapse } from '@/components/ui/collapse';
import { Chips, FieldError, SectionActions, UnitInput } from '@/components/common/form';
import { CouponSelect } from '@/components/common/CouponSelect';
import { HourSelect } from '@/components/common/HourSelect';
import type { SectionOf } from '@/lib/section-save';
import type { WAMessages } from '@/lib/settings-store';

const boxCls = 'p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]';

type Props = { m: WAMessages; set: (p: Partial<WAMessages>) => void; section: SectionOf<WAMessages> };

/** Reminders of an unanswered confirmation request. */
const ConfirmReminderCard: React.FC<Props> = ({ m, set, section }) => {
  const [error, setError] = React.useState('');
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
          <span className="text-xs font-bold text-[var(--c-text-2)]">يُرسل بعد وصول طلب التأكيد بمدة</span>
          <UnitInput value={String(r.afterHours)} onChange={(v) => (setR({ afterHours: Number(v) || 0 }), setError(''))} unit="ساعة" />
          <span className="text-[11px] text-[var(--c-muted)]">من نصف ساعة إلى 48 ساعة، والتذكير الثاني بعد نفس المدة. اجعلها أقل من مهلة الرد.</span>
        </label>
        <Switch
          checked={r.showDeadline}
          onChange={(v) => setR({ showDeadline: v })}
          label="إظهار آخر موعد للتأكيد"
          description="يُضاف سطر بموعد انتهاء مهلة الرد، أو الإلغاء التلقائي إن كان مفعلًا."
          className={boxCls}
        />
        <CouponSelect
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
          <HourSelect label="من الساعة" value={quiet?.from ?? 23} onChange={(h) => set({ quiet: { from: h, to: quiet?.to ?? 9 } })} />
          <HourSelect label="إلى الساعة" value={quiet?.to ?? 9} onChange={(h) => set({ quiet: { from: quiet?.from ?? 23, to: h } })} />
        </Collapse>
      </Collapse>
      <FieldError message={error} />
      <SectionActions
        saveLabel="حفظ تذكير التأكيد"
        section={section('reminder', ['confirmReminder', 'quiet'], () => {
          const bad = r.count > 0 && !(r.afterHours >= 0.5 && r.afterHours <= 48) ? 'مدة التذكير من نصف ساعة إلى 48 ساعة.' : '';
          setError(bad);
          return !bad;
        })}
      />
    </Card>
  );
};

/** The prepaid orders: the transfer reminder's code and what happens when the money does not arrive. */
const PaymentCard: React.FC<Props> = ({ m, set, section }) => (
  <Card icon={Wallet} title="الدفع المقدم" description="الطلب المدفوع مقدمًا تصله رسالة واحدة فيها الدفع، ويتأكد وحده عند وصول المبلغ. موعد تذكير الدفع يُضبط في وسيلة الدفع.">
    <CouponSelect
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

/** The official way's message settings on the «الإعدادات» tab. */
export const WAOptionsCards: React.FC<Props> = (p) => (
  <>
    <ConfirmReminderCard {...p} />
    <PaymentCard {...p} />
  </>
);

import React from 'react';
import { BellRing, Wallet } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Collapse } from '@/components/ui/collapse';
import { Chips, SectionActions, UnitInput } from '@/components/common/form';
import { CouponChips } from '@/components/common/CouponChips';
import type { SectionOf } from '@/lib/section-save';
import type { WAMessages } from '@/lib/settings-store';

const boxCls = 'p-3 rounded-container bg-[#F4FBF7] border border-[#C8C8C8]';

type Props = { m: WAMessages; set: (p: Partial<WAMessages>) => void; section: SectionOf<WAMessages> };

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

/** The official way's message settings on the «الإعدادات» tab. */
export const WAOptionsCards: React.FC<Props> = (p) => (
  <>
    <ConfirmReminderCard {...p} />
    <PaymentCard {...p} />
  </>
);

import React from 'react';
import { BellRing } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Collapse } from '@/components/ui/collapse';
import { Chips, FieldError, SectionActions, UnitInput } from '@/components/common/form';
import { CouponSelect } from '@/components/common/CouponSelect';
import { QuietHoursCard } from '@/components/settings/QuietHoursCard';
import type { SectionOf } from '@/lib/section-save';
import type { WAMessages } from '@/lib/settings-store';

const boxCls = 'p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]';

type Props = { m: WAMessages; set: (p: Partial<WAMessages>) => void; section: SectionOf<WAMessages> };

/** Reminders of an unanswered confirmation request. */
const ConfirmReminderCard: React.FC<Props> = ({ m, set, section }) => {
  const [error, setError] = React.useState('');
  const r = m.confirmReminder;
  const setR = (p: Partial<WAMessages['confirmReminder']>) => set({ confirmReminder: { ...r, ...p } });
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
      </Collapse>
      <FieldError message={error} />
      <SectionActions
        saveLabel="حفظ تذكير التأكيد"
        section={section('reminder', ['confirmReminder'], () => {
          const bad = r.count > 0 && !(r.afterHours >= 0.5 && r.afterHours <= 48) ? 'مدة التذكير من نصف ساعة إلى 48 ساعة.' : '';
          setError(bad);
          return !bad;
        })}
      />
    </Card>
  );
};

/** The official way's message settings on the «الإعدادات» tab. */
export const WAOptionsCards: React.FC<Props> = (p) => (
  <>
    <ConfirmReminderCard {...p} />
    <QuietHoursCard />
  </>
);

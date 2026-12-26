import { endsBefore, waitWords } from '@/lib/wait-words';
import React from 'react';
import { BellRing } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { Collapse } from '@/components/ui/collapse';
import { Chips } from '@/components/common/form';
import { WaitInput } from '@/components/common/WaitInput';
import { StatusNote } from '@/components/data-table/status-note';
import { CouponSelect } from '@/components/common/CouponSelect';
import { SettingsStep } from '@/components/common/SettingsSteps';
import type { SectionOf } from '@/lib/section-save';
import type { WAMessages } from '@/lib/settings-store';

const COUNTS = ['بدون تذكير', 'تذكير واحد', 'تذكيران'];

/** Reminders of an unanswered confirmation request (the official way only; orders/reminders.go). */
export const ConfirmReminderStep: React.FC<{
  m: WAMessages;
  was: WAMessages;
  set: (p: Partial<WAMessages>) => void;
  section: SectionOf<WAMessages>;
  replyHours: number;
  replyAt?: number;
}> = ({ m, was, set, section, replyHours, replyAt }) => {
  const [error, setError] = React.useState('');
  const r = m.confirmReminder;
  const setR = (p: Partial<WAMessages['confirmReminder']>) => set({ confirmReminder: { ...r, ...p } });
  const now = was.confirmReminder;
  // The hours of the day a request may arrive at and still get its reminder before the reply time ends.
  const reached = endsBefore({ hours: r.afterHours, at: r.at }, { hours: replyHours, at: replyAt });
  return (
    <SettingsStep
      id="reminder"
      icon={BellRing}
      title="تذكير العميل بالتأكيد"
      description="هل تُرسل رسالة تذكير للعميل الذي لم يرد؟"
      value={now.count ? `${COUNTS[now.count]}، بعد ${waitWords(now.afterHours, 'hour', now.at)}` : COUNTS[0]}
      example={
        r.count > 0
          ? `عميل وصلته رسالة التأكيد ولم يرد: يصله تذكير بعد ${waitWords(r.afterHours, 'hour', r.at)}${r.count > 1 ? '، ثم تذكير ثانٍ بعد نفس المدة إذا بقي دون رد' : ''}.`
          : undefined
      }
      affects="الطلبات التي تنتظر رد العميل. لا يُرسل التذكير في ساعات الهدوء، وهي في إعدادات «السلات المتروكة»."
      section={section('reminder', ['confirmReminder'], () => {
        const bad = r.count > 0 && !(r.afterHours >= 0.5 && r.afterHours <= 48) ? 'مدة التذكير من نصف ساعة إلى يومين.' : '';
        setError(bad);
        return !bad;
      })}
    >
      <Chips label="عدد التذكيرات" options={COUNTS.map((label, i) => ({ id: String(i), label }))} value={String(r.count)} onChange={(id) => setR({ count: Number(id) })} />
      <Collapse open={r.count > 0} innerClassName="space-y-3">
        <WaitInput
          label="يُرسل التذكير بعد"
          hint="من وصول رسالة التأكيد، من نصف ساعة إلى يومين. التذكير الثاني بعد الأول بنفس المدة."
          error={error}
          value={r.afterHours}
          at={r.at}
          base="hour"
          units={['minute', 'hour', 'day']}
          hourOfDay
          onChange={(afterHours, at) => setR({ afterHours, at })}
        />
        {reached === 0 ? (
          <StatusNote
            tone="waiting"
            text={`لن يُرسل هذا التذكير: مدة انتظار رد العميل ${waitWords(replyHours, 'hour', replyAt)} فقط. اختر مدة أقصر منها، أو زد مدة التنبيه في «العميل الذي لم يرد».`}
          />
        ) : (
          reached < 24 && (
            <StatusNote
              tone="info"
              text={`قد لا يُرسل التذكير لبعض الطلبات: مدة انتظار رد العميل ${waitWords(replyHours, 'hour', replyAt)}، وقد تنتهي قبل موعد التذكير حسب ساعة وصول رسالة التأكيد.`}
            />
          )
        )}
        <Switch
          checked={r.showDeadline}
          onChange={(v) => setR({ showDeadline: v })}
          label="إظهار آخر موعد للتأكيد"
          description="يُضاف سطر بموعد انتهاء مهلة الرد، أو الإلغاء التلقائي إن كان مفعلًا."
          className="p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]"
        />
        <CouponSelect
          label="كود خصم للطلب القادم (اختياري)"
          value={r.discountId}
          onChange={(id) => setR({ discountId: id })}
          hint="يشجع العميل على التأكيد، ويظهر في الرسالة بقيمته مع زر نسخ الكود. رسالة الكود تُحسب رسالة تسويق."
        />
      </Collapse>
    </SettingsStep>
  );
};

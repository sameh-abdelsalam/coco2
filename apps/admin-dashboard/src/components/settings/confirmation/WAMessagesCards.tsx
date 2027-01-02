import { remindedBefore, waitWords, type Wait } from '@/lib/wait-words';
import { useState } from 'react';
import { BellRing } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { Collapse } from '@/components/ui/collapse';
import { Chips } from '@/components/common/form';
import { WaitInput } from '@/components/common/WaitInput';
import { StatusNote } from '@/components/data-table/status-note';
import { CouponSelect } from '@/components/common/CouponSelect';
import { SettingsStep } from '@/components/common/SettingsSteps';
import { useWhatsAppNeed } from '@/lib/needs';
import { useSettingsDraft } from '@/lib/settings-draft';
import type { WAMessages } from '@/lib/settings-store';

const COUNTS = ['بدون تذكير', 'تذكير واحد', 'تذكيران'];

/** Reminders of an unanswered confirmation request (the official way only; orders/reminders.go). */
export function ConfirmReminderStep() {
  const { saved, draft, setDraft, partOf } = useSettingsDraft();
  const m = draft.waMessages;
  const need = useWhatsAppNeed('تذكير العميل بالتأكيد', ['confirm_reminder', 'confirm_reminder_short', 'confirm_reminder_code', 'confirm_reminder_code_short']);
  // What ends the wait for the customer's reply: the no-reply alert, and the automatic cancel when it is on.
  const { replyHours, replyAt, autoCancelHours, autoCancelAt } = saved.confirmation;
  const ends: Wait[] = [{ hours: replyHours ?? 6, at: replyAt }, ...(autoCancelHours > 0 ? [{ hours: autoCancelHours, at: autoCancelAt }] : [])];
  const [error, setError] = useState('');
  const r = m.confirmReminder;
  const setR = (p: Partial<WAMessages['confirmReminder']>) => setDraft((d) => ({ ...d, waMessages: { ...d.waMessages, confirmReminder: { ...r, ...p } } }));
  // The server reminds only while the order waits: not after the reply time, nor once it is cancelled.
  const reached = (nth: number) => remindedBefore({ hours: r.afterHours, at: r.at }, nth, ends);
  const note = !reached(1)
    ? 'لن يُرسل هذا التذكير: ينتهي انتظار رد العميل قبل موعده.'
    : r.count > 1 && !reached(2)
      ? 'لن يُرسل التذكير الثاني: ينتهي انتظار رد العميل قبل موعده.'
      : reached(r.count) < 24
        ? 'قد لا يُرسل التذكير لبعض الطلبات: ينتهي انتظار رد العميل قبل موعده حسب ساعة وصول رسالة التأكيد.'
        : '';
  return (
    <SettingsStep
      id="reminder"
      icon={BellRing}
      title="تذكير العميل بالتأكيد"
      description="هل تُرسل رسالة تذكير للعميل الذي لم يرد؟"
      example={
        r.count > 0
          ? `عميل وصلته رسالة التأكيد ولم يرد: يصله تذكير بعد ${waitWords(r.afterHours, 'hour', r.at)}${r.count > 1 ? '، ثم تذكير ثانٍ بعد نفس المدة إذا بقي دون رد' : ''}.`
          : undefined
      }
      affects="الطلبات التي تنتظر رد العميل. لا يُرسل التذكير في ساعات الهدوء، وهي في «رسائل السلات المتروكة»."
      need={need}
      section={partOf('waMessages')('reminder', ['confirmReminder'], () => {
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
        {note && <StatusNote tone="waiting" text={`${note} اختر مدة أقصر، أو زد مدة الانتظار في «العميل الذي لم يرد».`} />}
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
}

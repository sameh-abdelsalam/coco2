import type { SectionOf } from '@/lib/section-save';
import { ListChecks } from 'lucide-react';
import React from 'react';
import { cn } from 'cn';
import { MoneyInput } from '@/components/shipping/ShippingPolicies';
import type { CallRule, StoreSettings } from '@/lib/settings-store';
import { Chips, FieldError, SectionActions, inputCls } from '@/components/common/form';
import { latinDigits } from '@/lib/csv';
import { Card } from '@/components/ui/card';

type Confirmation = StoreSettings['confirmation'];

const CALL_RULES: { id: CallRule; label: string }[] = [
  { id: 'whatsapp_call', label: 'رسالة واتساب ثم مكالمة' },
  { id: 'call', label: 'مكالمة فقط' },
  { id: 'whatsapp', label: 'رسالة واتساب فقط' },
];

/** Confirmation rules: reply time, auto cancel, phone call and who needs one (owner 2026-12-17). The trust rate moved to the customers settings tab (2026-12-09). */
// The send-result wait is for the quick link only: Meta answers a send at once (owner 2026-12-06).
export const ConfirmationRulesCards: React.FC<{ c: Confirmation; set: (p: Partial<Confirmation>) => void; section: SectionOf<Confirmation>; official?: boolean }> = ({
  c,
  set,
  section,
  official = false,
}) => {
  const [error, setError] = React.useState('');
  const validate = () => {
    const reply = c.replyHours ?? 6;
    const cancel = c.autoCancelHours ?? 0;
    const result = c.sendResultHours ?? 6;
    const bad = !(reply >= 1 && reply <= 720)
      ? 'مهلة الرد من 1 إلى 720 ساعة.'
      : !(cancel >= 0 && cancel <= 720)
        ? 'الإلغاء التلقائي من 0 إلى 720 ساعة.'
        : !(result >= 0 && result <= 720)
          ? 'مهلة نتيجة الإرسال من 0 إلى 720 ساعة.'
          : '';
    setError(bad);
    return !bad;
  };
  return (
    <>
      <Card icon={ListChecks} title="قواعد التأكيد" description="تحدد ما يحدث للطلب إذا لم يرد العميل.">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-3xl">
          {(
            [
              ['replyHours', 'مهلة الرد', 'بعدها يظهر الطلب في «يحتاج إجراء».', 6],
              ['autoCancelHours', 'إلغاء الطلب غير المؤكد تلقائيًا بعد', 'اكتب 0 لعدم الإلغاء التلقائي.', 0],
              ['sendResultHours', 'مهلة نتيجة إرسال الرسالة', 'إذا لم تصل نتيجة إرسال الرسالة خلالها تُعد فاشلة ويمكن إرسالها مرة أخرى.', 6],
            ] as const
          )
            .filter(([k]) => !(official && k === 'sendResultHours'))
            .map(([k, label, hint, fallback]) => (
              <label key={k} className="flex flex-col gap-1.5">
                <span className="text-xs font-bold text-[var(--c-text-2)]">{label}</span>
                <div className="relative">
                  <input
                    value={String(c[k] ?? fallback)}
                    onChange={(e) => (set({ [k]: Number(latinDigits(e.target.value).replace(/\D/g, '')) || 0 }), setError(''))}
                    inputMode="numeric"
                    className={cn(inputCls, 'pl-14')}
                  />
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[var(--c-text-2)]">ساعة</span>
                </div>
                <span className="text-[11px] text-[var(--c-muted)]">{hint}</span>
              </label>
            ))}
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-bold text-[var(--c-text-2)]">حد المكالمة للطلبات الكبيرة (جنيه)</span>
            <MoneyInput value={c.callAbove} onChange={(v) => set({ callAbove: v })} label="حد المكالمة للطلبات الكبيرة" placeholder="1000" />
            <span className="text-[11px] text-[var(--c-muted)]">
              الطلبات بهذه القيمة فأكثر تحتاج مكالمة هاتفية حتى من العميل الموثوق. إذا تُرك فارغًا يكون 1000 ج.م، واكتب 0 لإيقافه.
            </span>
          </label>
        </div>
        <div className="space-y-1">
          <Chips label="تأكيد الطلبات الكبيرة" options={CALL_RULES} value={c.bigOrders ?? 'whatsapp_call'} onChange={(v) => set({ bigOrders: v as CallRule })} />
          <span className="block text-[11px] text-[var(--c-muted)]">
            للطلبات من حد المكالمة فأكثر. «رسالة واتساب ثم مكالمة»: بعد تأكيد العميل على واتساب يظهر الطلب في «يحتاج إجراء» حتى تتصل به. «مكالمة فقط»: لا تُرسل رسالة، ويظهر الطلب في
            «يحتاج إجراء» مباشرة.
          </span>
        </div>
        <div className="space-y-1">
          <Chips
            label="تأكيد العملاء بتقييم «خطر» أو «خطر جدًا»"
            options={CALL_RULES}
            value={c.riskyCustomers ?? 'whatsapp_call'}
            onChange={(v) => set({ riskyCustomers: v as CallRule })}
          />
          <span className="block text-[11px] text-[var(--c-muted)]">«رسالة واتساب فقط»: يكفي تأكيد العميل على واتساب.</span>
        </div>

        <FieldError message={error} />
        <SectionActions
          saveLabel="حفظ قواعد التأكيد"
          section={section('rules', ['replyHours', 'autoCancelHours', 'sendResultHours', 'callAbove', 'bigOrders', 'riskyCustomers'], validate)}
        />
      </Card>
    </>
  );
};

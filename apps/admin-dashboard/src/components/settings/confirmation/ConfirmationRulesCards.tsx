import { countWords } from '@/lib/count-words';
import { Hourglass, PhoneCall } from 'lucide-react';
import React from 'react';
import type { SectionOf } from '@/lib/section-save';
import { MoneyInput } from '@/components/shipping/ShippingPolicies';
import type { CallRule, StoreSettings } from '@/lib/settings-store';
import { Chips, Field, UnitInput, type FieldErrors } from '@/components/common/form';
import { SettingsStep } from '@/components/common/SettingsSteps';
import { formatMoney } from '@/lib/money';

type Confirmation = StoreSettings['confirmation'];

const CALL_RULES: { id: CallRule; label: string }[] = [
  { id: 'whatsapp_call', label: 'رسالة واتساب ثم مكالمة' },
  { id: 'call', label: 'مكالمة فقط' },
  { id: 'whatsapp', label: 'رسالة واتساب فقط' },
];

const HOURS = [
  { key: 'replyHours', byDefault: 6, min: 1, label: 'مهلة الرد', hint: 'من 1 إلى 720 ساعة. بعدها يظهر الطلب في «يحتاج إجراء».' },
  { key: 'autoCancelHours', byDefault: 0, min: 0, label: 'إلغاء الطلب غير المؤكد بعد', hint: 'حتى 720 ساعة. اكتب 0 لعدم الإلغاء التلقائي.' },
  {
    key: 'sendResultHours',
    byDefault: 6,
    min: 0,
    label: 'مهلة نتيجة إرسال الرسالة',
    hint: 'حتى 720 ساعة. إذا لم تصل نتيجة الإرسال خلالها تُعد الرسالة فاشلة ويمكن إرسالها مرة أخرى.',
  },
] as const;

/**
 * Two steps of the confirmation settings: a customer who does not reply, and the orders that need a
 * call (owner 2026-12-17). The send-result wait is for the quick link only: Meta answers a send at
 * once (owner 2026-12-06). The trust rate is on the customers page.
 */
export const ConfirmationRulesCards: React.FC<{
  c: Confirmation;
  /** What the server holds, for the closed heads. */
  was: Confirmation;
  set: (p: Partial<Confirmation>) => void;
  section: SectionOf<Confirmation>;
  official?: boolean;
}> = ({ c, was, set, section, official = false }) => {
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const hours = HOURS.filter((h) => !(official && h.key === 'sendResultHours'));
  const validate = () => {
    const bad = hours.filter((h) => !((c[h.key] ?? h.byDefault) >= h.min && (c[h.key] ?? h.byDefault) <= 720));
    setErrors(Object.fromEntries(bad.map((h) => [h.key, `${h.label} من ${h.min} إلى 720 ساعة.`])));
    return !bad.length;
  };
  const callAbove = was.callAbove ?? 1000;
  return (
    <>
      <SettingsStep
        id="reply"
        icon={Hourglass}
        title="العميل الذي لم يرد"
        description="ماذا يحدث للطلب إذا لم يؤكده العميل؟"
        value={
          was.autoCancelHours
            ? `تنبيه بعد ${countWords(was.replyHours ?? 6, 'hour', true)}، وإلغاء بعد ${countWords(was.autoCancelHours, 'hour', true)}`
            : `تنبيه بعد ${countWords(was.replyHours ?? 6, 'hour', true)}، بدون إلغاء`
        }
        example={`عميل وصلته رسالة التأكيد ولم يرد: بعد ${countWords(c.replyHours ?? 6, 'hour', true)} يظهر طلبه في «يحتاج إجراء»، ${
          c.autoCancelHours ? `وبعد ${countWords(c.autoCancelHours, 'hour', true)} يُلغى الطلب إذا بقي دون تأكيد` : 'ويبقى الطلب كما هو ولا يُلغى تلقائيًا'
        }.`}
        affects="الطلبات التي تنتظر رد العميل فقط. الطلب المؤكد لا يُلغى."
        section={section(
          'reply',
          hours.map((h) => h.key),
          validate,
        )}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
          {hours.map((h) => (
            <Field key={h.key} label={h.label} hint={h.hint} error={errors[h.key]}>
              <UnitInput integer unit="ساعة" value={String(c[h.key] ?? h.byDefault)} onChange={(v) => set({ [h.key]: Number(v) || 0 })} />
            </Field>
          ))}
        </div>
      </SettingsStep>

      <SettingsStep
        id="calls"
        icon={PhoneCall}
        title="الطلبات التي تحتاج مكالمة"
        description="أي الطلبات لا تكفيها رسالة واتساب؟"
        value={callAbove ? `من ${formatMoney(callAbove)}` : 'العملاء الخطرون فقط'}
        example="إذا كان الطلب الكبير يبدأ من 1000 ج.م: طلب بقيمة 1500 ج.م يُؤكَّد بالطريقة المختارة للطلب الكبير، وطلب بقيمة 800 ج.م تكفيه رسالة واتساب."
        affects="تأكيد الطلب الكبير، حتى من العميل الموثوق، وطلبات العملاء بتقييم «خطر» و«خطر جدًا»."
        section={section('calls', ['callAbove', 'bigOrders', 'riskyCustomers'])}
      >
        <Field label="الطلب الكبير يبدأ من" hint="إذا تُرك فارغًا يكون 1000 ج.م، واكتب 0 لإيقافه." className="max-w-sm">
          <MoneyInput value={c.callAbove} onChange={(v) => set({ callAbove: v })} label="الطلب الكبير يبدأ من" placeholder="1000" />
        </Field>
        <Chips label="تأكيد الطلب الكبير" options={CALL_RULES} value={c.bigOrders ?? 'whatsapp_call'} onChange={(v) => set({ bigOrders: v as CallRule })} />
        <Chips
          label="تأكيد طلب العميل «خطر» أو «خطر جدًا»"
          options={CALL_RULES}
          value={c.riskyCustomers ?? 'whatsapp_call'}
          onChange={(v) => set({ riskyCustomers: v as CallRule })}
        />
        <ul className="space-y-1 text-[11px] text-[var(--c-muted)]">
          <li>رسالة واتساب ثم مكالمة: بعد تأكيد العميل يظهر الطلب في «يحتاج إجراء» حتى يُتصل به.</li>
          <li>مكالمة فقط: لا تُرسل رسالة، ويظهر الطلب في «يحتاج إجراء» مباشرة.</li>
          <li>رسالة واتساب فقط: يكفي تأكيد العميل على واتساب.</li>
        </ul>
      </SettingsStep>
    </>
  );
};

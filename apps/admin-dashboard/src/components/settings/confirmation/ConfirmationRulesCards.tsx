import { Hourglass, PhoneCall } from 'lucide-react';
import { useState } from 'react';
import { MoneyInput } from '@/components/shipping/ShippingPolicies';
import { useWhatsAppNeed } from '@/lib/needs';
import { useSettingsDraft } from '@/lib/settings-draft';
import type { CallRule, StoreSettings } from '@/lib/settings-store';
import { Chips, Field, type FieldErrors } from '@/components/common/form';
import { WaitInput } from '@/components/common/WaitInput';
import { Collapse } from '@/components/ui/collapse';
import { Switch } from '@/components/ui/switch';
import { SettingsStep } from '@/components/common/SettingsSteps';
import { waitWords } from '@/lib/wait-words';

type Confirmation = StoreSettings['confirmation'];

const CALL_RULES: { id: CallRule; label: string }[] = [
  { id: 'whatsapp_call', label: 'رسالة واتساب ثم مكالمة' },
  { id: 'call', label: 'مكالمة فقط' },
  { id: 'whatsapp', label: 'رسالة واتساب فقط' },
];

/**
 * A customer who does not reply. The send-result wait is for the quick link only: Meta answers a send
 * at once (owner 2026-12-06).
 */
export function NoReplyStep({ official }: { official: boolean }) {
  const { saved, draft, setDraft, partOf } = useSettingsDraft();
  const c = draft.confirmation;
  const was = saved.confirmation;
  const set = (p: Partial<Confirmation>) => setDraft((d) => ({ ...d, confirmation: { ...d.confirmation, ...p } }));
  const need = useWhatsAppNeed('متابعة رد العميل', ['order_confirm', 'order_confirm_pay']);
  const [errors, setErrors] = useState<FieldErrors>({});
  // The cancel time is empty for a moment while another is typed: its field stays open.
  const [clearing, setClearing] = useState(false);
  const cancels = c.autoCancelHours > 0 || clearing;
  const replyHours = c.replyHours ?? 6;
  const validate = () => {
    const errs: FieldErrors = {};
    if (!(replyHours >= 1 && replyHours <= 720)) errs.replyHours = 'المدة من ساعة واحدة إلى 30 يومًا.';
    if (cancels && !(c.autoCancelHours >= 1 && c.autoCancelHours <= 720)) errs.autoCancelHours = 'المدة من ساعة واحدة إلى 30 يومًا.';
    if (!official && (c.sendResultHours ?? 6) > 720) errs.sendResultHours = 'المدة 30 يومًا على الأكثر.';
    setErrors(errs);
    return !Object.keys(errs).length;
  };
  const reply = partOf('confirmation')('reply', ['replyHours', 'replyAt', 'autoCancelHours', 'autoCancelAt', ...(official ? [] : (['sendResultHours'] as const))], validate);
  return (
    <SettingsStep
      id="reply"
      icon={Hourglass}
      title="العميل الذي لم يرد"
      description="ماذا يحدث للطلب إذا لم يؤكده العميل؟"
      example={`عميل وصلته رسالة التأكيد ولم يرد: بعد ${waitWords(replyHours, 'hour', c.replyAt)} يظهر طلبه في «يحتاج إجراء»، ${
        c.autoCancelHours ? `وبعد ${waitWords(c.autoCancelHours, 'hour', c.autoCancelAt)} من وصول الرسالة يُلغى الطلب إذا بقي دون تأكيد` : 'ويبقى الطلب كما هو ولا يُلغى تلقائيًا'
      }.`}
      affects="الطلبات التي تنتظر رد العميل فقط. الطلب المؤكد لا يُلغى."
      need={need}
      section={{
        ...reply,
        onCancel: () => {
          setClearing(false);
          reply.onCancel();
        },
      }}
    >
      <WaitInput
        label="تنبيه بأن العميل لم يرد، بعد"
        hint="يبدأ الحساب من وصول رسالة التأكيد إلى العميل. بعدها يظهر الطلب في «يحتاج إجراء»."
        error={errors.replyHours}
        value={replyHours}
        at={c.replyAt}
        base="hour"
        units={['hour', 'day']}
        hourOfDay
        onChange={(v, at) => set({ replyHours: v, replyAt: at })}
      />
      <Switch
        checked={cancels}
        onChange={(on) => {
          setClearing(false);
          set({ autoCancelHours: on ? was.autoCancelHours || 48 : 0, autoCancelAt: on ? was.autoCancelAt : undefined });
        }}
        label="إلغاء الطلب تلقائيًا إذا بقي دون تأكيد"
        description="عند الإيقاف يبقى الطلب حتى يُؤكَّد أو يُلغى من صفحته."
        className="p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]"
      />
      <Collapse open={cancels}>
        <WaitInput
          label="يُلغى الطلب بعد"
          hint="يبدأ الحساب من وصول رسالة التأكيد أيضًا، وليس من ظهور التنبيه."
          error={errors.autoCancelHours}
          value={c.autoCancelHours}
          at={c.autoCancelAt}
          base="hour"
          units={['hour', 'day']}
          hourOfDay
          onChange={(v, at) => {
            setClearing(v === 0);
            set({ autoCancelHours: v, autoCancelAt: at });
          }}
        />
      </Collapse>
      {!official && (
        <WaitInput
          label="تُعد الرسالة فاشلة بعد"
          hint="إذا لم تصل نتيجة إرسالها خلال هذه المدة، ويمكن إرسالها مرة أخرى."
          error={errors.sendResultHours}
          value={c.sendResultHours ?? 6}
          base="hour"
          units={['hour', 'day']}
          onChange={(v) => set({ sendResultHours: v })}
        />
      )}
    </SettingsStep>
  );
}

/** The orders that need a call (owner 2026-12-17). The trust rate is on the customers' rating page. */
export function CallsStep() {
  const { draft, setDraft, partOf } = useSettingsDraft();
  const c = draft.confirmation;
  const set = (p: Partial<Confirmation>) => setDraft((d) => ({ ...d, confirmation: { ...d.confirmation, ...p } }));
  return (
    <SettingsStep
      id="calls"
      icon={PhoneCall}
      title="الطلبات التي تحتاج مكالمة"
      description="أي الطلبات لا تكفيها رسالة واتساب؟"
      example="إذا كان الطلب الكبير يبدأ من 1000 ج.م: طلب بقيمة 1500 ج.م يُؤكَّد بالطريقة المختارة للطلب الكبير، وطلب بقيمة 800 ج.م تكفيه رسالة واتساب."
      affects="تأكيد الطلب الكبير، حتى من العميل الموثوق، وطلبات العملاء بتقييم «خطر» و«خطر جدًا»."
      section={partOf('confirmation')('calls', ['callAbove', 'bigOrders', 'riskyCustomers'])}
    >
      <Field label="الطلب الكبير يبدأ من" hint="إذا تُرك فارغًا يكون 1000 ج.م، واكتب 0 لإيقافه.">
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
  );
}

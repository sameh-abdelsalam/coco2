import React from 'react';
import type { PrepaySettings } from '@/lib/integrations-store';
import { Field, Chips, UnitInput } from '@/components/common/form';
import { Switch } from '@/components/ui/switch';

/** Shows the number, or empty for an unset (or zero) optional amount. */
const numStr = (n?: number) => (n ? String(n) : '');
const toNum = (s: string) => (s === '' ? undefined : Number(s));

/**
 * The advance-payment rules of one transfer method (Vodafone Cash, InstaPay): what the customer pays
 * ahead, how the deposit is worked out, the waiting time and the reminder. The parent keeps the
 * `prepay` object; this only renders the fields and reports each change.
 */
export const PrepaySettingsFields: React.FC<{
  prepay: PrepaySettings;
  onChange: (patch: Partial<PrepaySettings>) => void;
  errors: Record<string, string>;
}> = ({ prepay: p, onChange, errors }) => (
  <div className="space-y-4">
    <Chips
      label="ما الذي يدفعه العميل مقدمًا"
      value={p.mode}
      onChange={(id) => onChange({ mode: id as PrepaySettings['mode'] })}
      options={[
        { id: 'full', label: 'قيمة الطلب كاملة' },
        { id: 'deposit', label: 'عربون فقط' },
        { id: 'choice', label: 'يختار العميل' },
      ]}
    />

    {p.mode !== 'full' && (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
        <Chips
          label="كيف يُحسب العربون"
          value={p.depositRule}
          onChange={(id) => onChange({ depositRule: id as PrepaySettings['depositRule'] })}
          options={[
            { id: 'shipping', label: 'مصاريف الشحن' },
            { id: 'fixed', label: 'مبلغ ثابت' },
            { id: 'percent', label: 'نسبة من الطلب' },
          ]}
        />
        {p.depositRule === 'fixed' && (
          <Field error={errors.depositValue} label="مبلغ العربون" hint="يحوّله العميل مقدمًا على كل طلب.">
            <UnitInput value={numStr(p.depositValue)} onChange={(v) => onChange({ depositValue: toNum(v) })} unit="ج.م" />
          </Field>
        )}
        {p.depositRule === 'percent' && (
          <Field error={errors.depositValue} label="نسبة العربون" hint="تُحسب من قيمة الطلب. مثال: 20% على طلب 500 ج.م عربون 100 ج.م.">
            <UnitInput value={numStr(p.depositPercent)} onChange={(v) => onChange({ depositPercent: toNum(v) })} unit="%" />
          </Field>
        )}
      </div>
    )}

    {p.mode === 'choice' && (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
        <Chips
          label="الخيار الظاهر أولًا للعميل"
          value={p.defaultChoice ?? 'full'}
          onChange={(id) => onChange({ defaultChoice: id as PrepaySettings['defaultChoice'] })}
          options={[
            { id: 'full', label: 'الدفع الكامل' },
            { id: 'deposit', label: 'العربون' },
          ]}
        />
        <Field error={errors.depositMinOrder} label="أقل قيمة طلب يظهر عندها العربون (اختياري)" hint="اتركها فارغة ليظهر العربون لكل الطلبات.">
          <UnitInput value={numStr(p.depositMinOrder)} onChange={(v) => onChange({ depositMinOrder: toNum(v) })} unit="ج.م" />
        </Field>
      </div>
    )}

    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
      <Field error={errors.timeoutMinutes} label="مهلة التحويل" hint="بعدها يظهر الطلب كتحويل لم يصل. مثال: 10 دقائق.">
        <UnitInput value={numStr(p.timeoutMinutes)} onChange={(v) => onChange({ timeoutMinutes: Number(v) || 0 })} unit="دقيقة" integer />
      </Field>
    </div>

    <Switch
      checked={p.reminderAuto}
      onChange={(v) => onChange({ reminderAuto: v })}
      label="تذكير تلقائي بالتحويل"
      description="رسالة واتساب واحدة تُذكّر العميل بإتمام التحويل إذا تأخر."
      className="p-3 rounded-container bg-[#F4FBF7] border border-[#C8C8C8]"
    />
    {p.reminderAuto && (
      <Field error={errors.reminderMinutes} label="يُرسل التذكير بعد" hint="يجب أن يكون قبل انتهاء مهلة التحويل. مثال: 5 دقائق." className="max-w-xs">
        <UnitInput value={numStr(p.reminderMinutes)} onChange={(v) => onChange({ reminderMinutes: Number(v) || 0 })} unit="دقيقة" integer />
      </Field>
    )}
  </div>
);

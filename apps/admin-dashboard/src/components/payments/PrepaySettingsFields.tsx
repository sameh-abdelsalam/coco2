import React from 'react';
import { Collapse } from '@/components/ui/collapse';
import type { PrepaySettings } from '@/lib/integrations-store';
import { Field, Chips, UnitInput } from '@/components/common/form';
import { WaitInput } from '@/components/common/WaitInput';
import { Switch } from '@/components/ui/switch';

/** Shows the number, or empty for an unset (or zero) optional amount. */
const numStr = (n?: number) => (n ? String(n) : '');
const toNum = (s: string) => (s === '' ? undefined : Number(s));

/**
 * The advance-payment rules of one transfer method (Vodafone Cash, InstaPay): what the customer pays
 * ahead and how the deposit is worked out. The parent keeps the `prepay` object; this only renders
 * the fields and reports each change.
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
        { id: 'deposit', label: 'دفع جزئي فقط' },
        { id: 'choice', label: 'يختار العميل' },
      ]}
    />

    {/* Each question with the field it opens right under it (owner, 2026-12-03: a field must show
        which question it belongs to); inputs keep a reading width, the rows span the card. */}
    <Collapse open={p.mode !== 'full'} innerClassName="space-y-3">
      <Chips
        label="كيف يُحسب الدفع الجزئي"
        value={p.depositRule}
        onChange={(id) => onChange({ depositRule: id as PrepaySettings['depositRule'] })}
        options={[
          { id: 'shipping', label: 'مصاريف الشحن' },
          { id: 'fixed', label: 'مبلغ ثابت' },
          { id: 'percent', label: 'نسبة من الطلب' },
        ]}
      />
      <Collapse open={p.depositRule === 'fixed'}>
        <Field error={errors.depositValue} label="مبلغ الدفع الجزئي" hint="يحوّله العميل مقدمًا على كل طلب." className="max-w-sm">
          <UnitInput value={numStr(p.depositValue)} onChange={(v) => onChange({ depositValue: toNum(v) })} unit="ج.م" />
        </Field>
      </Collapse>
      <Collapse open={p.depositRule === 'percent'}>
        <Field error={errors.depositValue} label="نسبة الدفع الجزئي" hint="تُحسب من قيمة الطلب. مثال: 20% على طلب 500 ج.م دفع جزئي 100 ج.م." className="max-w-sm">
          <UnitInput value={numStr(p.depositPercent)} onChange={(v) => onChange({ depositPercent: toNum(v) })} unit="%" />
        </Field>
      </Collapse>
    </Collapse>

    <Collapse open={p.mode === 'choice'} innerClassName="space-y-3">
      <Chips
        label="الخيار الظاهر أولًا للعميل"
        value={p.defaultChoice ?? 'full'}
        onChange={(id) => onChange({ defaultChoice: id as PrepaySettings['defaultChoice'] })}
        options={[
          { id: 'full', label: 'الدفع الكامل' },
          { id: 'deposit', label: 'الدفع الجزئي' },
        ]}
      />
      <Field error={errors.depositMinOrder} label="أقل قيمة طلب يظهر عندها الدفع الجزئي (اختياري)" hint="اتركها فارغة ليظهر الدفع الجزئي لكل الطلبات." className="max-w-sm">
        <UnitInput value={numStr(p.depositMinOrder)} onChange={(v) => onChange({ depositMinOrder: toNum(v) })} unit="ج.م" />
      </Field>
    </Collapse>
  </div>
);

/** How long the customer has to transfer, and the one reminder. */
export const PrepayTimeFields: typeof PrepaySettingsFields = ({ prepay: p, onChange, errors }) => (
  <div className="space-y-4">
    <Field error={errors.timeoutMinutes} label="مهلة التحويل" hint="بعدها يظهر الطلب كتحويل لم يصل. من دقيقة إلى 60 دقيقة." className="max-w-sm">
      <UnitInput value={numStr(p.timeoutMinutes)} onChange={(v) => onChange({ timeoutMinutes: Number(v) || 0 })} unit="دقيقة" integer />
    </Field>

    <div className="rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)] p-3">
      <Switch
        checked={p.reminderAuto}
        onChange={(v) => onChange({ reminderAuto: v })}
        label="تذكير تلقائي بالتحويل"
        description="رسالة واتساب واحدة تُذكّر العميل بإتمام التحويل إذا تأخر."
      />
      <Collapse open={p.reminderAuto} innerClassName="pt-3">
        <WaitInput
          label="يُرسل التذكير بعد"
          hint="من بداية مهلة التحويل. إذا جاء بعد انتهائها يُرسل الرابط نفسه بمهلة جديدة."
          error={errors.reminderMinutes}
          value={p.reminderMinutes}
          base="minute"
          units={['minute', 'hour']}
          onChange={(reminderMinutes) => onChange({ reminderMinutes })}
        />
      </Collapse>
    </div>
  </div>
);

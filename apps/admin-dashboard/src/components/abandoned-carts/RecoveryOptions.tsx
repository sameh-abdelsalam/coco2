import React from 'react';
import { Field, UnitInput, type FieldErrors } from '@/components/common/form';
import { Switch } from '@/components/ui/switch';
import { Collapse } from '@/components/ui/collapse';
import type { RecoverySettings } from '@/lib/abandoned-carts-store';

/** Who gets the cart messages: the smallest cart, the weekly limit, and customers who refuse a lot. */
export const RecoveryOptions: React.FC<{
  draft: RecoverySettings;
  set: (patch: Partial<RecoverySettings>) => void;
  errors: FieldErrors;
}> = ({ draft, set, errors }) => (
  <>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
      <Field label="أقل قيمة للسلة" hint="اكتب 0 للإرسال لكل السلات." error={errors.minCartValue}>
        <UnitInput integer unit="ج.م" value={String(draft.minCartValue)} onChange={(v) => set({ minCartValue: Number(v) || 0 })} />
      </Field>
      <Field label="أقصى عدد رسائل للعميل في الأسبوع" hint="اكتب 0 لإلغاء الحد." error={errors.weeklyLimit}>
        <UnitInput integer unit="رسالة" value={String(draft.weeklyLimit)} onChange={(v) => set({ weeklyLimit: Number(v) || 0 })} />
      </Field>
    </div>
    <div>
      <Switch
        checked={draft.skipLowRate}
        onChange={(v) => set({ skipLowRate: v })}
        label="عدم الإرسال لكثيري الرفض"
        description="لا تصل الرسائل وأكواد الخصم إلى عميل نسبة استلامه أقل من الحد. العميل الجديد تصله الرسائل."
        className="p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]"
      />
      <Collapse open={draft.skipLowRate} innerClassName="pt-3">
        <Field label="أقل نسبة استلام" error={errors.minDeliveryRate} className="max-w-sm">
          <UnitInput integer unit="%" value={String(draft.minDeliveryRate)} onChange={(v) => set({ minDeliveryRate: Number(v) || 0 })} />
        </Field>
      </Collapse>
    </div>
  </>
);

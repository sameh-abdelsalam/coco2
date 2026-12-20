import React from 'react';
import { FieldError, UnitInput, type FieldErrors } from '@/components/common/form';
import { Switch } from '@/components/ui/switch';
import { Collapse } from '@/components/ui/collapse';
import type { RecoverySettings } from '@/lib/abandoned-carts-store';

const boxCls = 'p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]';

/** The rules around the messages: when a cart counts as abandoned, limits, who is skipped (quiet hours: `QuietHoursCard`). */
export const RecoveryOptions: React.FC<{
  draft: RecoverySettings;
  set: (patch: Partial<RecoverySettings>) => void;
  errors: FieldErrors;
}> = ({ draft, set, errors }) => (
  <div className="space-y-3">
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-bold text-[var(--c-text-2)]">تُعتبر السلة متروكة بعد</span>
        <UnitInput value={String(draft.abandonAfterMinutes)} onChange={(v) => set({ abandonAfterMinutes: Number(v) || 0 })} unit="دقيقة" integer />
        <span className="text-[11px] text-[var(--c-muted)]">من آخر نشاط للعميل بعد كتابة رقمه، من 5 دقائق إلى 24 ساعة.</span>
        <FieldError message={errors.abandonAfterMinutes} />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-bold text-[var(--c-text-2)]">أقصى عدد رسائل للعميل في الأسبوع</span>
        <UnitInput value={String(draft.weeklyLimit)} onChange={(v) => set({ weeklyLimit: Number(v) || 0 })} unit="رسالة" integer />
        <span className="text-[11px] text-[var(--c-muted)]">يمنع إزعاج العميل الذي يترك أكثر من سلة. اكتب 0 لإلغاء الحد.</span>
        <FieldError message={errors.weeklyLimit} />
      </label>
    </div>

    <label className="flex flex-col gap-1.5 md:w-1/2">
      <span className="text-xs font-bold text-[var(--c-text-2)]">أقل قيمة للسلة لإرسال الرسائل</span>
      <UnitInput value={String(draft.minCartValue)} onChange={(v) => set({ minCartValue: Number(v) || 0 })} unit="ج.م" integer />
      <span className="text-[11px] text-[var(--c-muted)]">
        كل رسالة استرجاع رسالة تسويق يدفع المتجر مقابلها إلى Meta، فلا تُرسل لسلة أقل من هذا المبلغ. اكتب 0 للإرسال لكل السلات.
      </span>
      <FieldError message={errors.minCartValue} />
    </label>

    <Switch
      checked={draft.skipLowRate}
      onChange={(v) => set({ skipLowRate: v })}
      label="عدم الإرسال لكثيري الرفض"
      description="لا تصل رسائل الاسترجاع وأكواد الخصم إلى عميل نسبة استلامه أقل من الحد. العميل الجديد تصله الرسائل."
      className={boxCls}
    />
    <Collapse open={draft.skipLowRate}>
      <label className="flex flex-col gap-1.5 md:w-1/2">
        <span className="text-xs font-bold text-[var(--c-text-2)]">أقل نسبة استلام</span>
        <UnitInput value={String(draft.minDeliveryRate)} onChange={(v) => set({ minDeliveryRate: Number(v) || 0 })} unit="%" integer />
        <FieldError message={errors.minDeliveryRate} />
      </label>
    </Collapse>
  </div>
);

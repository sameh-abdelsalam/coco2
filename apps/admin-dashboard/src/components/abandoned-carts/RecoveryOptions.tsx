import React from 'react';
import { FieldError, UnitInput, type FieldErrors } from '@/components/common/form';
import { Switch } from '@/components/ui/switch';
import { Collapse } from '@/components/ui/collapse';
import type { RecoverySettings } from '@/lib/abandoned-carts-store';

const boxCls = 'p-3 rounded-container bg-[#FFFFFF] border border-[#D4D4D4]';

/** The rules around the messages: when a cart counts as abandoned, quiet hours, limits, who is skipped. */
export const RecoveryOptions: React.FC<{
  draft: RecoverySettings;
  set: (patch: Partial<RecoverySettings>) => void;
  errors: FieldErrors;
}> = ({ draft, set, errors }) => (
  <div className="space-y-3">
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-bold text-[#000000]">تُعتبر السلة متروكة بعد</span>
        <UnitInput value={String(draft.abandonAfterMinutes)} onChange={(v) => set({ abandonAfterMinutes: Number(v) || 0 })} unit="دقيقة" integer />
        <span className="text-[11px] text-[#000000]">من آخر نشاط للعميل بعد كتابة رقمه، من 5 دقائق إلى 24 ساعة.</span>
        <FieldError message={errors.abandonAfterMinutes} />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-bold text-[#000000]">أقصى عدد رسائل للعميل في الأسبوع</span>
        <UnitInput value={String(draft.weeklyLimit)} onChange={(v) => set({ weeklyLimit: Number(v) || 0 })} unit="رسالة" integer />
        <span className="text-[11px] text-[#000000]">يمنع إزعاج العميل الذي يترك أكثر من سلة. اكتب 0 لإلغاء الحد.</span>
        <FieldError message={errors.weeklyLimit} />
      </label>
    </div>

    <Switch
      checked={draft.quietHours.enabled}
      onChange={(v) => set({ quietHours: { ...draft.quietHours, enabled: v } })}
      label="عدم الإرسال ليلًا"
      description="الرسائل المستحقة في هذه الساعات تُرسل عند انتهائها."
      className={boxCls}
    />
    <Collapse open={draft.quietHours.enabled} innerClassName="grid grid-cols-2 gap-3">
      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-bold text-[#000000]">من الساعة</span>
        <UnitInput value={String(draft.quietHours.from)} onChange={(v) => set({ quietHours: { ...draft.quietHours, from: Number(v) || 0 } })} unit="(0 - 23)" integer />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-bold text-[#000000]">إلى الساعة</span>
        <UnitInput value={String(draft.quietHours.to)} onChange={(v) => set({ quietHours: { ...draft.quietHours, to: Number(v) || 0 } })} unit="(0 - 23)" integer />
      </label>
      <div className="col-span-2">
        <FieldError message={errors.quietHours} />
      </div>
    </Collapse>

    <Switch
      checked={draft.skipLowRate}
      onChange={(v) => set({ skipLowRate: v })}
      label="عدم الإرسال لكثيري الرفض"
      description="لا تصل رسائل الاسترجاع وأكواد الخصم إلى عميل نسبة استلامه أقل من الحد. العميل الجديد تصله الرسائل."
      className={boxCls}
    />
    <Collapse open={draft.skipLowRate}>
      <label className="flex flex-col gap-1.5 md:w-1/2">
        <span className="text-xs font-bold text-[#000000]">أقل نسبة استلام</span>
        <UnitInput value={String(draft.minDeliveryRate)} onChange={(v) => set({ minDeliveryRate: Number(v) || 0 })} unit="%" integer />
        <FieldError message={errors.minDeliveryRate} />
      </label>
    </Collapse>

    <Switch
      checked={draft.lowStockLine}
      onChange={(v) => set({ lowStockLine: v })}
      label="تنبيه الكمية القليلة"
      description="إذا كان منتج في السلة باقيًا منه 3 قطع أو أقل، يُضاف سطر: باقي عدد قليل فقط. لا يُضاف إلا إذا كان صحيحًا."
      className={boxCls}
    />
  </div>
);

import React from 'react';
import { MessageSquareText } from 'lucide-react';
import { FieldError, UnitInput, type FieldErrors } from '@/components/common/form';
import { CouponSelect } from '@/components/common/CouponSelect';
import { Switch } from '@/components/ui/switch';
import { Collapse } from '@/components/ui/collapse';
import type { RecoveryMessage } from '@/lib/abandoned-carts-store';
import { MESSAGE_TITLES } from './carts-config';

/** One recovery message: on/off, its delay and an optional discount code (the text is the approved cart template). */
export const RecoveryMessageBlock: React.FC<{
  index: number;
  message: RecoveryMessage;
  onChange: (patch: Partial<RecoveryMessage>) => void;
  errors: FieldErrors;
  disabled: boolean;
}> = ({ index, message: m, onChange, errors, disabled }) => {
  const key = `messages.${index}`;
  return (
    <div className="rounded-container border border-[var(--c-line)] p-3 space-y-3">
      <div className="flex items-center justify-between gap-3 pb-1.5 border-b border-[var(--c-brand)]/30">
        <h3 className="text-xs font-bold text-[var(--c-text)] flex items-center gap-1.5">
          <MessageSquareText className="w-4 h-4 text-[var(--c-brand)]" />
          {MESSAGE_TITLES[index]}
        </h3>
        <Switch checked={m.enabled} onChange={(v) => onChange({ enabled: v })} disabled={disabled} label={`تشغيل ${MESSAGE_TITLES[index]}`} hideLabel />
      </div>
      <Collapse open={m.enabled} innerClassName="space-y-3">
        <label className="flex flex-col gap-1.5 max-w-sm">
          <span className="text-xs font-bold text-[var(--c-text-2)]">تُرسل بعد آخر نشاط بمدة</span>
          <UnitInput value={String(m.delayMinutes)} onChange={(v) => onChange({ delayMinutes: Number(v) || 0 })} unit="دقيقة" integer />
          <span className="text-[11px] text-[var(--c-muted)]">ساعة = 60، يوم = 1440 دقيقة.</span>
          <FieldError message={errors[`${key}.delayMinutes`]} />
        </label>
        <CouponSelect
          label="كود خصم مع هذه الرسالة"
          value={m.couponId}
          onChange={(id) => onChange({ couponId: id })}
          hint="مع كود صالح تُرسل رسالة السلة بقيمة الخصم وزر نسخ الكود، وإذا توقف الكود تُرسل بدونه. مثال متدرج: الأولى بدون خصم، والثانية خصم صغير، والثالثة خصم أكبر."
        />
      </Collapse>
    </div>
  );
};

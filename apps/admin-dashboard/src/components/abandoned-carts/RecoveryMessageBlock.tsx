import React from 'react';
import { MessageSquareText } from 'lucide-react';
import { FieldError, UnitInput, chipCls, textareaCls, type FieldErrors } from '@/components/common/form';
import { Switch } from '@/components/ui/switch';
import { Collapse } from '@/components/ui/collapse';
import type { RecoveryMessage } from '@/lib/abandoned-carts-store';
import { discountValueLabel, type Discount } from '@/lib/discounts-store';
import { DEFAULT_TEXTS, MESSAGE_TITLES } from './carts-config';

/** One recovery message: on/off, its delay, its text and an optional discount code. */
export const RecoveryMessageBlock: React.FC<{
  index: number;
  message: RecoveryMessage;
  onChange: (patch: Partial<RecoveryMessage>) => void;
  coupons: Discount[];
  errors: FieldErrors;
  disabled: boolean;
}> = ({ index, message: m, onChange, coupons, errors, disabled }) => {
  const key = `messages.${index}`;
  return (
    <div className="rounded-container border border-[#C8C8C8] p-3 space-y-3">
      <div className="flex items-center justify-between gap-3 pb-1.5 border-b border-[#0F9D58]/30">
        <h3 className="text-xs font-bold text-[#333333] flex items-center gap-1.5">
          <MessageSquareText className="w-4 h-4 text-[#0F9D58]" />
          {MESSAGE_TITLES[index]}
        </h3>
        <Switch checked={m.enabled} onChange={(v) => onChange({ enabled: v })} disabled={disabled} label={`تشغيل ${MESSAGE_TITLES[index]}`} hideLabel />
      </div>
      <Collapse open={m.enabled} innerClassName="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-[14rem_1fr] gap-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-bold text-[#555555]">تُرسل بعد آخر نشاط بمدة</span>
            <UnitInput value={String(m.delayMinutes)} onChange={(v) => onChange({ delayMinutes: Number(v) || 0 })} unit="دقيقة" integer />
            <span className="text-[11px] text-[#737373]">ساعة = 60، يوم = 1440 دقيقة.</span>
            <FieldError message={errors[`${key}.delayMinutes`]} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-bold text-[#555555]">نص الرسالة</span>
            <textarea value={m.text} onChange={(e) => onChange({ text: e.target.value })} rows={3} placeholder={DEFAULT_TEXTS[index]} className={textareaCls} />
            <span className="text-[11px] text-[#737373]">
              اتركه فارغًا لاستخدام النص الجاهز. يمكنك استخدام:{' '}
              <span dir="ltr" className="font-mono">
                {'{name} {store} {link} {coupon}'}
              </span>
              ، والرابط يفتح سلة العميل نفسها.
            </span>
            <FieldError message={errors[`${key}.text`]} />
          </label>
        </div>
        <div className="space-y-2">
          <span className="block text-xs font-bold text-[#555555]">كود خصم مع هذه الرسالة</span>
          <div role="radiogroup" aria-label="كود الخصم" className="flex flex-wrap gap-1.5">
            <button type="button" role="radio" aria-checked={!m.couponId} onClick={() => onChange({ couponId: '' })} className={chipCls(!m.couponId)}>
              بدون خصم
            </button>
            {coupons.map((d) => (
              <button
                key={d.id}
                type="button"
                role="radio"
                aria-checked={m.couponId === d.id}
                onClick={() => onChange({ couponId: d.id })}
                className={chipCls(m.couponId === d.id)}
              >
                <span className="font-mono" dir="ltr">
                  {d.code}
                </span>
                <span className="opacity-80">({discountValueLabel(d)})</span>
              </button>
            ))}
          </div>
          {coupons.length === 0 && <span className="text-[11px] text-[#737373]">لا توجد أكواد خصم نشطة. أضف كودًا من صفحة أكواد الخصم.</span>}
          <span className="block text-[11px] text-[#737373]">
            يُضاف سطر الخصم في نهاية الرسالة ما دام الكود صالحًا. مثال متدرج: الأولى بدون خصم، والثانية خصم صغير، والثالثة خصم أكبر.
          </span>
        </div>
      </Collapse>
    </div>
  );
};

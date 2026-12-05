import type { SectionOf } from '@/lib/section-save';
import { ListChecks } from 'lucide-react';
import React from 'react';
import { cn } from 'cn';
import { MoneyInput } from '@/components/shipping/ShippingPolicies';
import type { StoreSettings } from '@/lib/settings-store';
import { SectionActions, inputCls } from '@/components/common/form';
import { latinDigits } from '@/lib/csv';
import { Card } from '@/components/ui/card';

type Confirmation = StoreSettings['confirmation'];

/** Confirmation rules: reply time, auto cancel, phone call, trusted customers. */
// The send-result wait is for the quick link only: Meta answers a send at once (owner 2026-12-06).
export const ConfirmationRulesCards: React.FC<{ c: Confirmation; set: (p: Partial<Confirmation>) => void; section: SectionOf<Confirmation>; official?: boolean }> = ({
  c,
  set,
  section,
  official = false,
}) => (
  <>
    <Card icon={ListChecks} title="قواعد التأكيد" description="تحدد ما يحدث للطلب إذا لم يرد العميل.">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-3xl">
        {(
          [
            ['replyHours', 'مهلة الرد', 'بعدها يظهر الطلب في تبويب «يحتاج إلى إجراء».'],
            ['autoCancelHours', 'إلغاء الطلب غير المؤكد تلقائيًا بعد', 'اكتب 0 لعدم الإلغاء التلقائي.'],
            ['sendResultHours', 'مهلة نتيجة إرسال الرسالة', 'إذا لم تصل نتيجة إرسال الرسالة خلالها تُعد فاشلة ويمكن إرسالها مرة أخرى.'],
          ] as const
        )
          .filter(([k]) => !(official && k === 'sendResultHours'))
          .map(([k, label, hint]) => (
            <label key={k} className="flex flex-col gap-1.5">
              <span className="text-xs font-bold text-[#555555]">{label}</span>
              <div className="relative">
                <input
                  value={String(c[k] ?? 6)}
                  onChange={(e) => set({ [k]: Number(latinDigits(e.target.value).replace(/\D/g, '')) || 0 })}
                  inputMode="numeric"
                  className={cn(inputCls, 'pl-14')}
                />
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#555555]">ساعة</span>
              </div>
              <span className="text-[11px] text-[#737373]">{hint}</span>
            </label>
          ))}
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-bold text-[#555555]">حد المكالمة للطلبات الكبيرة (جنيه)</span>
          <MoneyInput value={c.callAbove} onChange={(v) => set({ callAbove: v })} label="حد المكالمة للطلبات الكبيرة" placeholder="1000" />
          <span className="text-[11px] text-[#737373]">الطلبات بهذه القيمة فأكثر تحتاج مكالمة هاتفية حتى من العميل الموثوق. إذا تُرك فارغًا يكون 1000 ج.م، واكتب 0 لإيقافه.</span>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-bold text-[#555555]">نسبة الثقة (%)</span>
          <div className="relative">
            <input
              value={c.trustedRate === undefined ? '' : String(c.trustedRate)}
              onChange={(e) => {
                const v = latinDigits(e.target.value).replace(/\D/g, '');
                set({ trustedRate: v === '' ? undefined : Math.min(Number(v), 100) });
              }}
              inputMode="numeric"
              placeholder="90"
              className={cn(inputCls, 'pl-10')}
            />
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#555555]">%</span>
          </div>
          <span className="text-[11px] text-[#737373]">العميل الذي يستلم طلباته بهذه النسبة فأكثر يكون موثوقًا ويُؤكَّد طلبه تلقائيًا. إذا تُرك فارغًا تكون 90%.</span>
        </label>
      </div>

      <SectionActions saveLabel="حفظ قواعد التأكيد" section={section('rules', ['replyHours', 'autoCancelHours', 'sendResultHours', 'callAbove', 'trustedRate'])} />
    </Card>
  </>
);

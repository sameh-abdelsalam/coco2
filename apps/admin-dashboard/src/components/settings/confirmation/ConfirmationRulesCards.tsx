import React from 'react';
import { cn } from 'cn';
import { Switch } from '@/components/ui/switch';
import { MoneyInput } from '@/components/shipping/ShippingPolicies';
import type { StoreSettings } from '@/lib/settings-store';
import { FieldError, inputCls, type FieldErrors } from '@/components/common/form';
import { SettingsCard } from '../SettingsCard';

type Confirmation = StoreSettings['confirmation'];

/** Confirmation rules (reply time, auto cancel, phone call, trusted customers) and the wallet transfer reminder. */
export const ConfirmationRulesCards: React.FC<{ c: Confirmation; set: (p: Partial<Confirmation>) => void; connected: boolean; errors: FieldErrors }> = ({ c, set, connected, errors }) => (
  <>
  <SettingsCard title="قواعد التأكيد" hint="تحدد ما يحدث للطلب إذا لم يرد العميل.">
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-3xl">
      {(
        [
          ['replyHours', 'مهلة الرد', 'بعدها يظهر الطلب في تبويب «يحتاج إلى إجراء».'],
          ['autoCancelHours', 'إلغاء الطلب غير المؤكد تلقائيًا بعد', 'اكتب 0 لعدم الإلغاء التلقائي.'],
          ['sendResultHours', 'مهلة نتيجة إرسال الرسالة', 'إذا لم تصل نتيجة إرسال الرسالة خلالها تُعد فاشلة ويمكن إرسالها مرة أخرى.'],
        ] as const
      ).map(([k, label, hint]) => (
        <label key={k} className="flex flex-col gap-1.5">
          <span className="text-xs font-bold text-[#555555]">{label}</span>
          <div className="relative">
            <input value={String(c[k] ?? 6)} onChange={(e) => set({ [k]: Number(e.target.value.replace(/\D/g, '')) || 0 })} inputMode="numeric" className={cn(inputCls, 'pl-14')} />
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
              const v = e.target.value.replace(/\D/g, '');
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
  </SettingsCard>

  {/* Wallet transfer reminder */}
  <SettingsCard title="تذكير العميل بالتحويل" hint="للطلبات التي تنتظر تحويلًا على المحفظة ولم يصل بعد.">
    <Switch
      checked={connected && c.transferReminderAuto}
      disabled={!connected}
      onChange={(v) => set({ transferReminderAuto: v })}
      label="إرسال التذكير تلقائيًا عبر واتساب"
      description={connected ? (c.transferReminderAuto ? 'يُرسل مرة واحدة لكل طلب.' : 'يرسله الموظف بنفسه من صفحة الطلب.') : 'اربط رقم واتساب أولًا لتشغيل التذكير التلقائي.'}
    />
    <label className="flex flex-col gap-1.5 max-w-xs">
      <span className="text-xs font-bold text-[#555555]">يُرسل التذكير بعد</span>
      <div className="relative">
        <input value={String(c.transferReminderMinutes)} onChange={(e) => set({ transferReminderMinutes: Number(e.target.value.replace(/\D/g, '')) || 0 })} inputMode="numeric" className={cn(inputCls, 'pl-14')} />
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#555555]">دقيقة</span>
      </div>
      <span className="text-[11px] text-[#737373]">من وقت الطلب، ويكون أقل من مهلة التحويل في «الطلبات والدفع».</span>
      <FieldError message={errors.transferReminderMinutes} />
    </label>
  </SettingsCard>
  </>
);

import React from 'react';
import { Chips, Field, inputCls, integerDigits, type FieldErrors } from '@/components/common/form';
import { Switch } from '@/components/ui/switch';
import { SettingsCard } from '@/components/settings/SettingsCard';
import type { OrderFlowSettings as Flow, SecuritySettings } from '@/lib/settings-store';

/** Order-flow rules: wallet transfers, deposits, delivery attempts, stock on postpone, and approvals. */
export const OrderFlowSettings: React.FC<{
  f: Flow;
  setF: (p: Partial<Flow>) => void;
  sec: SecuritySettings;
  setSec: (p: Partial<SecuritySettings>) => void;
  errors: FieldErrors;
}> = ({ f, setF, sec, setSec, errors }) => (
  <div className="space-y-3">
    <SettingsCard n={1} title="التحويل على المحفظة" hint="العميل يحوّل ويكتب رقم العملية، ويتأكد الدفع تلقائيًا عندما يطابق رقم العملية والمبلغ رسالة التحويل على هاتفك.">
      <Field label="مهلة التحويل بالدقائق" hint="إذا لم يصل التحويل خلالها يظهر «فشل الدفع» مع خطوات للتاجر." error={errors.transferTimeoutMinutes} className="max-w-xs">
        <input value={String(f.transferTimeoutMinutes)} onChange={(e) => setF({ transferTimeoutMinutes: Number(integerDigits(e.target.value)) || 0 })} inputMode="numeric" className={inputCls} />
      </Field>
    </SettingsCard>

    <SettingsCard n={2} title="العربون" hint="يحوّل العميل جزءًا من المبلغ، ويحصّل المندوب الباقي عند الاستلام.">
      <Switch checked={f.depositEnabled} onChange={(v) => setF({ depositEnabled: v })} label="السماح بالعربون" description="يظهر كاختيار عند الدفع بالمحفظة." />
      {f.depositEnabled && (
        <>
          <Chips
            label="مبلغ العربون المقترح"
            options={[
              { id: 'shipping', label: 'قيمة الشحن' },
              { id: 'fixed', label: 'مبلغ ثابت' },
              { id: 'percent', label: 'نسبة من الطلب' },
            ]}
            value={f.depositRule}
            onChange={(v) => setF({ depositRule: v as Flow['depositRule'] })}
          />
          {f.depositRule !== 'shipping' && (
            <Field label={f.depositRule === 'fixed' ? 'المبلغ (ج.م)' : 'النسبة (%)'} error={errors.depositValue} className="max-w-xs">
              <input value={String(f.depositValue)} onChange={(e) => setF({ depositValue: Number(integerDigits(e.target.value)) || 0 })} inputMode="numeric" className={inputCls} />
            </Field>
          )}
          <p className="text-[11px] text-[#68778A]">يمكن تغيير مبلغ العربون في كل طلب.</p>
        </>
      )}
    </SettingsCard>

    <SettingsCard n={3} title="التوصيل والمخزون" hint="ما يحدث عندما يتعذر التسليم أو يتأجل الطلب.">
      <Field label="عدد محاولات التوصيل" hint="بعدها يقترح النظام تسجيل رفض الاستلام." error={errors.maxDeliveryAttempts} className="max-w-xs">
        <input value={String(f.maxDeliveryAttempts)} onChange={(e) => setF({ maxDeliveryAttempts: Number(integerDigits(e.target.value)) || 0 })} inputMode="numeric" className={inputCls} />
      </Field>
      <Switch
        checked={f.reserveOnPostpone}
        onChange={(v) => setF({ reserveOnPostpone: v })}
        label="حجز القطع عند التأجيل"
        description="الاختيار المبدئي في نافذة التأجيل، ويمكن تغييره لكل طلب."
      />
    </SettingsCard>

    <SettingsCard n={4} title="الموافقات والرقم السري" hint="رد الفلوس، وإعادة فتح طلب مغلق، وحذف الطلبات تحتاج الرقم السري لصاحب المتجر عندما يستخدم الموظف اللوحة.">
      <Field label="الرقم السري لصاحب المتجر (4 إلى 6 أرقام)" error={errors.ownerPin} className="max-w-xs">
        <input value={sec.ownerPin} onChange={(e) => setSec({ ownerPin: integerDigits(e.target.value).slice(0, 6) })} type="password" inputMode="numeric" className={inputCls} />
      </Field>
      <Chips
        label="من يستخدم اللوحة الآن؟"
        options={[
          { id: 'owner', label: 'صاحب المتجر' },
          { id: 'employee', label: 'موظف' },
        ]}
        value={sec.currentRole}
        onChange={(v) => setSec({ currentRole: v as SecuritySettings['currentRole'] })}
      />
      <Field label="الاسم الذي يظهر في سجل الطلبات" className="max-w-xs">
        <input value={sec.currentName} onChange={(e) => setSec({ currentName: e.target.value })} className={inputCls} />
      </Field>
      <p className="text-[11px] text-[#68778A]">بعد ربط الحسابات يُحدد الدور من حساب كل موظف تلقائيًا.</p>
    </SettingsCard>
  </div>
);

import React from 'react';
import { Chips, Field, inputCls, integerDigits, type FieldErrors } from '@/components/common/form';
import { Switch } from '@/components/ui/switch';
import { SettingsCard } from '@/components/settings/SettingsCard';
import type { OrderFlowSettings as Flow, SecuritySettings } from '@/lib/settings-store';
import { isApiMode } from '@/lib/api/client';

/** Order-flow rules: wallet transfers, deposits, the return window, and approvals. */
export const OrderFlowSettings: React.FC<{
  f: Flow;
  setF: (p: Partial<Flow>) => void;
  sec: SecuritySettings;
  setSec: (p: Partial<SecuritySettings>) => void;
  errors: FieldErrors;
}> = ({ f, setF, sec, setSec, errors }) => (
  <div className="space-y-3">
    <SettingsCard n={1} title="التحويل على المحفظة" hint="العميل يحوّل ويكتب رقم العملية، ويتأكد الدفع تلقائيًا عندما يطابق رقم العملية والمبلغ رسالة التحويل على هاتفك.">
      <Field label="مهلة التحويل بالدقائق" hint="إذا لم يصل التحويل خلالها يصبح الطلب «فشل التحويل» مع خطوات للتاجر." error={errors.transferTimeoutMinutes} className="max-w-xs">
        <input value={String(f.transferTimeoutMinutes)} onChange={(e) => setF({ transferTimeoutMinutes: Number(integerDigits(e.target.value)) || 0 })} inputMode="numeric" className={inputCls} />
      </Field>
    </SettingsCard>

    <SettingsCard n={2} title="الدفع الجزئي" hint="يحوّل العميل جزءًا من المبلغ، ويحصّل المندوب الباقي عند الاستلام.">
      <Switch checked={f.depositEnabled} onChange={(v) => setF({ depositEnabled: v })} label="السماح بالدفع الجزئي" description="يظهر كاختيار عند الدفع بالمحفظة." />
      {f.depositEnabled && (
        <>
          <Chips
            label="مبلغ الدفع الجزئي المقترح"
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
          <p className="text-[11px] text-[#737373]">يمكن تغيير مبلغ الدفع الجزئي في كل طلب.</p>
        </>
      )}
    </SettingsCard>

    <SettingsCard n={3} title="المرتجعات" hint="بعد هذه المدة من التوصيل يظهر تنبيه عند تسجيل مرتجع أو استبدال.">
      <Field label="مدة المرتجع المسموحة" hint="اكتب 0 لعدم تحديد مدة." className="max-w-xs">
        <div className="relative">
          <input value={String(f.returnWindowDays)} onChange={(e) => setF({ returnWindowDays: Number(integerDigits(e.target.value)) || 0 })} inputMode="numeric" className={`${inputCls} pl-12`} />
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#555555]">يوم</span>
        </div>
      </Field>
    </SettingsCard>

    {/* Sample data only: who uses the dashboard (on the API it comes from the signed-in account). */}
    {!isApiMode && (
    <SettingsCard n={4} title="من يستخدم اللوحة" hint="في وضع البيانات التجريبية فقط. على الخادم يأتي الدور من حساب كل عضو في الفريق.">
      <Chips
        label="من يستخدم اللوحة الآن؟"
        options={[
          { id: 'owner', label: 'صاحب المتجر' },
          { id: 'employee', label: 'عضو الفريق' },
        ]}
        value={sec.currentRole}
        onChange={(v) => setSec({ currentRole: v as SecuritySettings['currentRole'] })}
      />
      <Field label="الاسم الذي يظهر في سجل الطلبات" className="max-w-xs">
        <input value={sec.currentName} onChange={(e) => setSec({ currentName: e.target.value })} className={inputCls} />
      </Field>
    </SettingsCard>
    )}
  </div>
);

import React from 'react';
import { Field, inputCls, integerDigits, type FieldErrors } from '@/components/common/form';
import { SettingsCard } from '@/components/settings/SettingsCard';
import type { OrderFlowSettings as Flow } from '@/lib/settings-store';
import { CustomerTiersCard } from '@/components/settings/CustomerTiersCard';

/**
 * Order-flow rules: the return window, customer tiers, and the stock alert. Wallet-transfer and
 * deposit rules moved to each payment method's page in Payment management (owner, 2026-12-02).
 */
export const OrderFlowSettings: React.FC<{
  f: Flow;
  setF: (p: Partial<Flow>) => void;
  errors: FieldErrors;
}> = ({ f, setF, errors: _errors }) => (
  <div className="space-y-3">
    <SettingsCard n={1} title="المرتجعات" hint="بعد هذه المدة من التوصيل يظهر تنبيه عند تسجيل مرتجع أو استبدال.">
      <Field label="مدة المرتجع المسموحة" hint="اكتب 0 لعدم تحديد مدة." className="max-w-xs">
        <div className="relative">
          <input
            value={String(f.returnWindowDays)}
            onChange={(e) => setF({ returnWindowDays: Number(integerDigits(e.target.value)) || 0 })}
            inputMode="numeric"
            className={`${inputCls} pl-12`}
          />
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#252943]">يوم</span>
        </div>
      </Field>
    </SettingsCard>

    <CustomerTiersCard n={2} f={f} setF={setF} />

    <SettingsCard n={3} title="تنبيه المخزون" hint="يصلك تنبيه في الجرس عندما يصل مخزون أي منتج إلى هذا العدد، وتنبيه آخر عندما ينفد. كل حركة مخزون تظهر في صفحة المنتج.">
      <Field label="التنبيه عند بقاء" hint="اكتب 0 لإيقاف تنبيه المخزون المنخفض (يبقى تنبيه نفاد المخزون)." className="max-w-xs">
        <div className="relative">
          <input
            value={String(f.lowStockAt ?? 3)}
            onChange={(e) => setF({ lowStockAt: Number(integerDigits(e.target.value)) || 0 })}
            inputMode="numeric"
            className={`${inputCls} pl-12`}
          />
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#252943]">قطع</span>
        </div>
      </Field>
    </SettingsCard>
  </div>
);

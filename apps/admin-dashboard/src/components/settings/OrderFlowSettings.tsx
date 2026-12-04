import { PackageSearch, Undo2 } from 'lucide-react';
import React from 'react';
import { Field, SectionActions, inputCls, integerDigits, type FieldErrors } from '@/components/common/form';
import type { SectionOf } from '@/lib/section-save';
import { Card } from '@/components/ui/card';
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
  /** Asks the settings page for the save row of one container here. */
  section: SectionOf<Flow>;
}> = ({ f, setF, errors: _errors, section }) => (
  <div className="space-y-3">
    <Card icon={Undo2} title="المرتجعات" description="بعد هذه المدة من التوصيل يظهر تنبيه عند تسجيل مرتجع أو استبدال.">
      <Field label="مدة المرتجع المسموحة" hint="اكتب 0 لعدم تحديد مدة." className="max-w-xs">
        <div className="relative">
          <input
            value={String(f.returnWindowDays)}
            onChange={(e) => setF({ returnWindowDays: Number(integerDigits(e.target.value)) || 0 })}
            inputMode="numeric"
            className={`${inputCls} pl-12`}
          />
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#555555]">يوم</span>
        </div>
      </Field>

      <SectionActions saveLabel="حفظ مدة المرتجع" section={section('returns', ['returnWindowDays'])} />
    </Card>

    <CustomerTiersCard
      f={f}
      setF={setF}
      section={section('tiers', ['autoBlockRefusals', 'minDeliveredForTrusted', 'criticalRefusals30d', 'rateWindowOrders', 'rateWindowMonths'])}
    />

    <Card
      icon={PackageSearch}
      title="تنبيه المخزون"
      description="يصلك تنبيه في الجرس عندما يصل مخزون أي منتج إلى هذا العدد، وتنبيه آخر عندما ينفد. كل حركة مخزون تظهر في صفحة المنتج."
    >
      <Field label="التنبيه عند بقاء" hint="اكتب 0 لإيقاف تنبيه المخزون المنخفض (يبقى تنبيه نفاد المخزون)." className="max-w-xs">
        <div className="relative">
          <input
            value={String(f.lowStockAt ?? 3)}
            onChange={(e) => setF({ lowStockAt: Number(integerDigits(e.target.value)) || 0 })}
            inputMode="numeric"
            className={`${inputCls} pl-12`}
          />
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#555555]">قطع</span>
        </div>
      </Field>

      <SectionActions saveLabel="حفظ تنبيه المخزون" section={section('stock', ['lowStockAt'])} />
    </Card>
  </div>
);

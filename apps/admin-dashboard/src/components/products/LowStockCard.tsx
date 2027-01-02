import { PackageSearch } from 'lucide-react';
import { Field, UnitInput } from '@/components/common/form';
import { SettingsStep, SettingsSteps } from '@/components/common/SettingsSteps';
import { useSettingsDraft } from '@/lib/settings-draft';

/** The stock alert (`orderFlow.lowStockAt`, read by catalog/stock_log.go). */
export function LowStockCard() {
  const { draft, setDraft, partOf } = useSettingsDraft();
  return (
    <SettingsSteps>
      <SettingsStep
        id="stock"
        icon={PackageSearch}
        title="تنبيه قرب نفاد المخزون"
        description="متى يصل تنبيه بأن كمية المنتج أوشكت على الانتهاء؟"
        example="إذا كان الرقم 3، يصل التنبيه عندما يتبقى 3 قطع من مقاس أو لون، ثم تنبيه آخر عندما ينفد."
        affects="التنبيهات في الجرس فقط. لا يوقف البيع ولا يغيّر الكمية."
        section={partOf('orderFlow')('stock', ['lowStockAt'])}
      >
        <Field label="التنبيه عند بقاء" hint="اكتب 0 لإيقافه، ويبقى تنبيه نفاد المخزون.">
          <UnitInput
            integer
            unit="قطع"
            value={String(draft.orderFlow.lowStockAt ?? 3)}
            onChange={(v) => setDraft((d) => ({ ...d, orderFlow: { ...d.orderFlow, lowStockAt: Number(v) || 0 } }))}
          />
        </Field>
      </SettingsStep>
    </SettingsSteps>
  );
}

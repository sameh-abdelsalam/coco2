import { Coins, Scale } from 'lucide-react';
import { Field, UnitInput } from '@/components/common/form';
import { SettingsStep, SettingsSteps } from '@/components/common/SettingsSteps';
import { useMethodSettings } from '@/components/payments/use-method-settings';
import { useCollection } from '@/lib/collection';
import { integrationsStore, type Integration } from '@/lib/integrations-store';
import { validateAmounts } from '@/lib/payment-prepay';

/** Settings > Cash on delivery: its own fee and a maximum order value. It is always on. */
export function CodPage() {
  const [apps] = useCollection(integrationsStore);
  return <CodSettings app={apps.find((a) => a.id === 'cod')!} />;
}

function CodSettings({ app }: { app: Integration }) {
  const { draft, set, errors, step } = useMethodSettings(app);
  return (
    <SettingsSteps team>
      <SettingsStep
        id="fee"
        icon={Coins}
        title="رسوم الدفع عند الاستلام"
        description="هل يُضاف مبلغ على الطلب إذا اختار العميل الدفع عند الاستلام؟"
        example="إذا كانت الرسوم 10 ج.م: طلب بقيمة 500 ج.م يدفع فيه العميل للمندوب 510 ج.م."
        affects="المبلغ الذي يدفعه العميل للمندوب في الطلبات الجديدة، ومنها ما دُفع جزء منه مقدمًا."
        section={step('fee', ['extraFee'], () => validateAmounts({ extraFee: draft.extraFee }))}
      >
        <Field error={errors.extraFee} label="رسوم الدفع عند الاستلام (اختياري)" hint="تُضاف إلى الطلب. اتركها فارغة لعدم إضافة رسوم.">
          <UnitInput value={draft.extraFee} onChange={(extraFee) => set({ extraFee })} unit="ج.م" />
        </Field>
      </SettingsStep>
      <SettingsStep
        id="limit"
        icon={Scale}
        title="أقصى قيمة للدفع عند الاستلام"
        description="حتى أي قيمة يمكن للعميل اختيار الدفع عند الاستلام؟"
        example="إذا كانت أقصى قيمة 3000 ج.م: عميل طلبه بقيمة 4500 ج.م لا يظهر له الدفع عند الاستلام، ويختار التحويل."
        affects="طرق الدفع الظاهرة للعميل في صفحة إتمام الطلب."
        section={step('limit', ['maxOrderValue'], () => validateAmounts({ maxOrderValue: draft.maxOrderValue }))}
      >
        <Field error={errors.maxOrderValue} label="أقصى قيمة للطلب (اختياري)" hint="اتركها فارغة لتظهر الطريقة لكل الطلبات.">
          <UnitInput value={draft.maxOrderValue} onChange={(maxOrderValue) => set({ maxOrderValue })} unit="ج.م" />
        </Field>
      </SettingsStep>
    </SettingsSteps>
  );
}

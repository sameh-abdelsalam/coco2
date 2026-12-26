import React from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Coins, Scale } from 'lucide-react';
import { integrationsStore, type Integration } from '@/lib/integrations-store';
import { useCollection } from '@/lib/collection';
import { CocoPaySettingsPage } from '@/components/payments/CocoPaySettingsPage';
import { MethodHead } from '@/components/payments/MethodHead';
import { useMethodSettings } from '@/components/payments/use-method-settings';
import { PhonesLoading } from '@/components/payments/CocoPayStart';
import { TransferChannelCard } from '@/components/payments/TransferChannelCard';
import { usePayGateway } from '@/lib/api/pay-gateway-api';
import { COCO_PAY_ID, isTransferId, phoneReady, showsMethods, transferApps } from '@/lib/coco-pay';
import { validateAmounts } from '@/lib/payment-prepay';
import { formatMoney } from '@/lib/money';
import { Field, RecordNotFound, UnitInput } from '@/components/common/form';
import { SettingsStep, SettingsSteps } from '@/components/common/SettingsSteps';

/** The settings of one payment method, on its own page, or CoCo Pay's page. */
export const PaymentAppSettingsPage: React.FC<{ appId: string }> = ({ appId }) => {
  const navigate = useNavigate();
  const [apps] = useCollection(integrationsStore);
  if (appId === COCO_PAY_ID) return <CocoPaySettingsPage />;
  const app = apps.find((a) => a.id === appId);
  if (!app || !app.installed || app.kind !== 'payment')
    return (
      <RecordNotFound
        message={app ? `ثبّت ${app.name} أولًا لتضبط إعداداتها.` : 'طريقة الدفع هذه غير موجودة.'}
        backLabel="العودة إلى طرق الدفع"
        onBack={() => navigate('/payments')}
      />
    );
  return isTransferId(appId) ? <TransferSettings app={app} /> : <CodSettings app={app} />;
};

/** Vodafone Cash or InstaPay: its own steps; before a phone is linked, linking one is all there is to do. */
const TransferSettings: React.FC<{ app: Integration }> = ({ app }) => {
  const [apps] = useCollection(integrationsStore);
  const { loaded, devices } = usePayGateway();
  if (!loaded) return <PhonesLoading />;
  if (!showsMethods(transferApps(apps), devices)) return <Navigate to={`/payments/${COCO_PAY_ID}`} replace />;
  return (
    <div className="pb-8">
      <SettingsSteps first={`${app.id}-accounts`} team>
        <TransferChannelCard app={app} canTurnOn={phoneReady(devices)} />
      </SettingsSteps>
    </div>
  );
};

/** Cash on delivery: its own fee and a maximum order value. On and off is the switch on its card. */
const CodSettings: React.FC<{ app: Integration }> = ({ app }) => {
  const { saved, draft, set, errors, step } = useMethodSettings(app);
  return (
    <div className="space-y-3 pb-8">
      <MethodHead app={app} />
      <SettingsSteps first="fee" team>
        <SettingsStep
          id="fee"
          icon={Coins}
          title="رسوم الدفع عند الاستلام"
          description="هل يُضاف مبلغ على الطلب إذا اختار العميل الدفع عند الاستلام؟"
          value={saved.extraFee ? formatMoney(Number(saved.extraFee)) : 'بدون رسوم'}
          example="إذا كانت الرسوم 10 ج.م: طلب بقيمة 500 ج.م يدفع فيه العميل للمندوب 510 ج.م."
          affects="المبلغ الذي يدفعه العميل للمندوب في الطلبات الجديدة."
          section={step('fee', ['extraFee'], () => validateAmounts({ extraFee: draft.extraFee }))}
        >
          <Field error={errors.extraFee} label="الرسوم" hint="اتركها فارغة لعدم إضافة رسوم." className="max-w-sm">
            <UnitInput value={draft.extraFee} onChange={(extraFee) => set({ extraFee })} unit="ج.م" />
          </Field>
        </SettingsStep>
        <SettingsStep
          id="limit"
          icon={Scale}
          title="أقصى قيمة للطلب"
          description="حتى أي قيمة يمكن للعميل اختيار الدفع عند الاستلام؟"
          value={saved.maxOrderValue ? `حتى ${formatMoney(Number(saved.maxOrderValue))}` : 'كل الطلبات'}
          example="إذا كانت أقصى قيمة 3000 ج.م: عميل طلبه بقيمة 4500 ج.م لا يظهر له الدفع عند الاستلام، ويختار طريقة أخرى."
          affects="طرق الدفع الظاهرة للعميل في صفحة إتمام الطلب."
          section={step('limit', ['maxOrderValue'], () => validateAmounts({ maxOrderValue: draft.maxOrderValue }))}
        >
          <Field error={errors.maxOrderValue} label="أقصى قيمة" hint="اتركها فارغة لتظهر الطريقة لكل الطلبات." className="max-w-sm">
            <UnitInput value={draft.maxOrderValue} onChange={(maxOrderValue) => set({ maxOrderValue })} unit="ج.م" />
          </Field>
        </SettingsStep>
      </SettingsSteps>
    </div>
  );
};

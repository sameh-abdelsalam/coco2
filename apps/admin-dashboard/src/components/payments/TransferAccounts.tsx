import { Eye, Plus, ReceiptText, Trash2 } from 'lucide-react';
import { cn } from 'cn';
import { Field, FieldError, addRowBtnCls, inputCls, type FieldErrors } from '@/components/common/form';
import { SettingsStep, SettingsSteps } from '@/components/common/SettingsSteps';
import { StatusNote } from '@/components/data-table/status-note';
import { useMethodSettings } from '@/components/payments/use-method-settings';
import { Switch } from '@/components/ui/switch';
import { usePayGateway } from '@/lib/api/pay-gateway-api';
import { COCO_PAY_ID, phoneBlock } from '@/lib/coco-pay';
import { useCollection } from '@/lib/collection';
import { integrationsStore, type Integration } from '@/lib/integrations-store';
import { useCocoPayNeed } from '@/lib/needs';
import { validateAccounts } from '@/lib/payment-prepay';

const MAX_ACCOUNTS = 10;

/** Settings > Ways to transfer (owner, 2027-01-02): what the merchant writes is what the customer sees, each shown or hidden. */
export function TransfersPage() {
  const [apps] = useCollection(integrationsStore);
  return <TransferAccounts app={apps.find((a) => a.id === COCO_PAY_ID)!} />;
}

function TransferAccounts({ app }: { app: Integration }) {
  const need = useCocoPayNeed('phone', 'استقبال التحويلات');
  const { loaded, devices } = usePayGateway();
  const { saved, draft, set, errors, step } = useMethodSettings(app);
  const { accounts } = draft;
  const shown = saved.accounts.filter((a) => a.shown && a.value.trim()).length;
  const change = (i: number, p: Partial<(typeof accounts)[number]>) => set({ accounts: accounts.map((a, j) => (j === i ? { ...a, ...p } : a)) });
  // A phone away for a while does not turn off what customers already use; turning it on needs one.
  const blocked = loaded ? phoneBlock(devices) : undefined;
  return (
    <SettingsSteps team need={need}>
      <SettingsStep
        id="accounts"
        icon={ReceiptText}
        title="طرق التحويل"
        description="إلى أين يحوّل العميل؟ وأي طريقة تظهر له الآن؟"
        example="رقم 01012345678 يظهر للعميل في صفحة الدفع مع المبلغ المطلوب تحويله، وبجانبه زر «نسخ»."
        affects="صفحة الدفع التي يفتحها العميل بعد الطلب."
        section={step('accounts', ['accounts'], () => validateAccounts(accounts.map((a) => a.value)))}
      >
        <div className="space-y-2">
          <span className="block text-xs font-bold text-[var(--c-text-2)]">الرقم أو المعرّف أو الرابط</span>
          {accounts.map((a, i) => (
            <div key={i}>
              <div className="motion-enter flex items-center gap-2">
                <input
                  value={a.value}
                  onChange={(e) => change(i, { value: e.target.value })}
                  dir="ltr"
                  placeholder="01012345678"
                  aria-label={`طريقة التحويل ${i + 1}`}
                  className={cn(inputCls, 'flex-1 min-w-0', errors['account-' + i] && '!border-rose-400')}
                />
                <Switch checked={a.shown} onChange={(v) => change(i, { shown: v })} label={`إظهار طريقة التحويل ${i + 1} للعميل`} hideLabel />
                <button
                  type="button"
                  onClick={() => set({ accounts: accounts.length > 1 ? accounts.filter((_, j) => j !== i) : [{ value: '', shown: true }] })}
                  aria-label={`حذف طريقة التحويل ${i + 1}`}
                  className="motion-micro w-10 h-10 shrink-0 rounded-icon border border-rose-300 bg-[var(--c-surface)] text-rose-700 flex items-center justify-center cursor-pointer hover:bg-rose-50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <FieldError message={errors['account-' + i]} />
            </div>
          ))}
          <FieldError message={errors.accounts} />
          {accounts.length < MAX_ACCOUNTS && (
            <button type="button" onClick={() => set({ accounts: [...accounts, { value: '', shown: true }] })} className={addRowBtnCls}>
              <Plus className="w-3.5 h-3.5" />
              إضافة طريقة
            </button>
          )}
        </div>
      </SettingsStep>

      <SettingsStep
        id="shown"
        icon={Eye}
        title="الظهور في المتجر"
        description="هل يظهر الدفع بالتحويل للعميل عند إتمام الطلب؟ وبأي اسم؟"
        example="إذا كان الاسم «تحويل إلكتروني» يختاره العميل عند إتمام الطلب، ثم تفتح له صفحة الدفع."
        affects="صفحة إتمام الطلب في المتجر."
        section={step('shown', ['enabled', 'shownName'], (): FieldErrors => {
          if (!draft.enabled || app.enabled) return {};
          if (blocked) return { enabled: blocked };
          return shown ? {} : { enabled: 'أضف طريقة تحويل ظاهرة واحدة على الأقل واحفظها أولًا.' };
        })}
      >
        <div>
          <Switch
            checked={draft.enabled}
            onChange={(enabled) => set({ enabled })}
            label="إظهار الدفع بالتحويل للعملاء"
            description="يظهر بعد ربط الهاتف ووجود طريقة تحويل واحدة ظاهرة على الأقل."
            className="p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]"
          />
          <FieldError message={errors.enabled} />
        </div>
        {app.enabled && blocked && <StatusNote tone="waiting" text={`الدفع بالتحويل ظاهر، لكن التحويلات لا تتأكد تلقائيًا الآن. ${blocked}`} />}
        {app.enabled && !shown && <StatusNote tone="waiting" text="لا يظهر الدفع بالتحويل للعملاء حتى تُضاف طريقة تحويل ظاهرة." />}
        <Field label="الاسم الظاهر للعميل" hint="اتركه فارغًا ليظهر «تحويل إلكتروني»." error={errors.shownName}>
          <input value={draft.shownName} onChange={(e) => set({ shownName: e.target.value })} maxLength={40} placeholder={app.name} className={inputCls} />
        </Field>
      </SettingsStep>
    </SettingsSteps>
  );
}

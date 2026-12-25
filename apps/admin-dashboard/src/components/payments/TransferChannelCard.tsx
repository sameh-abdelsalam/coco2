import { countWords } from '@/lib/count-words';
import React from 'react';
import { CircleDollarSign, Clock, Plus, Smartphone, Trash2, WalletCards } from 'lucide-react';
import { cn } from 'cn';
import { PHONE_ERROR, isEgyptMobile } from '@/lib/phone';
import { Switch } from '@/components/ui/switch';
import type { Integration } from '@/lib/integrations-store';
import { MethodHead } from '@/components/payments/MethodHead';
import { PrepaySettingsFields, PrepayTimeFields } from '@/components/payments/PrepaySettingsFields';
import { PrepaySummaryCard } from '@/components/payments/PrepaySummaryCard';
import { useMethodSettings } from '@/components/payments/use-method-settings';
import { validateAccounts, validateAmounts, validatePrepay } from '@/lib/payment-prepay';
import { Field, FieldError, UnitInput, addRowBtnCls, inputCls, type FieldErrors } from '@/components/common/form';
import { SettingsStep } from '@/components/common/SettingsSteps';
import { StatusNote } from '@/components/data-table/status-note';

const NO_PHONE = 'لا يمكن تشغيل الطريقة قبل ربط هاتف بتطبيق CoCo Pay وإكمال إعداده (بطاقة الهواتف أسفل الصفحة).';
const MODES = { full: 'قيمة الطلب كاملة', deposit: 'دفع جزئي', choice: 'يختار العميل' };

const num = (s: string) => (s === '' ? undefined : Number(s));
const only = (errors: FieldErrors, keys: string[]) => Object.fromEntries(Object.entries(errors).filter(([k]) => keys.includes(k)));

/**
 * The steps of one CoCo Pay channel (Vodafone Cash or InstaPay): numbers and on/off, what is paid
 * ahead, the waiting time, and the amounts. `canTurnOn` is false while no phone can confirm
 * transfers, so the channel cannot be shown to customers.
 */
export const TransferChannelCard: React.FC<{ app: Integration; canTurnOn: boolean }> = ({ app, canTurnOn }) => {
  const isWallet = app.id === 'vodafone_cash';
  const { saved, draft, set, errors, setErrors, step } = useMethodSettings(app);
  const { accounts, enabled, wait } = draft;
  const prepay = { ...draft.prepay, ...wait };
  const accountsLabel = isWallet ? 'أرقام المحفظة' : 'أرقام أو عناوين انستا باي';
  const setPrepay = (patch: Partial<typeof prepay>) => set({ prepay: { ...draft.prepay, ...patch } });
  // The saved on/off stays as it is: an unrelated edit never turns a live channel off just because
  // no phone is ready right now. Turning it on from off still needs a phone.
  const turn = (on: boolean) => {
    if (on && !canTurnOn && !app.enabled) return setErrors((e) => ({ ...e, enabled: NO_PHONE }));
    setErrors(({ enabled: _, ...rest }) => rest);
    set({ enabled: on });
  };
  const checkAccounts = () => {
    const list = validateAccounts(accounts);
    const filled = accounts.filter((a) => a.trim());
    if (enabled && !canTurnOn && !app.enabled) list.enabled = NO_PHONE;
    if (enabled && !filled.length) list.accounts = `أضف رقمًا واحدًا على الأقل في «${accountsLabel}» قبل تفعيل الطريقة.`;
    if (isWallet)
      accounts.forEach((a, i) => {
        if (a.trim() && !isEgyptMobile(a)) list['account-' + i] = PHONE_ERROR;
      });
    return list;
  };
  const savedCount = saved.accounts.filter((a) => a.trim()).length;
  const id = (name: string) => `${app.id}-${name}`;

  return (
    <>
      <MethodHead app={app} />
      <SettingsStep
        id={id('accounts')}
        icon={Smartphone}
        title={isWallet ? 'أرقام استلام التحويل' : 'أرقام وعناوين استلام التحويل'}
        description={`على أي رقم يحوّل العميل عبر ${app.name}؟ وهل تظهر هذه الطريقة له؟`}
        value={!saved.enabled ? 'موقوفة' : savedCount ? `ظاهرة، عدد الأرقام: ${savedCount}` : 'ينقصها رقم'}
        example={isWallet ? 'رقم 01012345678 يظهر للعميل في صفحة الدفع مع المبلغ المطلوب تحويله.' : 'عنوان name@instapay يظهر للعميل في صفحة الدفع مع المبلغ المطلوب تحويله.'}
        affects="طرق الدفع الظاهرة للعميل في المتجر. الطريقة بدون رقم لا تظهر حتى لو كانت مفعّلة."
        section={step('accounts', ['enabled', 'accounts'], checkAccounts)}
      >
        <div>
          <Switch checked={enabled} onChange={turn} label="هذه الطريقة ظاهرة للعملاء" className="p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]" />
          <FieldError message={errors.enabled} />
        </div>
        {enabled && !canTurnOn && app.enabled && (
          <StatusNote tone="waiting" text="الطريقة مفعّلة، لكن لا يوجد هاتف جاهز لتأكيد التحويلات الآن. تبقى مفعّلة عند الحفظ ما لم تُوقف من هنا." />
        )}
        {app.enabled && !savedCount && (
          <StatusNote tone="waiting" text={`لا تظهر ${app.name} للعملاء عند الدفع حتى يُضاف ${isWallet ? 'رقم محفظة' : 'رقم أو عنوان'} للتحويل عليه.`} />
        )}
        <div className="space-y-2">
          <span className="block text-xs font-bold text-[var(--c-text-2)]">{accountsLabel}</span>
          {accounts.map((acc, i) => (
            <div key={i} className="motion-enter flex items-start gap-2 max-w-md">
              <div className="flex-1 flex flex-col gap-1">
                <input
                  value={acc}
                  onChange={(e) => set({ accounts: accounts.map((x, j) => (j === i ? e.target.value : x)) })}
                  dir="ltr"
                  inputMode={isWallet ? 'tel' : 'text'}
                  placeholder={isWallet ? 'مثال: 01012345678' : 'مثال: name@instapay'}
                  aria-label={`${accountsLabel} ${i + 1}`}
                  className={cn(inputCls, 'text-right font-mono', errors['account-' + i] && '!border-rose-400')}
                />
                <FieldError message={errors['account-' + i]} />
              </div>
              <button
                type="button"
                onClick={() => set({ accounts: accounts.filter((_, j) => j !== i) })}
                disabled={accounts.length === 1}
                aria-label={`حذف الرقم ${i + 1}`}
                className="motion-micro w-10 h-10 shrink-0 rounded-icon border border-rose-300 bg-[var(--c-surface)] text-rose-700 flex items-center justify-center cursor-pointer hover:bg-rose-50 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
          <FieldError message={errors.accounts} />
          <button type="button" onClick={() => set({ accounts: [...accounts, ''] })} className={addRowBtnCls}>
            <Plus className="w-3.5 h-3.5" />
            أضف رقمًا
          </button>
        </div>
      </SettingsStep>

      <SettingsStep
        id={id('prepay')}
        icon={WalletCards}
        title="ما يدفعه العميل مقدمًا"
        description="هل يحوّل العميل قيمة الطلب كاملة أم جزءًا منها؟"
        value={MODES[saved.prepay.mode]}
        affects="المبلغ المطلوب تحويله قبل الشحن في طلبات المتجر. ما بقي يدفعه العميل عند الاستلام."
        section={step('prepay', ['prepay'], () => only(validatePrepay(prepay), ['depositValue', 'depositMinOrder']))}
      >
        <PrepaySettingsFields prepay={prepay} onChange={setPrepay} errors={errors} />
        <PrepaySummaryCard prepay={prepay} discount={num(draft.prepaidDiscount)} extraFee={num(draft.extraFee)} maxOrderValue={num(draft.maxOrderValue)} />
      </SettingsStep>

      <SettingsStep
        id={id('wait')}
        icon={Clock}
        title="مهلة التحويل والتذكير"
        description="كم دقيقة ينتظر الطلب وصول التحويل؟ وهل يُذكَّر العميل؟"
        value={`${countWords(saved.wait.timeoutMinutes, 'minute')}${saved.wait.reminderAuto ? `، تذكير بعد ${saved.wait.reminderMinutes}` : '، بدون تذكير'}`}
        example="مع 30 و10: عميل طلب الساعة 5:00 PM يصله تذكير الساعة 5:10 PM، وإذا لم يصل المبلغ حتى 5:30 PM يُعد تحويلًا لم يصل."
        affects="الطلبات التي تنتظر تحويلًا. ما يحدث بعد انتهاء المهلة في خطوة «تأخر التحويل»."
        section={step('wait', ['wait'], () => only(validatePrepay(prepay), ['timeoutMinutes', 'reminderMinutes']))}
      >
        <PrepayTimeFields prepay={prepay} onChange={(patch) => set({ wait: { ...wait, ...patch } })} errors={errors} />
      </SettingsStep>

      <SettingsStep
        id={id('amounts')}
        icon={CircleDollarSign}
        title="الخصم والرسوم والحد الأقصى"
        description="هل يحصل من يدفع بهذه الطريقة على خصم أو تُضاف عليه رسوم؟"
        value={saved.prepaidDiscount ? `خصم ${saved.prepaidDiscount}%` : 'بدون خصم'}
        example="خصم 5% يجعل العميل يدفع 475 ج.م بدل 500 ج.م قيمة المنتجات إذا حوّل المبلغ مقدمًا، فتقل الطلبات المرفوضة."
        affects="إجمالي الطلب عند اختيار هذه الطريقة، وظهورها للعميل."
        section={step('amounts', ['prepaidDiscount', 'extraFee', 'maxOrderValue'], () => validateAmounts(draft))}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
          <Field error={errors.prepaidDiscount} label="خصم الدفع المقدم (اختياري)" hint="اتركه فارغًا لعدم تقديم خصم.">
            <UnitInput value={draft.prepaidDiscount} onChange={(prepaidDiscount) => set({ prepaidDiscount })} unit="%" />
          </Field>
          <Field error={errors.extraFee} label="رسوم إضافية (اختياري)" hint="تُضاف إلى الطلب. الأفضل تركها فارغة.">
            <UnitInput value={draft.extraFee} onChange={(extraFee) => set({ extraFee })} unit="ج.م" />
          </Field>
          <Field error={errors.maxOrderValue} label="أقصى قيمة للطلب (اختياري)" hint="لا تظهر الطريقة للطلبات الأعلى من هذه القيمة.">
            <UnitInput value={draft.maxOrderValue} onChange={(maxOrderValue) => set({ maxOrderValue })} unit="ج.م" />
          </Field>
        </div>
      </SettingsStep>
    </>
  );
};

import { PHONE_ERROR, isEgyptMobile } from '@/lib/phone';
import { Card } from '@/components/ui/card';
import React, { useState } from 'react';
import { Plus, Trash2, TriangleAlert } from 'lucide-react';
import { cn } from 'cn';
import { Switch } from '@/components/ui/switch';
import type { Integration } from '@/lib/integrations-store';
import { saveAppSettings } from '@/lib/api/integrations-api';
import { AppTile } from '@/components/payments/PaymentAppsPage';
import { PrepaySettingsFields } from '@/components/payments/PrepaySettingsFields';
import { PrepaySummaryCard } from '@/components/payments/PrepaySummaryCard';
import { prepayFromSettings, validatePrepay, validateTransferChannel } from '@/lib/payment-prepay';
import { Field, FormActions, scrollToFirstError, type FieldErrors, UnitInput, addRowBtnCls, inputCls, FieldError } from '@/components/common/form';
import { notify } from '@/lib/notify';

const toStr = (n?: number) => (n === undefined ? '' : String(n));
const toNum = (s: string) => (s === '' ? undefined : Number(s));

const NO_PHONE = 'لا يمكن تشغيل الطريقة قبل ربط هاتف بتطبيق CoCo Pay وإكمال إعداده (بطاقة الهواتف أسفل الصفحة).';

/**
 * One CoCo Pay channel (Vodafone Cash or InstaPay) in its own card: numbers, prepay rules,
 * discount, limit, fee and on/off, saved by its own button. `canTurnOn` is false while no phone
 * can confirm transfers, so the channel cannot be shown to customers.
 */
export const TransferChannelCard: React.FC<{ app: Integration; canTurnOn: boolean }> = ({ app, canTurnOn }) => {
  const isWallet = app.id === 'vodafone_cash';
  // Keep the server's on/off as it is: saving an unrelated edit must never turn a live channel
  // off just because no phone is ready right now. Turning it on from off still needs a phone.
  const [enabled, setEnabled] = useState(app.enabled);
  const [accounts, setAccounts] = useState<string[]>(app.settings.accounts?.length ? app.settings.accounts : ['']);
  const [prepaidDiscount, setPrepaidDiscount] = useState(toStr(app.settings.prepaidDiscount));
  const [extraFee, setExtraFee] = useState(toStr(app.settings.extraFee));
  const [maxOrderValue, setMaxOrderValue] = useState(toStr(app.settings.maxOrderValue));
  const [prepay, setPrepay] = useState(prepayFromSettings(app.settings.prepay));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);

  const accountsLabel = isWallet ? 'أرقام المحفظة' : 'أرقام أو عناوين انستا باي';
  const patchPrepay = (patch: Partial<typeof prepay>) => setPrepay((prev) => ({ ...prev, ...patch }));

  const turn = (on: boolean) => {
    if (on && !canTurnOn) return setErrors((e) => ({ ...e, enabled: NO_PHONE }));
    setErrors(({ enabled: _, ...rest }) => rest);
    setEnabled(on);
  };

  const handleSave = async () => {
    const list: FieldErrors = {};
    const filled = accounts.map((a) => a.trim()).filter(Boolean);
    if (enabled && !canTurnOn && !app.enabled) list.enabled = NO_PHONE;
    if (enabled && filled.length === 0) list.accounts = `أضف رقمًا واحدًا على الأقل في «${accountsLabel}» قبل تفعيل الطريقة.`;
    if (isWallet)
      accounts.forEach((a, i) => {
        if (a.trim() && !isEgyptMobile(a)) list['account-' + i] = PHONE_ERROR;
      });
    if (prepaidDiscount !== '' && !(Number(prepaidDiscount) > 0 && Number(prepaidDiscount) <= 100)) list.prepaidDiscount = 'خصم الدفع المقدم يجب أن يكون بين 1% و100%.';
    Object.assign(list, validatePrepay(prepay), validateTransferChannel({ accounts, extraFee, maxOrderValue }));
    setErrors(list);
    if (Object.keys(list).length) return scrollToFirstError();
    setSaving(true);
    const error = await saveAppSettings(app, enabled, {
      accounts: filled.length ? filled : [''],
      prepaidDiscount: toNum(prepaidDiscount),
      extraFee: toNum(extraFee),
      maxOrderValue: toNum(maxOrderValue),
      prepay,
    });
    setSaving(false);
    if (error) return void notify.error(`تعذّر حفظ إعدادات ${app.name}`, { description: error.error });
    notify.success(`تم حفظ إعدادات ${app.name}`);
  };

  return (
    <Card
      iconNode={<AppTile app={app} />}
      title={app.name}
      description={app.howItWorks}
      aside={
        <span
          className={cn(
            'px-2 py-0.5 rounded-badge text-[11px] font-bold',
            enabled ? 'bg-[var(--c-brand-soft)] text-[var(--c-brand)]' : 'bg-[var(--c-brand-soft)] text-[var(--c-text-2)]',
          )}
        >
          {enabled ? 'مفعّلة' : 'موقوفة'}
        </span>
      }
    >
      <PrepaySummaryCard prepay={prepay} discount={toNum(prepaidDiscount)} extraFee={toNum(extraFee)} maxOrderValue={toNum(maxOrderValue)} />

      {enabled && !canTurnOn && (
        <p className="flex items-start gap-2 p-3 rounded-container border border-amber-200 bg-amber-50 text-xs text-amber-800 leading-relaxed">
          <TriangleAlert className="w-4 h-4 shrink-0" />
          هذه الطريقة مفعّلة، لكن لا يوجد هاتف جاهز لتأكيد التحويلات الآن. تبقى مفعّلة كما هي عند الحفظ، ولن تُوقَف إلا إذا أوقفتها بنفسك.
        </p>
      )}

      {app.enabled && !app.settings.accounts?.some((a) => a.trim()) && (
        <p className="flex items-start gap-2 p-3 rounded-container border border-amber-200 bg-amber-50 text-xs text-amber-800 leading-relaxed">
          <TriangleAlert className="w-4 h-4 shrink-0" />
          لا تظهر {app.name} لعملائك عند الدفع حتى تضيف {isWallet ? 'رقم محفظة' : 'رقمًا أو عنوانًا'} يحوّلون عليه.
        </p>
      )}

      <div className="space-y-2">
        <span className="block text-xs font-bold text-[var(--c-text-2)]">{accountsLabel}</span>
        {accounts.map((acc, i) => (
          <div key={i} className="motion-enter flex items-start gap-2 max-w-md">
            <div className="flex-1 flex flex-col gap-1">
              <input
                value={acc}
                onChange={(e) => setAccounts((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))}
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
              onClick={() => setAccounts((prev) => prev.filter((_, j) => j !== i))}
              disabled={accounts.length === 1}
              aria-label={`حذف الرقم ${i + 1}`}
              className="motion-micro w-10 h-10 shrink-0 rounded-icon border border-rose-300 bg-[var(--c-surface)] text-rose-700 flex items-center justify-center cursor-pointer hover:bg-rose-50 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
        <FieldError message={errors.accounts} />
        <button type="button" onClick={() => setAccounts((prev) => [...prev, ''])} className={addRowBtnCls}>
          <Plus className="w-3.5 h-3.5" />
          أضف رقمًا
        </button>
      </div>

      <PrepaySettingsFields prepay={prepay} onChange={patchPrepay} errors={errors} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
        <Field error={errors.prepaidDiscount} label="خصم الدفع المقدم (اختياري)" hint="حافز ليدفع العميل مقدمًا. اتركه فارغًا إذا لم يكن هناك خصم.">
          <UnitInput value={prepaidDiscount} onChange={setPrepaidDiscount} unit="%" />
        </Field>
        <Field error={errors.maxOrderValue} label="أقصى قيمة للطلب (اختياري)" hint="لا تظهر هذه الطريقة للطلبات الأعلى من هذه القيمة.">
          <UnitInput value={maxOrderValue} onChange={setMaxOrderValue} unit="ج.م" />
        </Field>
        <Field error={errors.extraFee} label="رسوم إضافية (اختياري)" hint="تُضاف إلى الطلب عند اختيار هذه الطريقة. الأفضل تركها فارغة.">
          <UnitInput value={extraFee} onChange={setExtraFee} unit="ج.م" />
        </Field>
      </div>

      <div className="space-y-1">
        <Switch
          checked={enabled}
          onChange={turn}
          label="هذه الطريقة ظاهرة لعملائك"
          description="أوقفها إذا كنت لا تريد أن يختارها العميل في صفحة الدفع."
          className="p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]"
        />
        <FieldError message={errors.enabled} />
      </div>

      <FormActions saveLabel="حفظ الإعدادات" saving={saving} onSave={() => void handleSave()} />
    </Card>
  );
};

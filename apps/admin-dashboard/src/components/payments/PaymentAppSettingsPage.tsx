import { PHONE_ERROR, isEgyptMobile } from '@/lib/phone';
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Trash2, TriangleAlert } from 'lucide-react';
import { cn } from 'cn';
import { Switch } from '@/components/ui/switch';
import { integrationsStore } from '@/lib/integrations-store';
import { saveAppSettings } from '@/lib/api/integrations-api';
import { AppTile } from '@/components/payments/PaymentAppsPage';
import { PrepaySettingsFields } from '@/components/payments/PrepaySettingsFields';
import { PrepaySummaryCard } from '@/components/payments/PrepaySummaryCard';
import { prepayFromSettings, validatePrepay } from '@/lib/payment-prepay';
import { Field, FormActions, scrollToFirstError, type FieldErrors, RecordNotFound, UnitInput, addRowBtnCls, inputCls, FieldError } from '@/components/common/form';
import { notify } from '@/lib/notify';

const toStr = (n?: number) => (n === undefined ? '' : String(n));
const toNum = (s: string) => (s === '' ? undefined : Number(s));

/** Settings of one installed payment app, opened from its card in the payments store. */
export const PaymentAppSettingsPage: React.FC<{ appId: string }> = ({ appId }) => {
  const navigate = useNavigate();
  const app = integrationsStore.get(appId);

  // Transfer methods take a wallet/InstaPay number, advance-payment rules, a discount and a fee;
  // cash on delivery takes only its own fee and a maximum order value.
  const isTransfer = app?.id === 'vodafone_cash' || app?.id === 'instapay';
  const isWallet = app?.id === 'vodafone_cash';

  const [enabled, setEnabled] = useState(app?.enabled ?? true);
  const [accounts, setAccounts] = useState<string[]>(app?.settings.accounts?.length ? app.settings.accounts : ['']);
  const [prepaidDiscount, setPrepaidDiscount] = useState(toStr(app?.settings.prepaidDiscount));
  const [extraFee, setExtraFee] = useState(toStr(app?.settings.extraFee));
  const [maxOrderValue, setMaxOrderValue] = useState(toStr(app?.settings.maxOrderValue));
  const [prepay, setPrepay] = useState(prepayFromSettings(app?.settings.prepay));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);

  if (!app || !app.installed || app.kind !== 'payment') {
    return (
      <RecordNotFound
        message={app ? `ثبّت ${app.name} أولًا لتضبط إعداداتها.` : 'طريقة الدفع هذه غير موجودة.'}
        backLabel="العودة إلى طرق الدفع"
        onBack={() => navigate('/payments')}
      />
    );
  }

  const accountsLabel = isWallet ? 'أرقام المحفظة' : 'أرقام أو عناوين انستا باي';
  const patchPrepay = (patch: Partial<typeof prepay>) => setPrepay((prev) => ({ ...prev, ...patch }));

  const handleSave = async () => {
    const list: FieldErrors = {};
    const filled = accounts.map((a) => a.trim()).filter(Boolean);
    if (isTransfer && enabled && filled.length === 0) list.accounts ??= `أضف رقمًا واحدًا على الأقل في «${accountsLabel}» قبل تفعيل الطريقة.`;
    if (isWallet)
      accounts.forEach((a, i) => {
        if (a.trim() && !isEgyptMobile(a)) list['account-' + i] = PHONE_ERROR;
      });
    if (prepaidDiscount !== '' && !(Number(prepaidDiscount) > 0 && Number(prepaidDiscount) <= 100)) list.prepaidDiscount ??= 'خصم الدفع المقدم يجب أن يكون بين 1% و100%.';
    if (isTransfer) Object.assign(list, validatePrepay(prepay));
    setErrors(list);
    if (Object.keys(list).length) {
      scrollToFirstError();
      return;
    }
    setSaving(true);
    const error = await saveAppSettings(
      app,
      enabled,
      isTransfer
        ? {
            accounts: filled.length ? filled : [''],
            prepaidDiscount: toNum(prepaidDiscount),
            extraFee: toNum(extraFee),
            maxOrderValue: toNum(maxOrderValue),
            prepay,
          }
        : {
            extraFee: toNum(extraFee),
            maxOrderValue: toNum(maxOrderValue),
          },
    );
    setSaving(false);
    if (error) return void notify.error(`تعذّر حفظ إعدادات ${app.name}`, { description: error.error });
    notify.success(`تم حفظ إعدادات ${app.name}`);
    navigate('/payments');
  };

  return (
    <div className="space-y-3 pb-8">
      <section className="motion-enter bg-white rounded-surface border border-[#DEE0ED] shadow-xs p-4 sm:p-5 space-y-4">
        <header className="flex items-start gap-3">
          <AppTile app={app} size="lg" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-[#252943]">{app.name}</h2>
              <span className={cn('px-2 py-0.5 rounded-badge text-[11px] font-bold', enabled ? 'bg-[#F1F2F8] text-[#252943]' : 'bg-[#F1F2F8] text-[#252943]')}>
                {enabled ? 'مفعّلة' : 'موقوفة'}
              </span>
            </div>
            <p className="text-xs text-[#252943] mt-1 leading-relaxed">{app.howItWorks}</p>
          </div>
        </header>

        {isTransfer && <PrepaySummaryCard prepay={prepay} discount={toNum(prepaidDiscount)} extraFee={toNum(extraFee)} maxOrderValue={toNum(maxOrderValue)} />}

        {isTransfer && app.enabled && !app.settings.accounts?.some((a) => a.trim()) && (
          <p className="flex items-start gap-2 p-3 rounded-container border border-[#3A4EFB] bg-[#F1F2F8] text-xs text-[#252943] leading-relaxed">
            <TriangleAlert className="w-4 h-4 shrink-0" />
            لا تظهر {app.name} لعملائك عند الدفع حتى تضيف {isWallet ? 'رقم محفظة' : 'رقمًا أو عنوانًا'} يحوّلون عليه.
          </p>
        )}

        {isTransfer && (
          <div className="space-y-2">
            <span className="block text-xs font-bold text-[#252943]">{accountsLabel}</span>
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
                    className={cn(inputCls, 'text-right font-mono', errors['account-' + i] && '!border-[#252943]')}
                  />
                  <FieldError message={errors['account-' + i]} />
                </div>
                <button
                  type="button"
                  onClick={() => setAccounts((prev) => prev.filter((_, j) => j !== i))}
                  disabled={accounts.length === 1}
                  aria-label={`حذف الرقم ${i + 1}`}
                  className="motion-micro w-10 h-10 shrink-0 rounded-icon border border-[#252943] bg-white text-[#252943] flex items-center justify-center cursor-pointer hover:bg-[#F1F2F8] disabled:opacity-40 disabled:cursor-not-allowed"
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
        )}

        {isTransfer ? (
          <>
            <PrepaySettingsFields prepay={prepay} onChange={patchPrepay} errors={errors} />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
              <Field error={errors.prepaidDiscount} label="خصم الدفع المقدم (اختياري)" hint="حافز ليدفع العميل مقدمًا. اتركه فارغًا إذا لم يكن هناك خصم.">
                <UnitInput value={prepaidDiscount} onChange={setPrepaidDiscount} unit="%" />
              </Field>
              <Field label="أقصى قيمة للطلب (اختياري)" hint="لا تظهر هذه الطريقة للطلبات الأعلى من هذه القيمة.">
                <UnitInput value={maxOrderValue} onChange={setMaxOrderValue} unit="ج.م" />
              </Field>
              <Field label="رسوم إضافية (اختياري)" hint="تُضاف إلى الطلب عند اختيار هذه الطريقة. الأفضل تركها فارغة.">
                <UnitInput value={extraFee} onChange={setExtraFee} unit="ج.م" />
              </Field>
            </div>
          </>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
            <Field label="رسوم الدفع عند الاستلام (اختياري)" hint="تُضاف إلى الطلب عند اختيار الدفع عند الاستلام. مثال: رسوم 10 ج.م تجعل طلب 500 ج.م يُحصَّل منه 510 ج.م.">
              <UnitInput value={extraFee} onChange={setExtraFee} unit="ج.م" />
            </Field>
            <Field label="أقصى قيمة للطلب (اختياري)" hint="لا تظهر هذه الطريقة للطلبات الأعلى من هذه القيمة.">
              <UnitInput value={maxOrderValue} onChange={setMaxOrderValue} unit="ج.م" />
            </Field>
          </div>
        )}

        <Switch
          checked={enabled}
          onChange={setEnabled}
          label="هذه الطريقة ظاهرة لعملائك"
          description="أوقفها إذا كنت لا تريد أن يختارها العميل في صفحة الدفع."
          className="p-3 rounded-container bg-[#FFFFFF] border border-[#DEE0ED]"
        />
      </section>

      <FormActions saveLabel="حفظ الإعدادات" saving={saving} onSave={() => void handleSave()} onCancel={() => navigate('/payments')} />
    </div>
  );
};

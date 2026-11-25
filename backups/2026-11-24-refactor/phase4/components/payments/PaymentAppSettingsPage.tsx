import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Trash2 } from 'lucide-react';
import { cn } from 'cn';
import { Switch } from '@/components/ui/switch';
import { integrationsStore } from '@/lib/integrations-store';
import { AppTile } from '@/components/payments/PaymentAppsPage';

const inputCls =
  'motion-micro h-10 w-full px-3 rounded-control border border-[#C5CED9] bg-white text-sm text-[#17212F] placeholder:text-[#68778A] focus:outline-none focus:border-[#00A844] focus:ring-1 focus:ring-[#00A844]';

const Field: React.FC<{ label: string; hint?: string; children: React.ReactNode; className?: string }> = ({ label, hint, children, className }) => (
  <label className={cn('flex flex-col gap-1.5', className)}>
    <span className="text-xs font-bold text-[#526174]">{label}</span>
    {children}
    {hint && <span className="text-[11px] text-[#68778A]">{hint}</span>}
  </label>
);

const UnitInput: React.FC<{ value: string; onChange: (v: string) => void; unit: string }> = ({ value, onChange, unit }) => (
  <div className="relative">
    <input
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ''))}
      inputMode="decimal"
      placeholder="0"
      className={cn(inputCls, 'pl-12')}
    />
    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#526174]">{unit}</span>
  </div>
);

const toStr = (n?: number) => (n === undefined ? '' : String(n));
const toNum = (s: string) => (s === '' ? undefined : Number(s));

/** Settings of one installed payment app, opened from its card in the payments store. */
export const PaymentAppSettingsPage: React.FC<{ appId: string }> = ({ appId }) => {
  const navigate = useNavigate();
  const app = integrationsStore.get(appId);

  const [enabled, setEnabled] = useState(app?.enabled ?? true);
  const [accounts, setAccounts] = useState<string[]>(app?.settings.accounts ?? []);
  const [prepaidDiscount, setPrepaidDiscount] = useState(toStr(app?.settings.prepaidDiscount));
  const [extraFee, setExtraFee] = useState(toStr(app?.settings.extraFee));
  const [maxOrderValue, setMaxOrderValue] = useState(toStr(app?.settings.maxOrderValue));
  const [errors, setErrors] = useState<string[]>([]);

  if (!app || !app.installed || app.kind !== 'payment') {
    return (
      <div className="bg-white rounded-surface border border-[#C5CED9] p-8 text-center space-y-3">
        <p className="text-sm font-bold text-[#17212F]">{app ? `ثبّت ${app.name} أولًا لتضبط إعداداتها.` : 'طريقة الدفع هذه غير موجودة.'}</p>
        <button type="button" onClick={() => navigate('/payments')} className="px-4 py-2 bg-[#00A844] text-white font-bold rounded-control text-xs cursor-pointer">
          العودة إلى طرق الدفع
        </button>
      </div>
    );
  }

  const usesAccounts = app.settings.accounts !== undefined;
  const isWallet = app.id === 'vodafone_cash';
  const accountsLabel = isWallet ? 'أرقام المحفظة' : 'أرقام أو عناوين انستا باي';

  const handleSave = () => {
    const list: string[] = [];
    const filled = accounts.map((a) => a.trim()).filter(Boolean);
    if (usesAccounts && enabled && filled.length === 0) list.push(`أضف رقمًا واحدًا على الأقل في «${accountsLabel}» قبل تفعيل الطريقة.`);
    if (isWallet && filled.some((a) => !/^01\d{9}$/.test(a))) list.push('رقم المحفظة يجب أن يكون 11 رقمًا يبدأ بالرقم 01.');
    if (prepaidDiscount !== '' && !(Number(prepaidDiscount) > 0 && Number(prepaidDiscount) <= 100)) list.push('خصم الدفع المقدم يجب أن يكون بين 1% و100%.');
    setErrors(list);
    if (list.length) return;
    integrationsStore.update(app.id, {
      enabled,
      settings: {
        ...(usesAccounts ? { accounts: filled.length ? filled : [''] } : {}),
        prepaidDiscount: usesAccounts ? toNum(prepaidDiscount) : undefined,
        extraFee: usesAccounts ? undefined : toNum(extraFee),
        maxOrderValue: usesAccounts ? undefined : toNum(maxOrderValue),
      },
    });
    navigate('/payments');
  };

  return (
    <div className="space-y-3 pb-8">
      {errors.length > 0 && (
        <div role="alert" className="motion-enter rounded-container border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800 space-y-1">
          <p className="font-bold">راجع البيانات التالية قبل الحفظ:</p>
          <ul className="list-disc pr-5 space-y-0.5">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}

      <section className="motion-enter bg-white rounded-surface border border-[#C5CED9] shadow-xs p-4 sm:p-5 space-y-4">
        <header className="flex items-start gap-3">
          <AppTile app={app} size="lg" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-[#17212F]">{app.name}</h2>
              <span className={cn('px-2 py-0.5 rounded-badge text-[11px] font-bold', enabled ? 'bg-[#E5F5EB] text-[#007E33]' : 'bg-[#F1F4F7] text-[#526174]')}>
                {enabled ? 'مفعّلة' : 'موقوفة'}
              </span>
            </div>
            <p className="text-xs text-[#526174] mt-1 leading-relaxed">{app.howItWorks}</p>
          </div>
        </header>

        {usesAccounts && (
          <div className="space-y-2">
            <span className="block text-xs font-bold text-[#526174]">{accountsLabel}</span>
            {accounts.map((acc, i) => (
              <div key={i} className="motion-enter flex gap-2 max-w-md">
                <input
                  value={acc}
                  onChange={(e) => setAccounts((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))}
                  dir="ltr"
                  inputMode={isWallet ? 'tel' : 'text'}
                  placeholder={isWallet ? '01012345678' : 'name@instapay'}
                  aria-label={`${accountsLabel} ${i + 1}`}
                  className={cn(inputCls, 'text-right font-mono')}
                />
                <button
                  type="button"
                  onClick={() => setAccounts((prev) => prev.filter((_, j) => j !== i))}
                  disabled={accounts.length === 1}
                  aria-label={`حذف الرقم ${i + 1}`}
                  className="motion-micro w-10 h-10 shrink-0 rounded-icon border border-rose-200 bg-white text-rose-600 flex items-center justify-center cursor-pointer hover:bg-rose-50 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => setAccounts((prev) => [...prev, ''])}
              className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-2 rounded-control text-xs font-bold border border-dashed border-[#00A844] text-[#007E33] bg-[#E5F5EB]/50 hover:bg-[#E5F5EB] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              أضف رقمًا
            </button>
          </div>
        )}

        {usesAccounts ? (
          <Field label="خصم الدفع المقدم (اختياري)" hint="حافز ليدفع العميل مقدمًا. اتركه فارغًا إذا لم يكن هناك خصم." className="max-w-xs">
            <UnitInput value={prepaidDiscount} onChange={setPrepaidDiscount} unit="%" />
          </Field>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
            <Field label="رسوم إضافية للدفع عند الاستلام (اختياري)" hint="تُضاف إلى الطلب عند اختيار هذه الطريقة. اتركها فارغة إذا لم تكن هناك رسوم.">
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
          className="p-3 rounded-container bg-[#F7F9FB] border border-[#E1E7EE]"
        />
      </section>

      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={() => navigate('/payments')}
          className="motion-micro motion-press px-5 py-2.5 bg-white text-[#17212F] hover:bg-[#F1F4F7] border border-[#C5CED9] text-sm font-bold rounded-control cursor-pointer"
        >
          إلغاء
        </button>
        <button
          type="button"
          onClick={handleSave}
          className="motion-micro motion-press px-6 py-2.5 bg-[#00A844] text-white hover:bg-[#008F3A] text-sm font-bold rounded-control cursor-pointer"
        >
          حفظ الإعدادات
        </button>
      </div>
    </div>
  );
};

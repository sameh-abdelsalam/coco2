import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Trash2 } from 'lucide-react';
import { cn } from 'cn';
import { Switch } from '@/components/ui/switch';
import { AppTile } from '@/components/payments/PaymentAppsPage';
import { defaultPolicies, integrationsStore, isCompany, type IntegrationSettings } from '@/lib/integrations-store';
import { servedElsewhere } from '@/lib/shipping-coverage';
import { useCollection } from '@/lib/collection';
import { ShippingPoliciesSection } from '@/components/shipping/ShippingPolicies';
import { ShippingBillingSection } from '@/components/shipping/ShippingBillingSection';
import { ShippingPricingSection, withAllGovernorates } from '@/components/shipping/ShippingPricing';
import { Field, FieldError, FormActions, scrollToFirstError, type FieldErrors, RecordNotFound, addRowBtnCls, inputCls } from '@/components/common/form';

import { PHONE_ERROR, isEgyptMobile } from '@/lib/phone';
import { notify } from '@/lib/notify';
import { latinDigits } from '@/lib/csv';
import { saveAppSettings } from '@/lib/api/integrations-api';
import { BILLING_FIELDS, validateBilling } from '@/lib/carrier-billing';
import { useBillingAutosave } from '@/components/shipping/use-billing-autosave';
const isMobile = isEgyptMobile;

/** Settings of one installed shipping method, opened from its card in the shipping store. */
export const ShippingAppSettingsPage: React.FC<{ appId: string }> = ({ appId }) => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const app = integrationsStore.get(appId);
  const [enabled, setEnabled] = useState(app?.enabled ?? true);
  const [apps] = useCollection(integrationsStore);
  const [s, setS] = useState<IntegrationSettings>(() => {
    const base = structuredClone(app?.settings ?? {});
    // "إضافة جهة شحن" > مندوب opens the couriers with a new empty row.
    if (appId === 'own_couriers' && params.get('add')) base.couriers = [...(base.couriers ?? []), { name: '', phone: '' }];
    return { ...base, policies: base.policies ?? defaultPolicies(), rates: withAllGovernorates(base.rates) };
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  // Billing errors are replaced on every change; other field errors stay until the next save.
  useBillingAutosave(appId, s.billing ?? { mode: 'deduct' }, !!app?.installed && appId !== 'own_couriers', (e) =>
    setErrors((prev) => ({ ...Object.fromEntries(Object.entries(prev).filter(([k]) => !BILLING_FIELDS.includes(k))), ...e })),
  );

  if (!app || !app.installed || app.kind !== 'shipping') {
    return (
      <RecordNotFound
        message={app ? `ثبّت ${app.name} أولًا لتضبط إعداداتها.` : 'طريقة الشحن هذه غير موجودة.'}
        backLabel="العودة إلى طرق الشحن"
        onBack={() => navigate('/shipping')}
      />
    );
  }

  const isOwn = app.id === 'own_couriers';
  const isPrivate = isCompany(app.id);
  const takenBy = servedElsewhere(apps, app.id);
  const set = (patch: Partial<IntegrationSettings>) => setS((prev) => ({ ...prev, ...patch }));
  const couriers = s.couriers ?? [];

  const handleSave = async () => {
    const list: FieldErrors = {};
    if (isOwn && enabled) {
      const filled = couriers.filter((c) => c.name.trim() || c.phone.trim());
      if (filled.length === 0) list.couriers ??= 'أضف مندوبًا واحدًا على الأقل قبل تفعيل الطريقة.';
      couriers.forEach((c, i) => {
        if (!c.name.trim() && !c.phone.trim()) return;
        if (!c.name.trim()) list['courier-name-' + i] ??= 'اكتب اسم المندوب.';
        if (!isMobile(c.phone)) list['courier-phone-' + i] ??= PHONE_ERROR;
      });
    }
    if (isPrivate && enabled) {
      if (!s.companyName?.trim()) list.companyName ??= 'اكتب اسم شركة الشحن.';
      if (s.contactPhone?.trim() && !isMobile(s.contactPhone)) list.contactPhone ??= PHONE_ERROR;
    }
    if (!isOwn) Object.assign(list, validateBilling(s.billing ?? { mode: 'deduct' }));
    if (enabled) {
      for (const [gov, r] of Object.entries(s.rates ?? {})) {
        // Same rule as servesGovernorate and the server: a price is set (a cleared one may come back as null).
        if (r.ships && r.price != null && takenBy[gov]) list['rate:' + gov] = `تشحنها ${takenBy[gov]}. أوقفها هناك أولًا.`;
      }
    }
    setErrors(list);
    if (Object.keys(list).length) {
      scrollToFirstError();
      return;
    }
    const { isDefault: _old, ...rest } = s as IntegrationSettings & { isDefault?: boolean };
    // One save at a time: a second tap while the first is on its way sends nothing.
    if (saving) return;
    setSaving(true);
    const error = await saveAppSettings(app, enabled, {
      ...rest,
      couriers: isOwn ? couriers.filter((c) => c.name.trim() || c.phone.trim()).map((c) => ({ name: c.name.trim(), phone: c.phone.trim() })) : s.couriers,
    });
    setSaving(false);
    if (error) {
      setErrors(error.fields);
      if (Object.keys(error.fields).length) scrollToFirstError();
      return void notify.error(`تعذّر حفظ إعدادات ${app.name}`, { description: error.error });
    }
    notify.success(`تم حفظ إعدادات ${app.name}`);
    navigate('/shipping');
  };

  return (
    <div className="space-y-3 pb-8">
      <section className="motion-enter bg-white rounded-surface border border-[#DEE0ED] shadow-xs p-4 sm:p-5 space-y-4">
        <header className="flex items-start gap-3">
          <AppTile app={app} size="lg" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-[#252943]">{app.name}</h2>
              {app.number && (
                <span dir="ltr" className="font-mono text-[11px] text-[#252943]">
                  {app.number}
                </span>
              )}
              <span className={cn('px-2 py-0.5 rounded-badge text-[11px] font-bold', enabled ? 'bg-[#F1F2F8] text-[#252943]' : 'bg-[#F1F2F8] text-[#252943]')}>
                {enabled ? 'مفعّلة' : 'موقوفة'}
              </span>
            </div>
            <p className="text-xs text-[#252943] mt-1 leading-relaxed">{app.howItWorks}</p>
          </div>
        </header>

        {isOwn && (
          <div className="space-y-2">
            <span className="block text-xs font-bold text-[#252943] pb-1.5 border-b border-[#DEE0ED]">المناديب</span>
            {couriers.map((c, i) => (
              <div key={i} className="motion-enter grid grid-cols-[1fr_1fr_2.5rem] items-start gap-2 max-w-2xl">
                <div className="flex flex-col gap-1">
                  <input
                    value={c.name}
                    onChange={(e) => set({ couriers: couriers.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })}
                    placeholder="اسم المندوب"
                    aria-label={`اسم المندوب ${i + 1}`}
                    className={cn(inputCls, errors['courier-name-' + i] && '!border-[#252943]')}
                  />
                  <FieldError message={errors['courier-name-' + i]} />
                </div>
                <div className="flex flex-col gap-1">
                  <input
                    value={c.phone}
                    onChange={(e) => set({ couriers: couriers.map((x, j) => (j === i ? { ...x, phone: e.target.value } : x)) })}
                    placeholder="مثال: 01012345678"
                    dir="ltr"
                    inputMode="tel"
                    aria-label={`موبايل المندوب ${i + 1}`}
                    className={cn(inputCls, 'text-right font-mono', errors['courier-phone-' + i] && '!border-[#252943]')}
                  />
                  <FieldError message={errors['courier-phone-' + i]} />
                </div>
                <button
                  type="button"
                  onClick={() => set({ couriers: couriers.filter((_, j) => j !== i) })}
                  disabled={couriers.length === 1}
                  aria-label={`حذف المندوب ${i + 1}`}
                  className="motion-micro w-10 h-10 rounded-icon border border-[#252943] bg-white text-[#252943] flex items-center justify-center cursor-pointer hover:bg-[#F1F2F8] disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
            <FieldError message={errors.couriers} />
            <button type="button" onClick={() => set({ couriers: [...couriers, { name: '', phone: '' }] })} className={addRowBtnCls}>
              <Plus className="w-3.5 h-3.5" />
              أضف مندوبًا
            </button>
          </div>
        )}

        {isPrivate && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
            <Field error={errors.companyName} label="اسم الشركة">
              <input value={s.companyName ?? ''} onChange={(e) => set({ companyName: e.target.value })} placeholder="شركة الشحن التي تتعامل معها" className={inputCls} />
            </Field>
            <Field error={errors.contactPhone} label="رقم التواصل مع الشركة (اختياري)">
              <input
                value={s.contactPhone ?? ''}
                onChange={(e) => set({ contactPhone: e.target.value })}
                placeholder="مثال: 01012345678"
                dir="ltr"
                inputMode="tel"
                className={cn(inputCls, 'text-right font-mono')}
              />
            </Field>
          </div>
        )}

        <Field label="مدة التوصيل المعتادة" hint="تظهر للعميل في صفحة الدفع. أسعار الشحن تُحسب حسب المحافظة أو المنطقة." className="max-w-xs">
          <div className="relative">
            <input
              value={s.deliveryDays ?? ''}
              onChange={(e) => set({ deliveryDays: latinDigits(e.target.value).replace(/[^\d-]/g, '') })}
              dir="ltr"
              placeholder="2-4"
              className={cn(inputCls, 'pl-12 text-right')}
            />
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#252943]">أيام</span>
          </div>
        </Field>

        <Switch
          checked={s.collectsCash ?? true}
          onChange={(v) => set({ collectsCash: v })}
          label={isOwn ? 'المندوب يحصّل الدفع عند الاستلام' : 'الشركة تحصّل الدفع عند الاستلام'}
          description="عند إيقافه لا تُشحن بهذه الطريقة إلا الطلبات المدفوعة مقدمًا."
          className="p-3 rounded-container bg-[#FFFFFF] border border-[#DEE0ED]"
        />
        <Switch
          checked={enabled}
          onChange={setEnabled}
          label="متاحة لشحن الطلبات الجديدة"
          description="أوقفها إذا كنت لا تريد إسناد طلبات جديدة إلى هذه الطريقة. الطلبات المشحونة بها تبقى كما هي."
          className="p-3 rounded-container bg-[#FFFFFF] border border-[#DEE0ED]"
        />
      </section>

      {!isOwn && (
        <ShippingBillingSection
          appId={app.id}
          billing={s.billing ?? { mode: 'deduct' }}
          fees={s.fees ?? { pickupMode: 'none' }}
          errors={errors}
          onBilling={(billing) => set({ billing })}
          onFees={(fees) => set({ fees })}
        />
      )}

      <ShippingPoliciesSection value={s.policies!} onChange={(policies) => set({ policies })} />

      <ShippingPricingSection
        rates={s.rates!}
        onChange={(rates) => set({ rates })}
        takenBy={takenBy}
        errors={errors}
        copySources={apps
          .filter((x) => x.kind === 'shipping' && x.installed && x.id !== app.id && x.settings.rates)
          .map((x) => ({ id: x.id, name: x.name, rates: x.settings.rates }))}
      />

      <FormActions saveLabel="حفظ الإعدادات" onSave={handleSave} saving={saving} onCancel={() => navigate('/shipping')} />
    </div>
  );
};

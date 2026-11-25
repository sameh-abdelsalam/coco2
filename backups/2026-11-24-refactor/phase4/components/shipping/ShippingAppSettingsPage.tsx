import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Link2, Plus, Trash2 } from 'lucide-react';
import { cn } from 'cn';
import { Switch } from '@/components/ui/switch';
import { AppTile } from '@/components/payments/PaymentAppsPage';
import { LINKED_SHIPPING, defaultPolicies, integrationsStore, type IntegrationSettings } from '@/lib/integrations-store';
import { useCollection } from '@/lib/collection';
import { ShippingPoliciesSection } from '@/components/shipping/ShippingPolicies';
import { ShippingPricingSection, withAllGovernorates } from '@/components/shipping/ShippingPricing';

const inputCls =
  'motion-micro h-10 w-full px-3 rounded-control border border-[#C5CED9] bg-white text-sm text-[#17212F] placeholder:text-[#68778A] focus:outline-none focus:border-[#00A844] focus:ring-1 focus:ring-[#00A844]';

const Field: React.FC<{ label: string; hint?: string; children: React.ReactNode; className?: string }> = ({ label, hint, children, className }) => (
  <label className={cn('flex flex-col gap-1.5', className)}>
    <span className="text-xs font-bold text-[#526174]">{label}</span>
    {children}
    {hint && <span className="text-[11px] text-[#68778A]">{hint}</span>}
  </label>
);

const isMobile = (v: string) => /^01\d{9}$/.test(v.replace(/\D/g, ''));

/** Settings of one installed shipping method, opened from its card in the shipping store. */
export const ShippingAppSettingsPage: React.FC<{ appId: string }> = ({ appId }) => {
  const navigate = useNavigate();
  const app = integrationsStore.get(appId);
  const [enabled, setEnabled] = useState(app?.enabled ?? true);
  const [apps] = useCollection(integrationsStore);
  const [s, setS] = useState<IntegrationSettings>(() => {
    const base = structuredClone(app?.settings ?? {});
    return { ...base, policies: base.policies ?? defaultPolicies(), rates: withAllGovernorates(base.rates) };
  });
  const [errors, setErrors] = useState<string[]>([]);

  if (!app || !app.installed || app.kind !== 'shipping') {
    return (
      <div className="bg-white rounded-surface border border-[#C5CED9] p-8 text-center space-y-3">
        <p className="text-sm font-bold text-[#17212F]">{app ? `ثبّت ${app.name} أولًا لتضبط إعداداتها.` : 'طريقة الشحن هذه غير موجودة.'}</p>
        <button type="button" onClick={() => navigate('/shipping')} className="px-4 py-2 bg-[#00A844] text-white font-bold rounded-control text-xs cursor-pointer">
          العودة إلى طرق الشحن
        </button>
      </div>
    );
  }

  const isOwn = app.id === 'own_couriers';
  const isPrivate = app.id === 'private_company';
  const isLinked = LINKED_SHIPPING.includes(app.id);
  const set = (patch: Partial<IntegrationSettings>) => setS((prev) => ({ ...prev, ...patch }));
  const couriers = s.couriers ?? [];

  const handleSave = () => {
    const list: string[] = [];
    if (isOwn && enabled) {
      const filled = couriers.filter((c) => c.name.trim() || c.phone.trim());
      if (filled.length === 0) list.push('أضف مندوبًا واحدًا على الأقل قبل تفعيل الطريقة.');
      filled.forEach((c, i) => {
        if (!c.name.trim()) list.push(`اكتب اسم المندوب رقم ${i + 1}.`);
        if (!isMobile(c.phone)) list.push(`رقم موبايل المندوب رقم ${i + 1} يجب أن يكون 11 رقمًا يبدأ بالرقم 01.`);
      });
    }
    if (isPrivate && enabled) {
      if (!s.companyName?.trim()) list.push('اكتب اسم شركة الشحن.');
      if (s.contactPhone?.trim() && !isMobile(s.contactPhone)) list.push('رقم التواصل مع الشركة يجب أن يكون 11 رقمًا يبدأ بالرقم 01.');
    }
    if (isLinked && enabled) {
      if (!s.accountNumber?.trim()) list.push(`اكتب رقم حسابك لدى ${app.name}.`);
      if (!s.pickupAddress?.trim()) list.push('اكتب عنوان استلام الشحنات.');
    }
    setErrors(list);
    if (list.length) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (s.isDefault) {
      integrationsStore.set((prev) =>
        prev.map((x) => (x.kind === 'shipping' && x.id !== app.id && x.settings.isDefault ? { ...x, settings: { ...x.settings, isDefault: false } } : x)),
      );
    }
    integrationsStore.update(app.id, {
      enabled,
      settings: {
        ...s,
        couriers: isOwn ? couriers.filter((c) => c.name.trim() || c.phone.trim()).map((c) => ({ name: c.name.trim(), phone: c.phone.trim() })) : s.couriers,
      },
    });
    navigate('/shipping');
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
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-[#17212F]">{app.name}</h2>
              <span className={cn('px-2 py-0.5 rounded-badge text-[11px] font-bold', enabled ? 'bg-[#E5F5EB] text-[#007E33]' : 'bg-[#F1F4F7] text-[#526174]')}>
                {enabled ? 'مفعّلة' : 'موقوفة'}
              </span>
              {isLinked && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-badge text-[11px] font-bold bg-sky-50 text-sky-800">
                  <Link2 className="w-3 h-3" />
                  شركة مربوطة
                </span>
              )}
            </div>
            <p className="text-xs text-[#526174] mt-1 leading-relaxed">{app.howItWorks}</p>
          </div>
        </header>

        {isOwn && (
          <div className="space-y-2">
            <span className="block text-xs font-bold text-[#526174] pb-1.5 border-b border-[#00A844]/30">المناديب</span>
            {couriers.map((c, i) => (
              <div key={i} className="motion-enter grid grid-cols-[1fr_1fr_2.5rem] gap-2 max-w-2xl">
                <input
                  value={c.name}
                  onChange={(e) => set({ couriers: couriers.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })}
                  placeholder="اسم المندوب"
                  aria-label={`اسم المندوب ${i + 1}`}
                  className={inputCls}
                />
                <input
                  value={c.phone}
                  onChange={(e) => set({ couriers: couriers.map((x, j) => (j === i ? { ...x, phone: e.target.value } : x)) })}
                  placeholder="01012345678"
                  dir="ltr"
                  inputMode="tel"
                  aria-label={`موبايل المندوب ${i + 1}`}
                  className={cn(inputCls, 'text-right font-mono')}
                />
                <button
                  type="button"
                  onClick={() => set({ couriers: couriers.filter((_, j) => j !== i) })}
                  disabled={couriers.length === 1}
                  aria-label={`حذف المندوب ${i + 1}`}
                  className="motion-micro w-10 h-10 rounded-icon border border-rose-200 bg-white text-rose-600 flex items-center justify-center cursor-pointer hover:bg-rose-50 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => set({ couriers: [...couriers, { name: '', phone: '' }] })}
              className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-2 rounded-control text-xs font-bold border border-dashed border-[#00A844] text-[#007E33] bg-[#E5F5EB]/50 hover:bg-[#E5F5EB] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              أضف مندوبًا
            </button>
          </div>
        )}

        {isPrivate && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
            <Field label="اسم الشركة">
              <input value={s.companyName ?? ''} onChange={(e) => set({ companyName: e.target.value })} placeholder="شركة الشحن التي تتعامل معها" className={inputCls} />
            </Field>
            <Field label="رقم التواصل مع الشركة (اختياري)">
              <input value={s.contactPhone ?? ''} onChange={(e) => set({ contactPhone: e.target.value })} placeholder="01012345678" dir="ltr" inputMode="tel" className={cn(inputCls, 'text-right font-mono')} />
            </Field>
          </div>
        )}

        {isLinked && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
            <Field label={`رقم حسابك لدى ${app.name}`} hint="تجده في لوحة حسابك لدى الشركة. يُستخدم لإرسال الطلبات باسمك.">
              <input value={s.accountNumber ?? ''} onChange={(e) => set({ accountNumber: e.target.value })} dir="ltr" className={cn(inputCls, 'text-right font-mono')} />
            </Field>
            <Field label="عنوان استلام الشحنات" hint="يأتي المندوب إلى هذا العنوان لاستلام الطلبات.">
              <input value={s.pickupAddress ?? ''} onChange={(e) => set({ pickupAddress: e.target.value })} placeholder="المحافظة، المنطقة، الشارع، رقم المبنى" className={inputCls} />
            </Field>
          </div>
        )}

        <Field label="مدة التوصيل المعتادة" hint="تظهر للعميل في صفحة الدفع. أسعار الشحن تُحسب حسب المحافظة." className="max-w-xs">
          <div className="relative">
            <input value={s.deliveryDays ?? ''} onChange={(e) => set({ deliveryDays: e.target.value.replace(/[^\d-]/g, '') })} dir="ltr" placeholder="2-4" className={cn(inputCls, 'pl-12 text-right')} />
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#526174]">أيام</span>
          </div>
        </Field>

        <Switch
          checked={s.collectsCash ?? true}
          onChange={(v) => set({ collectsCash: v })}
          label={isOwn ? 'المندوب يحصّل الدفع عند الاستلام' : 'الشركة تحصّل الدفع عند الاستلام'}
          description="عند إيقافه لا تُشحن بهذه الطريقة إلا الطلبات المدفوعة مقدمًا."
          className="p-3 rounded-container bg-[#F7F9FB] border border-[#E1E7EE]"
        />
        <Switch
          checked={!!s.isDefault}
          onChange={(v) => set({ isDefault: v })}
          label="اجعلها طريقة الشحن الافتراضية للمتجر"
          description="تُستخدم أسعارها وسياساتها في المتجر الإلكتروني. طريقة واحدة فقط تكون افتراضية."
          className="p-3 rounded-container bg-[#F7F9FB] border border-[#E1E7EE]"
        />
        <Switch
          checked={enabled}
          onChange={setEnabled}
          label="متاحة لشحن الطلبات الجديدة"
          description="أوقفها إذا كنت لا تريد إسناد طلبات جديدة إلى هذه الطريقة. الطلبات المشحونة بها تبقى كما هي."
          className="p-3 rounded-container bg-[#F7F9FB] border border-[#E1E7EE]"
        />
      </section>

      <ShippingPoliciesSection value={s.policies!} onChange={(policies) => set({ policies })} />

      <ShippingPricingSection
        rates={s.rates!}
        onChange={(rates) => set({ rates })}
        copySources={apps
          .filter((x) => x.kind === 'shipping' && x.installed && x.id !== app.id && x.settings.rates)
          .map((x) => ({ id: x.id, name: x.name, rates: x.settings.rates }))}
      />

      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={() => navigate('/shipping')}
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

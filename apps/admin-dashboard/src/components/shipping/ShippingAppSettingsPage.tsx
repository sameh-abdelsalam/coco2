import React, { useEffect, useRef, useState } from 'react';
import { Card } from '@/components/ui/card';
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
import { Field, FieldError, SectionActions, scrollToFirstError, type FieldErrors, RecordNotFound, addRowBtnCls, inputCls } from '@/components/common/form';
import { useSectionSaves } from '@/lib/section-save';

import { PHONE_ERROR, isEgyptMobile } from '@/lib/phone';
import { notify } from '@/lib/notify';
import { latinDigits } from '@/lib/csv';
import { saveAppSettings } from '@/lib/api/integrations-api';
import { validateBilling } from '@/lib/carrier-billing';
const isMobile = isEgyptMobile;

/** What the page edits: the method's settings and whether it is available for new orders. */
type Draft = { enabled: boolean; s: IntegrationSettings };

/** Settings of one installed shipping method, opened from its card in the shipping store. */
export const ShippingAppSettingsPage: React.FC<{ appId: string }> = ({ appId }) => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const app = integrationsStore.get(appId);
  const [apps] = useCollection(integrationsStore);
  /**
   * `blank` fills in what the page always needs (all governorates, the default policies) and an
   * empty courier list, so the draft and the saved copy start the same shape: a container is "not
   * saved yet" only when the merchant really changed something, never because of a missing field.
   */
  const start = (blank: boolean): Draft => {
    const base = structuredClone(app?.settings ?? {});
    // "إضافة جهة شحن" > مندوب opens the couriers with a new empty row.
    if (!blank && appId === 'own_couriers' && params.get('add')) base.couriers = [...(base.couriers ?? []), { name: '', phone: '' }];
    return { enabled: app?.enabled ?? true, s: { ...base, couriers: base.couriers ?? [], policies: base.policies ?? defaultPolicies(), rates: withAllGovernorates(base.rates) } };
  };
  const [draft, setDraft] = useState<Draft>(() => start(false));
  const [saved, setSaved] = useState<Draft>(() => start(true));
  const [errors, setErrors] = useState<FieldErrors>({});
  const available = Boolean(app?.installed && app.kind === 'shipping');
  const wasAvailable = useRef(available);
  useEffect(() => {
    if (available && !wasAvailable.current) {
      setDraft(start(false));
      setSaved(start(true));
    }
    wasAvailable.current = available;
    // `start` reads the app that just arrived; the availability flip is the trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [available]);
  const { enabled, s } = draft;
  // Nothing here saves by itself (owner, 2026-12-04). Every container on this page saves itself,
  // and sends the saved settings with only its own fields from the draft, so an edit left open in
  // another container is neither written by mistake nor lost from the screen.

  const isOwn = app?.id === 'own_couriers';
  const isPrivate = app ? isCompany(app.id) : false;
  const takenBy = app ? servedElsewhere(apps, app.id) : {};
  const set = (patch: Partial<IntegrationSettings>) => setDraft((prev) => ({ ...prev, s: { ...prev.s, ...patch } }));
  const setEnabled = (on: boolean) => setDraft((prev) => ({ ...prev, enabled: on }));
  const couriers = s.couriers ?? [];

  /** Empty courier rows are dropped on the way to the server; what is on the screen stays. */
  const cleanCouriers = (list: typeof couriers = []) => list.filter((c) => c.name.trim() || c.phone.trim()).map((c) => ({ name: c.name.trim(), phone: c.phone.trim() }));

  /** Shows the errors and answers whether the save may go on. */
  const show = (list: FieldErrors) => {
    setErrors(list);
    if (!Object.keys(list).length) return true;
    scrollToFirstError();
    return false;
  };

  const section = useSectionSaves<Draft>({
    saved,
    draft,
    setDraft,
    send: async (p) => {
      const { isDefault: _old, ...rest } = p.s as IntegrationSettings & { isDefault?: boolean };
      const error = app ? await saveAppSettings(app, p.enabled, rest) : { error: 'طريقة الشحن هذه غير موجودة.', fields: {} };
      if (error) {
        setErrors(error.fields);
        if (Object.keys(error.fields).length) scrollToFirstError();
        notify.error(`تعذّر حفظ إعدادات ${app?.name ?? ''}`, { description: error.error });
        return error.error || 'تعذّر الحفظ';
      }
      setSaved(p);
      setErrors({});
      notify.success(`تم حفظ إعدادات ${app?.name ?? ''}`);
      return undefined;
    },
  });

  if (!app || !app.installed || app.kind !== 'shipping') {
    return (
      <RecordNotFound
        message={app ? `ثبّت ${app.name} أولًا لتضبط إعداداتها.` : 'طريقة الشحن هذه غير موجودة.'}
        backLabel="العودة إلى طرق الشحن"
        onBack={() => navigate('/shipping')}
      />
    );
  }

  /** The method itself: its couriers or company, delivery days, cash on delivery and whether it is on. */
  const mainSection = section(
    'main',
    (from, onto) => ({
      enabled: from.enabled,
      s: {
        ...onto.s,
        couriers: cleanCouriers(from.s.couriers),
        companyName: from.s.companyName,
        contactPhone: from.s.contactPhone,
        deliveryDays: from.s.deliveryDays,
        collectsCash: from.s.collectsCash,
      },
    }),
    () => {
      const list: FieldErrors = {};
      if (isOwn && enabled) {
        if (cleanCouriers(couriers).length === 0) list.couriers ??= 'أضف مندوبًا واحدًا على الأقل قبل تفعيل الطريقة.';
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
      return show(list);
    },
  );

  const billingSection = section(
    'billing',
    (from, onto) => ({ ...onto, s: { ...onto.s, billing: from.s.billing, fees: from.s.fees } }),
    () => show(validateBilling(s.billing ?? { mode: 'deduct' })),
  );

  const policiesSection = section('policies', (from, onto) => ({ ...onto, s: { ...onto.s, policies: from.s.policies } }));

  const pricingSection = section(
    'pricing',
    (from, onto) => ({ ...onto, s: { ...onto.s, rates: from.s.rates } }),
    () => {
      const list: FieldErrors = {};
      if (enabled || saved.enabled) {
        for (const [gov, r] of Object.entries(s.rates ?? {})) {
          // Same rule as servesGovernorate and the server: a price is set (a cleared one may come back as null).
          if (r.ships && r.price != null && takenBy[gov]) list['rate:' + gov] = `تشحنها ${takenBy[gov]}. أوقفها هناك أولًا.`;
        }
      }
      return show(list);
    },
  );

  return (
    <div className="space-y-3 pb-8">
      <Card
        iconNode={<AppTile app={app} size="lg" />}
        title={app.name}
        description={app.howItWorks}
        aside={
          <div className="flex flex-wrap items-center gap-2">
            {app.number && (
              <span dir="ltr" className="font-mono text-[11px] text-[var(--c-muted)]">
                {app.number}
              </span>
            )}
            <span
              className={cn(
                'px-2 py-0.5 rounded-badge text-[11px] font-bold',
                saved.enabled ? 'bg-[var(--c-brand-soft)] text-[var(--c-brand)]' : 'bg-[var(--c-brand-soft)] text-[var(--c-text-2)]',
              )}
            >
              {saved.enabled ? 'مفعّلة' : 'موقوفة'}
            </span>
          </div>
        }
      >
        {isOwn && (
          <div className="space-y-2">
            <span className="block text-xs font-bold text-[var(--c-text-2)] pb-1.5 border-b border-[var(--c-brand)]/30">المناديب</span>
            {couriers.map((c, i) => (
              <div key={i} className="motion-enter grid grid-cols-[1fr_1fr_2.5rem] items-start gap-2 max-w-2xl">
                <div className="flex flex-col gap-1">
                  <input
                    value={c.name}
                    onChange={(e) => set({ couriers: couriers.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })}
                    placeholder="اسم المندوب"
                    aria-label={`اسم المندوب ${i + 1}`}
                    className={cn(inputCls, errors['courier-name-' + i] && '!border-rose-400')}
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
                    className={cn(inputCls, 'text-right font-mono', errors['courier-phone-' + i] && '!border-rose-400')}
                  />
                  <FieldError message={errors['courier-phone-' + i]} />
                </div>
                <button
                  type="button"
                  onClick={() => set({ couriers: couriers.filter((_, j) => j !== i) })}
                  disabled={couriers.length === 1}
                  aria-label={`حذف المندوب ${i + 1}`}
                  className="motion-micro w-10 h-10 rounded-icon border border-rose-300 bg-[var(--c-surface)] text-rose-700 flex items-center justify-center cursor-pointer hover:bg-rose-50 disabled:opacity-40 disabled:cursor-not-allowed"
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
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[var(--c-text-2)]">أيام</span>
          </div>
        </Field>

        <Switch
          checked={s.collectsCash ?? true}
          onChange={(v) => set({ collectsCash: v })}
          label={isOwn ? 'المندوب يحصّل الدفع عند الاستلام' : 'الشركة تحصّل الدفع عند الاستلام'}
          description="عند إيقافه لا تُشحن بهذه الطريقة إلا الطلبات المدفوعة مقدمًا."
          className="p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]"
        />
        <Switch
          checked={enabled}
          onChange={setEnabled}
          label="متاحة لشحن الطلبات الجديدة"
          description="أوقفها إذا كنت لا تريد إسناد طلبات جديدة إلى هذه الطريقة. الطلبات المشحونة بها تبقى كما هي."
          className="p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]"
        />

        <SectionActions saveLabel="حفظ بيانات الطريقة" section={mainSection} />
      </Card>

      {!isOwn && (
        <ShippingBillingSection
          appId={app.id}
          billing={s.billing ?? { mode: 'deduct' }}
          fees={s.fees ?? { pickupMode: 'none' }}
          errors={errors}
          onBilling={(billing) => set({ billing })}
          onFees={(fees) => set({ fees })}
          section={billingSection}
        />
      )}

      <ShippingPoliciesSection value={s.policies!} onChange={(policies) => set({ policies })} section={policiesSection} />

      <ShippingPricingSection
        rates={s.rates!}
        onChange={(rates) => set({ rates })}
        takenBy={takenBy}
        errors={errors}
        copySources={apps
          .filter((x) => x.kind === 'shipping' && x.installed && x.id !== app.id && x.settings.rates)
          .map((x) => ({ id: x.id, name: x.name, rates: x.settings.rates }))}
        section={pricingSection}
      />
    </div>
  );
};

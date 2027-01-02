import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Power, Trash2, Truck } from 'lucide-react';
import { cn } from 'cn';
import { SettingsStep, SettingsSteps } from '@/components/common/SettingsSteps';
import { OWN_COURIERS, defaultPolicies, integrationsStore, type Integration, type IntegrationSettings } from '@/lib/integrations-store';
import { servedElsewhere } from '@/lib/shipping-coverage';
import { useCollection } from '@/lib/collection';
import { Switch } from '@/components/ui/switch';
import { ShippingPoliciesSection } from '@/components/shipping/ShippingPolicies';
import { ShippingBillingSection } from '@/components/shipping/ShippingBillingSection';
import { ShippingPricingSection, withAllGovernorates } from '@/components/shipping/ShippingPricing';
import { Field, FieldError, FormActions, scrollToFirstError, type FieldErrors, RecordNotFound, addRowBtnCls, inputCls } from '@/components/common/form';
import { followSaved } from '@/lib/follow-saved';
import { PHONE_ERROR, isEgyptMobile } from '@/lib/phone';
import { notify } from '@/lib/notify';
import { addShippingCompany, saveAppSettings } from '@/lib/api/integrations-api';
import { validateBilling } from '@/lib/carrier-billing';

const LIST = '/settings/shipping';

type Draft = { enabled: boolean; s: IntegrationSettings };

/** What the page always needs: every governorate, the default policies, and a first courier row to fill. */
const draftOf = (app?: Integration): Draft => {
  const s = structuredClone(app?.settings ?? {});
  const couriers = app?.id === OWN_COURIERS && !s.couriers?.length ? [{ name: '', phone: '' }] : (s.couriers ?? []);
  return { enabled: app?.enabled ?? true, s: { ...s, couriers, policies: s.policies ?? defaultPolicies(), rates: withAllGovernorates(s.rates) } };
};

/** Empty courier rows are dropped on the way to the server; what is on the screen stays. */
const cleanCouriers = (list: IntegrationSettings['couriers'] = []) =>
  list.filter((c) => c.name.trim() || c.phone.trim()).map((c) => ({ name: c.name.trim(), phone: c.phone.trim() }));

/**
 * One shipping company, or the store's couriers, on one page with one save (owner, 2027-01-02):
 * its data, prices, policies and account. Without `appId` it adds a company.
 */
export const ShippingAppSettingsPage: React.FC<{ appId?: string }> = ({ appId }) => {
  const navigate = useNavigate();
  const [apps] = useCollection(integrationsStore);
  const app = appId ? apps.find((a) => a.id === appId) : undefined;
  const fresh = draftOf(app);
  const key = JSON.stringify(fresh);
  const [draft, setDraft] = useState(fresh);
  // Settings changed elsewhere (another screen, another member): what was not edited here follows them.
  const [base, setBase] = useState(key);
  if (key !== base) {
    setBase(key);
    setDraft(followSaved(draft, JSON.parse(base) as Draft, fresh));
  }
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  // A company added whose settings were then refused: the next save completes it, never adds it twice.
  const [added, setAdded] = useState<string>();

  const isOwn = appId === OWN_COURIERS;
  if (appId && (app?.kind !== 'shipping' || (!app.installed && !isOwn)))
    return <RecordNotFound message="شركة الشحن هذه غير موجودة." backLabel="العودة إلى شركات الشحن" onBack={() => navigate(LIST)} />;

  const { s, enabled } = draft;
  const takenBy = servedElsewhere(apps, appId ?? added ?? '');
  const set = (patch: Partial<IntegrationSettings>) => setDraft((prev) => ({ ...prev, s: { ...prev.s, ...patch } }));
  const couriers = s.couriers ?? [];
  const name = isOwn ? app!.name : (s.companyName ?? '').trim();

  const validate = () => {
    const list: FieldErrors = isOwn ? {} : validateBilling(s.billing ?? { mode: 'deduct' });
    if (isOwn) {
      if (enabled && cleanCouriers(couriers).length === 0) list.couriers = 'أضف مندوبًا واحدًا على الأقل قبل التفعيل.';
      couriers.forEach((c, i) => {
        if (!c.name.trim() && !c.phone.trim()) return;
        if (!c.name.trim()) list['courier-name-' + i] = 'اكتب اسم المندوب.';
        if (!isEgyptMobile(c.phone)) list['courier-phone-' + i] = PHONE_ERROR;
      });
    } else {
      if (!name) list.companyName = 'اكتب اسم شركة الشحن.';
      if (s.contactPhone?.trim() && !isEgyptMobile(s.contactPhone)) list.contactPhone = PHONE_ERROR;
    }
    // Same rule as servesGovernorate and the server: a price is set (a cleared one may come back as null).
    if (enabled)
      for (const [gov, r] of Object.entries(s.rates ?? {})) if (r.ships && r.price != null && takenBy[gov]) list['rate:' + gov] = `تشحنها ${takenBy[gov]}. أوقفها هناك أولًا.`;
    return list;
  };

  const save = async () => {
    const list = validate();
    setErrors(list);
    if (Object.keys(list).length) return void scrollToFirstError();
    setSaving(true);
    try {
      let target = app;
      if (!target) {
        const res = added ? { id: added } : await addShippingCompany(name);
        if (!res.id) return void notify.error('تعذّر إضافة الشركة', { description: res.error });
        setAdded(res.id);
        target = { ...integrationsStore.get('private_company')!, id: res.id, name, installed: true };
      }
      const error = await saveAppSettings(target, enabled, { ...s, couriers: cleanCouriers(couriers) });
      if (error) {
        setErrors(error.fields);
        if (Object.keys(error.fields).length) scrollToFirstError();
        return void notify.error(`تعذّر حفظ ${name}`, { description: error.error });
      }
      notify.success(app ? `تم حفظ ${name}` : `تمت إضافة ${name}`);
      navigate(LIST);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3">
      <SettingsSteps team>
        <SettingsStep
          id="main"
          icon={Truck}
          title={isOwn ? 'المناديب' : 'بيانات الشركة'}
          description={isOwn ? 'من يوصل الطلبات؟' : 'ما اسم الشركة ورقم التواصل معها؟'}
          example={isOwn ? 'أحمد، 01012345678: يظهر اسمه في قائمة المناديب عند إسناد الطلب للتوصيل.' : 'رقم 01012345678 يظهر زرًا للاتصال على بطاقة الشركة في «شركات الشحن».'}
          affects={isOwn ? 'الطلبات الجديدة فقط. الطلب المسند إلى مندوب محذوف يبقى كما هو.' : 'اسم الشركة وزر الاتصال بها داخل لوحة التحكم. لا يظهران للعميل.'}
        >
          {isOwn && (
            <div className="space-y-2">
              {couriers.map((c, i) => (
                <div key={i} className="motion-enter grid grid-cols-[1fr_1fr_2.5rem] items-start gap-2">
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

          {!isOwn && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
        </SettingsStep>

        <SettingsStep
          id="on"
          icon={Power}
          title="التشغيل"
          description={isOwn ? 'هل يوصل مناديب المتجر الطلبات الجديدة؟' : 'هل تُستخدم هذه الشركة للطلبات الجديدة؟'}
          affects="الجهات الظاهرة عند شحن الطلب، والمحافظات التي يستطيع العميل الطلب إليها."
        >
          <Switch checked={enabled} onChange={(on) => setDraft((d) => ({ ...d, enabled: on }))} label={isOwn ? 'المناديب مفعّلون' : 'الشركة مفعّلة'} />
        </SettingsStep>

        <ShippingPricingSection
          rates={s.rates!}
          onChange={(rates) => set({ rates })}
          takenBy={takenBy}
          errors={errors}
          copySources={apps
            .filter((x) => x.kind === 'shipping' && x.installed && x.id !== appId && x.settings.rates)
            .map((x) => ({ id: x.id, name: x.name, rates: x.settings.rates }))}
        />

        <ShippingPoliciesSection value={s.policies!} onChange={(policies) => set({ policies })} />

        {!isOwn && (
          <ShippingBillingSection
            appId={appId}
            billing={s.billing ?? { mode: 'deduct' }}
            fees={s.fees ?? { pickupMode: 'none' }}
            errors={errors}
            onBilling={(billing) => set({ billing })}
            onFees={(fees) => set({ fees })}
          />
        )}
      </SettingsSteps>
      <FormActions
        saveLabel={app ? 'حفظ التعديلات' : 'إضافة الشركة'}
        saving={saving}
        dirty={JSON.stringify(draft) !== base}
        onSave={() => void save()}
        onCancel={() => navigate(LIST)}
      />
    </div>
  );
};

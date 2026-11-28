import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ListChecks, Megaphone, MessageSquareCheck, Palette, PlugZap, ShieldCheck, Store, type LucideIcon } from 'lucide-react';
import { SiGoogle, SiMeta, SiSnapchat, SiTiktok } from 'react-icons/si';
import { cn } from 'cn';
import { useCollection } from '@/lib/collection';
import { settingsStore, type StoreSettings as Settings } from '@/lib/settings-store';
import { saveSettings } from '@/lib/api/settings-api';
import { TrackingSettings } from '@/components/settings/TrackingSettings';
import { ConfirmationSettings } from '@/components/settings/ConfirmationSettings';
import { StoreSettings } from '@/components/settings/StoreSettings';
import { OrderFlowSettings } from '@/components/settings/OrderFlowSettings';
import { StoreDesignOffer } from '@/components/settings/StoreDesignOffer';
import { ManagerApprovalSettings, prefetchApprovalStatus } from '@/components/settings/manager-auth/ManagerApprovalSettings';
import { StoreConnectionSettings } from '@/components/settings/store-connection/StoreConnectionSettings';
import { scrollToFirstError, type FieldErrors } from '@/components/common/form';

const TRACKING_NAMES = { meta: 'ميتا', tiktok: 'تيك توك', google: 'جوجل', snapchat: 'سناب شات' } as const;

const TrackingPlatformIcons = () => (
  <span className="flex items-center gap-1.5 mt-1" aria-label="منصات الإعلانات المدعومة">
    <SiMeta className="w-3.5 h-3.5 text-[#0866FF]" aria-hidden="true" />
    <SiTiktok className="w-3.5 h-3.5 text-[#333333]" aria-hidden="true" />
    <SiGoogle className="w-3.5 h-3.5 text-[#4285F4]" aria-hidden="true" />
    <SiSnapchat className="w-3.5 h-3.5 text-[#D9A900]" aria-hidden="true" />
  </span>
);

export const SETTINGS_TABS: { id: string; label: string; hint: React.ReactNode; icon: LucideIcon }[] = [
  { id: 'store', label: 'إعدادات المتجر', hint: 'التشغيل والرابط والبيانات والتواصل', icon: Store },
  { id: 'style', label: 'ستايل المتجر', hint: 'تصميم متجرك مجانًا مع أي باقة', icon: Palette },
  { id: 'tracking', label: 'تتبع الإعلانات', hint: <TrackingPlatformIcons />, icon: Megaphone },
  { id: 'confirmation', label: 'تأكيد الطلبات', hint: 'ربط واتساب ورسائل التأكيد وقواعده', icon: MessageSquareCheck },
  { id: 'order-flow', label: 'الطلبات والدفع', hint: 'مهلة التحويل والدفع الجزئي وحظر العملاء', icon: ListChecks },
  { id: 'manager-approval', label: 'تطبيق المصادقة', hint: 'كود الموافقة على العمليات الحساسة وسجلها', icon: ShieldCheck },
  { id: 'store-connection', label: 'ربط المتجر', hint: 'مفاتيح ربط أي متجر بالمنصة وعناوينه', icon: PlugZap },
];

import { PHONE_ERROR, isEgyptMobile } from '@/lib/phone';
import { notify } from '@/lib/notify';
import { currentUser } from '@/lib/api/session';
import { SettingsCard } from '@/components/settings/SettingsCard';
const isMobile = (v: string) => !v.trim() || isEgyptMobile(v);

/* ------------------------------ Tabs ------------------------------ */

/* ------------------------------ Page ------------------------------ */

/** Settings with an inner side navigation; the tab comes from the URL (/settings/<tab>). */
export const SettingsPage: React.FC<{ tab?: string }> = ({ tab }) => {
  const navigate = useNavigate();
  const [list] = useCollection(settingsStore);
  const saved = list[0];
  const [draft, setDraft] = useState<Settings>(() => structuredClone(saved));
  const [note, setNote] = useState('');
  // The authenticator tab opens with its content at once (no second entrance after loading).
  useEffect(() => {
    void prefetchApprovalStatus();
  }, []);
  const [errors, setErrors] = useState<FieldErrors>({});
  const active = SETTINGS_TABS.find((t) => t.id === tab) ?? SETTINGS_TABS[0];
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const isOwner = currentUser()?.role === 'owner';

  const save = async () => {
    const e: FieldErrors = {};
    if (!draft.store.name.trim()) (e.storeName ??= 'اكتب اسم المتجر.');
    if (!isMobile(draft.store.phone)) (e.phone ??= PHONE_ERROR);
    if (!isMobile(draft.store.whatsapp)) (e.whatsapp ??= PHONE_ERROR);
    if (draft.store.email && !/^\S+@\S+\.\S+$/.test(draft.store.email)) (e.email ??= 'البريد الإلكتروني غير صحيح.');
    if (draft.orderFlow.transferTimeoutMinutes < 1) (e.transferTimeoutMinutes ??= 'المهلة دقيقة واحدة على الأقل.');
    if (draft.orderFlow.depositEnabled && draft.orderFlow.depositRule !== 'shipping' && !(draft.orderFlow.depositValue > 0)) (e.depositValue ??= 'اكتب قيمة الدفع الجزئي.');
    if (draft.orderFlow.depositRule === 'percent' && draft.orderFlow.depositValue >= 100) (e.depositValue ??= 'النسبة أقل من 100%.');
    if (draft.confirmation.transferReminderAuto && (draft.confirmation.transferReminderMinutes < 1 || draft.confirmation.transferReminderMinutes >= draft.orderFlow.transferTimeoutMinutes)) (e.transferReminderMinutes ??= `اختر مدة من دقيقة إلى أقل من مهلة التحويل (${draft.orderFlow.transferTimeoutMinutes} دقيقة).`);
    (['meta', 'tiktok', 'google', 'snapchat'] as const).forEach((k) => {
      if (draft.tracking[k].enabled && !draft.tracking[k].id) (e['tracking-' + k] ??= `اكتب معرّف البكسل لمنصة ${TRACKING_NAMES[k]} أو أوقف تتبعها.`);
    });
    setErrors(e);
    if (Object.keys(e).length) {
      scrollToFirstError();
      return;
    }
    const failed = await saveSettings(draft);
    if (failed) return void notify.error('تعذّر حفظ الإعدادات', { description: failed });
    notify.success('تم حفظ الإعدادات');
    setNote('تم حفظ الإعدادات.');
    setTimeout(() => setNote(''), 2500);
  };

  // The API lets only the owner save settings; a team member opening the link sees why.
  if (!isOwner)
    return (
      <SettingsCard title="الإعدادات">
        <p className="text-xs text-[#555555]">الإعدادات متاحة لمالك المتجر فقط.</p>
      </SettingsCard>
    );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[16rem_1fr] gap-3 items-start pb-8">
      {/* Inner side navigation */}
      <nav aria-label="أقسام الإعدادات" className="lg:sticky lg:top-20 bg-white rounded-surface border border-[#C8C8C8] shadow-xs p-2 flex lg:flex-col gap-1 overflow-x-auto">
        {SETTINGS_TABS.map((t) => {
          const Icon = t.icon;
          const sel = t.id === active.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => navigate(`/settings/${t.id}`)}
              aria-current={sel ? 'page' : undefined}
              className={cn(
                'motion-micro shrink-0 flex items-center gap-2.5 px-3 py-2.5 rounded-control text-right cursor-pointer',
                sel ? 'bg-[#EAF7F0] text-[#0B5E3B] lg:shadow-[inset_-3px_0_0_#0F9D58]' : 'text-[#333333] hover:bg-[#EAF7F0]',
              )}
            >
              <Icon className={cn('w-4 h-4 shrink-0', sel ? 'text-[#0F9D58]' : 'text-[#555555]')} />
              <span className="min-w-0">
                <span className="block text-sm font-bold whitespace-nowrap">{t.label}</span>
                <span className="hidden lg:block text-[11px] text-[#737373] mt-0.5">{t.hint}</span>
              </span>
            </button>
          );
        })}
      </nav>

      <div key={active.id} className="space-y-3 min-w-0">

        {active.id === 'store' && <StoreSettings errors={errors} s={draft.store} set={(p) => setDraft((d) => ({ ...d, store: { ...d.store, ...p } }))} />}
        {active.id === 'style' && <StoreDesignOffer />}
        {active.id === 'tracking' && (
          <TrackingSettings errors={errors} t={draft.tracking} set={(p) => setDraft((d) => ({ ...d, tracking: { ...d.tracking, ...p } }))} storeLink={draft.store.link} />
        )}
        {active.id === 'order-flow' && (
          <OrderFlowSettings
            errors={errors}
            f={draft.orderFlow}
            setF={(p) => setDraft((d) => ({ ...d, orderFlow: { ...d.orderFlow, ...p } }))}
          />
        )}
        {active.id === 'confirmation' && (
          <ConfirmationSettings c={draft.confirmation} set={(p) => setDraft((d) => ({ ...d, confirmation: { ...d.confirmation, ...p } }))} storeName={draft.store.name} errors={errors} />
        )}

        {/* Saves itself through its own routes; the page's save button does not apply. */}
        {active.id === 'manager-approval' && <ManagerApprovalSettings />}
        {active.id === 'store-connection' && <StoreConnectionSettings />}

        {active.id !== 'style' && active.id !== 'manager-approval' && active.id !== 'store-connection' && (
        <div className="flex items-center justify-end gap-3">
          {note && <span className="motion-enter text-xs font-bold text-[#0B5E3B]">{note}</span>}
          <button
            type="button"
            onClick={() => {
              setDraft(structuredClone(saved));
              setErrors({});
            }}
            disabled={!dirty}
            className="motion-micro motion-press px-5 py-2.5 bg-white text-[#333333] hover:bg-[#EAF7F0] border border-[#A8A8A8] text-sm font-bold rounded-control cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            تراجع عن التغييرات
          </button>
          <button
            type="button"
            onClick={save}
            disabled={!dirty}
            className="motion-micro motion-press px-6 py-2.5 bg-[#0F9D58] text-white hover:bg-[#0B5E3B] text-sm font-bold rounded-control cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            حفظ الإعدادات
          </button>
        </div>
        )}
      </div>
    </div>
  );
};

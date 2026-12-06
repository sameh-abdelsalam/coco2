import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { CreditCard, ListChecks, Palette, PlugZap, Settings as SettingsIcon, ShieldCheck, Store, UserRound, type LucideIcon } from 'lucide-react';
import { cn } from 'cn';
import { useSettingsDraft } from '@/lib/settings-draft';
import { StoreSettings } from '@/components/settings/StoreSettings';
import { OrderFlowSettings } from '@/components/settings/OrderFlowSettings';
import { StoreDesignOffer } from '@/components/settings/StoreDesignOffer';
import { ProfileSettings } from '@/components/settings/ProfileSettings';
import { SubscriptionSettings } from '@/components/settings/SubscriptionSettings';
import { AiToolsCard } from '@/components/settings/AiToolsCard';
import { ManagerApprovalSettings, prefetchApprovalStatus } from '@/components/settings/manager-auth/ManagerApprovalSettings';
import { StoreConnectionSettings } from '@/components/settings/store-connection/StoreConnectionSettings';
import type { FieldErrors } from '@/components/common/form';

export const SETTINGS_TABS: { id: string; label: string; hint: React.ReactNode; icon: LucideIcon }[] = [
  { id: 'store', label: 'إعدادات المتجر', hint: 'التشغيل والرابط والبيانات والتواصل', icon: Store },
  { id: 'style', label: 'تصميم المتجر', hint: 'تصميم متجرك مجانًا مع أي باقة', icon: Palette },
  { id: 'order-flow', label: 'الطلبات والدفع', hint: 'مهلة التحويل والدفع الجزئي وحظر العملاء', icon: ListChecks },
  { id: 'manager-approval', label: 'تطبيق المصادقة', hint: 'كود الموافقة على العمليات الحساسة وسجلها', icon: ShieldCheck },
  { id: 'store-connection', label: 'ربط المتجر', hint: 'مفاتيح ربط أي متجر بالمنصة وعناوينه', icon: PlugZap },
  { id: 'subscription', label: 'اشتراك المنصة', hint: 'الاشتراك السنوي ودفعه إلكترونيًا', icon: CreditCard },
  { id: 'profile', label: 'البيانات الشخصية', hint: 'بيانات الحساب المسجل به الدخول', icon: UserRound },
];

import { PHONE_ERROR, isEgyptMobile } from '@/lib/phone';
import { currentUser } from '@/lib/api/session';
import { Card } from '@/components/ui/card';
const isMobile = (v: string) => !v.trim() || isEgyptMobile(v);

/* ------------------------------ Tabs ------------------------------ */

/* ------------------------------ Page ------------------------------ */

/** Settings with an inner side navigation; the tab comes from the URL (/settings/<tab>). */
export const SettingsPage: React.FC<{ tab?: string }> = ({ tab }) => {
  const navigate = useNavigate();
  const { draft, setDraft, errors, show, partOf } = useSettingsDraft();
  // The authenticator tab opens with its content at once (no second entrance after loading).
  useEffect(() => {
    void prefetchApprovalStatus();
  }, []);
  const active = SETTINGS_TABS.find((t) => t.id === tab) ?? SETTINGS_TABS[0];
  const isOwner = currentUser()?.role === 'owner';

  // The API lets only the owner save settings; a team member sees only their own account data.
  if (!isOwner && tab === 'profile') return <ProfileSettings />;
  if (!isOwner)
    return (
      <Card icon={SettingsIcon} title="الإعدادات" description="إعدادات المتجر والدفع والشحن والحساب.">
        <p className="text-xs text-[#555555]">الإعدادات متاحة لمالك المتجر فقط.</p>
      </Card>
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
        {active.id === 'store' && (
          <StoreSettings
            errors={errors}
            s={draft.store}
            set={(p) => setDraft((d) => ({ ...d, store: { ...d.store, ...p } }))}
            section={partOf('store')}
            validateInfo={() => show(draft.store.name.trim() ? {} : { storeName: 'اكتب اسم المتجر.' })}
            validateContact={() => {
              const e: FieldErrors = {};
              if (!isMobile(draft.store.phone)) e.phone = PHONE_ERROR;
              if (!isMobile(draft.store.whatsapp)) e.whatsapp = PHONE_ERROR;
              if (draft.store.email && !/^\S+@\S+\.\S+$/.test(draft.store.email)) e.email = 'البريد الإلكتروني غير صحيح.';
              return show(e);
            }}
          />
        )}
        {active.id === 'style' && (
          <>
            <AiToolsCard />
            <StoreDesignOffer />
          </>
        )}
        {active.id === 'order-flow' && (
          <OrderFlowSettings errors={errors} f={draft.orderFlow} setF={(p) => setDraft((d) => ({ ...d, orderFlow: { ...d.orderFlow, ...p } }))} section={partOf('orderFlow')} />
        )}

        {/* Saves itself through its own routes; the page's save button does not apply. */}
        {active.id === 'manager-approval' && <ManagerApprovalSettings />}
        {active.id === 'store-connection' && <StoreConnectionSettings />}
        {active.id === 'subscription' && <SubscriptionSettings storePhone={draft.store.phone || draft.store.whatsapp} />}
        {active.id === 'profile' && <ProfileSettings />}
      </div>
    </div>
  );
};

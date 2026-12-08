import React, { useEffect } from 'react';
import { CreditCard, ListChecks, PlugZap, Settings as SettingsIcon, ShieldCheck, Store, UserRound} from 'lucide-react';
import { SideTabs, type SideTab } from '@/components/common/SideTabs';
import { useSettingsDraft } from '@/lib/settings-draft';
import { StoreSettings } from '@/components/settings/StoreSettings';
import { OrderFlowSettings } from '@/components/settings/OrderFlowSettings';
import { ProfileSettings } from '@/components/settings/ProfileSettings';
import { SubscriptionSettings } from '@/components/settings/SubscriptionSettings';
import { ManagerApprovalSettings, prefetchApprovalStatus } from '@/components/settings/manager-auth/ManagerApprovalSettings';
import { StoreConnectionSettings } from '@/components/settings/store-connection/StoreConnectionSettings';
import type { FieldErrors } from '@/components/common/form';

export const SETTINGS_TABS: SideTab[] = [
  { id: 'store', label: 'إعدادات المتجر', hint: 'التشغيل والرابط والبيانات والتواصل', icon: Store },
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
    <SideTabs base="settings" tabs={SETTINGS_TABS} active={active.id} label="أقسام الإعدادات">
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
        {active.id === 'order-flow' && (
          <OrderFlowSettings errors={errors} f={draft.orderFlow} setF={(p) => setDraft((d) => ({ ...d, orderFlow: { ...d.orderFlow, ...p } }))} section={partOf('orderFlow')} />
        )}

        {/* Saves itself through its own routes; the page's save button does not apply. */}
        {active.id === 'manager-approval' && <ManagerApprovalSettings />}
        {active.id === 'store-connection' && <StoreConnectionSettings />}
        {active.id === 'subscription' && <SubscriptionSettings storePhone={draft.store.phone || draft.store.whatsapp} />}
        {active.id === 'profile' && <ProfileSettings />}
    </SideTabs>
  );
};

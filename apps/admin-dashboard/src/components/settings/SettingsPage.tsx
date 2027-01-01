import React, { useEffect } from 'react';
import { CreditCard, ListChecks, PlugZap, Settings as SettingsIcon, ShieldCheck, Store, UserRound } from 'lucide-react';
import { SideTabs, type SideTab } from '@/components/common/SideTabs';
import { StoreTab } from '@/components/settings/StoreTab';
import { ProfileSettings } from '@/components/settings/ProfileSettings';
import { SubscriptionSettings } from '@/components/settings/SubscriptionSettings';
import { ManagerApprovalSettings, prefetchApprovalStatus } from '@/components/settings/manager-auth/ManagerApprovalSettings';
import { StoreConnectionSettings } from '@/components/settings/store-connection/StoreConnectionSettings';
import { useCollection } from '@/lib/collection';
import { settingsStore } from '@/lib/settings-store';

export const SETTINGS_TABS: SideTab[] = [
  { id: 'store', label: 'إعدادات المتجر', hint: 'التشغيل والرابط والبيانات والتواصل', icon: Store },
  { id: 'manager-approval', label: 'تطبيق المصادقة', hint: 'كود الموافقة على العمليات الحساسة وسجلها', icon: ShieldCheck },
  { id: 'store-connection', label: 'ربط المتجر', hint: 'مفاتيح ربط أي متجر بالمنصة وعناوينه', icon: PlugZap },
  { id: 'subscription', label: 'اشتراك المنصة', hint: 'خطط الاشتراك ودفعه إلكترونيًا', icon: CreditCard },
  { id: 'setup', label: 'تجهيز المتجر', hint: 'كل الإعدادات خطوة بخطوة', icon: ListChecks },
  { id: 'profile', label: 'البيانات الشخصية', hint: 'بيانات الحساب المسجل به الدخول', icon: UserRound },
];

import { currentUser } from '@/lib/api/session';
import { Card } from '@/components/ui/card';

/* ------------------------------ Tabs ------------------------------ */

/* ------------------------------ Page ------------------------------ */

/** Settings with an inner side navigation; the tab comes from the URL (/settings/<tab>). */
export const SettingsPage: React.FC<{ tab?: string }> = ({ tab }) => {
  const [[{ store }]] = useCollection(settingsStore);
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
        <p className="text-xs text-[var(--c-text-2)]">الإعدادات متاحة لمالك المتجر فقط.</p>
      </Card>
    );

  return (
    <SideTabs base="settings" tabs={SETTINGS_TABS.map((t) => ({ ...t, about: String(t.hint) }))} active={active.id} label="أقسام الإعدادات">
      {active.id === 'store' && <StoreTab />}

      {/* Saves itself through its own routes; the page's save button does not apply. */}
      {active.id === 'manager-approval' && <ManagerApprovalSettings />}
      {active.id === 'store-connection' && <StoreConnectionSettings />}
      {active.id === 'subscription' && <SubscriptionSettings storePhone={store.phone || store.whatsapp} />}
      {active.id === 'profile' && <ProfileSettings />}
    </SideTabs>
  );
};

import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, Building2, Phone, Plus, Settings2, Trash2 } from 'lucide-react';
import { cn } from 'cn';
import { CocoPayWarnings } from '@/components/payments/CocoPaySettingsPage';
import { CocoPayFeatureCard, PhonesLoading } from '@/components/payments/CocoPayStart';
import { NO_PHONE, hasAccount, isTransferId, phoneReady, showsMethods, transferApps } from '@/lib/coco-pay';
import { usePayGateway } from '@/lib/api/pay-gateway-api';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { StatusPill } from '@/components/common/StatusPill';
import { PageTabs } from '@/components/common/PageTabs';
import { CarrierConnectionsCard } from '@/components/shipping/CarrierConnectionsCard';
import { PolicyTextCard } from '@/components/shipping/PolicyTextCard';
import { currentUser } from '@/lib/api/session';
import { AddShippingDialog } from '@/components/shipping/AddShippingDialog';
import { ConfirmDialog } from '@/components/data-table';
import { useCollection } from '@/lib/collection';
import { integrationsStore, isCompany, type Integration } from '@/lib/integrations-store';
import { deleteShippingCompany, setAppEnabled } from '@/lib/api/integrations-api';
import { overlaps } from '@/lib/shipping-coverage';
import { reportFailure } from '@/lib/api/records';
import { notify } from '@/lib/notify';

export const AppTile: React.FC<{ app: Integration; size?: 'md' | 'lg' }> = ({ app, size = 'md' }) =>
  app.logo ? (
    <div
      className={cn(
        'shrink-0 rounded-container bg-[var(--c-surface)] border border-[var(--c-line)] flex items-center justify-center p-1.5 shadow-xs',
        size === 'lg' ? 'w-28 h-16' : 'w-20 h-12',
      )}
    >
      <img src={app.logo} alt={app.name} className="max-w-full max-h-full object-contain" />
    </div>
  ) : (
    <div
      className={cn(
        'shrink-0 rounded-container flex items-center justify-center font-bold font-mono shadow-xs',
        size === 'lg' ? 'w-16 h-16 text-base' : 'w-12 h-12 text-sm',
        app.tile,
      )}
      aria-hidden="true"
    >
      {app.mark}
    </div>
  );

/**
 * One payment or shipping method (owner, 2026-12-09): always shown, turned on or off with its
 * switch; its settings open once it was turned on. A shipping company can also be deleted. A transfer
 * method (Vodafone Cash, InstaPay) needs its number first, so its settings open before it is on, and
 * `blocked` says why it cannot be turned on yet.
 */
const MethodCard: React.FC<{ app: Integration; basePath: string; blocked?: string; onDelete?: (app: Integration) => void }> = ({ app, basePath, blocked, onDelete }) => {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const on = app.installed && app.enabled;

  const toggle = (next: boolean) => {
    if (next && blocked) return void notify.warning(`لا يمكن تفعيل ${app.name} الآن`, { description: blocked });
    setBusy(true);
    void setAppEnabled(app, next).then((error) => {
      setBusy(false);
      if (error) return reportFailure(error);
      notify.success(next ? `تم تفعيل ${app.name}` : `تم إيقاف ${app.name}`, next && !app.installed ? { description: 'اضبط إعداداتها من زر الإعدادات.' } : undefined);
    });
  };

  return (
    <Card
      iconNode={<AppTile app={app} />}
      title={app.name}
      description={app.summary}
      className="h-full flex flex-col"
      bodyClassName="p-4 flex flex-col grow justify-end"
      aside={
        app.number && (
          <span dir="ltr" className="font-mono text-[10px] text-[var(--c-muted)]">
            {app.number}
          </span>
        )
      }
    >
      {/* One bottom row in every card (owner, 2026-12-10): the switch always in the same place, the settings only once it is on. */}
      <div className="flex items-center gap-2 h-9">
        {/* Cash on delivery is never turned off (owner, 2027-01-01). */}
        {app.id === 'cod' ? <StatusPill ok okText="مفعّلة دائمًا" badText="" /> : <Switch checked={on} onChange={toggle} disabled={busy} label={on ? 'مفعّلة' : 'موقوفة'} />}
        <div className="mr-auto flex gap-2">
          {(on || isTransferId(app.id)) && (
            <button
              type="button"
              onClick={() => navigate(`${basePath}/${app.id}`)}
              className="motion-micro motion-press inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-control bg-[var(--c-brand)] text-[var(--c-on-brand)] text-xs font-bold hover:bg-[var(--c-brand-hover)] cursor-pointer"
            >
              <Settings2 className="w-4 h-4" />
              الإعدادات
            </button>
          )}
          {app.settings.contactPhone && (
            <a
              href={`tel:${app.settings.contactPhone}`}
              title={`اتصال: ${app.settings.contactPhone}`}
              aria-label={`الاتصال: ${app.name}`}
              className="motion-micro w-9 h-9 rounded-control border border-[var(--c-line-strong)] bg-[var(--c-surface)] text-[var(--c-text)] hover:bg-[var(--c-brand-soft)] flex items-center justify-center"
            >
              <Phone className="w-4 h-4" />
            </a>
          )}
          {onDelete && app.installed && (
            <button
              type="button"
              onClick={() => onDelete(app)}
              title="حذف الشركة"
              aria-label={`حذف ${app.name}`}
              className="motion-micro w-9 h-9 rounded-control border border-rose-300 bg-[var(--c-surface)] text-rose-700 hover:bg-rose-50 flex items-center justify-center cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </Card>
  );
};

const Grid: React.FC<{ children: React.ReactNode }> = ({ children }) => <div className="motion-stagger grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">{children}</div>;

/** Payment methods: cash on delivery, and Vodafone Cash and InstaPay once a phone is linked; CoCo Pay, the feature that confirms them, sits under them. */
export const PaymentAppsPage: React.FC = () => {
  const [apps] = useCollection(integrationsStore);
  const { loaded, devices } = usePayGateway();
  const linked = showsMethods(transferApps(apps), devices);
  const methods = apps.filter((a) => a.kind === 'payment' && (!isTransferId(a.id) || (a.installed && linked)));
  const blocked = (a: Integration) => {
    if (!isTransferId(a.id)) return undefined;
    if (!hasAccount(a)) return 'اكتب رقم الاستلام في إعدادات الطريقة أولًا.';
    return loaded && !phoneReady(devices) ? NO_PHONE : undefined;
  };
  return (
    <div className="space-y-3 pb-4">
      <CocoPayWarnings />
      <Grid>
        {methods.map((a) => (
          <MethodCard key={a.id} app={a} basePath="/payments" blocked={blocked(a)} />
        ))}
      </Grid>
      {/* Not read yet, or the read failed: said, never shown as if the methods were gone. */}
      {!loaded && transferApps(apps).length > 0 && !linked && <PhonesLoading />}
      <CocoPayFeatureCard />
    </div>
  );
};

const SHIPPING_TABS = [
  { id: 'companies', to: '/shipping', label: 'شركات الشحن', icon: Building2 },
  { id: 'settings', to: '/shipping?view=settings', label: 'الإعدادات', icon: Settings2, about: 'نص سياسة الشحن والاستبدال الذي يقرؤه العملاء.' },
] as const;

/** Shipping (owner, 2026-12-10): shipping companies only, a private one or one linked by API, and their connections; store couriers are hidden. A settings tab holds the policy text (2026-12-17). */
export const ShippingAppsPage: React.FC = () => {
  const [params] = useSearchParams();
  // The settings tab (owner, 2026-12-17): the policy text customers read; the owner only saves settings.
  const owner = currentUser()?.role === 'owner';
  const tabs = owner ? SHIPPING_TABS : SHIPPING_TABS.slice(0, 1);
  if (owner && params.get('view') === 'settings')
    return (
      <div className="space-y-3 pb-4">
        <PageTabs tabs={tabs} active="settings" label="أقسام الشحن" />
        <PolicyTextCard />
      </div>
    );

  return (
    <div className="space-y-3 pb-4">
      <PageTabs tabs={tabs} active="companies" label="أقسام الشحن" />
      <ShippingCompanies />
    </div>
  );
};

/** The store's shipping companies and their connections: the shipping page, and a step of the guided setup. */
export const ShippingCompanies: React.FC = () => {
  const [apps] = useCollection(integrationsStore);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<Integration | null>(null);
  const companies = apps.filter((a) => a.kind === 'shipping' && isCompany(a.id) && a.installed);
  const overlap = overlaps(apps);
  return (
    <>
      {overlap.length > 0 && (
        <div role="alert" className="motion-enter rounded-surface border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 space-y-1">
          <p className="flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            كل محافظة تشحنها جهة واحدة. هذه المحافظات مفعّلة في أكثر من جهة، ويستخدم المتجر الأقدم رقمًا حتى توقفها في الأخرى:
          </p>
          <ul className="pr-6 list-disc">
            {overlap.map((o) => (
              <li key={o.governorate}>
                {o.governorate}: {o.methods.join('، ')}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="space-y-3">
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="motion-micro motion-press inline-flex items-center gap-1.5 h-9 px-3 rounded-control bg-[var(--c-brand)] text-[var(--c-on-brand)] text-xs hover:bg-[var(--c-brand-hover)] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            إضافة شركة شحن
          </button>
        </div>
        {companies.length === 0 ? (
          <p className="text-xs text-[var(--c-muted)] bg-[var(--c-surface)] rounded-surface border border-[var(--c-line)] p-4 text-center">
            لم تُضف أي شركة شحن بعد. أضف شركة لتشحن بها طلباتك.
          </p>
        ) : (
          <Grid>
            {companies.map((a) => (
              <MethodCard key={a.id} app={a} basePath="/shipping" onDelete={setDeleting} />
            ))}
          </Grid>
        )}
        <CarrierConnectionsCard />
      </div>
      <ConfirmDialog
        open={deleting !== null}
        destructive
        title={`حذف ${deleting?.name ?? ''}`}
        description="تُحذف الشركة وأسعارها وإعداداتها. تبقى الطلبات التي شُحنت بها كما هي باسمها. لا يمكن حذف شركة لديها طلبات قيد التجهيز أو الشحن."
        confirmLabel="حذف الشركة"
        doneMessage={false}
        onConfirm={() => {
          if (deleting) void deleteShippingCompany(deleting).then((error) => (error ? reportFailure(error) : notify.success('تم حذف الشركة')));
          setDeleting(null);
        }}
        onCancel={() => setDeleting(null)}
      />
      <AddShippingDialog open={adding} onClose={() => setAdding(false)} />
    </>
  );
};

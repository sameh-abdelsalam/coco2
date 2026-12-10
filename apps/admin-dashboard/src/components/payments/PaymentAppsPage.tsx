import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, Building2, Plus, Settings2, Trash2, UserRound } from 'lucide-react';
import { cn } from 'cn';
import { CocoPayWarnings } from '@/components/payments/CocoPaySettingsPage';
import { cocoPayApp, isTransferId } from '@/lib/coco-pay';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { PageTabs } from '@/components/common/PageTabs';
import { CarrierConnectionsCard } from '@/components/shipping/CarrierConnectionsCard';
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
    <div className={cn('shrink-0 rounded-container bg-white border border-[#C8C8C8] flex items-center justify-center p-1.5 shadow-xs', size === 'lg' ? 'w-28 h-16' : 'w-20 h-12')}>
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
 * switch; its settings open once it was turned on. A shipping company can also be deleted.
 */
const MethodCard: React.FC<{ app: Integration; basePath: string; onDelete?: (app: Integration) => void }> = ({ app, basePath, onDelete }) => {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const on = app.installed && app.enabled;

  const toggle = (next: boolean) => {
    setBusy(true);
    void setAppEnabled(app, next).then((error) => {
      setBusy(false);
      if (error) return reportFailure(error);
      notify.success(next ? `فُعّلت ${app.name}` : `أُوقفت ${app.name}`, next && !app.installed ? { description: 'اضبط إعداداتها من زر الإعدادات.' } : undefined);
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
          <span dir="ltr" className="font-mono text-[10px] text-[#737373]">
            {app.number}
          </span>
        )
      }
    >
      {/* One bottom row in every card (owner, 2026-12-10): the switch always in the same place, the settings only once it is on. */}
      <div className="flex items-center gap-2 h-9">
        <Switch checked={on} onChange={toggle} disabled={busy} label={on ? 'مفعّلة' : 'موقوفة'} />
        <div className="mr-auto flex gap-2">
          {on && (
            <button
              type="button"
              onClick={() => navigate(`${basePath}/${app.id}`)}
              className="motion-micro motion-press inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-control bg-[#0F9D58] text-white text-xs font-bold hover:bg-[#0B5E3B] cursor-pointer"
            >
              <Settings2 className="w-4 h-4" />
              الإعدادات
            </button>
          )}
          {onDelete && app.installed && (
            <button
              type="button"
              onClick={() => onDelete(app)}
              title="حذف الشركة"
              aria-label={`حذف ${app.name}`}
              className="motion-micro w-9 h-9 rounded-control border border-rose-300 bg-white text-rose-700 hover:bg-rose-50 flex items-center justify-center cursor-pointer"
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

/** Payment methods: cash on delivery and CoCo Pay (its phones live in its own settings). */
export const PaymentAppsPage: React.FC = () => {
  const [apps] = useCollection(integrationsStore);
  const methods = [...apps.filter((a) => a.kind === 'payment' && !isTransferId(a.id)), cocoPayApp(apps)];
  return (
    <div className="space-y-3 pb-4">
      <CocoPayWarnings />
      <Grid>
        {methods.map((a) => (
          <MethodCard key={a.id} app={a} basePath="/payments" />
        ))}
      </Grid>
    </div>
  );
};

const SHIPPING_TABS = [
  { id: 'companies', to: '/shipping', label: 'شركات الشحن', icon: Building2 },
  { id: 'couriers', to: '/shipping?tab=couriers', label: 'المناديب والتوصيل اليدوي', icon: UserRound },
] as const;

/** Shipping (owner, 2026-12-09): shipping companies and their connections, and the store's own couriers, as tabs. */
export const ShippingAppsPage: React.FC = () => {
  const [apps] = useCollection(integrationsStore);
  const [params] = useSearchParams();
  const tab = params.get('tab') === 'couriers' ? 'couriers' : 'companies';
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<Integration | null>(null);
  const shipping = apps.filter((a) => a.kind === 'shipping');
  const companies = shipping.filter((a) => isCompany(a.id) && a.installed);
  const couriers = shipping.filter((a) => !isCompany(a.id));
  const overlap = overlaps(apps);

  return (
    <div className="space-y-3 pb-4">
      <PageTabs tabs={SHIPPING_TABS} active={tab} label="أقسام الشحن" />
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
      {tab === 'companies' ? (
        <div key="companies" className="space-y-3">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="motion-micro motion-press inline-flex items-center gap-1.5 h-9 px-3 rounded-control bg-[#0F9D58] text-white text-xs hover:bg-[#0B5E3B] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              إضافة شركة شحن
            </button>
          </div>
          {companies.length === 0 ? (
            <p className="text-xs text-[#737373] bg-white rounded-surface border border-[#C8C8C8] p-4 text-center">لم تُضف أي شركة شحن بعد. أضف شركة لتشحن بها طلباتك.</p>
          ) : (
            <Grid>
              {companies.map((a) => (
                <MethodCard key={a.id} app={a} basePath="/shipping" onDelete={setDeleting} />
              ))}
            </Grid>
          )}
          <CarrierConnectionsCard />
        </div>
      ) : (
        <div key="couriers">
          <Grid>
            {couriers.map((a) => (
              <MethodCard key={a.id} app={a} basePath="/shipping" />
            ))}
          </Grid>
        </div>
      )}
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
    </div>
  );
};

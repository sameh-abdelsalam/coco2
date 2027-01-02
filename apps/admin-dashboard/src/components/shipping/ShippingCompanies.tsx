import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Phone, Plus, Settings2, Trash2 } from 'lucide-react';
import { cn } from 'cn';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { ConfirmDialog } from '@/components/data-table';
import { CarrierConnectionsCard } from '@/components/shipping/CarrierConnectionsCard';
import { deleteShippingCompany, setAppEnabled } from '@/lib/api/integrations-api';
import { reportFailure } from '@/lib/api/records';
import { useCollection } from '@/lib/collection';
import { OWN_COURIERS, integrationsStore, isCompany, type Integration } from '@/lib/integrations-store';
import { notify } from '@/lib/notify';
import { overlaps } from '@/lib/shipping-coverage';

const AppTile: React.FC<{ app: Integration }> = ({ app }) =>
  app.logo ? (
    <div className="w-20 h-12 shrink-0 rounded-container bg-[var(--c-surface)] border border-[var(--c-line)] flex items-center justify-center p-1.5 shadow-xs">
      <img src={app.logo} alt={app.name} className="max-w-full max-h-full object-contain" />
    </div>
  ) : (
    <div className={cn('w-12 h-12 text-sm shrink-0 rounded-container flex items-center justify-center font-bold font-mono shadow-xs', app.tile)} aria-hidden="true">
      {app.mark}
    </div>
  );

/** One shipping company, or the store's couriers: turned on or off with its switch, its page from «الإعدادات»; a company can be deleted. */
const MethodCard: React.FC<{ app: Integration; onDelete?: (app: Integration) => void }> = ({ app, onDelete }) => {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const on = app.installed && app.enabled;

  const toggle = (next: boolean) => {
    // The store's couriers need a name first: their page opens instead of turning on an empty list.
    if (next && app.id === OWN_COURIERS && !app.settings.couriers?.length) return void navigate(`/shipping/${app.id}`);
    setBusy(true);
    void setAppEnabled(app, next).then((error) => {
      setBusy(false);
      if (error) return reportFailure(error);
      notify.success(next ? `تم تفعيل ${app.name}` : `تم إيقاف ${app.name}`);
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
      {/* One bottom row in every card (owner, 2026-12-10): the switch always in the same place. */}
      <div className="flex items-center gap-2 h-9">
        <Switch checked={on} onChange={toggle} disabled={busy} label={on ? 'مفعّلة' : 'موقوفة'} />
        <div className="mr-auto flex gap-2">
          <button
            type="button"
            onClick={() => navigate(`/shipping/${app.id}`)}
            className="motion-micro motion-press inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-control bg-[var(--c-brand)] text-[var(--c-on-brand)] text-xs font-bold hover:bg-[var(--c-brand-hover)] cursor-pointer"
          >
            <Settings2 className="w-4 h-4" />
            الإعدادات
          </button>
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

/** Settings > Shipping companies: the store's couriers and companies, each with its page, and the companies linked by API. */
export const ShippingCompanies: React.FC = () => {
  const [apps] = useCollection(integrationsStore);
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState<Integration | null>(null);
  const companies = apps.filter((a) => a.kind === 'shipping' && (a.installed || a.id === OWN_COURIERS));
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
            onClick={() => navigate('/shipping/new')}
            className="motion-micro motion-press inline-flex items-center gap-1.5 h-9 px-3 rounded-control bg-[var(--c-brand)] text-[var(--c-on-brand)] text-xs hover:bg-[var(--c-brand-hover)] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            إضافة شركة شحن
          </button>
        </div>
        <div className="motion-stagger grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {companies.map((a) => (
            <MethodCard key={a.id} app={a} onDelete={isCompany(a.id) ? setDeleting : undefined} />
          ))}
        </div>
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
    </>
  );
};

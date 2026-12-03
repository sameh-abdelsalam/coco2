import { KokoPayDevicesCard } from '@/components/payments/KokoPayDevicesCard';
import { CarrierConnectionsCard } from '@/components/shipping/CarrierConnectionsCard';
import React, { useState } from 'react';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Download, Plus, Settings2, Trash2 } from 'lucide-react';
import { cn } from 'cn';
import { ConfirmDialog } from '@/components/data-table';
import { useCollection } from '@/lib/collection';
import { integrationsStore, isCompany, type Integration, type IntegrationKind } from '@/lib/integrations-store';
import { deleteShippingCompany, installApp, uninstallApp } from '@/lib/api/integrations-api';
import { overlaps } from '@/lib/shipping-coverage';
import { AddShippingDialog } from '@/components/shipping/AddShippingDialog';
import { reportFailure } from '@/lib/api/records';
import { notify } from '@/lib/notify';

/** Texts that differ between the payments and shipping stores. */
export interface AppStoreCopy {
  basePath: string;
  installedTitle: string;
  emptyText: string;
  uninstallText: (name: string) => string;
  activeLabel: string;
  stoppedLabel: string;
}

export const AppTile: React.FC<{ app: Integration; size?: 'md' | 'lg' }> = ({ app, size = 'md' }) =>
  app.logo ? (
    <div className={cn('shrink-0 rounded-container bg-white border border-[#D4D4D4] flex items-center justify-center p-1.5 shadow-xs', size === 'lg' ? 'w-28 h-16' : 'w-20 h-12')}>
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

const AppCard: React.FC<{ app: Integration; copy: AppStoreCopy; onUninstall: (app: Integration) => void }> = ({ app, copy, onUninstall }) => {
  const navigate = useNavigate();
  // The real install call only: no invented progress percentages (owner's review F-1).
  const [installing, setInstalling] = useState(false);

  const install = () => {
    setInstalling(true);
    void installApp(app).then((error) => {
      setInstalling(false);
      if (error) return reportFailure(error);
      notify.success(`تم تثبيت ${app.name}`, { description: 'اضبط إعداداتها من زر الإعدادات.' });
    });
  };

  return (
    <article className="motion-enter bg-white rounded-surface border border-[#D4D4D4] shadow-xs p-4 flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <AppTile app={app} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#000000]">{app.name}</h3>
            {app.number && (
              <span dir="ltr" className="font-mono text-[10px] text-[#000000]">
                {app.number}
              </span>
            )}
            {app.installed && !installing && (
              <span className={cn('shrink-0 px-2 py-0.5 rounded-badge text-[11px] font-bold', app.enabled ? 'bg-[#F2F2F2] text-[#000000]' : 'bg-[#F2F2F2] text-[#000000]')}>
                {app.enabled ? copy.activeLabel : copy.stoppedLabel}
              </span>
            )}
          </div>
          <p className="text-xs text-[#000000] mt-1 leading-relaxed">{app.summary}</p>
        </div>
      </div>

      <div className="mt-auto">
        {installing ? (
          <div className="h-9 flex items-center justify-center gap-2 text-[11px] text-[#000000]" role="status" aria-live="polite">
            <DotsSpinner />
            <span>جارٍ التثبيت</span>
          </div>
        ) : app.installed ? (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => navigate(`${copy.basePath}/${app.id}`)}
              className="motion-micro motion-press flex-1 inline-flex items-center justify-center gap-1.5 h-9 rounded-control bg-[#1DB954] text-[#000000] text-xs font-bold hover:bg-[#1ED760] cursor-pointer"
            >
              <Settings2 className="w-4 h-4" />
              الإعدادات
            </button>
            <button
              type="button"
              onClick={() => onUninstall(app)}
              title={isCompany(app.id) ? 'حذف الشركة' : 'إلغاء التثبيت'}
              aria-label={isCompany(app.id) ? `حذف ${app.name}` : `إلغاء تثبيت ${app.name}`}
              className="motion-micro w-9 h-9 rounded-control border border-[#000000] bg-white text-[#000000] hover:bg-[#F2F2F2] flex items-center justify-center cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={install}
            className="motion-micro motion-press w-full inline-flex items-center justify-center gap-1.5 h-9 rounded-control border border-[#1ED760] text-[#000000] bg-[#F2F2F2] hover:bg-[#F2F2F2] text-xs font-bold cursor-pointer"
          >
            <Download className="w-4 h-4" />
            تثبيت
          </button>
        )}
      </div>
    </article>
  );
};

/** Apps of one kind shown like an app store: install, then open settings. */
export const AppStorePage: React.FC<{ kind: IntegrationKind; copy: AppStoreCopy }> = ({ kind, copy }) => {
  const [apps] = useCollection(integrationsStore);
  const ofKind = apps.filter((a) => a.kind === kind);
  const installed = ofKind.filter((a) => a.installed);
  // Shipping companies are added with "إضافة جهة شحن", not installed from a card.
  const available = ofKind.filter((a) => !a.installed && !isCompany(a.id));
  const [uninstalling, setUninstalling] = useState<Integration | null>(null);
  const [adding, setAdding] = useState(false);
  const shipping = kind === 'shipping';
  const overlap = shipping ? overlaps(apps) : [];
  const removingCompany = !!uninstalling && isCompany(uninstalling.id);

  return (
    <div className="space-y-4 pb-4">
      {overlap.length > 0 && (
        <div role="alert" className="motion-enter rounded-surface border border-[#1DB954] bg-[#F2F2F2] p-3 text-xs text-[#000000] space-y-1">
          <p className="flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-[#000000]" />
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
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#000000] flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-[#000000]" />
            {copy.installedTitle} ({installed.length})
          </h2>
          {shipping && (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="motion-micro motion-press inline-flex items-center gap-1.5 h-9 px-3 rounded-control bg-[#1DB954] text-[#000000] text-xs hover:bg-[#1ED760] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              إضافة جهة شحن
            </button>
          )}
        </div>
        {installed.length === 0 ? (
          <p className="text-xs text-[#000000] bg-white rounded-surface border border-[#D4D4D4] p-4 text-center">{copy.emptyText}</p>
        ) : (
          <div className="motion-stagger grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {installed.map((a) => (
              <AppCard key={a.id} app={a} copy={copy} onUninstall={setUninstalling} />
            ))}
          </div>
        )}
      </section>

      {available.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-bold text-[#000000] flex items-center gap-1.5">
            <Download className="w-4 h-4 text-[#000000]" />
            متاحة للتثبيت ({available.length})
          </h2>
          <div className="motion-stagger grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {available.map((a) => (
              <AppCard key={a.id} app={a} copy={copy} onUninstall={setUninstalling} />
            ))}
          </div>
        </section>
      )}

      <ConfirmDialog
        open={uninstalling !== null}
        destructive
        title={removingCompany ? `حذف ${uninstalling?.name ?? ''}` : `إلغاء تثبيت ${uninstalling?.name ?? ''}`}
        description={
          removingCompany
            ? `تُحذف الشركة وأسعارها وإعداداتها. تبقى الطلبات التي شُحنت بها كما هي باسمها. لا يمكن حذف شركة لديها طلبات قيد التجهيز أو الشحن.`
            : copy.uninstallText(uninstalling?.name ?? '')
        }
        confirmLabel={removingCompany ? 'حذف الشركة' : 'إلغاء التثبيت'}
        doneMessage={false}
        onConfirm={() => {
          if (uninstalling) {
            const done = removingCompany ? 'تم حذف الشركة' : 'تم إلغاء التثبيت';
            void (removingCompany ? deleteShippingCompany(uninstalling) : uninstallApp(uninstalling)).then((error) => (error ? reportFailure(error) : notify.success(done)));
          }
          setUninstalling(null);
        }}
        onCancel={() => setUninstalling(null)}
      />
      {shipping && <AddShippingDialog open={adding} onClose={() => setAdding(false)} />}
    </div>
  );
};

/** Payment methods store, with the Koko Pay devices that confirm transfers under it. */
export const PaymentAppsPage: React.FC = () => (
  <div className="space-y-3">
    <AppStorePage
      kind="payment"
      copy={{
        basePath: '/payments',
        installedTitle: 'طرق الدفع المثبتة',
        emptyText: 'لم تثبّت أي طريقة دفع بعد. ثبّت طريقة من القائمة التالية لتظهر لعملائك.',
        uninstallText: (name) => `لن تظهر ${name} لعملائك في صفحة الدفع، وستُحذف إعداداتها. يمكنك تثبيتها مرة أخرى لاحقًا.`,
        activeLabel: 'مفعّلة',
        stoppedLabel: 'موقوفة',
      }}
    />
    <KokoPayDevicesCard />
  </div>
);

/** Shipping methods store: the store's couriers and any number of shipping companies. */
export const ShippingAppsPage: React.FC = () => (
  <div className="space-y-3">
    <AppStorePage
      kind="shipping"
      copy={{
        basePath: '/shipping',
        installedTitle: 'طرق الشحن المثبتة',
        emptyText: 'لم تُضف أي جهة شحن بعد. أضف شركة شحن أو مندوبًا لتشحن بها طلباتك.',
        uninstallText: (name) => `لن تُستخدم ${name} في شحن الطلبات الجديدة، وستُحذف إعداداتها. تبقى الطلبات التي شُحنت بها كما هي.`,
        activeLabel: 'مفعّلة',
        stoppedLabel: 'موقوفة',
      }}
    />
    <CarrierConnectionsCard />
  </div>
);

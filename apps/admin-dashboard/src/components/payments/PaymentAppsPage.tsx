import { CocoPayWarnings } from '@/components/payments/CocoPaySettingsPage';
import { cocoPayApp, isTransferId } from '@/lib/coco-pay';
import { Card } from '@/components/ui/card';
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
    <Card
      iconNode={<AppTile app={app} />}
      title={app.name}
      description={app.summary}
      className="flex flex-col"
      bodyClassName="p-4 flex flex-col grow"
      aside={
        <div className="flex items-center gap-2">
          {app.number && (
            <span dir="ltr" className="font-mono text-[10px] text-[#737373]">
              {app.number}
            </span>
          )}
          {app.installed && !installing && (
            <span className={cn('shrink-0 px-2 py-0.5 rounded-badge text-[11px] font-bold', app.enabled ? 'bg-[#EAF7F0] text-[#0B5E3B]' : 'bg-[#EAF7F0] text-[#555555]')}>
              {app.enabled ? copy.activeLabel : copy.stoppedLabel}
            </span>
          )}
        </div>
      }
    >
      <div className="mt-auto">
        {installing ? (
          <div className="h-9 flex items-center justify-center gap-2 text-[11px] text-[#0B5E3B]" role="status" aria-live="polite">
            <DotsSpinner />
            <span>جارٍ التثبيت</span>
          </div>
        ) : app.installed ? (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => navigate(`${copy.basePath}/${app.id}`)}
              className="motion-micro motion-press flex-1 inline-flex items-center justify-center gap-1.5 h-9 rounded-control bg-[#0F9D58] text-white text-xs font-bold hover:bg-[#0B5E3B] cursor-pointer"
            >
              <Settings2 className="w-4 h-4" />
              الإعدادات
            </button>
            <button
              type="button"
              onClick={() => onUninstall(app)}
              title={isCompany(app.id) ? 'حذف الشركة' : 'إلغاء التثبيت'}
              aria-label={isCompany(app.id) ? `حذف ${app.name}` : `إلغاء تثبيت ${app.name}`}
              className="motion-micro w-9 h-9 rounded-control border border-rose-300 bg-white text-rose-700 hover:bg-rose-50 flex items-center justify-center cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={install}
            className="motion-micro motion-press w-full inline-flex items-center justify-center gap-1.5 h-9 rounded-control border border-[#0F9D58] text-[#0B5E3B] bg-[#EAF7F0]/50 hover:bg-[#EAF7F0] text-xs font-bold cursor-pointer"
          >
            <Download className="w-4 h-4" />
            تثبيت
          </button>
        )}
      </div>
    </Card>
  );
};

/** Apps of one kind shown like an app store: install, then open settings. */
export const AppStorePage: React.FC<{ kind: IntegrationKind; copy: AppStoreCopy }> = ({ kind, copy }) => {
  const [apps] = useCollection(integrationsStore);
  // Payments show two methods: cash on delivery and CoCo Pay, which holds the transfer channels.
  const ofKind = kind === 'payment' ? [...apps.filter((a) => a.kind === kind && !isTransferId(a.id)), cocoPayApp(apps)] : apps.filter((a) => a.kind === kind);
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
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#333333] flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-[#0F9D58]" />
            {copy.installedTitle} ({installed.length})
          </h2>
          {shipping && (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="motion-micro motion-press inline-flex items-center gap-1.5 h-9 px-3 rounded-control bg-[#0F9D58] text-white text-xs hover:bg-[#0B5E3B] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              إضافة جهة شحن
            </button>
          )}
        </div>
        {installed.length === 0 ? (
          <p className="text-xs text-[#737373] bg-white rounded-surface border border-[#C8C8C8] p-4 text-center">{copy.emptyText}</p>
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
          <h2 className="text-sm font-bold text-[#333333] flex items-center gap-1.5">
            <Download className="w-4 h-4 text-[#0F9D58]" />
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

/** Payment methods store: cash on delivery and CoCo Pay (its phones live in its own settings). */
export const PaymentAppsPage: React.FC = () => (
  <div className="space-y-3">
    <CocoPayWarnings />
    <AppStorePage
      kind="payment"
      copy={{
        basePath: '/payments',
        installedTitle: 'طرق الدفع المثبتة',
        emptyText: 'لم تثبّت أي طريقة دفع بعد. ثبّت طريقة من القائمة التالية لتظهر لعملائك.',
        uninstallText: (name) =>
          name === 'CoCo Pay'
            ? 'لن يظهر الدفع بفودافون كاش وانستا باي لعملائك، وستُحذف أرقامهما وإعداداتهما. يمكنك تثبيت CoCo Pay مرة أخرى لاحقًا.'
            : `لن تظهر ${name} لعملائك في صفحة الدفع، وستُحذف إعداداتها. يمكنك تثبيتها مرة أخرى لاحقًا.`,
        activeLabel: 'مفعّلة',
        stoppedLabel: 'موقوفة',
      }}
    />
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

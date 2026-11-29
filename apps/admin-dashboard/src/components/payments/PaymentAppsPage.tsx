import { KokoPayDevicesCard } from '@/components/payments/KokoPayDevicesCard';
import React, { useEffect, useRef, useState } from 'react';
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

/** Install steps shown on the card while an app installs (like installing a phone app). */
const INSTALL_STEPS = [
  { until: 0.65, label: 'جارٍ التنزيل' },
  { until: 1, label: 'جارٍ التثبيت' },
];
const INSTALL_MS = 2200;

export const AppTile: React.FC<{ app: Integration; size?: 'md' | 'lg' }> = ({ app, size = 'md' }) =>
  app.logo ? (
    <div
      className={cn(
        'shrink-0 rounded-container bg-white border border-[#C8C8C8] flex items-center justify-center p-1.5 shadow-xs',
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

const AppCard: React.FC<{ app: Integration; copy: AppStoreCopy; onUninstall: (app: Integration) => void }> = ({ app, copy, onUninstall }) => {
  const navigate = useNavigate();
  const [progress, setProgress] = useState<number | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(() => () => void (timer.current && window.clearInterval(timer.current)), []);

  const install = () => {
    const started = performance.now();
    setProgress(0);
    timer.current = window.setInterval(() => {
      const p = Math.min((performance.now() - started) / INSTALL_MS, 1);
      setProgress(p);
      if (p >= 1) {
        window.clearInterval(timer.current!);
        timer.current = null;
        void installApp(app).then((error) => {
          window.setTimeout(() => setProgress(null), 300);
          if (error) return reportFailure(error);
          notify.success(`تم تثبيت ${app.name}`, { description: 'اضبط إعداداتها من زر الإعدادات.' });
        });
      }
    }, 60);
  };

  const installing = progress !== null;
  const stepLabel = installing ? INSTALL_STEPS.find((s) => progress! <= s.until)?.label : '';

  return (
    <article className="motion-enter bg-white rounded-surface border border-[#C8C8C8] shadow-xs p-4 flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <AppTile app={app} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#333333]">{app.name}</h3>
            {app.number && <span dir="ltr" className="font-mono text-[10px] text-[#737373]">{app.number}</span>}
            {app.installed && !installing && (
              <span
                className={cn(
                  'shrink-0 px-2 py-0.5 rounded-badge text-[11px] font-bold',
                  app.enabled ? 'bg-[#EAF7F0] text-[#0B5E3B]' : 'bg-[#EAF7F0] text-[#555555]',
                )}
              >
                {app.enabled ? copy.activeLabel : copy.stoppedLabel}
              </span>
            )}
          </div>
          <p className="text-xs text-[#555555] mt-1 leading-relaxed">{app.summary}</p>
        </div>
      </div>

      <div className="mt-auto">
        {installing ? (
          <div className="space-y-1.5" role="status" aria-live="polite">
            <div className="flex items-center justify-between text-[11px] font-bold text-[#0B5E3B]">
              <span>{stepLabel}</span>
              <span>{Math.round(progress! * 100)}%</span>
            </div>
            <div className="h-2 rounded-full bg-[#EAF7F0] overflow-hidden">
              {/* transform-only progress, per the motion rules */}
              <div className="h-full w-full bg-[#0F9D58] origin-right transition-transform duration-100" style={{ transform: `scaleX(${progress})` }} />
            </div>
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
          <button type="button" onClick={() => setAdding(true)} className="motion-micro motion-press inline-flex items-center gap-1.5 h-9 px-3 rounded-control bg-[#0F9D58] text-white text-xs hover:bg-[#0B5E3B] cursor-pointer">
            <Plus className="w-4 h-4" />
            إضافة جهة شحن
          </button>
        )}
        </div>
        {installed.length === 0 ? (
          <p className="text-xs text-[#737373] bg-white rounded-surface border border-[#C8C8C8] p-4 text-center">
            {copy.emptyText}
          </p>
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
        description={removingCompany ? `تُحذف الشركة وأسعارها وإعداداتها. تبقى الطلبات التي شُحنت بها كما هي باسمها. لا يمكن حذف شركة لديها طلبات قيد التجهيز أو الشحن.` : copy.uninstallText(uninstalling?.name ?? '')}
        confirmLabel={removingCompany ? 'حذف الشركة' : 'إلغاء التثبيت'}
        doneMessage={removingCompany ? 'تم حذف الشركة' : 'تم إلغاء التثبيت'}
        onConfirm={() => {
          if (uninstalling) {
            void (removingCompany ? deleteShippingCompany(uninstalling) : uninstallApp(uninstalling)).then(reportFailure);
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
);

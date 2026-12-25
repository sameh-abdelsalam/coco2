import type { ReactNode } from 'react';
import { AppTile } from '@/components/payments/PaymentAppsPage';
import type { Integration } from '@/lib/integrations-store';

/** What the settings steps under it belong to: the method's logo, name, how it works and its state. */
export const MethodHead = ({ app, children }: { app: Integration; children?: ReactNode }) => (
  <div className="flex flex-wrap items-center gap-3 rounded-surface border border-[var(--c-line)] bg-[var(--c-surface)] px-4 sm:px-5 py-3">
    <AppTile app={app} />
    <div className="flex-1 min-w-[14rem]">
      <h2 className="text-sm sm:text-base font-bold text-[var(--c-text)]">
        {app.name}
        {app.number && (
          <span dir="ltr" className="mr-2 font-mono text-[11px] text-[var(--c-muted)]">
            {app.number}
          </span>
        )}
      </h2>
      <p className="text-xs text-[var(--c-text-2)] mt-0.5 leading-relaxed">{app.howItWorks}</p>
    </div>
    {children ?? <span className="px-2 py-0.5 rounded-badge text-[11px] font-bold bg-[var(--c-brand-soft)] text-[var(--c-brand)]">{app.enabled ? 'مفعّلة' : 'موقوفة'}</span>}
  </div>
);

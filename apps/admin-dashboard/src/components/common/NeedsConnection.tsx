import type { ReactNode } from 'react';
import { StatusNote } from '@/components/data-table';

/**
 * Settings that work only through something not connected yet (WhatsApp, a Facebook page, an ad
 * platform) are locked with it (owner, 2026-12-09): one note says what to connect and where, and
 * every field and save button inside is disabled (a native disabled fieldset).
 */
export function NeedsConnection({ ok, reason, children }: { ok: boolean; reason: string; children: ReactNode }) {
  if (ok) return <>{children}</>;
  return (
    <>
      <StatusNote tone="waiting" text={reason} />
      <fieldset disabled aria-disabled="true" className="contents">
        {children}
      </fieldset>
    </>
  );
}

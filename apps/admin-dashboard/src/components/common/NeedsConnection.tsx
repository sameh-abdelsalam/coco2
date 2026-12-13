import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { PlugZap } from 'lucide-react';

/**
 * The one «اربط أولًا» notice (owner, 2026-12-10): in the middle of the page, what is missing and a
 * button to «ربط القنوات», where every connection lives.
 */
export function ConnectFirst({ text }: { text: string }) {
  const navigate = useNavigate();
  return (
    <div className="flex flex-col items-center gap-3 rounded-container border border-[var(--c-line)] bg-[var(--c-surface-2)] px-4 py-6 text-center">
      <PlugZap className="w-6 h-6 text-[var(--c-brand)]" aria-hidden />
      <p className="max-w-md text-sm text-[var(--c-text)]">{text}</p>
      <button
        type="button"
        onClick={() => navigate('/channels')}
        className="motion-micro motion-press inline-flex items-center gap-2 px-4 py-2 rounded-control bg-[var(--c-brand)] hover:bg-[var(--c-brand-hover)] text-[var(--c-on-brand)] text-sm font-bold cursor-pointer"
      >
        <PlugZap className="w-4 h-4" />
        الذهاب إلى ربط القنوات
      </button>
    </div>
  );
}

/**
 * Settings that work only through something not connected yet (WhatsApp, a Facebook page, an ad
 * platform) are locked with it (owner, 2026-12-09): the notice says what to connect (left out when the
 * page shows one ConnectFirst for several locked cards), and every field and save button inside is
 * disabled (a native disabled fieldset).
 */
export function NeedsConnection({ ok, reason, children }: { ok: boolean; reason?: string; children: ReactNode }) {
  if (ok) return <>{children}</>;
  return (
    <>
      {reason && <ConnectFirst text={reason} />}
      <div inert aria-disabled="true" className="contents">
        <fieldset disabled className="contents">
          {children}
        </fieldset>
      </div>
    </>
  );
}

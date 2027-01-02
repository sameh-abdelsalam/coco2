import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { LockKeyhole, Settings2 } from 'lucide-react';

/** What must be on before a setting works: one line saying it, and the page that turns it on (`lib/needs.ts`). */
export interface Need {
  text: string;
  to: string;
  label: string;
}

/** The one «يجب ... أولًا» notice (owner, 2026-12-10 and 2027-01-02): what is missing and a button to its page. */
export function ConnectFirst({ text, to, label }: Need) {
  const navigate = useNavigate();
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-container border border-amber-300 bg-amber-50 p-3">
      <LockKeyhole className="w-5 h-5 shrink-0 text-amber-600" aria-hidden />
      <p className="min-w-0 flex-1 basis-48 text-xs leading-relaxed text-amber-900">{text}</p>
      <button
        type="button"
        onClick={() => navigate(to)}
        className="motion-micro motion-press inline-flex items-center gap-1.5 h-9 px-3 rounded-control bg-[var(--c-brand)] hover:bg-[var(--c-brand-hover)] text-[var(--c-on-brand)] text-xs font-bold cursor-pointer"
      >
        <Settings2 className="w-4 h-4" />
        {label}
      </button>
    </div>
  );
}

/**
 * Settings that work only through something not on yet are faded and locked with it (owner,
 * 2027-01-02): the notice says what to turn on first (left out when the page shows one for several
 * cards), and every field and button inside is disabled (a native disabled fieldset).
 */
export function NeedsConnection({ need, locked = !!need, children }: { need?: Need; locked?: boolean; children: ReactNode }) {
  if (!locked && !need) return <>{children}</>;
  return (
    <>
      {need && <ConnectFirst {...need} />}
      <div inert aria-disabled="true" className="opacity-50">
        <fieldset disabled className="min-w-0 space-y-4">
          {children}
        </fieldset>
      </div>
    </>
  );
}

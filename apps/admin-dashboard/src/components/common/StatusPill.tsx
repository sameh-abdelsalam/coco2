import { CheckCircle2, XCircle } from 'lucide-react';
import { cn } from 'cn';

/** Small green (ok) or grey (not ok) status label with a check or cross icon, such as "مربوط" / "غير مربوط". */
export function StatusPill({ ok, okText, badText }: { ok: boolean; okText: string; badText: string }) {
  return (
    <span
      className={cn(
        'shrink-0 inline-flex w-fit items-center gap-1 px-2 py-0.5 rounded-badge border text-[11px] font-bold',
        ok ? 'bg-[var(--c-brand-soft)] border-[var(--c-line)] text-[var(--c-brand)]' : 'bg-[var(--c-surface-2)] border-[var(--c-line)] text-[var(--c-text-2)]',
      )}
    >
      {ok ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
      {ok ? okText : badText}
    </span>
  );
}

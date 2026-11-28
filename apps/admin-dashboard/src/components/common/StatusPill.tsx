import { CheckCircle2, XCircle } from 'lucide-react';
import { cn } from 'cn';

/** Small green (ok) or grey (not ok) status label with a check or cross icon, such as "مربوط" / "غير مربوط". */
export function StatusPill({ ok, okText, badText }: { ok: boolean; okText: string; badText: string }) {
  return (
    <span
      className={cn(
        'shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-badge text-[12.5px] font-bold',
        ok ? 'bg-[#EAEFFF] text-[#1534C8]' : 'bg-[#EAEFFF] text-[#555555]',
      )}
    >
      {ok ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
      {ok ? okText : badText}
    </span>
  );
}

import { useEffect, useId, useRef, useState } from 'react';
import { ShieldCheck, Smartphone } from 'lucide-react';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { usePresence } from '@/hooks/use-presence';
import { Field, inputCls, integerDigits } from '@/components/common/form';
import { setApprover, type ApprovalRequest } from '@/lib/api/client';
import { notify } from '@/lib/notify';

type Pending = ApprovalRequest & { resolve: (value: string | null) => void };

/** Field label and hint for each way of approving. */
export const APPROVAL_COPY = {
  code: {
    title: 'موافقة المدير',
    label: 'كود الموافقة',
    hint: 'اطلب من المدير الكود المكون من 6 أرقام الظاهر الآن في تطبيق المصادقة على هاتفه.',
  },
} as const;

/**
 * The one window that asks for approval when the server refuses a protected action: a manager's
 * 6-digit authenticator code. Mounted once in the app shell; the
 * API client (`api`) opens it and sends the request again with what was typed.
 */
export function ApprovalPrompt() {
  const [pending, setPending] = useState<Pending | null>(null);
  const presence = usePresence(pending);
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const titleId = useId();
  // The open request, so a second refused request (two actions at once) cancels the first one
  // instead of leaving its caller waiting forever.
  const current = useRef<Pending | null>(null);
  const finished = useRef(false);

  useEffect(() => {
    setApprover(
      (req) =>
        new Promise<string | null>((resolve) => {
          current.current?.resolve(null);
          finished.current = false;
          current.current = { ...req, resolve };
          setValue('');
          setError(req.error ?? '');
          if (req.error) notify.error(req.error);
          setPending(current.current);
        }),
    );
    return () => {
      setApprover(null);
      current.current?.resolve(null);
      current.current = null;
    };
  }, []);

  if (!presence.mounted) return null;
  const closing = presence.state === 'closed';
  const req = presence.value;
  const copy = APPROVAL_COPY[req.kind];

  const finish = (result: string | null) => {
    if (finished.current || closing) return;
    finished.current = true;
    pending?.resolve(result);
    current.current = null;
    setPending(null);
  };

  const submit = () => {
    const v = value.trim();
    if (v.length !== 6) return setError('الكود 6 أرقام.');
    finish(v);
  };

  return (
    <ModalOverlay onClose={closing ? undefined : () => finish(null)}>
      <div data-state={presence.state} className="motion-backdrop fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 z-[120] backdrop-blur-sm" role="presentation">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          dir="rtl"
          data-state={presence.state}
          className="motion-dialog bg-[var(--c-surface)] rounded-surface border border-[var(--c-line)] shadow-2xl max-w-sm w-full overflow-hidden"
        >
          <header className="p-4 border-b border-[var(--c-line)] bg-[var(--c-brand-soft)] flex items-center gap-2">
            {req.kind === 'code' ? <Smartphone className="w-4 h-4 text-[var(--c-brand)]" /> : <ShieldCheck className="w-4 h-4 text-[var(--c-brand)]" />}
            <h3 id={titleId} className="text-sm font-bold text-[var(--c-text)]">
              {copy.title}
            </h3>
          </header>
          <form
            className="p-4 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <p className="text-xs text-[var(--c-text-2)] leading-relaxed">{copy.hint}</p>
            <Field label={copy.label} error={error}>
              <input
                value={value}
                onChange={(e) => {
                  setValue(integerDigits(e.target.value).slice(0, 6));
                  setError('');
                }}
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                dir="ltr"
                autoFocus
                disabled={closing}
                className={`${inputCls} text-center tracking-[0.3em]`}
              />
            </Field>
          </form>
          <footer className="px-4 py-3 border-t border-[var(--c-line)] bg-[var(--c-brand-soft)] flex justify-between gap-2">
            <button
              type="button"
              onClick={() => finish(null)}
              disabled={closing}
              className="motion-micro motion-press px-4 py-2 rounded-control text-xs font-bold bg-[var(--c-surface)] border border-[var(--c-line-strong)] text-[var(--c-text)] cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="button"
              onClick={submit}
              disabled={closing}
              className="motion-micro motion-press px-4 py-2 rounded-control text-xs font-bold bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] cursor-pointer"
            >
              موافقة
            </button>
          </footer>
        </div>
      </div>
    </ModalOverlay>
  );
}

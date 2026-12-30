import { useEffect, useId, useRef, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { usePresence } from '@/hooks/use-presence';
import { Field, inputCls, integerDigits } from '@/components/common/form';
import type { Actor } from '@/lib/order-flow/steps';
import { notify } from '@/lib/notify';
import { loadManagerAuthStatus } from '@/lib/api/manager-auth-api';
import { APPROVAL_COPY } from '@/components/common/ApprovalPrompt';
import { currentUser } from '@/lib/api/session';

/** The signed-in account, written in the activity log. */
export const currentActor = (): Actor => ({ name: currentUser()?.name ?? '' });

type Pending = { title: string; run: (actor: Actor) => void };

/** What a team member sees when no authenticator is linked yet (the owner PIN is gone, 2026-11-26). */
export const APPROVAL_NEEDED_MESSAGE = 'هذا الإجراء يحتاج كود تطبيق المصادقة من المدير. اطلب من مالك المتجر ربط تطبيق المصادقة من الإعدادات.';

/**
 * Protected actions (refunds, reopening a closed order, deleting) run directly for the owner. A
 * team member enters the 6-digit code from a manager's authenticator app and a reason; with no
 * app linked, only the owner may do them. The server checks the code and locks it after wrong tries.
 * `guard(needsApproval, title, run)` runs `run` with the actor, after approval when needed.
 */
export function usePinGate() {
  const [pending, setPending] = useState<Pending | null>(null);
  // One approval at a time: a second press (or a second action) while the status loads or the
  // window is open must not replace the action the code and reason were typed for.
  const busy = useRef(false);

  const guard = (needsApproval: boolean | undefined, title: string, run: (actor: Actor) => void) => {
    const role = currentUser()?.role;
    if (!needsApproval || role === 'owner') return run(currentActor());
    if (busy.current) return;
    busy.current = true;
    void loadManagerAuthStatus()
      .then((s) => {
        if (s.enabled) setPending({ title, run });
        else {
          busy.current = false;
          notify.error('يحتاج موافقة المدير', { description: APPROVAL_NEEDED_MESSAGE });
        }
      })
      .catch(() => setPending({ title, run }));
  };

  const close = () => {
    busy.current = false;
    setPending(null);
  };

  const dialog = <ApprovalDialog pending={pending} onClose={close} />;
  return { guard, dialog };
}

function ApprovalDialog({ pending, onClose }: { pending: Pending | null; onClose: () => void }) {
  const presence = usePresence(pending);
  const [code, setCode] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<{ pin?: string; reason?: string }>({});
  const [submitted, setSubmitted] = useState(false);
  const submittedRef = useRef(false);
  const titleId = useId();
  const formId = useId();
  // A new action starts with an empty code and reason, never with the previous one's.
  useEffect(() => {
    setCode('');
    setReason('');
    setErrors({});
    setSubmitted(false);
    submittedRef.current = false;
  }, [pending]);
  if (!presence.mounted) return null;
  const closing = presence.state === 'closed';
  const copy = APPROVAL_COPY.code;

  const close = () => {
    setCode('');
    setReason('');
    setErrors({});
    onClose();
  };

  const submit = () => {
    const e: typeof errors = {};
    if (code.trim().length !== 6) e.pin = 'الكود 6 أرقام.';
    if (!reason.trim()) e.reason = 'اكتب سبب الإجراء.';
    setErrors(e);
    if (Object.keys(e).length || submittedRef.current) return;
    submittedRef.current = true;
    setSubmitted(true);
    presence.value.run({ ...currentActor(), approvedBy: 'المدير', reason: reason.trim(), pin: code.trim() });
    close();
  };

  return (
    <ModalOverlay onClose={closing ? undefined : close}>
      <div data-state={presence.state} className="motion-backdrop fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 z-[110] backdrop-blur-sm" role="presentation">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          dir="rtl"
          data-state={presence.state}
          className="motion-dialog bg-[var(--c-surface)] rounded-surface border border-[var(--c-line)] shadow-2xl max-w-sm w-full overflow-hidden"
        >
          <header className="p-4 border-b border-[var(--c-line)] bg-[var(--c-brand-soft)] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[var(--c-brand)]" />
            <h3 id={titleId} className="text-sm font-bold text-[var(--c-text)]">
              {copy.title}
            </h3>
          </header>
          <form
            id={formId}
            className="p-4 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <p className="text-xs text-[var(--c-text-2)] leading-relaxed">
              «{presence.value.title}»: {copy.hint}
            </p>
            <Field label={copy.label} error={errors.pin}>
              <input
                value={code}
                onChange={(e) => setCode(integerDigits(e.target.value).slice(0, 6))}
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                dir="ltr"
                autoFocus
                className={inputCls}
              />
            </Field>
            <Field label="السبب" error={errors.reason}>
              <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="مثل: العميل اتصل وطلب إعادة الطلب" className={inputCls} />
            </Field>
          </form>
          <footer className="px-4 py-3 border-t border-[var(--c-line)] bg-[var(--c-brand-soft)] flex justify-between gap-2">
            <button
              type="button"
              onClick={close}
              disabled={closing || submitted}
              className="motion-micro motion-press px-4 py-2 rounded-control text-xs font-bold bg-[var(--c-surface)] border border-[var(--c-line-strong)] text-[var(--c-text)] cursor-pointer"
            >
              إلغاء
            </button>
            <button
              // A form of two fields sends on Enter only when it has a submit button.
              type="submit"
              form={formId}
              disabled={closing || submitted}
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

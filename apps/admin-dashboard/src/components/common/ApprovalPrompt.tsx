import { useEffect, useState } from 'react';
import { ShieldCheck, Smartphone } from 'lucide-react';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { usePresence } from '@/hooks/use-presence';
import { Field, inputCls } from '@/components/common/form';
import { isApiMode, setApprover, type ApprovalRequest } from '@/lib/api/client';
import { notify } from '@/lib/notify';

type Pending = ApprovalRequest & { resolve: (value: string | null) => void };

/** Field label and hint for each way of approving. */
export const APPROVAL_COPY = {
  pin: {
    title: 'موافقة صاحب المتجر',
    label: 'الرقم السري لصاحب المتجر',
    hint: 'هذا الإجراء يحتاج إلى الرقم السري لصاحب المتجر.',
  },
  code: {
    title: 'موافقة المدير',
    label: 'كود الموافقة',
    hint: 'اطلب من المدير الكود المكون من 6 أرقام الظاهر الآن في تطبيق المصادقة على هاتفه.',
  },
} as const;

/**
 * The one window that asks for approval when the server refuses a protected action: the owner's
 * PIN, or a manager's 6-digit code once a manager is linked. Mounted once in the app shell; the
 * API client (`api`) opens it and sends the request again with what was typed.
 */
export function ApprovalPrompt() {
  const [pending, setPending] = useState<Pending | null>(null);
  const presence = usePresence(pending);
  const [value, setValue] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isApiMode) return;
    setApprover(
      (req) =>
        new Promise<string | null>((resolve) => {
          setValue('');
          setError(req.error ?? '');
          if (req.error) notify.error(req.error);
          setPending({ ...req, resolve });
        }),
    );
    return () => setApprover(null);
  }, []);

  if (!presence.mounted) return null;
  const closing = presence.state === 'closed';
  const req = presence.value;
  const copy = APPROVAL_COPY[req.kind];

  const finish = (result: string | null) => {
    pending?.resolve(result);
    setPending(null);
  };

  const submit = () => {
    const v = value.trim();
    if (req.kind === 'code' && v.length !== 6) return setError('الكود 6 أرقام.');
    if (req.kind === 'pin' && v.length < 4) return setError('اكتب الرقم السري.');
    finish(v);
  };

  return (
    <ModalOverlay>
      <div data-state={presence.state} className="motion-backdrop fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 font-['flat-jooza'] z-[120] backdrop-blur-sm" role="presentation">
        <div role="dialog" aria-modal="true" dir="rtl" data-state={presence.state} className="motion-dialog bg-white rounded-surface border border-[#C5CED9] shadow-2xl max-w-sm w-full overflow-hidden">
          <header className="p-4 border-b border-[#C5CED9] bg-[#F1F4F7] flex items-center gap-2">
            {req.kind === 'code' ? <Smartphone className="w-4 h-4 text-[#00A844]" /> : <ShieldCheck className="w-4 h-4 text-[#00A844]" />}
            <h3 className="text-sm font-bold text-[#17212F]">{copy.title}</h3>
          </header>
          <form
            className="p-4 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <p className="text-xs text-[#526174] leading-relaxed">{copy.hint}</p>
            <Field label={copy.label} error={error}>
              <input
                value={value}
                onChange={(e) => {
                  setValue(e.target.value.replace(/\D/g, '').slice(0, 6));
                  setError('');
                }}
                type={req.kind === 'pin' ? 'password' : 'text'}
                inputMode="numeric"
                autoComplete="one-time-code"
                dir="ltr"
                autoFocus
                className={`${inputCls} text-center tracking-[0.3em] font-mono`}
              />
            </Field>
          </form>
          <footer className="px-4 py-3 border-t border-[#C5CED9] bg-[#F1F4F7] flex justify-between gap-2">
            <button type="button" onClick={() => finish(null)} disabled={closing} className="motion-micro motion-press px-4 py-2 rounded-control text-xs font-bold bg-white border border-[#C5CED9] text-[#17212F] cursor-pointer">
              إلغاء
            </button>
            <button type="button" onClick={submit} disabled={closing} className="motion-micro motion-press px-4 py-2 rounded-control text-xs font-bold bg-[#00A844] text-white hover:bg-[#008F3A] cursor-pointer">
              موافقة
            </button>
          </footer>
        </div>
      </div>
    </ModalOverlay>
  );
}

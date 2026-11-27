import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { usePresence } from '@/hooks/use-presence';
import { settingsStore } from '@/lib/settings-store';
import { Field, inputCls } from '@/components/common/form';
import type { Actor } from '@/lib/order-flow/engine';
import { notify } from '@/lib/notify';
import { isApiMode } from '@/lib/api/client';
import { loadManagerAuthStatus } from '@/lib/api/manager-auth-api';
import { APPROVAL_COPY } from '@/components/common/ApprovalPrompt';
import { currentUser } from '@/lib/api/session';

/** The account using the dashboard now (sample mode: chosen in settings). */
export const currentActor = (): Actor => {
  const user = currentUser();
  if (isApiMode && user) return { name: user.name };
  const s = settingsStore.get('default')!.security;
  return { name: s.currentName || (s.currentRole === 'owner' ? 'صاحب المتجر' : 'عضو الفريق') };
};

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

  const guard = (needsApproval: boolean | undefined, title: string, run: (actor: Actor) => void) => {
    const role = isApiMode ? currentUser()?.role : settingsStore.get('default')!.security.currentRole;
    if (!needsApproval || role === 'owner') return run(currentActor());
    if (!isApiMode) return void notify.error('يحتاج موافقة المدير', { description: APPROVAL_NEEDED_MESSAGE });
    void loadManagerAuthStatus()
      .then((s) => (s.enabled ? setPending({ title, run }) : notify.error('يحتاج موافقة المدير', { description: APPROVAL_NEEDED_MESSAGE })))
      .catch(() => setPending({ title, run }));
  };

  const dialog = <ApprovalDialog pending={pending} onClose={() => setPending(null)} />;
  return { guard, dialog };
}

function ApprovalDialog({ pending, onClose }: { pending: Pending | null; onClose: () => void }) {
  const presence = usePresence(pending);
  const [code, setCode] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<{ pin?: string; reason?: string }>({});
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
    if (Object.keys(e).length) return;
    presence.value.run({ ...currentActor(), approvedBy: 'المدير', reason: reason.trim(), pin: code.trim() });
    close();
  };

  return (
    <ModalOverlay>
      <div data-state={presence.state} className="motion-backdrop fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 font-['flat-jooza'] z-[110] backdrop-blur-sm" role="presentation">
        <div role="dialog" aria-modal="true" dir="rtl" data-state={presence.state} className="motion-dialog bg-white rounded-surface border border-[#C5CED9] shadow-2xl max-w-sm w-full overflow-hidden">
          <header className="p-4 border-b border-[#C5CED9] bg-[#F1F4F7] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#00A844]" />
            <h3 className="text-sm font-bold text-[#17212F]">{copy.title}</h3>
          </header>
          <div className="p-4 space-y-3">
            <p className="text-xs text-[#526174] leading-relaxed">«{presence.value.title}»: {copy.hint}</p>
            <Field label={copy.label} error={errors.pin}>
              <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} type="text" inputMode="numeric" autoComplete="one-time-code" dir="ltr" autoFocus className={inputCls} />
            </Field>
            <Field label="السبب" error={errors.reason}>
              <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="مثل: العميل اتصل وطلب إعادة الطلب" className={inputCls} />
            </Field>
          </div>
          <footer className="px-4 py-3 border-t border-[#C5CED9] bg-[#F1F4F7] flex justify-between gap-2">
            <button type="button" onClick={close} disabled={closing} className="motion-micro motion-press px-4 py-2 rounded-control text-xs font-bold bg-white border border-[#C5CED9] text-[#17212F] cursor-pointer">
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

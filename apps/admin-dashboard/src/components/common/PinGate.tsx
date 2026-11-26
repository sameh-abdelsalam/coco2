import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { usePresence } from '@/hooks/use-presence';
import { settingsStore } from '@/lib/settings-store';
import { Field, inputCls } from '@/components/common/form';
import type { Actor } from '@/lib/order-flow/engine';
import { notify } from '@/lib/notify';
import { currentApprovalKind, isApiMode } from '@/lib/api/client';
import { loadManagerAuthStatus } from '@/lib/api/manager-auth-api';
import { APPROVAL_COPY } from '@/components/common/ApprovalPrompt';
import { currentUser } from '@/lib/api/session';

const MAX_TRIES = 5;
const LOCK_MINUTES = 15;
let wrongTries = 0;
let lockedUntil = 0;

/** The account using the dashboard now (until real accounts exist it is chosen in settings). */
export const currentActor = (): Actor => {
  const user = currentUser();
  if (isApiMode && user) return { name: user.name };
  const s = settingsStore.get('default')!.security;
  return { name: s.currentName || (s.currentRole === 'owner' ? 'صاحب المتجر' : 'موظف') };
};

type Pending = { title: string; run: (actor: Actor) => void };

/**
 * Protected actions (refunds, reopening a closed order, deleting an order) run directly for the
 * owner; an employee must enter the owner's PIN and a reason. Five wrong PINs lock it for 15 minutes.
 * On the API, once a manager has linked an authenticator app, the employee enters the manager's
 * 6-digit code instead of the PIN (the server checks and locks either).
 * `guard(needsPin, title, run)` runs `run` with the actor, after approval when needed.
 */
export function usePinGate() {
  const [pending, setPending] = useState<Pending | null>(null);

  const guard = (needsPin: boolean | undefined, title: string, run: (actor: Actor) => void) => {
    const role = isApiMode ? currentUser()?.role : settingsStore.get('default')!.security.currentRole;
    if (!needsPin || role === 'owner') return run(currentActor());
    // Ask the server first whether this store approves with the PIN or a manager's code.
    if (isApiMode) return void loadManagerAuthStatus().catch(() => {}).finally(() => setPending({ title, run }));
    setPending({ title, run });
  };

  const dialog = <PinDialog pending={pending} onClose={() => setPending(null)} />;
  return { guard, dialog };
}

function PinDialog({ pending, onClose }: { pending: Pending | null; onClose: () => void }) {
  const presence = usePresence(pending);
  const [pin, setPin] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<{ pin?: string; reason?: string }>({});
  if (!presence.mounted) return null;
  const closing = presence.state === 'closed';
  const ownerPin = settingsStore.get('default')!.security.ownerPin;
  const byCode = isApiMode && currentApprovalKind() === 'code';
  const copy = APPROVAL_COPY[byCode ? 'code' : 'pin'];

  const close = () => {
    setPin('');
    setReason('');
    setErrors({});
    onClose();
  };

  const submit = () => {
    const e: typeof errors = {};
    // On the API the server checks the PIN and locks it after wrong tries; here only that it was typed.
    if (isApiMode) {
      if (byCode && pin.trim().length !== 6) e.pin = 'الكود 6 أرقام.';
      else if (!pin.trim()) e.pin = 'اكتب الرقم السري.';
    } else if (Date.now() < lockedUntil) e.pin = `أُقفل الإدخال بعد ${MAX_TRIES} محاولات خاطئة. حاول بعد ${Math.ceil((lockedUntil - Date.now()) / 60000)} دقيقة.`;
    else if (!ownerPin) e.pin = 'لم يحدد صاحب المتجر رقمًا سريًا بعد. يحدده من الإعدادات، ثم الطلبات والدفع.';
    else if (pin !== ownerPin) {
      wrongTries += 1;
      if (wrongTries >= MAX_TRIES) {
        lockedUntil = Date.now() + LOCK_MINUTES * 60000;
        wrongTries = 0;
        notify.error('أُقفل إدخال الرقم السري', { description: `بعد ${MAX_TRIES} محاولات خاطئة، لمدة ${LOCK_MINUTES} دقيقة.` });
      }
      e.pin = 'الرقم السري غير صحيح.';
    }
    if (!reason.trim()) e.reason = 'اكتب سبب الإجراء.';
    setErrors(e);
    if (Object.keys(e).length) return;
    wrongTries = 0;
    const actor = { ...currentActor(), approvedBy: 'صاحب المتجر', reason: reason.trim(), pin: isApiMode ? pin.trim() : undefined };
    presence.value.run(actor);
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
              <input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} type={byCode ? 'text' : 'password'} inputMode="numeric" autoComplete="one-time-code" dir="ltr" autoFocus className={inputCls} />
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

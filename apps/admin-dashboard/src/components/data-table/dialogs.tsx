import React, { useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { cn } from 'cn';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { usePresence } from '@/hooks/use-presence';
import { notify } from '@/lib/notify';
import { DotsSpinner } from '@/components/ui/dots-spinner';

/* ------------------------------------------------------------------ */
/* Dialog shell, confirm dialog and action result dialog               */
/* ------------------------------------------------------------------ */

const DialogShell: React.FC<{ onClose: () => void; state: 'open' | 'closed'; labelledBy: string; children: React.ReactNode }> = ({ onClose, state, labelledBy, children }) => {
  // Escape through the window stack: only the top window closes (a confirm over a dialog).
  return (
    <ModalOverlay onClose={onClose}>
      <div
        data-state={state}
        className="motion-backdrop fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 z-[100] backdrop-blur-sm"
        onClick={onClose}
        role="presentation"
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={labelledBy}
          dir="rtl"
          onClick={(e) => e.stopPropagation()}
          data-state={state}
          className="motion-dialog bg-white rounded-surface border border-[#C8C8C8] shadow-xl max-w-md w-full overflow-hidden"
        >
          {children}
        </div>
      </div>
    </ModalOverlay>
  );
};

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: React.ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  /** May return a promise: the done message then waits for it, and a refusal is told instead. */
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
  /** Notification shown after confirming. By default a delete ("حذف ...") shows "تم حذف ..."; pass false for none. */
  doneMessage?: string | false;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({ open, title, description, confirmLabel, destructive, onConfirm, onCancel, doneMessage }) => {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  useEffect(() => {
    if (open) {
      busyRef.current = false;
      setBusy(false);
    }
  }, [open]);
  const confirm = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await onConfirm();
      const msg = doneMessage ?? (confirmLabel.startsWith('حذف') ? `تم ${confirmLabel}` : undefined);
      if (msg) notify.success(msg);
    } catch (e) {
      notify.error('تعذّر تنفيذ الإجراء', { description: e instanceof Error ? e.message : undefined });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  // Freeze the content while the dialog plays its exit animation: callers usually clear the
  // data behind title/description on close, and the text must not change while it fades out.
  const titleId = useId();
  const presence = usePresence(open ? { title, description, confirmLabel, destructive } : null);
  if (!presence.mounted) return null;
  ({ title, description, confirmLabel, destructive } = presence.value);
  const closing = presence.state === 'closed';
  return (
    <DialogShell onClose={closing || busy ? () => {} : onCancel} state={presence.state} labelledBy={titleId}>
      <div className="p-5 flex items-start gap-3">
        <div className={cn('w-9 h-9 rounded-icon flex items-center justify-center shrink-0', destructive ? 'bg-rose-50 text-rose-600' : 'bg-[#EAF7F0] text-[#0F9D58]')}>
          <AlertTriangle className="w-4 h-4" />
        </div>
        <div className="space-y-1">
          <h3 id={titleId} className="text-sm font-bold text-[#333333]">
            {title}
          </h3>
          <div className="text-xs text-[#555555] leading-relaxed">{description}</div>
        </div>
      </div>
      <div className="px-5 py-3 bg-[#EAF7F0] border-t border-[#C8C8C8] flex justify-start gap-2">
        <button
          type="button"
          autoFocus={!destructive}
          disabled={closing || busy}
          onClick={() => void confirm()}
          className={cn('px-4 py-2 rounded-control text-xs font-bold text-white cursor-pointer', destructive ? 'bg-rose-600 hover:bg-rose-700' : 'bg-[#0F9D58] hover:bg-[#0B5E3B]')}
        >
          {busy ? <DotsSpinner /> : null}
          {confirmLabel}
        </button>
        <button
          type="button"
          autoFocus={destructive}
          disabled={closing || busy}
          onClick={onCancel}
          className="px-4 py-2 rounded-control text-xs font-bold bg-white border border-[#A8A8A8] text-[#333333] hover:bg-[#EAF7F0] cursor-pointer"
        >
          إلغاء
        </button>
      </div>
    </DialogShell>
  );
};

export interface ActionResult {
  title: string;
  succeeded: { id: string; label: string }[];
  failed: { id: string; label: string; reason: string }[];
}

export const ActionResultDialog: React.FC<{ result: ActionResult | null; onClose: () => void }> = ({ result: resultProp, onClose }) => {
  const titleId = useId();
  const presence = usePresence(resultProp);
  if (!presence.mounted) return null;
  const result = presence.value;
  const closing = presence.state === 'closed';
  return (
    <DialogShell onClose={closing ? () => {} : onClose} state={presence.state} labelledBy={titleId}>
      <div className="p-5 border-b border-[#C8C8C8]">
        <h3 id={titleId} className="text-sm font-bold text-[#333333]">
          {result.title}
        </h3>
        <p className="text-xs text-[#555555] mt-1">
          نجح {result.succeeded.length} ، فشل {result.failed.length}
        </p>
      </div>
      <div className="p-5 space-y-2 max-h-72 overflow-y-auto text-xs">
        {result.succeeded.map((s) => (
          <div key={s.id} className="flex items-center gap-2 text-[#0B5E3B]">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span className="font-bold">{s.label}</span>
          </div>
        ))}
        {result.failed.map((f) => (
          <div key={f.id} className="flex items-center gap-2 text-rose-700">
            <XCircle className="w-3.5 h-3.5 shrink-0" />
            <span className="font-bold">{f.label}</span>
            <span className="text-[#555555]">{f.reason}</span>
          </div>
        ))}
      </div>
      <div className="px-5 py-3 bg-[#EAF7F0] border-t border-[#C8C8C8] flex justify-start">
        <button
          type="button"
          autoFocus
          disabled={closing}
          onClick={onClose}
          className="px-4 py-2 rounded-control text-xs font-bold bg-white border border-[#A8A8A8] text-[#333333] hover:bg-[#EAF7F0] cursor-pointer"
        >
          إغلاق
        </button>
      </div>
    </DialogShell>
  );
};

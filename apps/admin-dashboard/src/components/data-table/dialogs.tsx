import React, { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { cn } from 'cn';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { usePresence } from '@/hooks/use-presence';
import { notify } from '@/lib/notify';

/* ------------------------------------------------------------------ */
/* Dialog shell, confirm dialog and action result dialog               */
/* ------------------------------------------------------------------ */

const DialogShell: React.FC<{ onClose: () => void; state: 'open' | 'closed'; children: React.ReactNode }> = ({
  onClose,
  state,
  children,
}) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <ModalOverlay>
<div
      data-state={state}
      className="motion-backdrop fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 font-['flat-jooza'] z-[100] backdrop-blur-sm"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
        data-state={state}
        className="motion-dialog bg-white rounded-surface border border-[#C5CED9] shadow-xl max-w-md w-full overflow-hidden"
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
  onConfirm: () => void;
  onCancel: () => void;
  /** Notification shown after confirming. By default a delete ("حذف ...") shows "تم حذف ..."; pass false for none. */
  doneMessage?: string | false;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  confirmLabel,
  destructive,
  onConfirm,
  onCancel,
  doneMessage,
}) => {
  const confirm = () => {
    onConfirm();
    const msg = doneMessage ?? (confirmLabel.startsWith('حذف') ? `تم ${confirmLabel}` : undefined);
    if (msg) notify.success(msg);
  };
  // Freeze the content while the dialog plays its exit animation: callers usually clear the
  // data behind title/description on close, and the text must not change while it fades out.
  const presence = usePresence(open ? { title, description, confirmLabel, destructive } : null);
  if (!presence.mounted) return null;
  ({ title, description, confirmLabel, destructive } = presence.value);
  const closing = presence.state === 'closed';
  return (
    <DialogShell onClose={closing ? () => {} : onCancel} state={presence.state}>
      <div className="p-5 flex items-start gap-3">
        <div
          className={cn(
            'w-9 h-9 rounded-icon flex items-center justify-center shrink-0',
            destructive ? 'bg-rose-50 text-rose-600' : 'bg-[#E5F5EB] text-[#00A844]',
          )}
        >
          <AlertTriangle className="w-4 h-4" />
        </div>
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-[#17212F]">{title}</h3>
          <div className="text-xs text-[#526174] leading-relaxed">{description}</div>
        </div>
      </div>
      <div className="px-5 py-3 bg-[#F1F4F7] border-t border-[#C5CED9] flex justify-start gap-2">
        <button
          type="button"
          autoFocus
          disabled={closing}
          onClick={confirm}
          className={cn(
            'px-4 py-2 rounded-control text-xs font-bold text-white cursor-pointer',
            destructive ? 'bg-rose-600 hover:bg-rose-700' : 'bg-[#00A844] hover:bg-[#008F3A]',
          )}
        >
          {confirmLabel}
        </button>
        <button
          type="button"
          disabled={closing}
          onClick={onCancel}
          className="px-4 py-2 rounded-control text-xs font-bold bg-white border border-[#C5CED9] text-[#17212F] hover:bg-[#F1F4F7] cursor-pointer"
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

export const ActionResultDialog: React.FC<{ result: ActionResult | null; onClose: () => void }> = ({
  result: resultProp,
  onClose,
}) => {
  const presence = usePresence(resultProp);
  if (!presence.mounted) return null;
  const result = presence.value;
  return (
    <DialogShell onClose={onClose} state={presence.state}>
      <div className="p-5 border-b border-[#C5CED9]">
        <h3 className="text-sm font-bold text-[#17212F]">{result.title}</h3>
        <p className="text-xs text-[#526174] mt-1">
          نجح {result.succeeded.length} ، فشل {result.failed.length}
        </p>
      </div>
      <div className="p-5 space-y-2 max-h-72 overflow-y-auto text-xs">
        {result.succeeded.map((s) => (
          <div key={s.id} className="flex items-center gap-2 text-[#007E33]">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span className="font-bold">{s.label}</span>
          </div>
        ))}
        {result.failed.map((f) => (
          <div key={f.id} className="flex items-center gap-2 text-rose-700">
            <XCircle className="w-3.5 h-3.5 shrink-0" />
            <span className="font-bold">{f.label}</span>
            <span className="text-[#526174]">{f.reason}</span>
          </div>
        ))}
      </div>
      <div className="px-5 py-3 bg-[#F1F4F7] border-t border-[#C5CED9] flex justify-start">
        <button
          type="button"
          autoFocus
          onClick={onClose}
          className="px-4 py-2 rounded-control text-xs font-bold bg-white border border-[#C5CED9] text-[#17212F] hover:bg-[#F1F4F7] cursor-pointer"
        >
          إغلاق
        </button>
      </div>
    </DialogShell>
  );
};

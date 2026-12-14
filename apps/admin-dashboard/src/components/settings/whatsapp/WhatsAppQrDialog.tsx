import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { QrCode, X } from 'lucide-react';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { usePresence } from '@/hooks/use-presence';
import { startWhatsAppLink } from '@/lib/api/whatsapp-api';
import { notify } from '@/lib/notify';

/** How often the dialog asks the server again: a new QR text, or "linked" once the phone scanned it. */
const POLL_MS = 3000;

/**
 * Linking the store's WhatsApp number: draws the QR text the server gives, asks again every few
 * seconds (WhatsApp changes the code about every 20 s), and closes with a notification once the
 * phone scanned it. `children` holds the how-to steps shown under the code.
 */
export function WhatsAppQrDialog({ open, onClose, children }: { open: boolean; onClose: () => void; children: React.ReactNode }) {
  const presence = usePresence(open || null);
  if (!presence.mounted) return null;
  return (
    <ModalOverlay onClose={onClose}>
      <div data-state={presence.state} className="motion-backdrop fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 z-[100] backdrop-blur-sm">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="qr-title"
          data-state={presence.state}
          className="motion-dialog bg-[var(--c-surface)] rounded-surface border border-[var(--c-line)] shadow-2xl max-w-sm w-full overflow-hidden"
        >
          <div className="p-4 border-b border-[var(--c-line)] bg-[var(--c-brand-soft)] flex items-center justify-between">
            <h3 id="qr-title" className="text-sm font-bold text-[var(--c-text)]">
              امسح الكود من واتساب
            </h3>
            <button
              type="button"
              disabled={presence.state === 'closed'}
              onClick={onClose}
              aria-label="إغلاق"
              className="w-8 h-8 rounded-icon bg-[var(--c-surface)] border border-[var(--c-line-strong)] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="p-5 space-y-3 text-center">
            {/* The code is fetched only while the dialog is open (not while it fades out). */}
            {open ? <LiveCode onLinked={onClose} /> : <Placeholder text="" />}
            {children}
          </div>
        </div>
      </div>
    </ModalOverlay>
  );
}

function Placeholder({ text, busy }: { text: string; busy?: boolean }) {
  return (
    <div className="mx-auto w-52 h-52 rounded-container border-2 border-dashed border-[var(--c-line)] bg-[var(--c-surface-2)] flex flex-col items-center justify-center gap-2 text-[var(--c-muted)]">
      {busy ? <DotsSpinner className="text-[var(--c-brand)]" /> : <QrCode className="w-10 h-10" />}
      {text && <span className="text-[11px] px-3">{text}</span>}
    </div>
  );
}

function LiveCode({ onLinked }: { onLinked: () => void }) {
  const [image, setImage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    let last = '';
    const tick = async () => {
      const res = await startWhatsAppLink();
      if (!live) return;
      if (res.linked) {
        notify.success('تم ربط رقم واتساب', { description: 'رسائل التأكيد تُرسل الآن من رقمك.' });
        onLinked();
        return;
      }
      if (res.error) setError(res.error);
      else if (res.qr && res.qr !== last) {
        last = res.qr;
        setError('');
        const url = await QRCode.toDataURL(res.qr, { margin: 1, width: 240 }).catch(() => '');
        if (live) setImage(url);
      }
      if (live) timer = window.setTimeout(tick, POLL_MS);
    };
    let timer = window.setTimeout(tick, 0);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [onLinked]);

  if (error && !image) return <Placeholder text={error} />;
  if (!image) return <Placeholder text="جارٍ تجهيز الكود" busy />;
  return (
    <div className="space-y-1">
      <img src={image} alt="كود ربط واتساب" className="mx-auto w-52 h-52 rounded-container border border-[var(--c-line)]" />
      <p className="text-[11px] text-[var(--c-muted)]">يتجدد الكود تلقائيًا. أبقِ هذه النافذة مفتوحة حتى يكتمل الربط.</p>
      {error && <p className="text-[11px] text-rose-600">{error}</p>}
    </div>
  );
}

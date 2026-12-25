import { countWords } from '@/lib/count-words';
import { useRef, useState } from 'react';
import { X } from 'lucide-react';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { usePresence } from '@/hooks/use-presence';
import { FieldError } from '@/components/common/form';
import { StatusChanger, type ActionResult } from '@/components/data-table';
import { currentActor } from '@/components/common/PinGate';
import { checkAction } from '@/lib/order-flow/rules';
import { handToCourier } from '@/lib/order-flow/steps';
import { errorMessage } from '@/lib/api/client';
import { formatMoney } from '@/lib/money';
import { moneySummary } from '@/lib/order-flow/ledger';
import type { FullOrder } from '@/types';
import { useCarrierOptions } from '../order-carriers';

interface BulkShipDialogProps {
  /** The selected orders, or null when the window is closed. */
  orders: FullOrder[] | null;
  onClose: () => void;
  /** Called with what was shipped and what was skipped (and why). */
  onDone: (result: ActionResult) => void;
}

function Body({ orders, closing, busyRef, onClose, onDone }: { orders: FullOrder[]; closing: boolean; busyRef: { current: boolean } } & Omit<BulkShipDialogProps, 'orders'>) {
  const options = useCarrierOptions();
  const [carrier, setCarrier] = useState('');
  const [error, setError] = useState<string>();
  const ready = orders.filter((o) => !checkAction(o, 'ship'));
  const toCollect = ready.reduce((s, o) => s + moneySummary(o).dueOnDelivery, 0);

  const [busy, setBusy] = useState(false);
  // A ref, not the state: a quick second click runs before the disabled button re-renders.
  const running = useRef(false);

  const save = async () => {
    if (running.current) return;
    const picked = options.find((o) => o.id === carrier);
    if (!picked) return setError('اختر شركة الشحن.');
    running.current = true;
    busyRef.current = true;
    setBusy(true);
    const actor = currentActor();
    const result: ActionResult = { title: `تسليم الطلبات إلى ${picked.label}`, succeeded: [], failed: [] };
    // Each order goes through the engine on its own, so the rules, the collections line and the log stay right.
    // An order the server does not offer shipping for (or blocks) is skipped with its reason, never sent.
    // An unexpected error on one order is that order's reason; the button is always freed at the end.
    try {
      for (const o of orders) {
        let reason: string | undefined;
        try {
          const skip = o.deliveryStatus !== 'processing' ? `الطلب «${o.deliveryStatusLabel}»، والشحن يكون للطلبات «قيد التجهيز».` : checkAction(o, 'ship');
          reason = skip ?? (await handToCourier(o.id, { carrier: picked.id, carrierLabel: picked.label, trackingNumber: '' }, actor));
        } catch (e) {
          reason = errorMessage(e);
        }
        if (reason) result.failed.push({ id: o.id, label: o.orderNumber, reason });
        else result.succeeded.push({ id: o.id, label: o.orderNumber });
      }
    } finally {
      running.current = false;
      busyRef.current = false;
      setBusy(false);
    }
    onDone(result);
  };

  return (
    <>
      <header className="p-4 border-b border-[var(--c-line)] bg-[var(--c-brand-soft)] flex items-center justify-between gap-3">
        <div>
          <h3 id="bulk-ship-title" className="text-sm font-bold text-[var(--c-text)]">
            تسليم لشركة الشحن
          </h3>
          <p className="text-[11px] text-[var(--c-text-2)]">
            الجاهز للشحن: {ready.length} من {countWords(orders.length, 'order', true)}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={closing || busy}
          aria-label="إغلاق"
          className="motion-micro w-8 h-8 rounded-icon bg-[var(--c-surface)] border border-[var(--c-line-strong)] flex items-center justify-center text-[var(--c-text)] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </header>
      <div className="p-4 overflow-y-auto space-y-3 text-xs">
        <StatusChanger title="شركات الشحن" options={options.filter((o) => o.group === 'company')} value={carrier} onChange={setCarrier} />
        <StatusChanger title="مناديب المتجر" options={options.filter((o) => o.group === 'courier')} value={carrier} onChange={setCarrier} />
        <FieldError message={error} />
        {ready.length < orders.length && <p className="rounded-container bg-amber-50 text-amber-800 p-3">الطلبات التي ليست «قيد التجهيز» لن تُشحن، وتظهر أسبابها بعد الحفظ.</p>}
        <div className="rounded-container bg-[var(--c-brand-soft)] text-[var(--c-brand)] p-3 font-bold text-center">
          {toCollect > 0 ? `يحصّل المندوب من العملاء ${formatMoney(toCollect)} إجمالًا` : 'الطلبات مدفوعة، ولا يوجد مبلغ للتحصيل'}
        </div>
        <p className="text-[var(--c-text-2)]">يمكنك كتابة رقم التتبع لكل طلب من صفحته بعد التسليم.</p>
      </div>
      <footer className="px-4 py-3 border-t border-[var(--c-line)] bg-[var(--c-brand-soft)] flex justify-between gap-2">
        <button
          type="button"
          onClick={onClose}
          disabled={closing || busy}
          className="motion-micro motion-press px-4 py-2 rounded-control text-xs font-bold bg-[var(--c-surface)] border border-[var(--c-line-strong)] text-[var(--c-text)] cursor-pointer"
        >
          إلغاء
        </button>
        <button
          type="button"
          onClick={save}
          disabled={closing || busy || ready.length === 0}
          className="motion-micro motion-press px-4 py-2 rounded-control text-xs font-bold bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] cursor-pointer disabled:opacity-50"
        >
          تسليم {ready.length} طلب
        </button>
      </footer>
    </>
  );
}

/** Hands many selected orders to one carrier at once (from the floating action bar). */
export function BulkShipDialog({ orders, onClose, onDone }: BulkShipDialogProps) {
  const presence = usePresence(orders);
  const busyRef = useRef(false);
  if (!presence.mounted) return null;
  return (
    <ModalOverlay onClose={() => !busyRef.current && onClose()}>
      <div data-state={presence.state} className="motion-backdrop fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 z-[100] backdrop-blur-sm" role="presentation">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="bulk-ship-title"
          dir="rtl"
          data-state={presence.state}
          className="motion-dialog bg-[var(--c-surface)] rounded-surface border border-[var(--c-line)] shadow-2xl max-w-lg w-full max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden"
        >
          <Body orders={presence.value} closing={presence.state === 'closed'} busyRef={busyRef} onClose={onClose} onDone={onDone} />
        </div>
      </div>
    </ModalOverlay>
  );
}

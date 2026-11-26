import { useState } from 'react';
import { X } from 'lucide-react';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { usePresence } from '@/hooks/use-presence';
import { FieldError } from '@/components/common/form';
import { StatusChanger, type ActionResult } from '@/components/data-table';
import { currentActor } from '@/components/common/PinGate';
import { checkAction } from '@/lib/order-flow/rules';
import { handToCourier } from '@/lib/order-flow/steps';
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

function Body({ orders, closing, onClose, onDone }: { orders: FullOrder[]; closing: boolean } & Omit<BulkShipDialogProps, 'orders'>) {
  const options = useCarrierOptions();
  const [carrier, setCarrier] = useState('');
  const [error, setError] = useState<string>();
  const ready = orders.filter((o) => !checkAction(o, 'ship'));
  const toCollect = ready.reduce((s, o) => s + moneySummary(o).dueOnDelivery, 0);

  const save = async () => {
    const picked = options.find((o) => o.id === carrier);
    if (!picked) return setError('اختر شركة الشحن أو المندوب.');
    const actor = currentActor();
    const result: ActionResult = { title: `تسليم الطلبات إلى ${picked.label}`, succeeded: [], failed: [] };
    // Each order goes through the engine on its own, so the rules, the collections line and the log stay right.
    for (const o of orders) {
      if (o.deliveryStatus !== 'processing') {
        result.failed.push({ id: o.id, label: o.orderNumber, reason: `الطلب «${o.deliveryStatusLabel}»، والشحن يكون للطلبات «قيد التجهيز».` });
        continue;
      }
      const reason = await handToCourier(o.id, { carrier: picked.id, carrierLabel: picked.label, trackingNumber: '' }, actor);
      if (reason) result.failed.push({ id: o.id, label: o.orderNumber, reason });
      else result.succeeded.push({ id: o.id, label: o.orderNumber });
    }
    onDone(result);
  };

  return (
    <>
      <header className="p-4 border-b border-[#C5CED9] bg-[#F1F4F7] flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[#17212F]">تسليم لشركة الشحن</h3>
          <p className="text-[11px] text-[#526174]">
            {ready.length} من {orders.length} طلب جاهز للشحن
          </p>
        </div>
        <button type="button" onClick={onClose} disabled={closing} aria-label="إغلاق" className="motion-micro w-8 h-8 rounded-icon bg-white border border-[#C5CED9] flex items-center justify-center text-[#17212F] cursor-pointer">
          <X className="w-4 h-4" />
        </button>
      </header>
      <div className="p-4 overflow-y-auto space-y-3 text-xs">
        <StatusChanger title="شركات الشحن" options={options.filter((o) => o.group === 'company')} value={carrier} onChange={setCarrier} />
        <StatusChanger title="مناديب المتجر" options={options.filter((o) => o.group === 'courier')} value={carrier} onChange={setCarrier} />
        <FieldError message={error} />
        {ready.length < orders.length && <p className="rounded-container bg-amber-50 text-amber-800 p-3">الطلبات التي ليست «قيد التجهيز» لن تُشحن، وتظهر أسبابها بعد الحفظ.</p>}
        <div className="rounded-container bg-[#E5F5EB] text-[#007E33] p-3 font-bold text-center">
          {toCollect > 0 ? `يحصّل المندوب من العملاء ${formatMoney(toCollect)} إجمالًا` : 'الطلبات مدفوعة، ولا يوجد مبلغ للتحصيل'}
        </div>
        <p className="text-[#526174]">يمكنك كتابة رقم التتبع لكل طلب من صفحته بعد التسليم.</p>
      </div>
      <footer className="px-4 py-3 border-t border-[#C5CED9] bg-[#F1F4F7] flex justify-between gap-2">
        <button type="button" onClick={onClose} disabled={closing} className="motion-micro motion-press px-4 py-2 rounded-control text-xs font-bold bg-white border border-[#C5CED9] text-[#17212F] cursor-pointer">
          إلغاء
        </button>
        <button type="button" onClick={save} disabled={closing || ready.length === 0} className="motion-micro motion-press px-4 py-2 rounded-control text-xs font-bold bg-[#00A844] text-white hover:bg-[#008F3A] cursor-pointer disabled:opacity-50">
          تسليم {ready.length} طلب
        </button>
      </footer>
    </>
  );
}

/** Hands many selected orders to one carrier at once (from the floating action bar). */
export function BulkShipDialog({ orders, onClose, onDone }: BulkShipDialogProps) {
  const presence = usePresence(orders);
  if (!presence.mounted) return null;
  return (
    <ModalOverlay>
      <div data-state={presence.state} className="motion-backdrop fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 font-['flat-jooza'] z-[100] backdrop-blur-sm" role="presentation">
        <div role="dialog" aria-modal="true" dir="rtl" data-state={presence.state} className="motion-dialog bg-white rounded-surface border border-[#C5CED9] shadow-2xl max-w-lg w-full max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden">
          <Body orders={presence.value} closing={presence.state === 'closed'} onClose={onClose} onDone={onDone} />
        </div>
      </div>
    </ModalOverlay>
  );
}

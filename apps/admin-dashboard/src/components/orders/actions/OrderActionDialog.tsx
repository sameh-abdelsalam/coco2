import { useRef, useState } from 'react';
import { X } from 'lucide-react';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { usePresence } from '@/hooks/use-presence';
import { scrollToFirstError, type FieldErrors } from '@/components/common/form';
import { usePinGate } from '@/components/common/PinGate';
import { ordersStore } from '@/lib/orders-store';
import { useCollection } from '@/lib/collection';
import { ACTION_DONE, availableActions, ruleOf, type OrderActionId } from '@/lib/order-flow/rules';
import { notify } from '@/lib/notify';
import type { Actor } from '@/lib/order-flow/steps';
import type { ActionFormProps, ActionOutcome } from './action-form';
import * as D from './delivery-forms';
import * as M from './money-forms';

/** The form shown for each action (refusal, return and exchange open the return window instead). */
const FORMS: Partial<Record<OrderActionId, React.FC<ActionFormProps>>> = {
  confirm: D.ConfirmForm,
  send_confirmation: D.SendConfirmationForm,
  process: D.ProcessForm,
  ship: D.ShipForm,
  deliver: D.DeliverForm,
  cancel: D.CancelForm,
  lost: D.LostForm,
  reopen: D.ReopenForm,
  confirm_transfer: M.ConfirmTransferForm,
  remind_transfer: M.RemindTransferForm,
  switch_cod: M.SwitchCodForm,
  request_prepay: M.RequestPrepayForm,
  refund: M.RefundForm,
  compensation: M.CompensationForm,
};

export interface ActionRequest {
  orderId: string;
  action: OrderActionId;
}

function Body({ request, closing, onClose }: { request: ActionRequest; closing: boolean; onClose: () => void }) {
  const [orders] = useCollection(ordersStore);
  const order = orders.find((o) => o.id === request.orderId);
  // The server's copy of the step (its label and whether it needs a manager's code), else the local table.
  const rule = (order && availableActions(order).find((a) => a.rule.id === request.action)?.rule) || ruleOf(request.action);
  const Form = FORMS[request.action];
  const runRef = useRef<((actor: Actor) => ActionOutcome | Promise<ActionOutcome>) | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  // A ref, not the state: a quick second click runs before the disabled button re-renders.
  const running = useRef(false);
  const pin = usePinGate();

  const save = () =>
    pin.guard(rule.needsPin, rule.label, async (actor) => {
      const run = runRef.current;
      if (!run || running.current) return;
      running.current = true;
      setBusy(true);
      let out: ActionOutcome;
      try {
        out = await run(actor);
      } catch (e) {
        out = e instanceof Error ? e.message : 'تعذّر تنفيذ الإجراء.';
      } finally {
        running.current = false;
        setBusy(false);
      }
      if (!out) {
        notify.success(ACTION_DONE[request.action], { description: order?.orderNumber });
        return onClose();
      }
      setErrors(typeof out === 'string' ? { form: out } : out);
      scrollToFirstError();
    });

  return (
    <>
      <header className="p-4 border-b border-[#DEE0ED] bg-[#F1F2F8] flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[#252943]">{rule.label}</h3>
          {order && <p className="text-[11px] text-[#252943] font-mono">{order.orderNumber}</p>}
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={closing}
          aria-label="إغلاق"
          className="motion-micro w-8 h-8 rounded-icon bg-white border border-[#33A4FA] flex items-center justify-center text-[#252943] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </header>
      <div className="p-4 overflow-y-auto">
        {order && Form ? <Form order={order} errors={errors} runRef={runRef} /> : <p className="text-xs text-[#252943]">هذا الطلب غير موجود.</p>}
      </div>
      <footer className="px-4 py-3 border-t border-[#DEE0ED] bg-[#F1F2F8] flex justify-between gap-2">
        <button
          type="button"
          onClick={onClose}
          disabled={closing}
          className="motion-micro motion-press px-4 py-2 rounded-control text-xs font-bold bg-white border border-[#33A4FA] text-[#252943] cursor-pointer"
        >
          إلغاء
        </button>
        <button
          type="button"
          onClick={save}
          disabled={closing || !order || busy}
          className={
            rule.tone === 'danger'
              ? 'motion-micro motion-press px-4 py-2 rounded-control text-xs font-bold bg-[#252943] text-white cursor-pointer'
              : 'motion-micro motion-press px-4 py-2 rounded-control text-xs font-bold bg-[#3A4EFB] text-white hover:bg-[#33A4FA] cursor-pointer'
          }
        >
          {rule.label}
        </button>
      </footer>
      {pin.dialog}
    </>
  );
}

/** One floating window for every order action; the form inside depends on the action. */
export function OrderActionDialog({ request, onClose }: { request: ActionRequest | null; onClose: () => void }) {
  const presence = usePresence(request);
  if (!presence.mounted) return null;
  return (
    <ModalOverlay>
      <div data-state={presence.state} className="motion-backdrop fixed inset-0 bg-[#33A4FA]/40 flex items-center justify-center p-4 z-[100] backdrop-blur-sm" role="presentation">
        <div
          role="dialog"
          aria-modal="true"
          dir="rtl"
          data-state={presence.state}
          className="motion-dialog bg-white rounded-surface border border-[#DEE0ED] shadow-2xl max-w-lg w-full max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden"
        >
          <Body key={`${presence.value.orderId}-${presence.value.action}`} request={presence.value} closing={presence.state === 'closed'} onClose={onClose} />
        </div>
      </div>
    </ModalOverlay>
  );
}

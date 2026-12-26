import { countWords } from '@/lib/count-words';
import { useRef, useState } from 'react';
import { X } from 'lucide-react';
import { cn } from 'cn';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { usePresence } from '@/hooks/use-presence';
import { FieldError } from '@/components/common/form';
import type { ActionResult } from '@/components/data-table';
import { currentActor } from '@/components/common/PinGate';
import { availableActions, ruleOf, type OrderActionId } from '@/lib/order-flow/rules';
import { errorMessage } from '@/lib/api/client';
import * as engine from '@/lib/order-flow/steps';
import { moneySummary } from '@/lib/order-flow/ledger';
import type { FullOrder } from '@/types';
import { CANCEL_REASONS, ReasonField } from './delivery-forms';

/**
 * The simple steps that can run on many orders at once. Steps that need details per order
 * (refusal, return, exchange, lost, a lower amount on delivery, refunds, reopening) are never here:
 * they open from the order's own page.
 */
const BULK_STEPS: { id: OrderActionId; label: string; hint: string }[] = [
  { id: 'confirm', label: 'تأكيد الطلب', hint: 'تُحجز القطع من المخزون. الطلب الذي لا يكفيه المخزون لا يُؤكَّد.' },
  { id: 'send_confirmation', label: 'إرسال رسالة التأكيد عبر واتساب', hint: 'تُرسل رسالة التأكيد للطلبات الجديدة.' },
  { id: 'remind_transfer', label: 'تذكير العميل بالتحويل', hint: 'للطلبات التي تنتظر تحويلًا لم يصل.' },
  { id: 'process', label: 'بدء التجهيز', hint: 'للطلبات المؤكدة التي وصل تحويلها ومخزونها متوفر.' },
  { id: 'deliver', label: 'تم التوصيل (بالمبلغ كاملًا)', hint: 'يُسجَّل أن المندوب حصّل المبلغ المطلوب كاملًا. التوصيل بمبلغ أقل يكون من صفحة الطلب.' },
  { id: 'cancel', label: 'إلغاء قبل الشحن', hint: 'سبب واحد لكل الطلبات، وتعود القطع إلى المخزون.' },
];

/** Why an order is left out of a step: its status does not allow it, or what blocks it. */
function skipReason(o: FullOrder, id: OrderActionId): string | undefined {
  const found = availableActions(o).find((a) => a.rule.id === id);
  if (!found) return `الطلب «${o.deliveryStatusLabel}»، و«${ruleOf(id).label}» غير متاح له.`;
  return found.blocked;
}

function run(o: FullOrder, id: OrderActionId, reason: string): Promise<string | undefined> {
  const actor = currentActor();
  switch (id) {
    case 'confirm':
      return engine.confirmOrder(o.id, { allowShortage: false }, actor);
    case 'send_confirmation':
      return engine.sendConfirmation(o.id, actor);
    case 'remind_transfer':
      return engine.remindTransfer(o.id, actor);
    case 'process':
      return engine.startProcessing(o.id, actor);
    case 'deliver':
      return engine.markDelivered(o.id, { collected: moneySummary(o).dueOnDelivery }, actor);
    case 'cancel':
      return engine.cancelOrder(o.id, { reason }, actor);
    default:
      return Promise.resolve('هذه الخطوة لا تكون لعدة طلبات معًا.');
  }
}

interface BulkStatusDialogProps {
  orders: FullOrder[] | null;
  onClose: () => void;
  onDone: (result: ActionResult) => void;
}

function Body({ orders, closing, busyRef, onClose, onDone }: { orders: FullOrder[]; closing: boolean; busyRef: { current: boolean } } & Omit<BulkStatusDialogProps, 'orders'>) {
  const counts = Object.fromEntries(BULK_STEPS.map((s) => [s.id, orders.filter((o) => !skipReason(o, s.id)).length])) as Record<OrderActionId, number>;
  const [step, setStep] = useState<OrderActionId | undefined>(BULK_STEPS.find((s) => counts[s.id] > 0)?.id);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();
  const picked = BULK_STEPS.find((s) => s.id === step);

  const [busy, setBusy] = useState(false);
  // A ref, not the state: a quick second click runs before the disabled button re-renders.
  const running = useRef(false);

  const save = async () => {
    if (running.current) return;
    if (!picked) return setError('اختر الخطوة التي تريد تطبيقها.');
    if (picked.id === 'cancel' && !reason.trim()) return setError('اختر سبب الإلغاء.');
    running.current = true;
    busyRef.current = true;
    setBusy(true);
    const result: ActionResult = { title: picked.label, succeeded: [], failed: [] };
    // Each order goes through the engine on its own and is checked again right before it changes.
    // An unexpected error on one order is that order's reason; the window is always freed.
    try {
      for (const o of orders) {
        let why: string | undefined;
        try {
          why = skipReason(o, picked.id) ?? (await run(o, picked.id, reason.trim()));
        } catch (e) {
          why = errorMessage(e);
        }
        if (why) result.failed.push({ id: o.id, label: o.orderNumber, reason: why });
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
          <h3 id="bulk-status-title" className="text-sm font-bold text-[var(--c-text)]">
            تغيير حالة {countWords(orders.length, 'order', true)}
          </h3>
          <p className="text-[11px] text-[var(--c-text-2)]">تُطبَّق الخطوة على الطلبات التي تسمح حالتها بها فقط، والباقي يبقى كما هو.</p>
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
        <div role="radiogroup" aria-label="الخطوة" className="space-y-1.5">
          {BULK_STEPS.map((s) => {
            const n = counts[s.id];
            const on = step === s.id;
            return (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={n === 0}
                onClick={() => {
                  setStep(s.id);
                  setError(undefined);
                }}
                className={cn(
                  'motion-micro w-full text-right rounded-container border p-3 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50',
                  on ? 'bg-[var(--c-brand)] border-transparent text-[var(--c-on-brand)]' : 'bg-[var(--c-surface)] border-[var(--c-line)] text-[var(--c-text)]',
                )}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="font-bold">{s.label}</span>
                  <span
                    className={cn(
                      'px-2 py-0.5 rounded-badge text-[11px] font-bold',
                      on ? 'bg-[var(--c-surface)] text-[var(--c-text)]' : 'bg-[var(--c-brand-soft)] text-[var(--c-text-2)]',
                    )}
                  >
                    {n} من {orders.length}
                  </span>
                </span>
                <span className={cn('block mt-1 text-[11px]', on ? 'text-white/90' : 'text-[var(--c-muted)]')}>{s.hint}</span>
              </button>
            );
          })}
        </div>
        {step === 'cancel' && <ReasonField label="لماذا تُلغى الطلبات؟" options={CANCEL_REASONS} value={reason} onChange={setReason} />}
        <FieldError message={error} />
        <p className="text-[var(--c-text-2)]">الرفض والمرتجع والاستبدال والشحنة المفقودة ورد المبالغ تكون من صفحة كل طلب، لأن لكل طلب قطعه ومبالغه.</p>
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
          disabled={closing || busy || !picked}
          className={cn(
            'motion-micro motion-press px-4 py-2 rounded-control text-xs font-bold cursor-pointer disabled:opacity-50',
            step === 'cancel' ? 'bg-rose-600 text-white' : 'bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)]',
          )}
        >
          {picked ? `تطبيق على ${countWords(counts[picked.id], 'order', true)}` : 'تطبيق'}
        </button>
      </footer>
    </>
  );
}

/** Applies one simple step to many selected orders; orders whose status does not allow it are listed with the reason. */
export function BulkStatusDialog({ orders, onClose, onDone }: BulkStatusDialogProps) {
  const presence = usePresence(orders);
  const busyRef = useRef(false);
  if (!presence.mounted) return null;
  return (
    <ModalOverlay onClose={() => !busyRef.current && onClose()}>
      <div data-state={presence.state} className="motion-backdrop fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 z-[100] backdrop-blur-sm" role="presentation">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="bulk-status-title"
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

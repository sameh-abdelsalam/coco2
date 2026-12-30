import { useRef, useState } from 'react';
import { X } from 'lucide-react';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { usePresence } from '@/hooks/use-presence';
import { Chips, Field, FieldError, inputCls } from '@/components/common/form';
import { usePinGate } from '@/components/common/PinGate';
import type { Actor } from '@/lib/order-flow/steps';
import { refundCustomer } from '@/lib/order-flow/steps';
import { settleReturnCase } from '@/lib/api/returns-api';
import { refundChannels } from '@/lib/order-flow/payment-options';
import { formatMoney } from '@/lib/money';
import { canRecordCaseRefund, customerBalance, type ReturnCase } from '@/lib/returns-store';
import { MoneyInput } from '@/components/shipping/ShippingPolicies';
import { notify } from '@/lib/notify';

/** What opens the window: pay the customer back, or record money the customer paid. */
export interface CaseMoneyRequest {
  c: ReturnCase;
  mode: 'refund' | 'collect';
}

function Body({ request, closing, busy, onClose }: { request: CaseMoneyRequest; closing: boolean; busy: { current: boolean }; onClose: () => void }) {
  const { c, mode } = request;
  const amount = Math.abs(customerBalance(c));
  const channels = refundChannels();
  const [channel, setChannel] = useState(channels[0]);
  const [to, setTo] = useState(c.customerPhone);
  const [reference, setReference] = useState('');
  const [fee, setFee] = useState<number | undefined>();
  const [error, setError] = useState<string>();
  const pin = usePinGate();
  const refund = mode === 'refund';

  // One write at a time: a second click while the first is on its way would refund or collect twice.
  const [saving, setSaving] = useState(false);

  const run = async (actor: Actor) => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    // A case linked to an order records the money in the order's ledger, so every page shows the same numbers.
    // A refund is the order step (it also marks the order's cases refunded).
    let failed: string | undefined;
    try {
      if (refund) {
        if (canRecordCaseRefund(c)) failed = await refundCustomer(c.orderId!, { channel, to, reference, fee }, actor);
        else failed = 'هذه الحالة غير مرتبطة بطلب، فلا يمكن تسجيل رد المبلغ من هنا. يبقى المبلغ مستحقًا للعميل حتى يُسجَّل الرد على طلب مرتبط.';
      } else failed = await settleReturnCase(c, 'collect', { amount, channel, reference });
    } finally {
      busy.current = false;
      setSaving(false);
    }
    if (failed) return setError(failed);
    notify.success(refund ? 'تم رد المبلغ للعميل' : 'تم التحصيل من العميل', { description: `${formatMoney(amount)} - ${c.orderNumber}` });
    onClose();
  };

  const save = () => {
    if (refund && !canRecordCaseRefund(c)) return setError('هذه الحالة غير مرتبطة بطلب، فلا يمكن تسجيل رد المبلغ من هنا. يبقى المبلغ مستحقًا للعميل حتى يُسجَّل الرد على طلب مرتبط.');
    if (refund && !to.trim()) return setError('اكتب الرقم أو الحساب الذي رددت إليه المبلغ.');
    // Refunds need the owner's PIN when an employee uses the dashboard.
    pin.guard(refund, 'رد المبلغ للعميل', run);
  };

  return (
    <>
      <header className="p-4 border-b border-[var(--c-line)] bg-[var(--c-brand-soft)] flex items-center justify-between gap-3">
        <div>
          <h3 id="case-money-title" className="text-sm font-bold text-[var(--c-text)]">
            {refund ? 'رد المبلغ للعميل' : 'تسجيل مبلغ محصّل من العميل'}
          </h3>
          <p className="text-[11px] text-[var(--c-text-2)] font-mono">{c.orderNumber}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={closing || saving}
          aria-label="إغلاق"
          className="motion-micro w-8 h-8 rounded-icon bg-[var(--c-surface)] border border-[var(--c-line-strong)] flex items-center justify-center text-[var(--c-text)] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </header>
      <div className="p-4 overflow-y-auto space-y-3 text-xs">
        <div className="rounded-container bg-[var(--c-brand-soft)] text-[var(--c-brand)] p-3 text-center">
          <span className="block font-bold text-base">{formatMoney(amount)}</span>
          <span className="block">{refund ? 'يُرد المبلغ كاملًا مرة واحدة' : 'نصيب العميل من الشحن وأي مبلغ إضافي'}</span>
        </div>
        <Chips label={refund ? 'طريقة الرد' : 'كيف دفع العميل؟'} options={channels.map((x) => ({ id: x, label: x }))} value={channel} onChange={setChannel} />
        {refund && (
          <Field label="الرقم أو الحساب المرسَل إليه">
            <input value={to} onChange={(e) => setTo(e.target.value)} dir="ltr" className={inputCls} />
          </Field>
        )}
        <Field label="رقم العملية (اختياري)">
          <input value={reference} onChange={(e) => setReference(e.target.value)} dir="ltr" className={inputCls} />
        </Field>
        {refund && (
          <Field label="رسوم التحويل على المتجر (اختياري)" hint="ما دفعه المتجر لإرسال المبلغ. العميل يستلم المبلغ كاملًا." className="max-w-xs">
            <MoneyInput value={fee} onChange={setFee} label="رسوم التحويل" />
          </Field>
        )}
        <FieldError message={error} />
      </div>
      <footer className="px-4 py-3 border-t border-[var(--c-line)] bg-[var(--c-brand-soft)] flex justify-between gap-2">
        <button
          type="button"
          onClick={onClose}
          disabled={closing || saving}
          className="motion-micro motion-press px-4 py-2 rounded-control text-xs font-bold bg-[var(--c-surface)] border border-[var(--c-line-strong)] text-[var(--c-text)] cursor-pointer"
        >
          إلغاء
        </button>
        <button
          type="button"
          onClick={save}
          disabled={closing || saving}
          className="motion-micro motion-press px-4 py-2 rounded-control text-xs font-bold bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] cursor-pointer"
        >
          {refund ? 'تسجيل الرد' : 'تسجيل التحصيل'}
        </button>
      </footer>
      {pin.dialog}
    </>
  );
}

/** Settles a case's money from the returns page: a refund to the customer, or money collected from them. */
export function CaseMoneyDialog({ request, onClose }: { request: CaseMoneyRequest | null; onClose: () => void }) {
  const presence = usePresence(request);
  // While it saves the window stays, so a refusal is always read.
  const busy = useRef(false);
  if (!presence.mounted) return null;
  return (
    <ModalOverlay onClose={() => !busy.current && onClose()}>
      <div data-state={presence.state} className="motion-backdrop fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 z-[100] backdrop-blur-sm" role="presentation">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="case-money-title"
          dir="rtl"
          data-state={presence.state}
          className="motion-dialog bg-[var(--c-surface)] rounded-surface border border-[var(--c-line)] shadow-2xl max-w-md w-full max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden"
        >
          <Body request={presence.value} closing={presence.state === 'closed'} busy={busy} onClose={onClose} />
        </div>
      </div>
    </ModalOverlay>
  );
}

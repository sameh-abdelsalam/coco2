import { useState } from 'react';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { usePresence } from '@/hooks/use-presence';
import { Chips, Field, FieldError, inputCls, type FieldErrors } from '@/components/common/form';
import { currentActor } from '@/components/common/PinGate';
import { collectionsStore, type CollectionItem } from '@/lib/collections-store';
import { recordRemittance } from '@/lib/order-flow/engine';
import { formatMoney } from '@/lib/money';

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Records money handed over by a carrier for the selected orders: what arrived, the fees, and the
 * reference. When less arrived than expected the merchant decides whether the gap is extra fees or
 * money to claim from the carrier (kept visible as "short"). Each order's money ledger gets its line.
 */
export function RemitDialog({ items, onClose, onDone }: { items: CollectionItem[] | null; onClose: () => void; onDone: () => void }) {
  const presence = usePresence(items);
  if (!presence.mounted) return null;
  return (
    <ModalOverlay>
      <div data-state={presence.state} className="motion-backdrop fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 font-['flat-jooza'] z-[100] backdrop-blur-sm" role="presentation">
        <div role="dialog" aria-modal="true" dir="rtl" data-state={presence.state} className="motion-dialog bg-white rounded-surface border border-[#C5CED9] shadow-2xl max-w-md w-full overflow-hidden">
          <Body items={presence.value} closing={presence.state === 'closed'} onClose={onClose} onDone={onDone} />
        </div>
      </div>
    </ModalOverlay>
  );
}

function Body({ items, closing, onClose, onDone }: { items: CollectionItem[]; closing: boolean; onClose: () => void; onDone: () => void }) {
  const gross = items.reduce((s, c) => s + c.amount, 0);
  const expectedFees = items.reduce((s, c) => s + c.fees, 0);
  const [received, setReceived] = useState(String(gross - expectedFees));
  const [fees, setFees] = useState(String(expectedFees));
  const [ref, setRef] = useState('');
  const [gapIs, setGapIs] = useState<'fees' | 'claim'>('claim');
  const [errors, setErrors] = useState<FieldErrors>({});
  const r = Number(received) || 0;
  const f = Number(fees) || 0;
  const gap = Math.round(gross - r - f);

  const save = () => {
    const e: FieldErrors = {};
    if (!(r > 0)) e.received = 'اكتب المبلغ الذي وصلك.';
    if (r + f > gross) e.received = `المبلغ والرسوم أكبر من المحصَّل (${formatMoney(gross)}).`;
    setErrors(e);
    if (Object.keys(e).length) return;
    const actor = currentActor();
    const totalFees = gapIs === 'fees' ? f + Math.max(gap, 0) : f;
    for (const c of items) {
      // Fees and any missing money are split over the orders by their amount.
      const share = gross ? c.amount / gross : 0;
      const fee = Math.round(totalFees * share);
      const short = gapIs === 'claim' && gap > 0 ? Math.round(gap * share) : 0;
      collectionsStore.update(c.id, { status: short > 0 ? 'short' : 'remitted', fees: fee, shortAmount: short || undefined, remittedAt: today(), remittanceRef: ref.trim() || undefined })
      if (c.orderId) recordRemittance(c.orderId, { amount: c.amount - short, fee, reference: ref.trim() || undefined }, actor);
    }
    onDone();
  };

  return (
    <>
      <header className="p-4 border-b border-[#C5CED9] bg-[#F1F4F7]">
        <h3 className="text-sm font-bold text-[#17212F]">تسجيل توريد {items.length} طلب</h3>
        <p className="text-[11px] text-[#526174]">
          من {[...new Set(items.map((c) => c.holder))].join('، ')}، والمحصَّل من العملاء {formatMoney(gross)}
        </p>
      </header>
      <div className="p-4 space-y-3 text-xs">
        <Field label="المبلغ الذي وصلك" error={errors.received}>
          <input value={received} onChange={(e) => setReceived(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" className={inputCls} autoFocus />
        </Field>
        <Field label="الرسوم التي خصمتها الجهة">
          <input value={fees} onChange={(e) => setFees(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" className={inputCls} />
        </Field>
        {gap > 0 && (
          <div className="rounded-container bg-amber-50 p-3 space-y-2">
            <p className="font-bold text-amber-800">ينقص {formatMoney(gap)} عن المتوقع. ما هذا الفرق؟</p>
            <Chips
              label="الفرق"
              options={[
                { id: 'claim', label: 'مبلغ ناقص، سأطالب الشركة' },
                { id: 'fees', label: 'رسوم إضافية' },
              ]}
              value={gapIs}
              onChange={(v) => setGapIs(v as 'fees' | 'claim')}
            />
          </div>
        )}
        <Field label="رقم التحويل أو الإيصال (اختياري)">
          <input value={ref} onChange={(e) => setRef(e.target.value)} dir="ltr" className={inputCls} />
        </Field>
        <FieldError message={errors.form} />
      </div>
      <footer className="px-4 py-3 border-t border-[#C5CED9] bg-[#F1F4F7] flex justify-between gap-2">
        <button type="button" onClick={onClose} disabled={closing} className="motion-micro motion-press px-4 py-2 rounded-control text-xs font-bold bg-white border border-[#C5CED9] text-[#17212F] cursor-pointer">
          إلغاء
        </button>
        <button type="button" onClick={save} disabled={closing} className="motion-micro motion-press px-4 py-2 rounded-control text-xs font-bold bg-[#00A844] text-white hover:bg-[#008F3A] cursor-pointer">
          تأكيد التوريد
        </button>
      </footer>
    </>
  );
}

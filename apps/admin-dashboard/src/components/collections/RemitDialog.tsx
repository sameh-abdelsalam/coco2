import { useState } from 'react';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { usePresence } from '@/hooks/use-presence';
import { Chips, Field, FieldError, inputCls, type FieldErrors } from '@/components/common/form';
import { currentActor } from '@/components/common/PinGate';
import { collectionsStore, type CollectionItem } from '@/lib/collections-store';
import { recordRemittance } from '@/lib/order-flow/engine';
import { formatMoney } from '@/lib/money';
import { ordersStore } from '@/lib/orders-store';
import { carrierCharges } from '@/lib/order-flow/payment-options';
import { notify } from '@/lib/notify';
import { remitCollections } from '@/lib/api/collections-api';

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

  const save = async () => {
    const e: FieldErrors = {};
    if (!(r > 0)) e.received = 'اكتب المبلغ الذي وصلك.';
    if (r + f > gross) e.received = `المبلغ والرسوم أكبر من المحصَّل (${formatMoney(gross)}).`;
    setErrors(e);
    if (Object.keys(e).length) return;
    const actor = currentActor();
    const totalFees = gapIs === 'fees' ? f + Math.max(gap, 0) : f;
    const error = await remitCollections(items.map((c) => c.id), r, totalFees, ref.trim(), () => {
      for (const c of items) {
        // Fees and any missing money are split over the orders by their amount.
        const share = gross ? c.amount / gross : 0;
        const fee = Math.round(totalFees * share);
        const short = gapIs === 'claim' && gap > 0 ? Math.round(gap * share) : 0;
        collectionsStore.update(c.id, { status: short > 0 ? 'short' : 'remitted', fees: fee, shortAmount: short || undefined, remittedAt: today(), remittanceRef: ref.trim() || undefined })
        if (c.orderId) recordRemittance(c.orderId, { amount: c.amount - short, fee, reference: ref.trim() || undefined }, actor);
      }
    });
    if (error) return void notify.error('تعذّر تسجيل التوريد', { description: error });
    if (gapIs === 'claim' && gap > 0) notify.warning(`تم التوريد، وينقص ${formatMoney(gap)}`, { description: 'المبلغ الناقص قيد المطالبة في صفحة التحصيلات.' });
    else notify.success(`تم تسجيل توريد ${items.length} طلب`, { description: `وصل ${formatMoney(r)}` });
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
        <Field label="الرسوم التي خصمتها الجهة" hint="ما أخذته شركة الشحن أو المندوب من المبلغ المحصَّل قبل أن يورّد لك الباقي.">
          <input value={fees} onChange={(e) => setFees(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" className={inputCls} />
        </Field>
        <FeesBreakdown items={items} />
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

/**
 * Why the expected fees are what they are, from each company's settings in shipping management:
 * the shipping cost (only when the company takes it from the cash), pickup per shipment, and the
 * collection fee. Store couriers have no fees unless the merchant types them.
 */
function FeesBreakdown({ items }: { items: CollectionItem[] }) {
  const parts = { shipping: 0, pickup: 0, collection: 0 };
  let deducts = false;
  for (const c of items) {
    const o = c.orderId ? ordersStore.get(c.orderId) : undefined;
    if (!o || c.holderType !== 'company') continue;
    const ch = carrierCharges(o.carrier, o.customerGovernorate ?? o.customerCity, o.customerArea, c.amount);
    parts.collection += ch.collection;
    if (ch.billing === 'deduct') {
      deducts = true;
      parts.shipping += ch.shipping;
      parts.pickup += ch.pickup;
    }
  }
  const rows = [
    { label: 'مصاريف الشحن', value: parts.shipping, note: 'سعر الشحن على الشركة لمحافظة أو منطقة كل طلب' },
    { label: 'رسوم الاستلام من المتجر', value: parts.pickup, note: 'عندما تكون الرسوم لكل شحنة' },
    { label: 'رسوم التحصيل', value: parts.collection, note: 'نسبة من المبلغ و/أو مبلغ لكل طلب' },
  ].filter((r) => r.value > 0);
  if (rows.length === 0) return <p className="text-[11px] text-[#68778A]">لا توجد رسوم متوقعة حسب إعدادات الجهة. إذا خصمت شيئًا فاكتبه في الخانة.</p>;
  return (
    <div className="rounded-container bg-[#F7F9FB] border border-[#E1E7EE] p-3 space-y-1.5">
      <span className="block text-[11px] font-bold text-[#526174] pb-1 border-b border-[#00A844]/30">الرسوم المتوقعة حسب إعدادات الشركة في إدارة الشحن</span>
      {rows.map((r) => (
        <div key={r.label} className="flex items-start justify-between gap-3 border-b border-[#00A844]/15 last:border-b-0 pb-1.5 last:pb-0">
          <span>
            <span className="block font-bold text-[#17212F]">{r.label}</span>
            <span className="block text-[10px] text-[#68778A]">{r.note}</span>
          </span>
          <span className="font-bold text-[#17212F] whitespace-nowrap">{formatMoney(r.value)}</span>
        </div>
      ))}
      {!deducts && <p className="text-[10px] text-[#68778A]">مصاريف الشحن لا تُخصم هنا، لأن الشركة تُحاسَب من الرصيد المدفوع مقدمًا أو بفاتورة الشهر.</p>}
    </div>
  );
}

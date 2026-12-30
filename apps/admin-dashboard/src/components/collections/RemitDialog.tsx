import { countWords } from '@/lib/count-words';
import { DetailsTable } from '@/components/data-table';
import { useEffect, useState } from 'react';
import { useCollection } from '@/lib/collection';
import { refreshOrder } from '@/lib/api/orders-api';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { usePresence } from '@/hooks/use-presence';
import { Chips, Field, FieldError, decimalDigits, inputCls, type FieldErrors } from '@/components/common/form';
import { remitErrors, type CollectionItem } from '@/lib/collections-store';
import { formatMoney } from '@/lib/money';
import { ordersStore } from '@/lib/orders-store';
import { carrierCharges } from '@/lib/order-flow/payment-options';
import { notify } from '@/lib/notify';
import { remitCollections } from '@/lib/api/collections-api';

/**
 * Records money handed over by a carrier for the selected orders: what arrived, the fees, and the
 * reference. When less arrived than expected the merchant decides whether the gap is extra fees or
 * money to claim from the carrier (kept visible as "short"). Each order's money ledger gets its line.
 */
export function RemitDialog({ items, onClose, onDone }: { items: CollectionItem[] | null; onClose: () => void; onDone: () => void }) {
  const presence = usePresence(items);
  if (!presence.mounted) return null;
  return (
    <ModalOverlay onClose={onClose}>
      <div data-state={presence.state} className="motion-backdrop fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 z-[100] backdrop-blur-sm" role="presentation">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="remit-title"
          dir="rtl"
          data-state={presence.state}
          className="motion-dialog bg-[var(--c-surface)] rounded-surface border border-[var(--c-line)] shadow-2xl max-w-md w-full overflow-hidden"
        >
          <Body items={presence.value} closing={presence.state === 'closed'} onClose={onClose} onDone={onDone} />
        </div>
      </div>
    </ModalOverlay>
  );
}

/** Pounds to the piaster, without the tails a sum of decimals leaves. */
const piasters = (n: number) => Math.round(n * 100) / 100;

function Body({ items, closing, onClose, onDone }: { items: CollectionItem[]; closing: boolean; onClose: () => void; onDone: () => void }) {
  const gross = piasters(items.reduce((s, c) => s + c.amount, 0));
  const expectedFees = piasters(items.reduce((s, c) => s + c.fees, 0));
  const [received, setReceived] = useState(String(Math.max(0, piasters(gross - expectedFees))));
  const [fees, setFees] = useState(String(expectedFees));
  const [ref, setRef] = useState('');
  const [gapIs, setGapIs] = useState<'fees' | 'claim'>('claim');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const r = Number(received) || 0;
  const f = Number(fees) || 0;
  const gap = piasters(gross - r - f);

  const save = async () => {
    if (saving) return;
    const e: FieldErrors = remitErrors(gross, r, f);
    if (e.received === 'المبلغ والرسوم أكبر من المحصَّل.') e.received = `المبلغ والرسوم أكبر من المحصَّل (${formatMoney(gross)}).`;
    setErrors(e);
    if (Object.keys(e).length) return;
    const totalFees = gapIs === 'fees' ? piasters(f + Math.max(gap, 0)) : f;
    setSaving(true);
    const error = await remitCollections(
      items.map((c) => c.id),
      r,
      totalFees,
      ref.trim(),
    );
    setSaving(false);
    if (error) return void notify.error('تعذّر تسجيل التوريد', { description: error });
    if (gapIs === 'claim' && gap > 0) notify.warning(`تم التوريد، وينقص ${formatMoney(gap)}`, { description: 'المبلغ الناقص قيد المطالبة في صفحة التحصيلات.' });
    else notify.success(`تم تسجيل توريد ${countWords(items.length, 'order', true)}`, { description: `وصل ${formatMoney(r)}` });
    onDone();
  };

  return (
    <>
      <header className="p-4 border-b border-[var(--c-line)] bg-[var(--c-brand-soft)]">
        <h3 id="remit-title" className="text-sm font-bold text-[var(--c-text)]">
          تسجيل توريد {countWords(items.length, 'order', true)}
        </h3>
        <p className="text-[11px] text-[var(--c-text-2)]">
          من {[...new Set(items.map((c) => c.holder))].join('، ')}، والمحصَّل من العملاء {formatMoney(gross)}
        </p>
      </header>
      <div className="p-4 space-y-3 text-xs">
        <Field label="المبلغ الذي وصلك" error={errors.received}>
          <input value={received} onChange={(e) => setReceived(decimalDigits(e.target.value))} inputMode="decimal" className={inputCls} autoFocus />
        </Field>
        <Field label="الرسوم التي خصمتها الجهة" hint="ما أخذته شركة الشحن أو المندوب من المبلغ المحصَّل قبل أن يورّد لك الباقي." error={errors.fees}>
          <input value={fees} onChange={(e) => setFees(decimalDigits(e.target.value))} inputMode="decimal" className={inputCls} />
        </Field>
        <FeesBreakdown items={items} />
        {gap > 0 && (
          <div className="rounded-container bg-amber-50 p-3 space-y-2">
            <p className="font-bold text-amber-800">ينقص {formatMoney(gap)} عن المتوقع. ما هذا الفرق؟</p>
            <Chips
              label="الفرق"
              options={[
                { id: 'claim', label: 'المبلغ ناقص، وتُطالَب به الشركة' },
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
      <footer className="px-4 py-3 border-t border-[var(--c-line)] bg-[var(--c-brand-soft)] flex justify-between gap-2">
        <button
          type="button"
          onClick={onClose}
          disabled={closing}
          className="motion-micro motion-press px-4 py-2 rounded-control text-xs font-bold bg-[var(--c-surface)] border border-[var(--c-line-strong)] text-[var(--c-text)] cursor-pointer"
        >
          إلغاء
        </button>
        <button
          type="button"
          onClick={() => void save()}
          disabled={closing || saving}
          className="motion-micro motion-press px-4 py-2 rounded-control text-xs font-bold bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] cursor-pointer"
        >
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
  // The fees need each order's carrier and place: read the orders the dashboard has not read yet.
  const [orders] = useCollection(ordersStore);
  const ids = items
    .map((c) => c.orderId)
    .filter((id): id is string => !!id)
    .join('|');
  useEffect(() => {
    for (const id of ids ? ids.split('|') : []) if (!ordersStore.get(id)) void refreshOrder(id);
  }, [ids]);
  const parts = { shipping: 0, pickup: 0, collection: 0 };
  let deducts = false;
  for (const c of items) {
    const o = c.orderId ? orders.find((x) => x.id === c.orderId) : undefined;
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
  if (rows.length === 0) return <p className="text-[11px] text-[var(--c-muted)]">لا توجد رسوم متوقعة حسب إعدادات الجهة. إذا خصمت شيئًا فاكتبه في الخانة.</p>;
  return (
    <div className="space-y-1.5">
      <span className="block text-[11px] text-[var(--c-text-2)]">الرسوم المتوقعة حسب إعدادات الشركة في إدارة الشحن</span>
      <DetailsTable
        headers={['الرسم', 'سببه', 'المبلغ']}
        rows={rows.map((r) => [
          <span className="font-bold">{r.label}</span>,
          <span className="text-[11px] text-[var(--c-text-2)]">{r.note}</span>,
          <span className="font-bold whitespace-nowrap">{formatMoney(r.value)}</span>,
        ])}
      />
      {!deducts && <p className="text-[10px] text-[var(--c-muted)]">مصاريف الشحن لا تُخصم هنا، لأنها تُدفع للشركة بطريقة أخرى (حسب المحاسبة مع الشركة في إدارة الشحن).</p>}
    </div>
  );
}

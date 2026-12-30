import { useRef, useState } from 'react';
import { X } from 'lucide-react';
import { cn } from 'cn';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { usePresence } from '@/hooks/use-presence';
import { Field } from '@/components/common/form';
import { VariantTag } from '@/components/data-table';
import { MoneyInput } from '@/components/shipping/ShippingPolicies';
import { inspectReturnCase } from '@/lib/api/returns-api';
import { CONDITION_LABELS, inspectionSurcharge, type ItemCondition, type ReturnCase, type ReturnStatus } from '@/lib/returns-store';
import { notify } from '@/lib/notify';

/** What opens the window: the case, and the status it moves to once checked. */
export interface InspectRequest {
  c: ReturnCase;
  status: ReturnStatus;
}

function Body({ request, closing, busy, onClose }: { request: InspectRequest; closing: boolean; busy: { current: boolean }; onClose: () => void }) {
  const { c } = request;
  const [items, setItems] = useState(c.items.map((i) => ({ ...i })));
  const [surcharge, setSurcharge] = useState<number | undefined>(c.surcharge);
  // The customer never received a refused order, so only shipping damage applies to it.
  const conditions: ItemCondition[] = c.type === 'refusal' ? ['good', 'damaged'] : ['good', 'damaged', 'customer_damaged'];
  const customerDamage = items.some((i) => i.condition === 'customer_damaged');

  // One write at a time: a second click while the first is on its way would be refused as received already.
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    const error = await inspectReturnCase(c, items, inspectionSurcharge(items, surcharge), request.status);
    busy.current = false;
    setSaving(false);
    if (error) return void notify.error('تعذّر تسجيل وصول القطع', { description: error });
    const good = items.filter((i) => i.condition === 'good').reduce((s, i) => s + i.quantity, 0);
    const bad = items.reduce((s, i) => s + i.quantity, 0) - good;
    notify.success('تم استلام القطع المرتجعة', { description: `${c.orderNumber}: ${good} للمخزون${bad ? `، و${bad} للتوالف` : ''}` });
    onClose();
  };

  return (
    <>
      <header className="p-4 border-b border-[var(--c-line)] bg-[var(--c-brand-soft)] flex items-center justify-between gap-3">
        <div>
          <h3 id="inspect-return-title" className="text-sm font-bold text-[var(--c-text)]">
            استلام القطع المرتجعة وفحصها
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
        <p className="text-[var(--c-text-2)]">حدد حالة كل قطعة كما وصلت. السليمة ترجع إلى المخزون الآن، والتالفة تُسجَّل في صفحة التوالف.</p>
        {items.map((i, k) => (
          <div key={k} className="rounded-container border border-[var(--c-line)] p-3 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-[var(--c-text)]">
                {i.quantity} × {i.name}
              </span>
              {i.variant && <VariantTag name={i.variant} />}
            </div>
            <div role="radiogroup" aria-label={`حالة ${i.name}`} className="flex flex-wrap gap-1.5">
              {conditions.map((cnd) => (
                <button
                  key={cnd}
                  type="button"
                  role="radio"
                  aria-checked={i.condition === cnd}
                  onClick={() => setItems((prev) => prev.map((x, j) => (j === k ? { ...x, condition: cnd } : x)))}
                  className={cn(
                    'motion-micro px-3 py-1.5 rounded-control text-xs font-bold border cursor-pointer',
                    i.condition === cnd
                      ? cnd === 'good'
                        ? 'bg-[var(--c-brand)] text-[var(--c-on-brand)] border-transparent'
                        : 'bg-rose-600 text-white border-transparent'
                      : 'bg-[var(--c-surface)] text-[var(--c-text)] border-[var(--c-line)]',
                  )}
                >
                  {CONDITION_LABELS[cnd]}
                </button>
              ))}
            </div>
          </div>
        ))}
        {customerDamage && (
          <Field label="مبلغ إضافي على العميل بسبب التلف" hint="اتركه فارغًا إذا لن تطبق زيادة." className="max-w-xs">
            <MoneyInput value={surcharge} onChange={setSurcharge} label="مبلغ إضافي على العميل" />
          </Field>
        )}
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
          تأكيد الاستلام
        </button>
      </footer>
    </>
  );
}

/** Confirms that a case's pieces arrived, with the final condition of each piece. */
export function InspectReturnDialog({ request, onClose }: { request: InspectRequest | null; onClose: () => void }) {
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
          aria-labelledby="inspect-return-title"
          dir="rtl"
          data-state={presence.state}
          className="motion-dialog bg-[var(--c-surface)] rounded-surface border border-[var(--c-line)] shadow-2xl max-w-lg w-full max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden"
        >
          <Body request={presence.value} closing={presence.state === 'closed'} busy={busy} onClose={onClose} />
        </div>
      </div>
    </ModalOverlay>
  );
}

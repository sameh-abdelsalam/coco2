import { cn } from 'cn';
import { Chips, FieldError, integerDigits, smallInputCls } from '@/components/common/form';
import { CONDITION_LABELS, type ItemCondition } from '@/lib/returns-store';
import { formatMoney } from '@/lib/money';
import { ReplacementPicker } from './ReplacementPicker';
import type { ReturnWizard } from './use-return-wizard';

/**
 * Step 3: which pieces come back, how many and in what condition. A refusal brings back the whole
 * order, so only the condition can change. An exchange also picks what is sent instead, from any
 * product, and shows the price difference.
 */
export function WizardItemsStep({ w }: { w: ReturnWizard }) {
  if (w.lines.length === 0) return <p className="text-xs text-[var(--c-muted)] text-center py-3">لا توجد قطع في هذا الطلب.</p>;
  const refusal = w.type === 'refusal';
  const exchange = w.type === 'exchange' && !w.existing;
  // The customer never received a refused order, so only shipping damage applies to it.
  const conditions: ItemCondition[] = refusal ? ['good', 'damaged'] : ['good', 'damaged', 'customer_damaged'];
  const full = w.lines.every((l) => l.include && l.quantity === l.ordered);
  return (
    <div className="space-y-2">
      {refusal && <p className="text-[11px] text-[var(--c-text-2)]">في رفض الاستلام يرجع الطلب كله. حدد حالة كل قطعة فقط.</p>}
      {w.type === 'return' && !w.existing && (
        <Chips
          label="نوع المرتجع"
          options={[
            { id: 'full', label: 'مرتجع كامل (كل القطع)' },
            { id: 'partial', label: 'مرتجع جزئي (قطع محددة)' },
          ]}
          value={full ? 'full' : 'partial'}
          onChange={(v) => w.setLines((prev) => prev.map((l) => (v === 'full' ? { ...l, include: true, quantity: l.ordered } : { ...l, include: false })))}
        />
      )}
      {w.lines.map((l, i) => (
        <div
          key={i}
          className={cn(
            'p-2.5 rounded-container border space-y-2',
            l.include ? 'bg-[var(--c-surface-2)] border-[var(--c-brand)]/30' : 'bg-[var(--c-surface-2)] border-[var(--c-line)]',
          )}
        >
          <div className="grid grid-cols-[auto_1fr] sm:grid-cols-[auto_1fr_6rem_auto] gap-3 items-center">
            <input
              type="checkbox"
              checked={l.include}
              disabled={refusal}
              onChange={(e) => w.updateLine(i, { include: e.target.checked })}
              aria-label={`إرجاع ${l.name}`}
              className="w-4 h-4 accent-[var(--c-brand)] cursor-pointer disabled:cursor-not-allowed"
            />
            <span className="text-xs">
              <span className="font-bold text-[var(--c-text)]">{l.name}</span>
              {l.variant && <span className="text-[var(--c-text-2)]"> - {l.variant}</span>}
              <span className="text-[var(--c-muted)]"> (في الطلب {l.ordered})</span>
            </span>
            <input
              value={String(l.quantity)}
              onChange={(e) => w.updateLine(i, { quantity: Math.min(Number(integerDigits(e.target.value)) || 0, l.ordered) })}
              disabled={!l.include || refusal}
              inputMode="numeric"
              aria-label={`الكمية الراجعة من ${l.name}`}
              className={cn(smallInputCls, 'disabled:bg-[var(--c-brand-soft)]')}
            />
            <div role="radiogroup" aria-label={`حالة ${l.name}`} className="flex flex-wrap gap-1">
              {conditions.map((cnd) => (
                <button
                  key={cnd}
                  type="button"
                  role="radio"
                  aria-checked={l.condition === cnd}
                  disabled={!l.include}
                  onClick={() => w.updateLine(i, { condition: cnd })}
                  className={cn(
                    'motion-micro px-3 py-1.5 rounded-control text-xs font-bold border cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
                    l.condition === cnd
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
          {exchange && l.include && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
              <span className="text-[11px] font-bold text-[var(--c-text-2)] shrink-0">يُرسل بدلًا منها (اضغط لاختيار مقاس أو لون آخر)</span>
              <ReplacementPicker
                value={`${l.newName}${l.newVariant ? ` - ${l.newVariant}` : ''}`}
                onPick={(p) => w.updateLine(i, { newName: p.name, newVariant: p.variant, newPrice: p.price, newStock: p.stock })}
              />
              <span
                className={cn(
                  'text-[11px] font-bold shrink-0',
                  l.newPrice > l.unitPrice ? 'text-amber-700' : l.newPrice < l.unitPrice ? 'text-[var(--c-brand)]' : 'text-[var(--c-text-2)]',
                )}
              >
                {l.newPrice === l.unitPrice
                  ? 'نفس السعر'
                  : l.newPrice > l.unitPrice
                    ? `أغلى بمبلغ ${formatMoney((l.newPrice - l.unitPrice) * l.quantity)}`
                    : `أرخص بمبلغ ${formatMoney((l.unitPrice - l.newPrice) * l.quantity)}`}
              </span>
            </div>
          )}
        </div>
      ))}
      {exchange && <p className="text-[11px] text-[var(--c-muted)]">عند الحفظ يُنشأ طلب جديد بالقطع البديلة لنفس العميل والعنوان، وتُحجز من المخزون.</p>}
      <FieldError message={w.errors.items} />
    </div>
  );
}

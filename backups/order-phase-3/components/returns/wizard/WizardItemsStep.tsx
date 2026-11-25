import { cn } from 'cn';
import { FieldError, integerDigits, smallInputCls } from '@/components/common/form';
import { formatMoney } from '@/lib/money';
import { ReplacementPicker } from './ReplacementPicker';
import type { ReturnWizard } from './use-return-wizard';

/**
 * Step 3: which pieces come back, how many and in what condition. A refusal brings back the whole
 * order, so only the condition can change. An exchange also picks what is sent instead, from any
 * product, and shows the price difference.
 */
export function WizardItemsStep({ w }: { w: ReturnWizard }) {
  if (w.lines.length === 0) return <p className="text-xs text-[#68778A] text-center py-3">لا توجد قطع في هذا الطلب.</p>;
  const refusal = w.type === 'refusal';
  const exchange = w.type === 'exchange' && !w.existing;
  return (
    <div className="space-y-2">
      {refusal && <p className="text-[11px] text-[#526174]">في رفض الاستلام يرجع الطلب كله. حدد حالة كل قطعة فقط.</p>}
      {w.lines.map((l, i) => (
        <div key={i} className={cn('p-2.5 rounded-container border space-y-2', l.include ? 'bg-[#F3FAF6] border-[#00A844]/30' : 'bg-[#F7F9FB] border-[#E1E7EE]')}>
          <div className="grid grid-cols-[auto_1fr] sm:grid-cols-[auto_1fr_6rem_auto] gap-3 items-center">
            <input
              type="checkbox"
              checked={l.include}
              disabled={refusal}
              onChange={(e) => w.updateLine(i, { include: e.target.checked })}
              aria-label={`إرجاع ${l.name}`}
              className="w-4 h-4 accent-[#00A844] cursor-pointer disabled:cursor-not-allowed"
            />
            <span className="text-xs">
              <span className="font-bold text-[#17212F]">{l.name}</span>
              {l.variant && <span className="text-[#526174]"> - {l.variant}</span>}
              <span className="text-[#68778A]"> (في الطلب {l.ordered})</span>
            </span>
            <input
              value={String(l.quantity)}
              onChange={(e) => w.updateLine(i, { quantity: Math.min(Number(integerDigits(e.target.value)) || 0, l.ordered) })}
              disabled={!l.include || refusal}
              inputMode="numeric"
              aria-label={`الكمية الراجعة من ${l.name}`}
              className={cn(smallInputCls, 'disabled:bg-[#F1F4F7]')}
            />
            <div role="radiogroup" aria-label={`حالة ${l.name}`} className="flex gap-1">
              {(['good', 'damaged'] as const).map((cnd) => (
                <button
                  key={cnd}
                  type="button"
                  role="radio"
                  aria-checked={l.condition === cnd}
                  disabled={!l.include}
                  onClick={() => w.updateLine(i, { condition: cnd })}
                  className={cn(
                    'motion-micro px-3 py-1.5 rounded-control text-xs font-bold border cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
                    l.condition === cnd ? (cnd === 'damaged' ? 'bg-rose-600 text-white border-transparent' : 'bg-[#00A844] text-white border-transparent') : 'bg-white text-[#17212F] border-[#C5CED9]',
                  )}
                >
                  {cnd === 'good' ? 'سليم' : 'تالف'}
                </button>
              ))}
            </div>
          </div>
          {exchange && l.include && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
              <span className="text-[11px] font-bold text-[#526174] shrink-0">يُرسل بدلًا منها</span>
              <ReplacementPicker value={`${l.newName}${l.newVariant ? ` - ${l.newVariant}` : ''}`} onPick={(p) => w.updateLine(i, { newName: p.name, newVariant: p.variant, newPrice: p.price })} />
              <span className={cn('text-[11px] font-bold shrink-0', l.newPrice > l.unitPrice ? 'text-amber-700' : l.newPrice < l.unitPrice ? 'text-[#007E33]' : 'text-[#526174]')}>
                {l.newPrice === l.unitPrice ? 'نفس السعر' : l.newPrice > l.unitPrice ? `أغلى بـ ${formatMoney((l.newPrice - l.unitPrice) * l.quantity)}` : `أرخص بـ ${formatMoney((l.unitPrice - l.newPrice) * l.quantity)}`}
              </span>
            </div>
          )}
        </div>
      ))}
      {exchange && <p className="text-[11px] text-[#68778A]">عند الحفظ يُنشأ طلب جديد بالقطع البديلة لنفس العميل والعنوان، وتُحجز من المخزون.</p>}
      <FieldError message={w.errors.items} />
    </div>
  );
}

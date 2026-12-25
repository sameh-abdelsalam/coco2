import { countWords } from '@/lib/count-words';
import { Check, Gift, Lock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatMoney } from '@/lib/money';
import type { Plan } from '@/lib/api/subscription-api';

/** The three plans side by side (owner 2026-12-10): every feature in each; longer plans add gift months and a locked price. */
export const PlanCards: React.FC<{ plans: Plan[]; value: string; onChange: (id: string) => void }> = ({ plans, value, onChange }) => (
  <div role="radiogroup" aria-label="الباقة" className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
    {plans.map((p) => {
      const on = p.id === value;
      const best = p.id === '9m';
      return (
        <button
          key={p.id}
          type="button"
          role="radio"
          aria-checked={on}
          onClick={() => onChange(p.id)}
          className={cn(
            'motion-micro motion-press flex flex-col gap-1.5 p-3 rounded-container bg-[var(--c-surface)] text-right cursor-pointer',
            on ? 'border-2 border-[var(--c-brand)] bg-[var(--c-surface-2)]' : 'border border-[var(--c-line)] hover:border-[var(--c-brand)]',
          )}
        >
          <span className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-[var(--c-text)]">{p.giftMonths ? `${p.paidMonths} شهور + ${p.giftMonths} هدية` : `${p.paidMonths} شهور`}</span>
            {best && <span className="rounded-control bg-[var(--c-brand)] px-2 py-0.5 text-[11px] text-[var(--c-on-brand)]">الأكثر اختيارًا</span>}
          </span>
          <span className="text-2xl font-bold text-[var(--c-text)]">
            {formatMoney(p.perMonth)} <span className="text-xs font-normal text-[var(--c-text-2)]">/ شهر</span>
          </span>
          <span className="text-xs text-[var(--c-text-2)]">
            الإجمالي {formatMoney(p.price)} لمدة {countWords(p.months, 'month', true)}
          </span>
          {p.saving > 0 && <span className="text-xs font-medium text-[var(--c-brand)]">توفير {formatMoney(p.saving)}</span>}
          {p.giftMonths > 0 && (
            <span className="flex items-center gap-1 text-xs text-[var(--c-brand)]">
              <Gift className="w-3.5 h-3.5 shrink-0" />
              {p.giftMonths === 1 ? 'شهر هدية' : `${countWords(p.giftMonths, 'month')} هدية`}
            </span>
          )}
          {p.locksPrice && (
            <span className="flex items-center gap-1 text-xs text-[var(--c-brand)]">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              {p.locked ? 'سعر مثبت من اشتراك سابق' : 'سعر ثابت عند التجديد'}
            </span>
          )}
          <span className="flex items-center gap-1 text-xs text-[var(--c-text-2)]">
            <Check className="w-3.5 h-3.5 shrink-0 text-[var(--c-brand)]" />
            كل المميزات والدعم الفني الكامل
          </span>
        </button>
      );
    })}
  </div>
);

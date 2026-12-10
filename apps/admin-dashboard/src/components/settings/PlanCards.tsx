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
            'motion-micro motion-press flex flex-col gap-1.5 p-3 rounded-container bg-white text-right cursor-pointer',
            on ? 'border-2 border-[#0F9D58] bg-[#F4FBF7]' : 'border border-[#C8C8C8] hover:border-[#0F9D58]',
          )}
        >
          <span className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-[#333333]">{p.giftMonths ? `${p.paidMonths} شهور + ${p.giftMonths} هدية` : `${p.paidMonths} شهور`}</span>
            {best && <span className="rounded-control bg-[#0F9D58] px-2 py-0.5 text-[11px] text-white">الأكثر اختيارًا</span>}
          </span>
          <span className="text-2xl font-bold text-[#333333]">
            {formatMoney(p.perMonth)} <span className="text-xs font-normal text-[#555555]">/ شهر</span>
          </span>
          <span className="text-xs text-[#555555]">
            الإجمالي {formatMoney(p.price)} لمدة {p.months} شهرًا
          </span>
          {p.saving > 0 && <span className="text-xs font-medium text-[#15803D]">توفير {formatMoney(p.saving)}</span>}
          {p.giftMonths > 0 && (
            <span className="flex items-center gap-1 text-xs text-[#0B5E3B]">
              <Gift className="w-3.5 h-3.5 shrink-0" />
              {p.giftMonths === 1 ? 'شهر هدية' : `${p.giftMonths} شهور هدية`}
            </span>
          )}
          {p.locksPrice && (
            <span className="flex items-center gap-1 text-xs text-[#0B5E3B]">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              {p.locked ? 'سعر مثبت من اشتراك سابق' : 'سعر ثابت عند التجديد'}
            </span>
          )}
          <span className="flex items-center gap-1 text-xs text-[#555555]">
            <Check className="w-3.5 h-3.5 shrink-0 text-[#0F9D58]" />
            كل المميزات والدعم الفني الكامل
          </span>
        </button>
      );
    })}
  </div>
);

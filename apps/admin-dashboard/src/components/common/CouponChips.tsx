import React from 'react';
import { chipCls } from '@/components/common/form';
import { useCollection } from '@/lib/collection';
import { discountStateOf, discountValueLabel, discountsStore } from '@/lib/discounts-store';

/** Picks one of the store's active discount codes for a message, or none. */
export const CouponChips: React.FC<{ label: string; value?: string; onChange: (id: string) => void; hint?: React.ReactNode }> = ({ label, value, onChange, hint }) => {
  const [discounts] = useCollection(discountsStore);
  const coupons = discounts.filter((d) => discountStateOf(d) === 'active');
  return (
    <div className="space-y-2">
      <span className="block text-xs font-bold text-[#555555]">{label}</span>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
        <button type="button" role="radio" aria-checked={!value} onClick={() => onChange('')} className={chipCls(!value)}>
          بدون خصم
        </button>
        {coupons.map((d) => (
          <button key={d.id} type="button" role="radio" aria-checked={value === d.id} onClick={() => onChange(d.id)} className={chipCls(value === d.id)}>
            <span className="font-mono" dir="ltr">
              {d.code}
            </span>
            <span className="opacity-80">({discountValueLabel(d)})</span>
          </button>
        ))}
      </div>
      {coupons.length === 0 && <span className="block text-[11px] text-[#737373]">لا توجد أكواد خصم نشطة. أضف كودًا من صفحة أكواد الخصم.</span>}
      {hint && <span className="block text-[11px] text-[#737373]">{hint}</span>}
    </div>
  );
};

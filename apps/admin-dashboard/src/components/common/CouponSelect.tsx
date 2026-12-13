import React from 'react';
import { SearchSelect } from '@/components/common/SearchSelect';
import { useCollection } from '@/lib/collection';
import { DISCOUNT_STATES, discountStateOf, discountValueLabel, discountsStore } from '@/lib/discounts-store';

/** Picks one of the store's active discount codes for a message, or none, from a searchable list.
 * The code already chosen stays visible with its state even after it stops or expires, so a saved
 * message never keeps a dead code the merchant cannot see. */
export const CouponSelect: React.FC<{ label: string; value?: string; onChange: (id: string) => void; hint?: React.ReactNode }> = ({ label, value, onChange, hint }) => {
  const [discounts] = useCollection(discountsStore);
  const current = value ? discounts.find((d) => d.id === value) : undefined;
  const options = [
    { value: '', label: 'بدون خصم' },
    ...discounts
      .filter((d) => discountStateOf(d) === 'active' || d.id === value)
      .map((d) => {
        const state = discountStateOf(d);
        const stateLabel = state === 'active' ? '' : ` - ${DISCOUNT_STATES.find((s) => s.id === state)?.label ?? 'غير نشط'}`;
        return { value: d.id, label: `${d.code} (${discountValueLabel(d)})${stateLabel}` };
      }),
  ];
  return (
    <div className="flex flex-col gap-1.5 max-w-sm">
      <span className="text-xs font-bold text-[var(--c-text-2)]">{label}</span>
      <SearchSelect value={value ?? ''} onChange={onChange} options={options} label={label} placeholder="ابحث بالكود" />
      {!discounts.some((d) => discountStateOf(d) === 'active') && !current && (
        <span className="text-[11px] text-[var(--c-muted)]">لا توجد أكواد خصم نشطة. أضف كودًا من صفحة أكواد الخصم.</span>
      )}
      {hint && <span className="text-[11px] text-[var(--c-muted)]">{hint}</span>}
    </div>
  );
};

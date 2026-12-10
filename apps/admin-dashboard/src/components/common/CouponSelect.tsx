import React from 'react';
import { SearchSelect } from '@/components/common/SearchSelect';
import { useCollection } from '@/lib/collection';
import { discountStateOf, discountValueLabel, discountsStore } from '@/lib/discounts-store';

/** Picks one of the store's active discount codes for a message, or none, from a searchable list. */
export const CouponSelect: React.FC<{ label: string; value?: string; onChange: (id: string) => void; hint?: React.ReactNode }> = ({ label, value, onChange, hint }) => {
  const [discounts] = useCollection(discountsStore);
  const options = [
    { value: '', label: 'بدون خصم' },
    ...discounts.filter((d) => discountStateOf(d) === 'active').map((d) => ({ value: d.id, label: `${d.code} (${discountValueLabel(d)})` })),
  ];
  return (
    <div className="flex flex-col gap-1.5 max-w-sm">
      <span className="text-xs font-bold text-[#555555]">{label}</span>
      <SearchSelect value={value ?? ''} onChange={onChange} options={options} label={label} placeholder="ابحث بالكود" />
      {options.length === 1 && <span className="text-[11px] text-[#737373]">لا توجد أكواد خصم نشطة. أضف كودًا من صفحة أكواد الخصم.</span>}
      {hint && <span className="text-[11px] text-[#737373]">{hint}</span>}
    </div>
  );
};

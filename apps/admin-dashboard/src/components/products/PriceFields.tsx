import { UnitInput, integerDigits, smallInputCls } from '@/components/common/form';
import type { PriceDraft } from './product-draft';
import { CURRENCY } from '@/lib/money';

/** Sale price, price before discount, purchase price and stock; four grid cells placed by the parent. */
export function PriceFields({ value, onChange, labelSuffix }: { value: PriceDraft; onChange: (patch: Partial<PriceDraft>) => void; labelSuffix: string }) {
  return (
    <>
      <UnitInput compact value={value.price} onChange={(x) => onChange({ price: x })} unit={CURRENCY} label={`سعر البيع ${labelSuffix}`} />
      <UnitInput compact value={value.compareAt} onChange={(x) => onChange({ compareAt: x })} unit={CURRENCY} label={`السعر قبل الخصم ${labelSuffix}`} />
      <UnitInput compact value={value.cost} onChange={(x) => onChange({ cost: x })} unit={CURRENCY} label={`سعر الشراء ${labelSuffix}`} />
      <input
        value={value.stock}
        onChange={(e) => onChange({ stock: integerDigits(e.target.value) })}
        inputMode="numeric"
        placeholder="0"
        aria-label={`المخزون ${labelSuffix}`}
        className={smallInputCls}
      />
    </>
  );
}

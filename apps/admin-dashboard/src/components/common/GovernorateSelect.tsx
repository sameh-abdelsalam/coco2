import { GOVERNORATES } from '@/lib/order-catalog';
import { SearchSelect } from './SearchSelect';

const OPTIONS = GOVERNORATES.map((g) => ({ value: g.name, label: g.name }));

/**
 * Governorate picker. Prices are never shown here: the shipping step shows the price the merchant
 * set on the chosen shipping method.
 */
export function GovernorateSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <SearchSelect value={value} onChange={onChange} options={OPTIONS} label="المحافظة" placeholder="ابحث عن المحافظة" empty="لا توجد محافظة بهذا الاسم." />;
}

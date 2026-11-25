import type { FullOrder } from '@/types';
import { StatusChanger } from '@/components/data-table';
import { useCarrierOptions, type CarrierOption } from './order-carriers';
import { notify } from '@/lib/notify';

/**
 * Carrier accordion of an order: assign the shipment to a shipping company or to one
 * of the store's couriers. Companies and couriers are listed as two button groups.
 */
export function OrderCarrierPanel({ order, onAssign }: { order: FullOrder; onAssign: (option: CarrierOption) => void }) {
  const options = useCarrierOptions(order);
  const pick = (id: string) => {
    const option = options.find((o) => o.id === id);
    if (option) {
      onAssign(option);
      notify.success(`أُسند الطلب إلى ${option.label}`, { description: order.orderNumber });
    }
  };
  const companies = options.filter((o) => o.group === 'company');
  const couriers = options.filter((o) => o.group === 'courier');

  return (
    <div className="space-y-2.5">
      <StatusChanger inline title="إسناد الشحنة إلى شركة شحن" options={companies} value={order.carrier} onChange={pick} />
      <StatusChanger inline title="إسناد الشحنة إلى مندوب المتجر" options={couriers} value={order.carrier} onChange={pick} />
    </div>
  );
}

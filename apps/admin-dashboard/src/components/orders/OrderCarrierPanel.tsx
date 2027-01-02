import type { FullOrder } from '@/types';
import { StatusChanger } from '@/components/data-table';
import { useCarrierOptions, type CarrierOption } from './order-carriers';
import { canStep } from '@/lib/permissions';

/**
 * Carrier accordion of an order: assign the shipment to a shipping company or to one
 * of the store's couriers. Companies and couriers are listed as two button groups.
 */
export function OrderCarrierPanel({ order, onAssign }: { order: FullOrder; onAssign: (option: CarrierOption) => void }) {
  const options = useCarrierOptions(order);
  const pick = (id: string) => {
    const option = options.find((o) => o.id === id);
    // The caller says the result once the server answers (success or the server's reason).
    if (option) onAssign(option);
  };
  const companies = options.filter((o) => o.group === 'company');
  const couriers = options.filter((o) => o.group === 'courier');

  // The server changes the company only before the order goes out (orders/engine_carrier.go).
  if (!['new', 'confirmed', 'processing'].includes(order.deliveryStatus) || !canStep('ship'))
    return (
      <p className="text-xs text-[var(--c-text-2)]">
        المسؤول عن الشحنة: {order.carrierLabel || 'لم يُسند الطلب'}.{canStep('ship') && ' لا يمكن تغييره بعد خروج الطلب للشحن أو إلغائه.'}
      </p>
    );
  if (options.length === 0) return <p className="text-xs text-[var(--c-text-2)]">لا توجد شركة شحن مفعّلة. فعّل شركة من «شركات الشحن» في الإعدادات أولًا.</p>;
  return (
    <div className="space-y-2.5">
      {companies.length > 0 && <StatusChanger inline title="إسناد الشحنة إلى شركة شحن" options={companies} value={order.carrier} onChange={pick} />}
      {couriers.length > 0 && <StatusChanger inline title="إسناد الشحنة إلى مندوب المتجر" options={couriers} value={order.carrier} onChange={pick} />}
    </div>
  );
}

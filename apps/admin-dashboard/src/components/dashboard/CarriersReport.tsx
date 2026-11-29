import { DetailsTable } from '@/components/data-table';
import type { CarrierReport } from '@/lib/api/reports-api';
import { formatMoney } from '@/lib/money';

/** Every shipping company and courier of the period: shipments, on the way, received, refused and the cash it holds. */
export function CarriersReport({ carriers }: { carriers: CarrierReport[] }) {
  if (carriers.length === 0) return <p className="text-xs text-[#737373] text-center py-6">لم تُشحن طلبات في هذه الفترة بعد.</p>;
  return (
    <DetailsTable
      headers={['جهة الشحن', 'الشحنات', 'في الطريق', 'استلمها العملاء', 'رفض', 'نسبة الاستلام', 'معها للمتجر']}
      rows={carriers.map((c) => {
        const done = c.delivered + c.refused;
        return [
          c.label,
          c.shipments,
          c.onTheWay,
          c.delivered,
          c.refused,
          done ? `${Math.round((c.delivered / done) * 100)}%` : 'لا توجد شحنات منتهية',
          formatMoney(c.held),
        ];
      })}
    />
  );
}

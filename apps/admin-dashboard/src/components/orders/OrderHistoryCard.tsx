import { Boxes, CreditCard, ShieldCheck, Wallet, FilePlus2, MessageCircle, Pencil, Printer, Repeat, Truck, Undo2, UserCheck, type LucideIcon } from 'lucide-react';
import type { FullOrder, OrderEvent } from '@/types';
import { orderEvents } from '@/lib/order-history';

const ICONS: Record<OrderEvent['kind'], LucideIcon> = {
  created: FilePlus2,
  payment: CreditCard,
  delivery: Truck,
  carrier: UserCheck,
  edit: Pencil,
  message: MessageCircle,
  label: Printer,
  return: Undo2,
  exchange: Repeat,
  money: Wallet,
  stock: Boxes,
  approval: ShieldCheck,
};

/** ISO times are shown as a short Arabic date and time; the creation line keeps the order's own date text. */
const when = (e: OrderEvent) => {
  if (e.kind === 'created') return e.at;
  const d = new Date(e.at);
  return Number.isNaN(d.getTime()) ? e.at : d.toLocaleString('ar-EG-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' });
};

/** Activity log of an order on its details page, newest first, as a vertical timeline. */
export function OrderHistoryCard({ order }: { order: FullOrder }) {
  const events = orderEvents(order);
  return (
    <ol className="relative space-y-3 pr-4 before:absolute before:right-[0.6rem] before:top-1 before:bottom-1 before:w-px before:bg-[#E60000]/30">
      {events.map((e, i) => {
        const Icon = ICONS[e.kind];
        return (
          <li key={i} className="relative flex items-start gap-3">
            <span className="absolute -right-4 flex h-5 w-5 items-center justify-center rounded-full bg-[#F2F2F2] text-[#BD0000] ring-2 ring-white">
              <Icon className="h-3 w-3" />
            </span>
            <div className="pr-4">
              <p className="text-xs font-bold text-[#333333]">{e.text}</p>
              <p className="text-[12.5px] text-[#737373]">{when(e)}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

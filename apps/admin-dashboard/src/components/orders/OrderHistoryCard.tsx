import { Boxes, CreditCard, ShieldCheck, Wallet, FilePlus2, MessageCircle, Pencil, Printer, Repeat, Truck, Undo2, UserCheck, type LucideIcon } from 'lucide-react';
import type { FullOrder, OrderEvent } from '@/types';
import { orderEvents } from '@/lib/order-history';
import { formatCairoTime } from '@/lib/order-dates';
import { DateLines } from '@/components/common/DateLines';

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
const when = (e: OrderEvent) => (e.kind === 'created' ? e.at : formatCairoTime(e.at));

/** Activity log of an order on its details page, newest first, as a vertical timeline. */
export function OrderHistoryCard({ order }: { order: FullOrder }) {
  const events = orderEvents(order);
  return (
    <ol className="relative space-y-3 pr-4 before:absolute before:right-[0.6rem] before:top-1 before:bottom-1 before:w-px before:bg-[var(--c-brand)]/30">
      {events.map((e, i) => {
        const Icon = ICONS[e.kind] ?? Pencil;
        return (
          <li key={i} className="relative flex items-start gap-3">
            <span className="absolute -right-4 flex h-5 w-5 items-center justify-center rounded-badge bg-[var(--c-brand-soft)] text-[var(--c-brand)] ring-2 ring-[var(--c-surface)]">
              <Icon className="h-3 w-3" />
            </span>
            <div className="pr-4">
              <p className="text-xs font-bold text-[var(--c-text)]">{e.text}</p>
              <p className="text-[11px] text-[var(--c-muted)]">
                <DateLines text={when(e)} />
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

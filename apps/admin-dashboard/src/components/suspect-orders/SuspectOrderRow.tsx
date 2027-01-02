import { countWords } from '@/lib/count-words';
import { useNavigate } from 'react-router-dom';
import { Eye } from 'lucide-react';
import { cn } from 'cn';
import { RowAlert, SelectionCheckbox, alertRowClass, selectedRowClass } from '@/components/data-table';
import { AccordionCell, rowClass } from '@/components/common/ModulePage';
import { DateLines } from '@/components/common/DateLines';
import { OrderDetailsRow, type OrderPanel } from '@/components/orders/OrderDetailsRow';
import { getStatusTextColor } from '@/components/orders/order-statuses';
import { availableActions, type OrderActionId } from '@/lib/order-flow/rules';
import { leavingProps } from '@/lib/collection';
import { formatMoney } from '@/lib/money';
import { formatTwoPartName } from '@/lib/names';
import { formatCairoTime } from '@/lib/order-dates';
import type { FullOrder, OrderReview } from '@/types';

const OUTCOMES: Record<OrderReview['state'], string> = { waiting: 'قيد المراجعة', released: 'طلب سليم', fake: 'طلب وهمي', duplicate: 'طلب مكرر' };

const smallBtn = 'motion-micro motion-press px-2.5 py-1.5 rounded-control text-xs font-bold border cursor-pointer whitespace-nowrap';
const TONES = {
  primary: 'bg-[var(--c-brand)] text-[var(--c-on-brand)] border-transparent hover:bg-[var(--c-brand-hover)]',
  danger: 'bg-[var(--c-surface)] text-rose-600 border-rose-200',
  normal: 'bg-[var(--c-surface)] text-[var(--c-text)] border-[var(--c-line)]',
};

/** One held (or decided) order: why it was held, when it goes on by itself, and the decisions. */
export function SuspectOrderRow({
  order,
  selected,
  onSelect,
  panel,
  onPanel,
  onAction,
}: {
  order: FullOrder;
  selected: boolean;
  onSelect: () => void;
  panel: OrderPanel | undefined;
  onPanel: (panel: OrderPanel) => void;
  onAction: (id: OrderActionId) => void;
}) {
  const navigate = useNavigate();
  const r = order.review;
  const waiting = order.statusView === 'under_review';
  const detailsId = 'row-details-' + order.id;
  const steps = waiting ? availableActions(order, 'delivery') : [];
  return (
    <>
      <tr {...leavingProps(order.id)} aria-selected={selected} className={cn(rowClass(selected, !!panel, selectedRowClass), waiting && !selected && alertRowClass)}>
        <td className="py-3 px-1 text-center align-middle">
          <SelectionCheckbox state={selected} onChange={onSelect} label={`تحديد الطلب ${order.orderNumber}`} />
        </td>
        <td className="py-3 px-1 text-center align-middle">
          <button
            type="button"
            onClick={() => navigate(`/orders/${order.id}`)}
            className="motion-micro mx-auto block font-bold font-mono text-[11px] cursor-pointer text-[var(--c-text)] hover:text-[var(--c-brand)]"
          >
            {order.orderNumber}
          </button>
          <DateLines text={order.date} className="text-[10px] text-[var(--c-text-2)]" />
        </td>
        <td className="py-3 px-1.5 text-center align-middle whitespace-nowrap">
          <AccordionCell open={panel === 'customer'} onClick={() => onPanel('customer')} controls={detailsId} title="عرض بيانات العميل">
            <span className="text-right">
              <span className="font-bold text-[var(--c-text)] text-xs block">{formatTwoPartName(order.customerName)}</span>
              <span dir="ltr" className="text-[11px] text-[var(--c-text-2)] block">
                {order.customerPhone}
              </span>
            </span>
          </AccordionCell>
        </td>
        <td className="py-3 px-1 text-center align-middle whitespace-nowrap">
          <AccordionCell open={panel === 'products'} onClick={() => onPanel('products')} controls={detailsId} title={order.itemsSummary}>
            <span className="font-bold text-[var(--c-text)] text-xs">{countWords(order.itemsCount, 'product')}</span>
          </AccordionCell>
        </td>
        <td className="py-3 px-1 text-center align-middle font-bold text-[var(--c-text)] whitespace-nowrap">{formatMoney(order.total)}</td>
        <td className="py-3 px-1.5 align-middle">
          <div className="flex flex-col items-center gap-1">
            {waiting ? <RowAlert text={r?.reasons.join('\n')} /> : <span className="block whitespace-pre-line text-[11px] text-[var(--c-text-2)]">{r?.reasons.join('\n')}</span>}
            {r?.duplicateOf && (
              <button type="button" onClick={() => navigate(`/orders/${r.duplicateOf}`)} className="text-[11px] text-[var(--c-brand)] underline underline-offset-2 cursor-pointer">
                فتح الطلب الأول {r.duplicateOfNumber}
              </button>
            )}
          </div>
        </td>
        <td className="py-3 px-1.5 text-center align-middle">
          {waiting ? (
            <span className="text-[11px] text-[var(--c-text-2)]">{r?.releaseAt ? `يبدأ تأكيده تلقائيًا ${formatCairoTime(r.releaseAt)}` : 'ينتظر القرار'}</span>
          ) : (
            <>
              <span className="block font-bold text-[var(--c-text)]">{r && OUTCOMES[r.state]}</span>
              <span className={cn('block text-[11px]', getStatusTextColor(order))}>{order.deliveryStatusLabel}</span>
            </>
          )}
        </td>
        <td className="py-3 px-2 text-center align-middle">
          <div className="flex flex-wrap items-center justify-center gap-1">
            {steps.map(({ rule, blocked }) => (
              <button key={rule.id} type="button" disabled={!!blocked} title={blocked} onClick={() => onAction(rule.id)} className={cn(smallBtn, TONES[rule.tone])}>
                {rule.id === 'release' && r?.kind === 'duplicate' ? 'الاثنان مطلوبان' : rule.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => navigate(`/orders/${order.id}`)}
              title="معاينة الطلب"
              aria-label={`معاينة الطلب ${order.orderNumber}`}
              className="motion-micro p-1.5 rounded-icon bg-[var(--c-surface)] border border-[var(--c-line)] text-[var(--c-text)] cursor-pointer shrink-0"
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
          </div>
        </td>
      </tr>
      <OrderDetailsRow order={order} panel={panel} open={!!panel} colSpan={8} onAssignCarrier={() => {}} />
    </>
  );
}

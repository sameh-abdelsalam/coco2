import { canEdit } from '@/lib/permissions';
import { countWords } from '@/lib/count-words';
import { Eye, Pencil, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { FullOrder } from '@/types';
import type { OrderFlags } from '@/types';
import { SelectionCheckbox, StableBadge, StatusNote, selectedRowClass, textColorOf } from '@/components/data-table';
import { AccordionCell, rowClass } from '@/components/common/ModulePage';
import { TierBadge } from '@/components/common/tier-badge';
import { PAYMENT_STATUSES, getPaymentStatus } from '@/lib/payment-status';
import { formatTwoPartName } from '@/lib/names';
import { formatMoney } from '@/lib/money';
import { ORDER_STATUS_LABELS, getStatusTextColor } from './order-statuses';
import { OrderSourceIcon } from './OrderSourceIcon';
import { useCarrierOptions } from './order-carriers';
import type { OrderPanel } from './OrderDetailsRow';
import { orderSourceText } from '@/lib/order-sources';
import { leavingProps } from '@/lib/collection';
import { DateLines } from '@/components/common/DateLines';

const PAYMENT_LABELS = PAYMENT_STATUSES.map((p) => p.label);

const actionButton = 'motion-micro p-1.5 rounded-icon bg-[var(--c-surface)] border cursor-pointer shrink-0';

/** One order line in the orders table: cells, accordion toggles and row actions. */
export function OrderRow({
  order,
  flags,
  selected,
  onToggleSelect,
  isOpen,
  onTogglePanel,
  copied,
  onCopyNumber,
  onEdit,
  onPreview,
  onDelete,
}: {
  order: FullOrder;
  /** Duplicate order or blocked customer, shown under the customer. */
  flags?: OrderFlags;
  selected: boolean;
  onToggleSelect: () => void;
  /** Without a panel: whether any accordion of this row is open. */
  isOpen: (panel?: OrderPanel) => boolean;
  onTogglePanel: (panel: OrderPanel) => void;
  copied: boolean;
  onCopyNumber: () => void;
  onEdit: () => void;
  onPreview: () => void;
  onDelete: () => void;
}) {
  const carrierLabels = useCarrierOptions(order).map((o) => o.label);
  const detailsId = 'row-details-' + order.id;
  const payment = getPaymentStatus(order.paymentStatus);

  return (
    <tr
      {...leavingProps(order.id)}
      aria-selected={selected}
      // An order with a problem is red end to end (owner 2026-12-17), unless selected.
      className={cn(rowClass(selected, isOpen(), selectedRowClass), order.actionNeed && !selected && 'bg-rose-50')}
    >
      <td className="py-3 px-1 text-center align-middle">
        <SelectionCheckbox state={selected} onChange={onToggleSelect} label={`تحديد الطلب ${order.orderNumber}`} />
      </td>

      <td className="py-3 px-1 text-center align-middle">
        {/* The number copies itself on a click, no separate icon (owner, 2026-12-13). */}
        <button
          type="button"
          onClick={onCopyNumber}
          title="نسخ رقم الطلب"
          aria-label={`نسخ رقم الطلب ${order.orderNumber}`}
          className={cn(
            'motion-micro mx-auto block font-bold font-mono text-[11px] cursor-pointer hover:text-[var(--c-brand)]',
            copied ? 'text-[var(--c-brand)]' : 'text-[var(--c-text)]',
          )}
        >
          {order.orderNumber}
        </button>
        <DateLines text={order.date} className="text-[10px] text-[var(--c-text-2)]" />
      </td>

      <td className="py-3 px-1 text-center align-middle">
        <AccordionCell open={isOpen('attribution')} onClick={() => onTogglePanel('attribution')} controls={detailsId} title="عرض مصدر الطلب والحملة" className="px-1">
          <OrderSourceIcon source={order.source} label={orderSourceText(order)} />
        </AccordionCell>
      </td>

      <td className="py-3 px-1.5 text-center align-middle whitespace-nowrap">
        <AccordionCell open={isOpen('customer')} onClick={() => onTogglePanel('customer')} controls={detailsId} title="عرض بيانات العميل">
          <span className="text-right">
            <span className="font-bold text-[var(--c-text)] text-xs block">{formatTwoPartName(order.customerName)}</span>
            {flags?.blocked && (
              <span className="text-[10px] text-rose-700 block" title={flags.blocked}>
                عميل محظور
              </span>
            )}
          </span>
        </AccordionCell>
        {flags?.duplicateOf && (
          <div className="mt-1 flex justify-center" title={`طلبات من نفس الرقم خلال يوم: ${flags.duplicateOf.join('، ')}`}>
            <StatusNote tone="waiting" text="طلب مكرر" />
          </div>
        )}
      </td>

      <td className="py-3 px-0.5 text-center align-middle whitespace-nowrap">
        <AccordionCell
          open={isOpen('delivery')}
          onClick={() => onTogglePanel('delivery')}
          controls={detailsId}
          title="عرض تقييم العميل وما يلزم قبل الشحن"
          className="gap-0.5 px-1"
        >
          <TierBadge tier={order.customerTier} rate={order.deliverySuccessRate} />
        </AccordionCell>
      </td>

      <td className="py-3 px-1 text-center align-middle whitespace-nowrap">
        <AccordionCell open={isOpen('products')} onClick={() => onTogglePanel('products')} controls={detailsId} title={order.itemsSummary}>
          <span className="font-bold text-[var(--c-text)] text-xs">{countWords(order.itemsCount, 'product')}</span>
        </AccordionCell>
      </td>

      <td className="py-3 px-1 text-center align-middle">
        <span className="font-bold text-[var(--c-text)] text-xs block text-center">{formatMoney(order.total)}</span>
      </td>

      <td className="py-3 px-1 text-center align-middle whitespace-nowrap">
        <AccordionCell open={isOpen('payment')} onClick={() => onTogglePanel('payment')} controls={detailsId} title="تغيير حالة الدفع" className="px-1" chevronInside>
          <StableBadge label={payment.label} labels={PAYMENT_LABELS} colorClass={textColorOf(payment.solid)} chevron open={isOpen('payment')} />
        </AccordionCell>
      </td>

      <td className="py-3 px-1 text-center align-middle whitespace-nowrap">
        <AccordionCell open={isOpen('shipping')} onClick={() => onTogglePanel('shipping')} controls={detailsId} title="تغيير حالة التوصيل" className="px-1" chevronInside>
          <StableBadge label={order.deliveryStatusLabel} labels={ORDER_STATUS_LABELS} colorClass={getStatusTextColor(order)} chevron open={isOpen('shipping')} />
        </AccordionCell>
      </td>

      <td className="py-3 px-1 text-center align-middle">
        <AccordionCell open={isOpen('carrier')} onClick={() => onTogglePanel('carrier')} controls={detailsId} title="إسناد الشحنة إلى شركة أو مندوب" className="px-1" chevronInside>
          <StableBadge label={order.carrierLabel} labels={carrierLabels} colorClass="text-[var(--c-text)]" chevron open={isOpen('carrier')} />
        </AccordionCell>
      </td>

      <td className="py-3 px-2 text-center align-middle whitespace-nowrap">
        <div className="inline-flex items-center justify-center gap-1 mx-auto">
          {canEdit('orders') && (
            <button
              type="button"
              onClick={onEdit}
              title="تعديل الطلب"
              aria-label={`تعديل الطلب ${order.orderNumber}`}
              className={`${actionButton} text-[var(--c-text)] border-[var(--c-line)]`}
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onPreview}
            title="معاينة الطلب"
            aria-label={`معاينة الطلب ${order.orderNumber}`}
            className={`${actionButton} text-[var(--c-text)] border-[var(--c-line)]`}
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
          {canEdit('orders') && (
            <button type="button" onClick={onDelete} title="حذف الطلب" aria-label={`حذف الطلب ${order.orderNumber}`} className={`${actionButton} text-rose-600 border-rose-200`}>
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}

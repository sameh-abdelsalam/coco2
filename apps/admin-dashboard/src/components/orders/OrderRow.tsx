import { Check, Copy, Eye, Pencil, Trash2 } from 'lucide-react';
import type { FullOrder } from '@/types';
import type { OrderFlags } from '@/types';
import { SelectionCheckbox, StableBadge, selectedRowClass, textColorOf } from '@/components/data-table';
import { AccordionCell, rowClass } from '@/components/common/ModulePage';
import { TierBadge } from '@/components/common/tier-badge';
import { PAYMENT_STATUSES, getPaymentStatus } from '@/lib/payment-status';
import { formatTwoPartName } from '@/lib/names';
import { formatMoney } from '@/lib/money';
import { ORDER_STATUS_LABELS, getStatusTextColor } from './order-statuses';
import { OrderSourceIcon } from './OrderSourceIcon';
import { paymentMethodLabel } from './orders-list-config';
import { useCarrierOptions } from './order-carriers';
import type { OrderPanel } from './OrderDetailsRow';
import { orderSourceText } from '@/lib/order-sources';
import { leavingProps } from '@/lib/collection';

const PAYMENT_LABELS = PAYMENT_STATUSES.map((p) => p.label);

const actionButton = 'motion-micro p-1.5 rounded-icon bg-white border cursor-pointer shrink-0';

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
    <tr {...leavingProps(order.id)} aria-selected={selected} className={rowClass(selected, isOpen(), selectedRowClass)}>
      <td className="py-3 px-1 text-center align-middle">
        <SelectionCheckbox state={selected} onChange={onToggleSelect} label={`تحديد الطلب ${order.orderNumber}`} />
      </td>

      <td className="py-3 px-1 text-center align-middle">
        <div className="flex items-center justify-center gap-1 mx-auto">
          <span className="font-bold text-[#333333] font-mono text-[11px]">{order.orderNumber}</span>
          <button
            type="button"
            onClick={onCopyNumber}
            title="نسخ رقم الطلب"
            aria-label={`نسخ رقم الطلب ${order.orderNumber}`}
            className="motion-micro p-0.5 text-[#737373] hover:text-[#333333] rounded-icon cursor-pointer"
          >
            {copied ? <Check className="w-3 h-3 text-[#0F9D58]" /> : <Copy className="w-3 h-3" />}
          </button>
        </div>
        <span className="text-[10px] text-[#555555] block text-center">{order.date}</span>
      </td>

      <td className="py-3 px-1 text-center align-middle">
        <AccordionCell open={isOpen('attribution')} onClick={() => onTogglePanel('attribution')} controls={detailsId} title="عرض مصدر الطلب والحملة" className="px-1">
          <OrderSourceIcon source={order.source} label={orderSourceText(order)} />
        </AccordionCell>
      </td>

      <td className="py-3 px-1.5 text-center align-middle whitespace-nowrap">
        <AccordionCell open={isOpen('customer')} onClick={() => onTogglePanel('customer')} controls={detailsId} title="عرض بيانات العميل">
          <span className="text-right">
            <span className="font-bold text-[#333333] text-xs block">{formatTwoPartName(order.customerName)}</span>
            {flags?.blocked && (
              <span className="text-[10px] text-rose-700 block" title={flags.blocked}>
                عميل محظور
              </span>
            )}
            {flags?.duplicateOf && (
              <span className="text-[10px] text-amber-700 block" title={`طلبات من نفس الرقم خلال يوم: ${flags.duplicateOf.join('، ')}`}>
                طلب مكرر
              </span>
            )}
          </span>
        </AccordionCell>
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
          <span className="font-bold text-[#333333] text-xs">{order.itemsCount === 1 ? '1 منتج' : `${order.itemsCount} منتجات`}</span>
        </AccordionCell>
      </td>

      <td className="py-3 px-1 text-center align-middle">
        <span className="font-bold text-[#333333] text-xs block text-center">{formatMoney(order.total)}</span>
      </td>

      <td className="py-3 px-1 text-center align-middle whitespace-nowrap">
        <AccordionCell open={isOpen('payment')} onClick={() => onTogglePanel('payment')} controls={detailsId} title="تغيير حالة الدفع" className="px-1" chevronInside>
          <span className="inline-flex flex-col items-center leading-tight">
            <StableBadge label={payment.label} labels={PAYMENT_LABELS} colorClass={textColorOf(payment.solid)} chevron open={isOpen('payment')} />
            <span className="text-[10px] text-[#737373] mt-0.5">{paymentMethodLabel(order)}</span>
          </span>
        </AccordionCell>
      </td>

      <td className="py-3 px-1 text-center align-middle whitespace-nowrap">
        <AccordionCell open={isOpen('shipping')} onClick={() => onTogglePanel('shipping')} controls={detailsId} title="تغيير حالة التوصيل" className="px-1" chevronInside>
          <StableBadge label={order.deliveryStatusLabel} labels={ORDER_STATUS_LABELS} colorClass={getStatusTextColor(order)} chevron open={isOpen('shipping')} />
        </AccordionCell>
      </td>

      <td className="py-3 px-1 text-center align-middle">
        <AccordionCell open={isOpen('carrier')} onClick={() => onTogglePanel('carrier')} controls={detailsId} title="إسناد الشحنة إلى شركة أو مندوب" className="px-1" chevronInside>
          <StableBadge label={order.carrierLabel} labels={carrierLabels} colorClass="text-[#333333]" chevron open={isOpen('carrier')} />
        </AccordionCell>
      </td>

      <td className="py-3 px-2 text-center align-middle whitespace-nowrap">
        <div className="inline-flex items-center justify-center gap-1 mx-auto">
          <button type="button" onClick={onEdit} title="تعديل الطلب" aria-label={`تعديل الطلب ${order.orderNumber}`} className={`${actionButton} text-[#333333] border-[#C8C8C8]`}>
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onPreview}
            title="معاينة الطلب"
            aria-label={`معاينة الطلب ${order.orderNumber}`}
            className={`${actionButton} text-[#333333] border-[#C8C8C8]`}
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={onDelete} title="حذف الطلب" aria-label={`حذف الطلب ${order.orderNumber}`} className={`${actionButton} text-rose-600 border-rose-200`}>
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </td>
    </tr>
  );
}

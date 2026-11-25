import type { FullOrder } from '@/types';
import { AccordionFields, StatusChanger } from '@/components/data-table';
import { DETAILS_ROW } from '@/components/common/ModulePage';
import { getDeliveryAdvice } from '@/components/common/delivery-rate';
import { PAYMENT_STATUSES, type PaymentStatus } from '@/lib/payment-status';
import { DELIVERY_STATUS_OPTIONS } from './order-statuses';
import { OrderProductsPanel } from './OrderProductsPanel';
import { OrderCarrierPanel } from './OrderCarrierPanel';
import type { CarrierOption } from './order-carriers';

/** Accordions an order row can open; only one is open at a time. */
export type OrderPanel = 'customer' | 'delivery' | 'products' | 'payment' | 'shipping' | 'carrier' | 'attribution';

/** The details row under an order, showing the open accordion. */
export function OrderDetailsRow({
  order,
  panel,
  colSpan,
  onPaymentStatus,
  onDeliveryStatus,
  onAssignCarrier,
}: {
  order: FullOrder;
  panel: OrderPanel;
  colSpan: number;
  onPaymentStatus: (status: PaymentStatus) => void;
  onDeliveryStatus: (label: string) => void;
  onAssignCarrier: (option: CarrierOption) => void;
}) {
  return (
    <tr id={'row-details-' + order.id} className={DETAILS_ROW}>
      <td colSpan={colSpan} className="px-3 py-2.5">
        {/* w-0 + min-w-full: the details never widen the table columns */}
        <div className="w-0 min-w-full">
          {panel === 'shipping' ? (
            <StatusChanger
              title="تغيير حالة التوصيل"
              options={DELIVERY_STATUS_OPTIONS}
              value={order.deliveryStatusLabel}
              onChange={onDeliveryStatus}
            />
          ) : panel === 'payment' ? (
            <StatusChanger
              title="تغيير حالة الدفع"
              options={[...PAYMENT_STATUSES]}
              value={order.paymentStatus}
              onChange={(id) => onPaymentStatus(id as PaymentStatus)}
            />
          ) : panel === 'carrier' ? (
            <OrderCarrierPanel order={order} onAssign={onAssignCarrier} />
          ) : panel === 'products' ? (
            <OrderProductsPanel order={order} />
          ) : panel === 'attribution' ? (
            order.attribution ? (
              <AccordionFields
                fields={[
                  { label: 'المصدر', value: order.attribution.source ?? order.sourceLabel },
                  { label: 'نوع الزيارة', value: order.attribution.medium ?? 'غير مسجل' },
                  { label: 'الحملة', value: order.attribution.campaign ?? 'غير مسجل' },
                  { label: 'المحتوى أو الإعلان', value: order.attribution.content ?? 'غير مسجل' },
                  { label: 'معرّف النقرة', value: order.attribution.clickId ?? 'غير مسجل', ltr: true },
                  { label: 'صفحة الدخول', value: order.attribution.landingPage ?? 'غير مسجل', ltr: true },
                ]}
              />
            ) : (
              <p className="py-2 text-center text-sm text-[#68778A]">هذا طلب قديم. ستظهر تفاصيل الحملة والزيارة تلقائيًا للطلبات الجديدة بعد تشغيل المتجر.</p>
            )
          ) : panel === 'delivery' ? (
            <AccordionFields
              fields={[
                { label: 'نسبة الاستلام', value: order.deliverySuccessRate + '%' },
                { label: 'استلم', value: order.customerDeliveredOrders?.toString() },
                { label: 'رفض', value: order.customerRefusedOrders?.toString() },
                { label: 'ملغي أو قيد التنفيذ', value: order.customerOpenOrders?.toString() },
                { label: 'نصيحة', value: getDeliveryAdvice(order.deliverySuccessRate) },
              ]}
            />
          ) : (
            <AccordionFields
              fields={[
                { label: 'الاسم', value: order.customerName },
                { label: 'الموبايل', value: order.customerPhone, ltr: true },
                { label: 'موبايل إضافي', value: order.customerAltPhone, ltr: true },
                { label: 'المحافظة', value: order.customerGovernorate ?? order.customerCity },
                { label: 'العنوان بالتفصيل', value: order.customerAddress },
              ]}
            />
          )}
        </div>
      </td>
    </tr>
  );
}

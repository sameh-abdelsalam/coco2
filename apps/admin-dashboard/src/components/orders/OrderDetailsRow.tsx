import type { FullOrder } from '@/types';
import { AccordionFields, StatusNote } from '@/components/data-table';
import { deliveryStatusNote } from './order-status-notes';
import { deliveryRateText } from './orders-list-config';
import { DETAILS_ROW } from '@/components/common/ModulePage';
import { AccordionRow } from '@/components/data-table/accordion-row';
import { PlatformBadge, RecommendationBadge, TierBadge } from '@/components/common/tier-badge';
import { useTierTexts } from '@/lib/customer-tier';
import { ActionNeedNote, AutoConfirmTip } from './ActionNeedNote';
import { OrderActionsBar } from './actions/OrderActionsBar';
import { OrderMoneyPanel } from './OrderMoneyPanel';
import { OrderProductsPanel } from './OrderProductsPanel';
import { OrderCarrierPanel } from './OrderCarrierPanel';
import type { CarrierOption } from './order-carriers';
import { useCustomerOfPhone } from '@/components/customers/use-customer-of-phone';

/** Accordions an order row can open; only one is open at a time. */
export type OrderPanel = 'customer' | 'delivery' | 'products' | 'payment' | 'shipping' | 'carrier' | 'attribution';

/** The details row under an order, showing the open accordion. */
export function OrderDetailsRow({
  order,
  panel,
  open,
  colSpan,
  onAssignCarrier,
}: {
  /** The row opens and closes smoothly (AccordionRow); while closing it keeps the last panel. */
  open: boolean;
  order: FullOrder;
  panel: OrderPanel | undefined;
  colSpan: number;
  onAssignCarrier: (option: CarrierOption) => void;
}) {
  // Returns after delivery live on the customer record: read only while the delivery panel is open.
  const tierTexts = useTierTexts();
  const returnedOrders = useCustomerOfPhone(open && panel === 'delivery' ? order.customerPhone : undefined)?.returnedOrders;
  return (
    <AccordionRow open={open} id={'row-details-' + order.id} className={DETAILS_ROW} colSpan={colSpan}>
      {/* w-0 + min-w-full: the details never widen the table columns */}
      <div className="w-0 min-w-full">
        {panel === 'shipping' ? (
          <div className="space-y-3">
            {order.actionNeed ? <ActionNeedNote need={order.actionNeed} /> : <StatusNote {...deliveryStatusNote(order)} />}
            {order.deliveryStatus === 'new' && order.confirmation?.state === 'manual' && order.confirmation.autoOff && <AutoConfirmTip />}
            <OrderActionsBar inline order={order} group="delivery" title={order.actionNeed ? 'يحتاج إجراء' : 'الخطوة التالية'} />
          </div>
        ) : panel === 'payment' ? (
          <OrderMoneyPanel order={order} compact />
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
            <p className="py-2 text-center text-sm text-[var(--c-muted)]">لا توجد تفاصيل حملة لهذا الطلب، لأنه لم يأتِ من رابط إعلان متتبَّع.</p>
          )
        ) : panel === 'delivery' ? (
          <div className="space-y-2">
            <AccordionFields
              fields={[
                { label: 'التقييم', value: <TierBadge tier={order.customerTier} compact /> },
                { label: 'على المنصة', value: <PlatformBadge tier={order.customerPlatformTier} compact /> },
                { label: 'نسبة الاستلام', value: deliveryRateText(order) },
                { label: 'المطلوب قبل الشحن', value: tierTexts.action(order.customerTier) },
                { label: 'استلم', value: order.customerDeliveredOrders?.toString() },
                { label: 'رفض', value: order.customerRefusedOrders?.toString() },
                { label: 'أرجع بعد الاستلام', value: String(returnedOrders ?? 0) },
                { label: 'ملغي أو قيد التنفيذ', value: order.customerOpenOrders?.toString() },
              ]}
            />
            <RecommendationBadge tier={order.customerTier ?? 'new'} />
          </div>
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
    </AccordionRow>
  );
}

import { canEdit, canStep } from '@/lib/permissions';
import { openPage } from '@/lib/notify';
import { Card } from '@/components/ui/card';
import { useCustomerOfPhone } from '@/components/customers/use-customer-of-phone';
import { BlockCustomerButton } from '@/components/customers/BlockCustomerButton';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calculator, Compass, CreditCard, FileText, History, Package, Pencil, Printer, Star, Trash2, Truck, UserRound } from 'lucide-react';
import { formatMoney } from '@/lib/money';
import { AccordionFields, ActionResultDialog, ConfirmDialog, StatusNote, textColorOf, type ActionResult } from '@/components/data-table';
import { RecordNotFound } from '@/components/common/form';
import { PlatformBadge, RecommendationBadge, TierBadge } from '@/components/common/tier-badge';
import { useTierTexts } from '@/lib/customer-tier';
import { useCollection } from '@/lib/collection';
import { ordersStore } from '@/lib/orders-store';
import { assignCarrier } from '@/lib/order-flow/steps';
import { currentActor } from '@/components/common/PinGate';
import { getPaymentStatus } from '@/lib/payment-status';
import { getStatusTextColor } from './order-statuses';
import { deliveryStatusNote } from './order-status-notes';
import { deliveryRateText } from './orders-list-config';
import { OrderProductsPanel } from './OrderProductsPanel';
import { OrderCarrierPanel } from './OrderCarrierPanel';
import { OrderHistoryCard } from './OrderHistoryCard';
import { OrderSourceIcon } from './OrderSourceIcon';
import { usePinGate } from '@/components/common/PinGate';
import { CONFIRMATION_LABELS } from '@/lib/order-flow/confirmation';
import { isShipped } from '@/lib/order-flow/rules';
import { ActionNeedNote } from './ActionNeedNote';
import { OrderActionsBar } from './actions/OrderActionsBar';
import { OrderMoneyPanel } from './OrderMoneyPanel';
import { OrderPricingPanel } from './OrderPricingPanel';
import type { FullOrder } from '@/types';

const CONFIRMED_WITH: Record<string, string> = { whatsapp: 'برد العميل على واتساب', phone: 'باتصال هاتفي', trusted: 'تلقائيًا لأن العميل موثوق', manual: 'يدويًا' };

/** How the order was confirmed, or where its confirmation stands. */
function confirmationText(o: FullOrder): string {
  const c = o.confirmation;
  if (o.deliveryStatus === 'new') return c ? CONFIRMATION_LABELS[c.state] : 'لم يتأكد بعد';
  if (o.deliveryStatus === 'cancelled_before_ship') return o.cancelledBy === 'auto' ? 'أُلغي تلقائيًا' : 'أُلغي يدويًا';
  return `تأكد ${CONFIRMED_WITH[c?.channel ?? ''] ?? (o.confirmedBy === 'auto' ? 'تلقائيًا' : 'يدويًا')}`;
}
import { OrderShipmentsPanel } from './OrderShipmentsPanel';
import { TrackingField } from './TrackingField';
import { RefusalDisputeButton } from './RefusalDisputeButton';
import { orderSourceText } from '@/lib/order-sources';
import { notify } from '@/lib/notify';
import { errorMessage } from '@/lib/api/client';
import { printOrderWaybills } from './shipping-papers';
import { deleteOrders } from '@/lib/api/orders-api';
import { DetailsHeader, detailsDangerBtn, detailsPrimaryBtn, detailsSecondaryBtn } from '@/components/common/details-header';
import { showOrderDate } from '@/lib/order-dates';

/**
 * Full page of one order at /orders/<id>: the order, its statuses and how to change them,
 * the shipment, the customer, actions (edit, WhatsApp, label, return, delete) and the activity log.
 */
export function OrderDetailsPage({ orderId }: { orderId?: string }) {
  const navigate = useNavigate();
  const [orders] = useCollection(ordersStore);
  const order = orders.find((o) => o.id === orderId);
  // The customer's file, looked up by the order's mobile on the server (before the early return: a hook).
  const customer = useCustomerOfPhone(order?.customerPhone);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const pin = usePinGate();
  // The owner's PIN typed for the delete; on the API it goes with the request.
  const deletePin = useRef<string | undefined>(undefined);
  const [labelResult, setLabelResult] = useState<ActionResult | null>(null);
  const tierTexts = useTierTexts();

  if (!order) {
    return <RecordNotFound message="هذا الطلب غير موجود. ربما حُذف." backLabel="العودة إلى الطلبات" onBack={() => navigate('/orders')} />;
  }

  const payment = getPaymentStatus(order.paymentStatus);

  const printLabel = async () => {
    const result = await printOrderWaybills([order]);
    if (!result.succeeded.length && !result.failed.length) return;
    setLabelResult(result);
    if (result.succeeded.length) notify.success('بوليصة الشحن جاهزة للطباعة', { description: `${order.orderNumber} - ${order.carrierLabel}` });
    else notify.warning('لا يمكن طباعة البوليصة', { description: result.failed[0]?.reason });
  };

  return (
    <div className="space-y-3 pb-8">
      {/* Header: number and source with the actions, then the statuses as tiles, then what needs action */}
      <DetailsHeader
        media={<OrderSourceIcon source={order.source} label={orderSourceText(order)} />}
        title={order.orderNumber}
        titleMono
        copyLabel="نسخ رقم الطلب"
        subtitle={
          <>
            {showOrderDate(order.date)} - من {orderSourceText(order)}
          </>
        }
        actions={
          <>
            {canEdit('orders') && (
              <button type="button" onClick={() => navigate(`/orders/${order.id}/edit`)} className={detailsPrimaryBtn}>
                <Pencil className="w-3.5 h-3.5" />
                تعديل الطلب
              </button>
            )}
            <button type="button" onClick={printLabel} className={detailsSecondaryBtn}>
              <Printer className="w-3.5 h-3.5" />
              طباعة البوليصة
            </button>
            {canEdit('orders') && (
              <button
                type="button"
                onClick={() =>
                  pin.guard(true, 'حذف الطلب', (actor) => {
                    deletePin.current = actor.pin;
                    setConfirmDelete(true);
                  })
                }
                className={detailsDangerBtn}
              >
                <Trash2 className="w-3.5 h-3.5" />
                حذف
              </button>
            )}
          </>
        }
      >
        {/* The statuses as one details table (owner, 2026-11-30: tables stacked, nothing side by side). */}
        <AccordionFields
          fields={[
            { label: 'حالة الطلب', value: <span className={getStatusTextColor(order)}>{order.deliveryStatusLabel}</span> },
            { label: 'حالة الدفع', value: <span className={textColorOf(payment.solid)}>{payment.label}</span> },
            ...(order.deliveryStatus === 'new' && order.confirmation ? [{ label: 'التأكيد', value: CONFIRMATION_LABELS[order.confirmation.state] }] : []),
            { label: 'إجمالي الطلب', value: formatMoney(order.total) },
          ]}
        />

        {order.actionNeed && <ActionNeedNote need={order.actionNeed} />}
        {order.statusView === 'under_review' && <StatusNote {...deliveryStatusNote(order)} />}
      </DetailsHeader>

      {/* Every section full width, one under the other (owner, 2026-11-30). */}
      <div className="space-y-3">
        <Card icon={Package} title="المنتجات" description="ما طلبه العميل، وملاحظات الطلب.">
          <OrderProductsPanel order={order} />
        </Card>

        <Card icon={Calculator} title="حساب الطلب" description="كيف حُسب إجمالي الطلب بندًا بندًا، وما يُدفع مقدمًا وما يُحصَّل عند الاستلام.">
          <OrderPricingPanel order={order} />
        </Card>

        <Card icon={FileText} title="بيانات الطلب" description="من أين جاء الطلب، وكيف تأكد، وحالة القطع في المخزون.">
          <AccordionFields
            fields={[
              { label: 'تاريخ الطلب', value: showOrderDate(order.date) },
              { label: 'جاء من', value: order.channel === 'store' ? 'المتجر الإلكتروني' : 'لوحة التحكم' },
              { label: 'المصدر', value: orderSourceText(order) },
              { label: 'التأكيد', value: confirmationText(order) },
              { label: 'القطع', value: order.stockHeld ? 'محجوزة من المخزون' : 'غير محجوزة' },
              { label: 'عدد القطع', value: String(order.itemsCount) },
            ]}
          />
          {order.confirmation?.customerNote && <p className="text-xs text-[var(--c-text-2)]">طلب العميل: {order.confirmation.customerNote}</p>}
        </Card>

        <Card icon={CreditCard} title="الدفع" description="كل مبلغ دخل أو خرج لهذا الطلب، وحالة الدفع محسوبة منه تلقائيًا.">
          <OrderMoneyPanel order={order} />
        </Card>

        <Card icon={Truck} title="الشحن والتوصيل" description="الخطوات المتاحة لهذا الطلب الآن. كل خطوة تفتح نافذة تسألك ما يلزم.">
          <OrderShipmentsPanel orderId={order.id} />
          <AccordionFields
            fields={[
              { label: 'المسؤول عن الشحنة', value: order.carrierLabel },
              { label: 'رقم التتبع', value: order.trackingNumber, ltr: true },
            ]}
          />
          {order.deliveryStatus === 'shipped' && canStep('ship') && <TrackingField key={order.id} order={order} />}
          {!isShipped(order) && (
            <OrderCarrierPanel
              order={order}
              onAssign={async (c) => {
                const error = await assignCarrier(order.id, c.id, c.label, currentActor());
                if (error) notify.error('تعذّر إسناد الطلب', { description: error });
                else notify.success(`أُسند الطلب إلى ${c.label}`);
              }}
            />
          )}
          <OrderActionsBar inline order={order} group="delivery" title="الخطوة التالية" />
        </Card>

        <Card icon={UserRound} title="العميل" description="بيانات التواصل والتوصيل.">
          <AccordionFields
            fields={[
              { label: 'الاسم', value: order.customerName },
              { label: 'الموبايل', value: order.customerPhone, ltr: true },
              { label: 'موبايل إضافي', value: order.customerAltPhone, ltr: true },
              { label: 'المحافظة', value: order.customerGovernorate ?? order.customerCity },
              { label: 'العنوان', value: order.customerAddress },
            ]}
          />
          {/* The customer's file, by their number (unified numbering). */}
          {customer && (
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => openPage(`/customers/${customer.id}`)} className={detailsSecondaryBtn}>
                <UserRound className="w-3.5 h-3.5" />
                فتح ملف العميل{' '}
                <span dir="ltr" className="font-mono">
                  {customer.number}
                </span>
              </button>
              <BlockCustomerButton customer={customer} />
            </div>
          )}
        </Card>

        <Card icon={Star} title="تقييم العميل" description="كيف استلم العميل طلباته السابقة، وما يلزم قبل شحن هذا الطلب.">
          <AccordionFields
            fields={[
              { label: 'التقييم', value: <TierBadge tier={order.customerTier} compact /> },
              { label: 'على المنصة', value: <PlatformBadge tier={order.customerPlatformTier} compact /> },
              { label: 'نسبة الاستلام', value: deliveryRateText(order) },
              { label: 'المطلوب قبل الشحن', value: tierTexts.action(order.customerTier) },
              { label: 'استلم', value: order.customerDeliveredOrders?.toString() },
              { label: 'رفض', value: order.customerRefusedOrders?.toString() },
            ]}
          />
          <RecommendationBadge tier={order.customerTier ?? 'new'} />
          <RefusalDisputeButton order={order} />
        </Card>

        {order.attribution && (
          <Card icon={Compass} title="مصدر الطلب" description="الحملة والإعلان الذي جاء منه العميل.">
            <AccordionFields
              fields={[
                { label: 'المصدر', value: order.attribution.source ?? order.sourceLabel },
                { label: 'الحملة', value: order.attribution.campaign ?? 'غير مسجل' },
              ]}
            />
          </Card>
        )}

        <Card icon={History} title="سجل الحركات" description="كل ما حدث على الطلب، الأحدث أولًا.">
          <OrderHistoryCard order={order} />
        </Card>
      </div>

      <ActionResultDialog result={labelResult} onClose={() => setLabelResult(null)} />
      <ConfirmDialog
        open={confirmDelete}
        destructive
        title={`حذف الطلب ${order.orderNumber}`}
        description={
          <>
            سيتم حذف الطلب {order.orderNumber} الخاص بالعميل {order.customerName} نهائيًا. لا يمكن التراجع عن هذا الإجراء.
          </>
        }
        confirmLabel="حذف الطلب"
        doneMessage={false}
        onConfirm={async () => {
          try {
            await deleteOrders([order.id], deletePin.current);
            notify.success('تم حذف الطلب');
            navigate('/orders');
          } catch (e) {
            notify.error('تعذّر حذف الطلب', { description: errorMessage(e) });
          }
        }}
        onCancel={() => setConfirmDelete(false)}
      />
      {pin.dialog}
    </div>
  );
}

import { openPage } from '@/lib/notify';
import { useCustomerOfPhone } from '@/components/customers/use-customer-of-phone';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Check, Copy, Pencil, Printer, Trash2 } from 'lucide-react';
import { formatMoney } from '@/lib/money';
import { cn } from 'cn';
import { AccordionFields, ActionResultDialog, ConfirmDialog, textColorOf, type ActionResult } from '@/components/data-table';
import { RecordNotFound, Step } from '@/components/common/form';
import { TierBadge } from '@/components/common/tier-badge';
import { TIER_ACTIONS, TIER_ADVICE } from '@/lib/customer-tier';
import { useCollection } from '@/lib/collection';
import { ordersStore } from '@/lib/orders-store';
import { assignCarrier } from '@/lib/order-flow/steps';
import { currentActor } from '@/components/common/PinGate';
import { getPaymentStatus } from '@/lib/payment-status';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { getStatusTextColor } from './order-statuses';
import { OrderProductsPanel } from './OrderProductsPanel';
import { OrderCarrierPanel } from './OrderCarrierPanel';
import { OrderHistoryCard } from './OrderHistoryCard';
import { OrderSourceIcon } from './OrderSourceIcon';
import { usePinGate } from '@/components/common/PinGate';
import { CONFIRMATION_LABELS } from '@/lib/order-flow/confirmation';
import { isShipped, needsActionReason } from '@/lib/order-flow/rules';
import { OrderActionsBar } from './actions/OrderActionsBar';
import { OrderMoneyPanel } from './OrderMoneyPanel';
import { OrderShipmentsPanel } from './OrderShipmentsPanel';
import { orderSourceText } from '@/lib/order-sources';
import { notify } from '@/lib/notify';
import { errorMessage } from '@/lib/api/client';
import { printOrderWaybills } from './shipping-papers';
import { deleteOrders } from '@/lib/api/orders-api';

/** Header buttons: clear on white (owner, 2026-11-28). Edit is the main one; delete is red. */
const actionBtn = 'motion-micro motion-press inline-flex items-center gap-1.5 h-9 px-3.5 rounded-control border text-xs cursor-pointer';
const primaryBtn = cn(actionBtn, 'bg-[#0F9D58] border-[#0F9D58] text-white hover:bg-[#0B5E3B] hover:border-[#0B5E3B]');
const secondaryBtn = cn(actionBtn, 'bg-[#EAF7F0] border-[#0F9D58]/40 text-[#0B5E3B] hover:bg-[#D9F2E4]');
const dangerBtn = cn(actionBtn, 'bg-rose-50 border-rose-300 text-rose-700 hover:bg-rose-100');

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
  const { copy, isCopied } = useCopyToClipboard();

  if (!order) {
    return <RecordNotFound message="هذا الطلب غير موجود. ربما حُذف." backLabel="العودة إلى الطلبات" onBack={() => navigate('/orders')} />;
  }

  const payment = getPaymentStatus(order.paymentStatus);
  const actionReason = needsActionReason(order);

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
      <section className="motion-enter bg-white rounded-surface border border-[#C8C8C8] shadow-xs p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <OrderSourceIcon source={order.source} label={orderSourceText(order)} />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="text-base sm:text-lg font-bold text-[#333333] font-mono" dir="ltr">{order.orderNumber}</h2>
                <button type="button" onClick={() => copy(order.orderNumber, order.id)} title="نسخ رقم الطلب" aria-label="نسخ رقم الطلب" className="motion-micro p-1.5 rounded-icon text-[#555555] cursor-pointer">
                  {isCopied(order.id) ? <Check className="w-3.5 h-3.5 text-[#0F9D58]" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
              <p className="text-xs text-[#555555]">
                {order.date} - من {orderSourceText(order)}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => navigate(`/orders/${order.id}/edit`)} className={primaryBtn}>
              <Pencil className="w-3.5 h-3.5" />
              تعديل الطلب
            </button>
            <button type="button" onClick={printLabel} className={secondaryBtn}>
              <Printer className="w-3.5 h-3.5" />
              طباعة البوليصة
            </button>
            <button type="button" onClick={() => pin.guard(true, 'حذف الطلب', (actor) => { deletePin.current = actor.pin; setConfirmDelete(true); })} className={dangerBtn}>
              <Trash2 className="w-3.5 h-3.5" />
              حذف
            </button>
          </div>
        </div>

        <div className="motion-stagger grid grid-cols-2 lg:grid-cols-4 gap-2">
          {[
            { label: 'حالة الطلب', value: order.deliveryStatusLabel, tone: getStatusTextColor(order) },
            { label: 'حالة الدفع', value: payment.label, tone: textColorOf(payment.solid) },
            ...(order.deliveryStatus === 'new' && order.confirmation ? [{ label: 'التأكيد', value: CONFIRMATION_LABELS[order.confirmation.state], tone: 'text-[#333333]' }] : []),
            { label: 'إجمالي الطلب', value: formatMoney(order.total), tone: 'text-[#333333]' },
          ].map((t) => (
            <div key={t.label} className="rounded-container bg-[#F4FBF7] border border-[#C8C8C8] p-3">
              <span className="block text-[11px] text-[#555555]">{t.label}</span>
              <span className={cn('block mt-1 text-sm font-bold', t.tone)}>{t.value}</span>
            </div>
          ))}
        </div>

        {actionReason && (
          <div className="flex items-center gap-2 rounded-container bg-rose-50 border border-rose-200 px-3 py-2.5 text-xs font-bold text-rose-700">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            يحتاج إجراء: {actionReason}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 items-start">
        <div className="lg:col-span-2 space-y-3">
          <Step title="المنتجات" hint="ما طلبه العميل، وملاحظات الطلب.">
            <OrderProductsPanel order={order} />
          </Step>

          <Step title="الدفع" hint="كل مبلغ دخل أو خرج لهذا الطلب، وحالة الدفع محسوبة منه تلقائيًا.">
            <OrderMoneyPanel order={order} />
          </Step>

          <Step title="الشحن والتوصيل" hint="الخطوات المتاحة لهذا الطلب الآن. كل خطوة تفتح نافذة تسألك ما يلزم.">
            <OrderShipmentsPanel orderId={order.id} />
            <AccordionFields
              fields={[
                { label: 'المسؤول عن الشحنة', value: order.carrierLabel },
                { label: 'رقم التتبع', value: order.trackingNumber, ltr: true },
              ]}
            />
            {!isShipped(order) && <OrderCarrierPanel order={order} onAssign={async (c) => {
                  const error = await assignCarrier(order.id, c.id, c.label, currentActor());
                  if (error) notify.error('تعذّر إسناد الطلب', { description: error });
                  else notify.success(`أُسند الطلب إلى ${c.label}`);
                }} />}
            <OrderActionsBar inline order={order} group="delivery" title="الخطوة التالية" />
          </Step>
        </div>

        <div className="space-y-3">
          <Step title="العميل" hint="بيانات التواصل والتوصيل.">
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
            {(() => {
              const c = customer;
              return c ? (
                <button
                  type="button"
                  onClick={() => openPage(`/customers?q=${c.number ?? c.phone}`)}
                  className="motion-micro mt-2 inline-flex items-center gap-1 text-xs font-bold text-[#0B5E3B] underline underline-offset-2 cursor-pointer"
                >
                  فتح ملف العميل <span dir="ltr" className="font-mono">{c.number}</span>
                </button>
              ) : null;
            })()}
          </Step>

          <Step title="تقييم العميل" hint="كيف استلم العميل طلباته السابقة، وما يلزم قبل شحن هذا الطلب.">
            <AccordionFields
              fields={[
                { label: 'التقييم', value: <TierBadge tier={order.customerTier} compact /> },
                { label: 'نسبة الاستلام', value: !order.customerTier || order.customerTier === 'new' ? 'عميل جديد' : order.deliverySuccessRate + '%' },
                { label: 'المطلوب قبل الشحن', value: TIER_ACTIONS[order.customerTier ?? 'new'] },
                { label: 'استلم', value: order.customerDeliveredOrders?.toString() },
                { label: 'رفض', value: order.customerRefusedOrders?.toString() },
              ]}
            />
            <p className={order.customerTier === 'critical' ? 'text-xs text-rose-700' : 'text-xs text-[#555555]'}>{TIER_ADVICE[order.customerTier ?? 'new']}</p>
          </Step>

          {order.attribution && (
            <Step title="مصدر الطلب" hint="الحملة والإعلان الذي جاء منه العميل.">
              <AccordionFields
                fields={[
                  { label: 'المصدر', value: order.attribution.source ?? order.sourceLabel },
                  { label: 'الحملة', value: order.attribution.campaign ?? 'غير مسجل' },
                ]}
              />
            </Step>
          )}

          <Step title="سجل الحركات" hint="كل ما حدث على الطلب، الأحدث أولًا.">
            <OrderHistoryCard order={order} />
          </Step>
        </div>
      </div>

      <ActionResultDialog result={labelResult} onClose={() => setLabelResult(null)} />
      <ConfirmDialog
        open={confirmDelete}
        destructive
        title={`حذف الطلب ${order.orderNumber}`}
        description={<>سيتم حذف الطلب {order.orderNumber} الخاص بالعميل {order.customerName} نهائيًا. لا يمكن التراجع عن هذا الإجراء.</>}
        confirmLabel="حذف الطلب"
        onConfirm={async () => {
          try {
            await deleteOrders([order.id], deletePin.current);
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

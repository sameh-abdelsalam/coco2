import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Copy, Pencil, Printer, Trash2, Undo2 } from 'lucide-react';
import { SiWhatsapp } from 'react-icons/si';
import { cn } from 'cn';
import { AccordionFields, ActionResultDialog, ConfirmDialog, StatusChanger, textColorOf, type ActionResult } from '@/components/data-table';
import { RecordNotFound, Step } from '@/components/common/form';
import { getDeliveryAdvice } from '@/components/common/delivery-rate';
import { useCollection } from '@/lib/collection';
import { ordersStore } from '@/lib/orders-store';
import { changeOrder } from '@/lib/order-history';
import { formatMoney } from '@/lib/money';
import { PAYMENT_STATUSES, getPaymentStatus, type PaymentStatus } from '@/lib/payment-status';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { DELIVERY_STATUS_OPTIONS, getDeliveryTextColor } from './order-statuses';
import { OrderProductsPanel } from './OrderProductsPanel';
import { OrderCarrierPanel } from './OrderCarrierPanel';
import { OrderHistoryCard } from './OrderHistoryCard';
import { OrderSourceIcon } from './OrderSourceIcon';
import { WhatsAppConfirmModal } from './WhatsAppConfirmModal';
import { ReturnWizardModal, type ReturnWizardRequest } from '@/components/returns/wizard/ReturnWizardModal';
import { labelIneligibleReason, paymentMethodLabel, toLiveOrder } from './orders-list-config';

const actionBtn =
  'motion-micro motion-press inline-flex items-center gap-1.5 h-9 px-3 rounded-control border border-[#C5CED9] bg-white text-xs font-bold text-[#17212F] cursor-pointer';

/**
 * Full page of one order at /orders/<id>: the order, its statuses and how to change them,
 * the shipment, the customer, actions (edit, WhatsApp, label, return, delete) and the activity log.
 */
export function OrderDetailsPage({ orderId }: { orderId?: string }) {
  const navigate = useNavigate();
  const [orders] = useCollection(ordersStore);
  const order = orders.find((o) => o.id === orderId);
  const [whatsAppOpen, setWhatsAppOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [returnWizard, setReturnWizard] = useState<ReturnWizardRequest | null>(null);
  const [labelResult, setLabelResult] = useState<ActionResult | null>(null);
  const { copy, isCopied } = useCopyToClipboard();

  if (!order) {
    return <RecordNotFound message="هذا الطلب غير موجود. ربما حُذف." backLabel="العودة إلى الطلبات" onBack={() => navigate('/orders')} />;
  }

  const payment = getPaymentStatus(order.paymentStatus);
  const paid = order.paidAmount ?? (order.paymentStatus === 'paid' ? order.total : 0);

  const printLabel = () => {
    const reason = labelIneligibleReason(order);
    setLabelResult({
      title: 'طباعة بوليصة الشحن',
      succeeded: reason ? [] : [{ id: order.id, label: `${order.orderNumber} - ${order.carrierLabel} ${order.trackingNumber}` }],
      failed: reason ? [{ id: order.id, label: order.orderNumber, reason }] : [],
    });
    if (!reason) changeOrder(order.id, {}, { kind: 'label', text: `طُبعت بوليصة الشحن مع ${order.carrierLabel}` });
  };

  return (
    <div className="space-y-3 pb-8">
      {/* Header: number, date, source, the two statuses and every action */}
      <section className="motion-enter bg-white rounded-surface border border-[#C5CED9] shadow-xs p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <OrderSourceIcon source={order.source} label={order.sourceLabel} />
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-[#17212F] font-mono" dir="ltr">{order.orderNumber}</h2>
              <button type="button" onClick={() => copy(order.orderNumber, order.id)} title="نسخ رقم الطلب" aria-label="نسخ رقم الطلب" className="motion-micro p-1.5 rounded-icon text-[#526174] cursor-pointer">
                {isCopied(order.id) ? <Check className="w-3.5 h-3.5 text-[#00A844]" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
            <p className="text-xs text-[#526174]">{order.date} - من {order.sourceLabel}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <span>الدفع: <b className={textColorOf(payment.solid)}>{payment.label}</b></span>
          <span>التوصيل: <b className={getDeliveryTextColor(order.deliveryStatusLabel)}>{order.deliveryStatusLabel}</b></span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => navigate(`/orders/${order.id}/edit`)} className={actionBtn}>
            <Pencil className="w-3.5 h-3.5" />
            تعديل الطلب
          </button>
          <button type="button" onClick={() => setWhatsAppOpen(true)} className={actionBtn}>
            <SiWhatsapp className="w-3.5 h-3.5 text-[#25D366]" />
            رسالة واتساب
          </button>
          <button type="button" onClick={printLabel} className={actionBtn}>
            <Printer className="w-3.5 h-3.5" />
            طباعة البوليصة
          </button>
          <button type="button" onClick={() => setReturnWizard({ orderId: order.id })} className={actionBtn}>
            <Undo2 className="w-3.5 h-3.5" />
            تسجيل رفض أو مرتجع
          </button>
          <button type="button" onClick={() => setConfirmDelete(true)} className={cn(actionBtn, 'border-rose-200 text-rose-600')}>
            <Trash2 className="w-3.5 h-3.5" />
            حذف
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 items-start">
        <div className="lg:col-span-2 space-y-3">
          <Step title="المنتجات" hint="ما طلبه العميل، وملاحظات الطلب.">
            <OrderProductsPanel order={order} />
          </Step>

          <Step title="الدفع" hint="غيّر حالة الدفع بالضغط على الحالة الصحيحة.">
            <AccordionFields
              fields={[
                { label: 'طريقة الدفع', value: paymentMethodLabel(order) },
                { label: 'سعر الشحن', value: order.shippingFee !== undefined ? formatMoney(order.shippingFee) : undefined },
                { label: 'إجمالي الطلب', value: formatMoney(order.total) },
                { label: 'المدفوع', value: formatMoney(paid) },
                { label: 'المتبقي عند الاستلام', value: formatMoney(Math.max(order.total - paid, 0)) },
              ]}
            />
            <StatusChanger
              title="حالة الدفع"
              options={[...PAYMENT_STATUSES]}
              value={order.paymentStatus}
              onChange={(id) => changeOrder(order.id, { paymentStatus: id as PaymentStatus, paymentStatusLabel: getPaymentStatus(id as PaymentStatus).label })}
            />
          </Step>

          <Step title="الشحن والتوصيل" hint="أسند الشحنة إلى شركة أو مندوب، وحدّث حالة التوصيل.">
            <AccordionFields
              fields={[
                { label: 'المسؤول عن الشحنة', value: order.carrierLabel },
                { label: 'رقم التتبع', value: order.trackingNumber, ltr: true },
              ]}
            />
            <OrderCarrierPanel order={order} onAssign={(c) => changeOrder(order.id, { carrier: c.id, carrierLabel: c.label })} />
            <StatusChanger
              title="حالة التوصيل"
              options={DELIVERY_STATUS_OPTIONS}
              value={order.deliveryStatusLabel}
              onChange={(label) => changeOrder(order.id, { deliveryStatusLabel: label })}
            />
          </Step>
        </div>

        <div className="space-y-3">
          <Step title="العميل" hint="بيانات التواصل والتوصيل.">
            <dl data-no-tatweel className="space-y-2 text-xs">
              {[
                ['الاسم', order.customerName],
                ['الموبايل', order.customerPhone],
                ['موبايل إضافي', order.customerAltPhone],
                ['المحافظة', order.customerGovernorate ?? order.customerCity],
                ['العنوان', order.customerAddress],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-3 border-b border-[#00A844]/15 pb-1.5 last:border-b-0">
                  <dt className="text-[#526174]">{label}</dt>
                  <dd className="font-bold text-[#17212F] text-left">{value || '-'}</dd>
                </div>
              ))}
            </dl>
          </Step>

          <Step title="سجل العميل" hint="كيف استلم العميل طلباته السابقة.">
            <AccordionFields
              fields={[
                { label: 'نسبة الاستلام', value: order.deliverySuccessRate + '%' },
                { label: 'استلم', value: order.customerDeliveredOrders?.toString() },
                { label: 'رفض', value: order.customerRefusedOrders?.toString() },
              ]}
            />
            <p className="text-xs text-[#526174]">{getDeliveryAdvice(order.deliverySuccessRate)}</p>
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

      <WhatsAppConfirmModal isOpen={whatsAppOpen} onClose={() => setWhatsAppOpen(false)} order={toLiveOrder(order)} />
      <ActionResultDialog result={labelResult} onClose={() => setLabelResult(null)} />
      <ConfirmDialog
        open={confirmDelete}
        destructive
        title={`حذف الطلب ${order.orderNumber}`}
        description={<>سيتم حذف الطلب {order.orderNumber} الخاص بالعميل {order.customerName} نهائيًا. لا يمكن التراجع عن هذا الإجراء.</>}
        confirmLabel="حذف الطلب"
        onConfirm={() => {
          ordersStore.remove([order.id]);
          navigate('/orders');
        }}
        onCancel={() => setConfirmDelete(false)}
      />
      <ReturnWizardModal request={returnWizard} onClose={() => setReturnWizard(null)} />
    </div>
  );
}

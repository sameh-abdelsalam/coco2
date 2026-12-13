import { useState } from 'react';
import { Check, Link2, Search } from 'lucide-react';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { api, errorMessage } from '@/lib/api/client';
import { notify } from '@/lib/notify';
import { AccordionFields, DetailsTable, NotAvailable, StatusNote } from '@/components/data-table';
import { formatMoney } from '@/lib/money';
import { formatCairoTime } from '@/lib/order-dates';
import { MONEY_KIND_LABELS, moneySummary } from '@/lib/order-flow/ledger';
import { refundDue } from '@/lib/order-flow/rules';
import { getIntegrationName } from '@/lib/order-flow/payment-options';
import type { FullOrder } from '@/types';
import { OrderActionsBar } from './actions/OrderActionsBar';
import { DateLines } from '@/components/common/DateLines';

const PLAN_LABELS = { cod: 'الدفع عند الاستلام', wallet: 'تحويل كامل على المحفظة', deposit: 'دفع جزئي بالتحويل والباقي عند الاستلام' };

/** An exchange's replacement order is paid by the returned pieces' credit, not a transfer (review G-10). */
function planLabel(order: FullOrder, plan: keyof typeof PLAN_LABELS) {
  const credit = (order.ledger ?? []).filter((e) => e.kind === 'credit').reduce((s, e) => s + e.amount, 0);
  if (plan !== 'deposit' || credit <= 0) return PLAN_LABELS[plan];
  return credit >= order.total ? 'مغطى برصيد الاستبدال، ولا يوجد مبلغ مطلوب' : 'رصيد الاستبدال، والباقي عند الاستلام';
}
const NOT_DELIVERED = ['delivery_refused', 'cancelled_before_ship', 'full_return', 'lost'];
// The delivery status alone decides: a refunded order that was reopened is delivered again and
// collected at the door, so the payment status is not used here.
const noDoorCollection = (o: FullOrder) => NOT_DELIVERED.includes(o.deliveryStatus);

/**
 * Copies the order's payment page link (the one sent to the customer on WhatsApp), so the merchant
 * can send it again by hand (third live review, G-8: no link was shown anywhere).
 */
function CopyPayLink({ orderId }: { orderId: string }) {
  const { copy, isCopied } = useCopyToClipboard();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const res = await api<{ data: { link: string } }>('GET', `/admin/orders/${orderId}/pay-link`);
      copy(res.data.link);
    } catch (e) {
      notify.error('تعذّر نسخ رابط الدفع', { description: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      type="button"
      onClick={() => void run()}
      disabled={busy}
      className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control text-xs bg-[var(--c-surface)] border border-[var(--c-line-strong)] text-[var(--c-text)] cursor-pointer disabled:opacity-60"
    >
      {busy ? <DotsSpinner /> : isCopied() ? <Check className="w-3.5 h-3.5 text-[var(--c-brand)]" /> : <Link2 className="w-3.5 h-3.5" />}
      {isCopied() ? 'تم نسخ رابط الدفع' : 'نسخ رابط الدفع'}
    </button>
  );
}

/** The order's money: plan, what came in and went out (from the ledger), what is still due, and the money actions. */
export function OrderMoneyPanel({ order, compact }: { order: FullOrder; compact?: boolean }) {
  const m = moneySummary(order);
  const due = refundDue(order);
  const t = order.transfer;
  return (
    <div className="space-y-3">
      <AccordionFields
        fields={[
          { label: 'طريقة الدفع', value: planLabel(order, m.plan) },
          // How the customer pays (cash to the courier, Vodafone Cash, InstaPay...); moved here from the list's payment cell (owner, 2026-12-13).
          { label: 'وسيلة الدفع', value: order.paymentChannel || undefined },
          { label: 'إجمالي الطلب', value: formatMoney(order.total) },
          { label: m.plan === 'deposit' ? 'الدفع الجزئي المطلوب' : 'المطلوب تحويله', value: m.prepaidRequired ? formatMoney(m.prepaidRequired) : undefined },
          { label: 'وصل من العميل', value: formatMoney(m.transferred + m.collected) },
          // Nothing is collected at the door from an order that will not be delivered (refused,
          // cancelled, fully returned, lost; third live review, H-14).
          { label: 'يحصّله المندوب', value: noDoorCollection(order) ? 'لا يوجد' : formatMoney(m.dueOnDelivery) },
          { label: 'مع شركة الشحن', value: m.heldByCarrier ? formatMoney(m.heldByCarrier) : undefined },
          { label: 'رُدّ للعميل', value: m.refunded ? formatMoney(m.refunded) : undefined },
        ]}
      />
      {t &&
        m.prepaidMissing > 0 &&
        (() => {
          // What the transfer is waiting for, said in full, on a background in its state's color.
          const amount = formatMoney(m.prepaidMissing);
          const channel = getIntegrationName(t.channel);
          const deadline = formatCairoTime(t.deadline, { timeStyle: 'short' });
          if (t.state === 'failed')
            return (
              <StatusNote
                tone="danger"
                text={`فشل التحويل: انتهت مهلة التحويل الساعة ${deadline} ولم يصل مبلغ ${amount} من العميل عبر ${channel}. المهلة تُحدَّد من إعدادات طريقة الدفع في إدارة الدفع.`}
              />
            );
          if (t.state === 'checking')
            return <StatusNote tone="info" icon={Search} text={`أرسل العميل رقم العملية ${t.reference ?? ''}، ويجري فحص تحويل ${amount} عبر ${channel}.`} />;
          return <StatusNote tone="waiting" text={`في انتظار أن يحوّل العميل ${amount} عبر ${channel}. آخر موعد للتحويل الساعة ${deadline}، وبعده يصبح الطلب «فشل التحويل».`} />;
        })()}
      {t?.senderPhone && (
        <p className="text-[11px] text-[var(--c-text-2)]">
          رقم العميل الذي حوّل منه:{' '}
          <span dir="ltr" className="font-mono">
            {t.senderPhone}
          </span>
        </p>
      )}
      {t && m.prepaidMissing > 0 && t.state !== 'matched' && <CopyPayLink orderId={order.id} />}
      {due > 0 && <p className="rounded-container bg-amber-50 text-amber-800 p-2 text-xs font-bold text-center">مستحق للعميل {formatMoney(due)}</p>}
      {!compact && (order.ledger ?? []).length > 0 && (
        <DetailsTable
          headers={['الحركة', 'المبلغ', 'الوسيلة', 'رقم العملية', 'بواسطة', 'الوقت']}
          rows={(order.ledger ?? []).map((e) => [
            <span className="font-bold">{MONEY_KIND_LABELS[e.kind]}</span>,
            <span className={e.kind === 'refund' ? 'font-bold text-rose-600' : 'font-bold text-[var(--c-brand)]'}>
              {e.kind === 'refund' ? '-' : ''}
              {formatMoney(e.amount)}
              {e.fee ? ` (رسوم ${formatMoney(e.fee)})` : ''}
            </span>,
            e.channel ? getIntegrationName(e.channel) : <NotAvailable />,
            e.reference ? <span dir="ltr">{e.reference}</span> : <NotAvailable />,
            e.by === 'auto' ? 'تلقائي' : e.by || <NotAvailable />,
            <span className="text-[var(--c-text-2)]">
              <DateLines text={formatCairoTime(e.at)} />
            </span>,
          ])}
        />
      )}
      <OrderActionsBar inline order={order} group="money" />
    </div>
  );
}

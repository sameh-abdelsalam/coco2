import { Search } from 'lucide-react';
import { AccordionFields, StatusNote } from '@/components/data-table';
import { formatMoney } from '@/lib/money';
import { MONEY_KIND_LABELS, moneySummary } from '@/lib/order-flow/ledger';
import { refundDue } from '@/lib/order-flow/rules';
import { getIntegrationName } from '@/lib/order-flow/payment-options';
import type { FullOrder } from '@/types';
import { OrderActionsBar } from './actions/OrderActionsBar';

const PLAN_LABELS = { cod: 'الدفع عند الاستلام', wallet: 'تحويل كامل على المحفظة', deposit: 'دفع جزئي بالتحويل والباقي عند الاستلام' };
const when = (iso: string) => new Date(iso).toLocaleString('ar-EG-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' });

/** The order's money: plan, what came in and went out (from the ledger), what is still due, and the money actions. */
export function OrderMoneyPanel({ order, compact }: { order: FullOrder; compact?: boolean }) {
  const m = moneySummary(order);
  const due = refundDue(order);
  const t = order.transfer;
  return (
    <div className="space-y-3">
      <AccordionFields
        fields={[
          { label: 'طريقة الدفع', value: PLAN_LABELS[m.plan] },
          { label: 'إجمالي الطلب', value: formatMoney(order.total) },
          { label: m.plan === 'deposit' ? 'الدفع الجزئي المطلوب' : 'المطلوب تحويله', value: m.prepaidRequired ? formatMoney(m.prepaidRequired) : undefined },
          { label: 'وصل من العميل', value: formatMoney(m.transferred + m.collected) },
          { label: 'يحصّله المندوب', value: formatMoney(m.dueOnDelivery) },
          { label: 'مع شركة الشحن', value: m.heldByCarrier ? formatMoney(m.heldByCarrier) : undefined },
          { label: 'رُدّ للعميل', value: m.refunded ? formatMoney(m.refunded) : undefined },
        ]}
      />
      {t && m.prepaidMissing > 0 && (() => {
        // What the transfer is waiting for, said in full, on a background in its state's color.
        const amount = formatMoney(m.prepaidMissing);
        const channel = getIntegrationName(t.channel);
        const deadline = new Date(t.deadline).toLocaleTimeString('ar-EG-u-nu-latn', { timeStyle: 'short' });
        if (t.state === 'failed')
          return <StatusNote tone="danger" text={`فشل التحويل: انتهت مهلة التحويل الساعة ${deadline} ولم يصل مبلغ ${amount} من العميل عبر ${channel}. المهلة تُحدَّد من الإعدادات > الطلبات والدفع.`} />;
        if (t.state === 'checking')
          return <StatusNote tone="info" icon={Search} text={`أرسل العميل رقم العملية ${t.reference ?? ''}، ويجري فحص تحويل ${amount} عبر ${channel}.`} />;
        return <StatusNote tone="waiting" text={`في انتظار أن يحوّل العميل ${amount} عبر ${channel}. آخر موعد للتحويل الساعة ${deadline}، وبعده يصبح الطلب «فشل التحويل».`} />;
      })()}
      {due > 0 && <p className="rounded-container bg-amber-50 text-amber-800 p-2 text-xs font-bold text-center">مستحق للعميل {formatMoney(due)}</p>}
      {!compact && (order.ledger ?? []).length > 0 && (
        <ul className="text-xs">
          {(order.ledger ?? []).map((e) => (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5 border-b border-[#0F9D58]/15 last:border-b-0">
              <span className="font-bold text-[#333333]">{MONEY_KIND_LABELS[e.kind]}</span>
              <span className={e.kind === 'refund' ? 'font-bold text-rose-600' : 'font-bold text-[#0B5E3B]'}>
                {e.kind === 'refund' ? '-' : ''}
                {formatMoney(e.amount)}
                {e.fee ? ` (رسوم ${formatMoney(e.fee)})` : ''}
              </span>
              <span className="text-[#737373]">
                {[e.channel && getIntegrationName(e.channel), e.reference, e.by === 'auto' ? 'تلقائي' : e.by, when(e.at)].filter(Boolean).join(' - ')}
              </span>
            </li>
          ))}
        </ul>
      )}
      <OrderActionsBar inline order={order} group="money" />
    </div>
  );
}

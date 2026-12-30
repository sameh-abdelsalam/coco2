import React from 'react';
import { ArrowUpLeft, ShoppingBag } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import type { LiveOrder } from '../../types';
import { formatTwoPartName } from '@/lib/names';
import { formatMoney } from '@/lib/money';
import { DateLines } from '@/components/common/DateLines';
import { ReportTable } from './ReportTable';
import { ReportEmpty } from './ReportEmpty';
import { recordChip } from '@/components/data-table/record-no';

interface LiveOrdersFeedProps {
  orders: LiveOrder[];
  loading?: boolean;
  failed?: boolean;
  onConfirmWhatsApp?: (order: LiveOrder) => void;
}

/** The newest orders in the report table look (owner, 2026-12-14): one line each, every cell centered. */
export const LiveOrdersFeed: React.FC<LiveOrdersFeedProps> = ({ orders, loading, failed, onConfirmWhatsApp }) => {
  const open = (order: LiveOrder) => onConfirmWhatsApp?.(order);
  return (
    <Card
      icon={ShoppingBag}
      title="أحدث الطلبات"
      description="آخر الطلبات التي دخلت المتجر، وتتحدث وحدها دون إعادة فتح الصفحة."
      aside={<span className="text-[11px] text-[var(--c-brand)] bg-[var(--c-brand-soft)] px-3 py-1 rounded-badge border border-[var(--c-brand)]/30 font-bold">تحديث تلقائي</span>}
    >
      {orders.length === 0 && loading ? (
        <div className="flex justify-center py-6">
          <DotsSpinner />
        </div>
      ) : orders.length === 0 ? (
        <ReportEmpty text={failed ? 'تعذّر تحميل الطلبات. أعد فتح الصفحة للمحاولة مرة أخرى.' : 'لا توجد طلبات بعد. يظهر هنا أحدث طلب يدخل المتجر.'} />
      ) : (
        <ReportTable
          headers={['رقم الطلب', 'العميل', 'القطع', 'الإجمالي', 'الدفع', 'حالة الطلب', 'التوقيت', 'إجراءات']}
          rows={orders.map((order) => [
            <button type="button" onClick={() => open(order)} className={`${recordChip} font-bold text-xs`}>
              {order.orderNumber}
            </button>,
            <div>
              <div className="font-bold text-[var(--c-text)]">{formatTwoPartName(order.customerName)}</div>
              <div className="text-[11px] text-[var(--c-muted)]" dir="ltr">
                {order.customerEmail}
              </div>
            </div>,
            order.itemsCount,
            <span className="font-bold text-[var(--c-text)]">{formatMoney(order.total)}</span>,
            <span className={order.paymentStatus === 'paid' ? 'text-[var(--c-brand)] font-bold' : 'text-amber-700'}>
              {order.paymentLabel ?? (order.paymentStatus === 'paid' ? 'مدفوع بالكامل' : 'غير مدفوع')}
            </span>,
            <span className={order.statusColor ?? 'text-[var(--c-text-2)]'}>{order.statusLabel ?? (order.status === 'completed' ? 'مكتمل' : 'قيد التجهيز')}</span>,
            <DateLines text={order.createdAt} />,
            <button
              type="button"
              onClick={() => open(order)}
              className="motion-micro inline-flex items-center gap-1 px-3 py-1.5 rounded-control bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] text-[11px] font-bold cursor-pointer whitespace-nowrap"
            >
              فتح الطلب
              <ArrowUpLeft className="w-3.5 h-3.5" />
            </button>,
          ])}
        />
      )}
    </Card>
  );
};

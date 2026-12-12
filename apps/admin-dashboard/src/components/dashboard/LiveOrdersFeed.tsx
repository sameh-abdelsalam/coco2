import React from 'react';
import { Card } from '@/components/ui/card';
import type { LiveOrder } from '../../types';
import { Clock, CheckCircle2, ShoppingBag } from 'lucide-react';
import { WhatsAppIcon } from '@/components/common/BrandIcons';
import { formatTwoPartName } from '@/lib/names';
import { formatMoney } from '@/lib/money';

interface LiveOrdersFeedProps {
  orders: LiveOrder[];
  onConfirmWhatsApp?: (order: LiveOrder) => void;
}

export const LiveOrdersFeed: React.FC<LiveOrdersFeedProps> = ({ orders, onConfirmWhatsApp }) => {
  return (
    <Card
      icon={ShoppingBag}
      title="أحدث الطلبات"
      description="آخر الطلبات التي دخلت المتجر، وتتحدث وحدها دون إعادة فتح الصفحة."
      bodyClassName="p-0"
      aside={<span className="text-[11px] text-[#0B5E3B] flex items-center bg-white px-3 py-1 rounded-badge border border-[#0F9D58]/30 font-bold">تحديث تلقائي</span>}
    >
      <div>
        <table className="w-full text-right text-xs table-auto border-collapse">
          <thead>
            <tr className="border-b border-[#A8A8A8] text-[#333333] bg-[#EAF7F0] text-xs font-bold">
              <th className="py-3 px-2 font-bold whitespace-nowrap">رقم الطلب</th>
              <th className="py-3 px-2 font-bold whitespace-nowrap">بيانات العميل</th>
              <th className="py-3 px-2 font-bold whitespace-nowrap text-center">المنتجات</th>
              <th className="py-3 px-2 font-bold whitespace-nowrap text-center">الإجمالي</th>
              <th className="py-3 px-2 font-bold whitespace-nowrap text-center">حالة الدفع</th>
              <th className="py-3 px-2 font-bold whitespace-nowrap text-center">حالة الطلب</th>
              <th className="py-3 px-2 font-bold whitespace-nowrap text-center">التوقيت</th>
              <th className="py-3 px-2 font-bold whitespace-nowrap text-center">الطلب</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#C8C8C8]">
            {orders.length === 0 && (
              <tr>
                <td colSpan={8} className="py-6 px-2 text-center text-[#737373]">
                  لا توجد طلبات بعد. يظهر هنا أحدث طلب يدخل المتجر.
                </td>
              </tr>
            )}
            {orders.map((order) => (
              <tr key={order.id}>
                <td className="py-3 px-2 font-bold font-mono whitespace-nowrap">
                  <button type="button" onClick={() => onConfirmWhatsApp && onConfirmWhatsApp(order)} className="motion-micro text-[#0F9D58] cursor-pointer">
                    {order.orderNumber}
                  </button>
                </td>
                <td className="py-3 px-2 whitespace-nowrap">
                  <div className="font-bold text-[#333333] truncate">{formatTwoPartName(order.customerName)}</div>
                  <div className="text-[10px] text-[#555555] truncate">{order.customerEmail}</div>
                </td>
                <td className="py-3 px-2 text-[#555555] text-center whitespace-nowrap">{order.itemsCount} عناصر</td>
                <td className="py-3 px-2 font-bold text-[#333333] text-center whitespace-nowrap">{formatMoney(order.total)}</td>
                <td className="py-3 px-2 text-center whitespace-nowrap">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-badge text-[10px] font-bold ${
                      order.paymentStatus === 'paid' ? 'bg-[#EAF7F0] text-[#0B5E3B] border border-[#0F9D58]/30' : 'bg-amber-50 text-amber-900 border border-amber-300'
                    }`}
                  >
                    {order.paymentStatus === 'paid' ? <CheckCircle2 className="w-3 h-3 text-[#0F9D58]" /> : <Clock className="w-3 h-3 text-amber-700" />}
                    {order.paymentLabel ?? (order.paymentStatus === 'paid' ? 'مدفوع بالكامل' : 'غير مدفوع')}
                  </span>
                </td>
                <td className={`py-3 px-2 text-center whitespace-nowrap text-[11px] ${order.statusColor ?? 'text-[#555555]'}`}>
                  {order.statusLabel ?? (order.status === 'completed' ? 'مكتمل' : 'قيد التجهيز')}
                </td>
                <td className="py-3 px-2 text-[11px] text-[#555555] text-center whitespace-nowrap">{order.createdAt}</td>
                <td className="py-3 px-2 text-center whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onConfirmWhatsApp && onConfirmWhatsApp(order)}
                    className="motion-micro inline-flex items-center gap-1 px-2.5 py-1 rounded-control bg-[#EAF7F0] text-[#0B5E3B] text-[11px] font-bold border border-[#0F9D58]/30 cursor-pointer"
                  >
                    <WhatsAppIcon className="w-3 h-3 text-[#25D366]" />
                    <span>فتح الطلب</span>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
};

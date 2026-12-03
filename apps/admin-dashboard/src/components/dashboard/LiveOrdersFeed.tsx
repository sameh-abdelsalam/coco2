import React from 'react';
import type { LiveOrder } from '../../types';
import { Clock, CheckCircle2, ShoppingBag } from 'lucide-react';
import { SiWhatsapp } from 'react-icons/si';
import { formatTwoPartName } from '@/lib/names';
import { formatMoney } from '@/lib/money';

interface LiveOrdersFeedProps {
  orders: LiveOrder[];
  onConfirmWhatsApp?: (order: LiveOrder) => void;
}

export const LiveOrdersFeed: React.FC<LiveOrdersFeedProps> = ({ orders, onConfirmWhatsApp }) => {
  return (
    <div className="bg-white border border-[#D4D4D4] rounded-surface overflow-hidden shadow-xs">
      <div className="p-4 border-b border-[#D4D4D4] flex items-center justify-between bg-[#F2F2F2]">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-icon bg-[#F2F2F2] border border-[#D4D4D4] flex items-center justify-center">
            <ShoppingBag className="w-4 h-4 text-[#000000]" />
          </div>
          <div>
            <h2 className="text-xs font-bold text-[#000000] tracking-wide uppercase">سجل الطلبات الحديثة</h2>
            <p className="text-[10px] text-[#000000]">متابعة لحظية لكافة الطلبات الواردة</p>
          </div>
        </div>
        <span className="text-[11px] text-[#000000] flex items-center bg-[#F2F2F2] px-3 py-1 rounded-badge border border-[#D4D4D4] font-bold">تحديث تلقائي</span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-right text-xs table-auto border-collapse min-w-max">
          <thead>
            <tr className="border-b border-[#1ED760] text-[#000000] bg-[#F2F2F2] text-xs font-bold">
              <th className="py-3 px-2 font-bold whitespace-nowrap">رقم الطلب</th>
              <th className="py-3 px-2 font-bold whitespace-nowrap">بيانات العميل</th>
              <th className="py-3 px-2 font-bold whitespace-nowrap text-center">المنتجات</th>
              <th className="py-3 px-2 font-bold whitespace-nowrap text-center">الإجمالي</th>
              <th className="py-3 px-2 font-bold whitespace-nowrap text-center">حالة الدفع</th>
              <th className="py-3 px-2 font-bold whitespace-nowrap text-center">حالة الطلب</th>
              <th className="py-3 px-2 font-bold whitespace-nowrap text-center">التوقيت</th>
              <th className="py-3 px-2 font-bold whitespace-nowrap text-center">تأكيد واتساب</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#D4D4D4]">
            {orders.map((order) => (
              <tr key={order.id} className=" transition-colors">
                <td className="py-3 px-2 font-bold text-[#000000] font-mono whitespace-nowrap">{order.orderNumber}</td>
                <td className="py-3 px-2 whitespace-nowrap">
                  <div className="font-bold text-[#000000] truncate">{formatTwoPartName(order.customerName)}</div>
                  <div className="text-[10px] text-[#000000] truncate">{order.customerEmail}</div>
                </td>
                <td className="py-3 px-2 text-[#000000] text-center whitespace-nowrap">{order.itemsCount} عناصر</td>
                <td className="py-3 px-2 font-bold text-[#000000] text-center whitespace-nowrap">{formatMoney(order.total)}</td>
                <td className="py-3 px-2 text-center whitespace-nowrap">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-badge text-[10px] font-bold ${
                      order.paymentStatus === 'paid' ? 'bg-[#F2F2F2] text-[#000000] border border-[#D4D4D4]' : 'bg-[#F2F2F2] text-[#000000] border border-[#1DB954]'
                    }`}
                  >
                    {order.paymentStatus === 'paid' ? <CheckCircle2 className="w-3 h-3 text-[#000000]" /> : <Clock className="w-3 h-3 text-[#000000]" />}
                    {order.paymentLabel ?? (order.paymentStatus === 'paid' ? 'مدفوع بالكامل' : 'غير مدفوع')}
                  </span>
                </td>
                <td className={`py-3 px-2 text-center whitespace-nowrap text-[11px] ${order.statusColor ?? 'text-[#000000]'}`}>
                  {order.statusLabel ?? (order.status === 'completed' ? 'مكتمل' : 'قيد التجهيز')}
                </td>
                <td className="py-3 px-2 text-[11px] text-[#000000] text-center whitespace-nowrap">{order.createdAt}</td>
                <td className="py-3 px-2 text-center whitespace-nowrap">
                  <button
                    onClick={() => onConfirmWhatsApp && onConfirmWhatsApp(order)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-control bg-[#F2F2F2] text-[#000000] text-[11px] font-bold border border-[#D4D4D4] transition cursor-pointer"
                  >
                    <SiWhatsapp className="w-3 h-3 text-[#25D366]" />
                    <span>تأكيد الواتساب</span>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

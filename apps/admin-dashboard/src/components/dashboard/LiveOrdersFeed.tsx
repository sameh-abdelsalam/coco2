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
    <div className="bg-white border border-[#DEE0ED] rounded-surface overflow-hidden shadow-xs">
      <div className="p-4 border-b border-[#DEE0ED] flex items-center justify-between bg-[#F1F2F8]">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-icon bg-[#F1F2F8] border border-[#DEE0ED] flex items-center justify-center">
            <ShoppingBag className="w-4 h-4 text-[#252943]" />
          </div>
          <div>
            <h2 className="text-xs font-bold text-[#252943] tracking-wide uppercase">سجل الطلبات الحديثة</h2>
            <p className="text-[10px] text-[#252943]">متابعة لحظية لكافة الطلبات الواردة</p>
          </div>
        </div>
        <span className="text-[11px] text-[#252943] flex items-center bg-[#F1F2F8] px-3 py-1 rounded-badge border border-[#DEE0ED] font-bold">تحديث تلقائي</span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-right text-xs table-auto border-collapse min-w-max">
          <thead>
            <tr className="border-b border-[#33A4FA] text-[#252943] bg-[#F1F2F8] text-xs font-bold">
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
          <tbody className="divide-y divide-[#DEE0ED]">
            {orders.map((order) => (
              <tr key={order.id} className=" transition-colors">
                <td className="py-3 px-2 font-bold text-[#252943] font-mono whitespace-nowrap">{order.orderNumber}</td>
                <td className="py-3 px-2 whitespace-nowrap">
                  <div className="font-bold text-[#252943] truncate">{formatTwoPartName(order.customerName)}</div>
                  <div className="text-[10px] text-[#252943] truncate">{order.customerEmail}</div>
                </td>
                <td className="py-3 px-2 text-[#252943] text-center whitespace-nowrap">{order.itemsCount} عناصر</td>
                <td className="py-3 px-2 font-bold text-[#252943] text-center whitespace-nowrap">{formatMoney(order.total)}</td>
                <td className="py-3 px-2 text-center whitespace-nowrap">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-badge text-[10px] font-bold ${
                      order.paymentStatus === 'paid' ? 'bg-[#F1F2F8] text-[#252943] border border-[#DEE0ED]' : 'bg-[#F1F2F8] text-[#252943] border border-[#3A4EFB]'
                    }`}
                  >
                    {order.paymentStatus === 'paid' ? <CheckCircle2 className="w-3 h-3 text-[#252943]" /> : <Clock className="w-3 h-3 text-[#252943]" />}
                    {order.paymentLabel ?? (order.paymentStatus === 'paid' ? 'مدفوع بالكامل' : 'غير مدفوع')}
                  </span>
                </td>
                <td className={`py-3 px-2 text-center whitespace-nowrap text-[11px] ${order.statusColor ?? 'text-[#252943]'}`}>
                  {order.statusLabel ?? (order.status === 'completed' ? 'مكتمل' : 'قيد التجهيز')}
                </td>
                <td className="py-3 px-2 text-[11px] text-[#252943] text-center whitespace-nowrap">{order.createdAt}</td>
                <td className="py-3 px-2 text-center whitespace-nowrap">
                  <button
                    onClick={() => onConfirmWhatsApp && onConfirmWhatsApp(order)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-control bg-[#F1F2F8] text-[#252943] text-[11px] font-bold border border-[#DEE0ED] transition cursor-pointer"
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

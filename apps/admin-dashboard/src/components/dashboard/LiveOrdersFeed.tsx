import React from 'react';
import type { LiveOrder } from '../../types';
import { Clock, CheckCircle2, AlertCircle, ShoppingBag } from 'lucide-react';
import { SiWhatsapp } from 'react-icons/si';
import { formatTwoPartName } from '@/lib/names';

interface LiveOrdersFeedProps {
  orders: LiveOrder[];
  onConfirmWhatsApp?: (order: LiveOrder) => void;
}

export const LiveOrdersFeed: React.FC<LiveOrdersFeedProps> = ({
  orders,
  onConfirmWhatsApp,
}) => {
  return (
    <div className="bg-white border border-[#C5CED9] rounded-surface overflow-hidden shadow-xs font-['flat-jooza']">
      <div className="p-4 border-b border-[#C5CED9] flex items-center justify-between bg-[#F1F4F7]">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-icon bg-[#E5F5EB] border border-[#00A844]/30 flex items-center justify-center">
            <ShoppingBag className="w-4 h-4 text-[#00A844]" />
          </div>
          <div>
            <h2 className="text-xs font-bold text-[#17212F] tracking-wide uppercase font-['flat-jooza']">
              سجل الطلبات الحديثة
            </h2>
            <p className="text-[10px] text-[#526174]">متابعة لحظية لكافة الطلبات الواردة</p>
          </div>
        </div>
        <span className="text-[11px] text-[#007E33] flex items-center font-['flat-jooza'] bg-[#E5F5EB] px-3 py-1 rounded-badge border border-[#00A844]/30 font-bold">
          تحديث تلقائي
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-right text-xs table-auto border-collapse min-w-max">
          <thead>
            <tr className="border-b border-[#AAB6C5] text-[#17212F] bg-[#F1F4F7] text-xs font-bold font-['flat-jooza']">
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
          <tbody className="divide-y divide-[#C5CED9] font-['flat-jooza']">
            {orders.map((order) => (
              <tr key={order.id} className=" transition-colors">
                <td className="py-3 px-2 font-bold text-[#00A844] font-mono whitespace-nowrap">
                  {order.orderNumber}
                </td>
                <td className="py-3 px-2 whitespace-nowrap">
                  <div className="font-bold text-[#17212F] truncate">{formatTwoPartName(order.customerName)}</div>
                  <div className="text-[10px] text-[#526174] truncate">{order.customerEmail}</div>
                </td>
                <td className="py-3 px-2 text-[#526174] text-center whitespace-nowrap">{order.itemsCount} عناصر</td>
                <td className="py-3 px-2 font-bold text-[#17212F] text-center whitespace-nowrap">
                  {order.total.toLocaleString()} {order.currency}
                </td>
                <td className="py-3 px-2 text-center whitespace-nowrap">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-badge text-[10px] font-bold ${
                      order.paymentStatus === 'paid'
                        ? 'bg-[#E5F5EB] text-[#007E33] border border-[#00A844]/30'
                        : 'bg-amber-50 text-amber-900 border border-amber-300'
                    }`}
                  >
                    {order.paymentStatus === 'paid' ? (
                      <CheckCircle2 className="w-3 h-3 text-[#00A844]" />
                    ) : (
                      <Clock className="w-3 h-3 text-amber-700" />
                    )}
                    {order.paymentStatus === 'paid' ? 'مدفوع بالكامل' : 'غير مدفوع'}
                  </span>
                </td>
                <td className="py-3 px-2 text-center whitespace-nowrap">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-badge text-[10px] font-bold ${
                      order.status === 'completed'
                        ? 'bg-emerald-50 text-emerald-900 border border-emerald-300'
                        : 'bg-[#F1F4F7] text-[#526174] border border-[#C5CED9]'
                    }`}
                  >
                    {order.status === 'completed' ? (
                      <CheckCircle2 className="w-3 h-3 text-emerald-700" />
                    ) : (
                      <AlertCircle className="w-3 h-3 text-[#526174]" />
                    )}
                    {order.status === 'completed' ? 'مكتمل' : 'قيد التجهيز'}
                  </span>
                </td>
                <td className="py-3 px-2 text-[11px] text-[#526174] text-center whitespace-nowrap">
                  {order.createdAt}
                </td>
                <td className="py-3 px-2 text-center whitespace-nowrap">
                  <button
                    onClick={() => onConfirmWhatsApp && onConfirmWhatsApp(order)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-control bg-[#E5F5EB] text-[#007E33] text-[11px] font-bold border border-[#00A844]/30 transition cursor-pointer font-['flat-jooza']"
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

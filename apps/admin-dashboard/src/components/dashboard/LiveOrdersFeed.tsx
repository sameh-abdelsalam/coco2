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
    <div className="bg-white border border-[#E2E5EB] rounded-surface overflow-hidden shadow-xs">
      <div className="p-4 border-b border-[#E2E5EB] flex items-center justify-between bg-[#F1F5F9]">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-icon bg-[#F1F5F9] border border-[#E60000]/30 flex items-center justify-center">
            <ShoppingBag className="w-4 h-4 text-[#E60000]" />
          </div>
          <div>
            <h2 className="text-xs font-bold text-[#1E2022] tracking-wide uppercase">
              سجل الطلبات الحديثة
            </h2>
            <p className="text-[10px] text-[#64748B]">متابعة لحظية لكافة الطلبات الواردة</p>
          </div>
        </div>
        <span className="text-[11px] text-[#BD0000] flex items-center bg-[#F1F5F9] px-3 py-1 rounded-badge border border-[#E60000]/30 font-bold">
          تحديث تلقائي
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-right text-xs table-auto border-collapse min-w-max">
          <thead>
            <tr className="border-b border-[#CBD2DC] text-[#1E2022] bg-[#F1F5F9] text-xs font-bold">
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
          <tbody className="divide-y divide-[#E2E5EB]">
            {orders.map((order) => (
              <tr key={order.id} className=" transition-colors">
                <td className="py-3 px-2 font-bold text-[#E60000] font-mono whitespace-nowrap">
                  {order.orderNumber}
                </td>
                <td className="py-3 px-2 whitespace-nowrap">
                  <div className="font-bold text-[#1E2022] truncate">{formatTwoPartName(order.customerName)}</div>
                  <div className="text-[10px] text-[#64748B] truncate">{order.customerEmail}</div>
                </td>
                <td className="py-3 px-2 text-[#64748B] text-center whitespace-nowrap">{order.itemsCount} عناصر</td>
                <td className="py-3 px-2 font-bold text-[#1E2022] text-center whitespace-nowrap">
                  {order.total.toLocaleString('en-US')} {order.currency}
                </td>
                <td className="py-3 px-2 text-center whitespace-nowrap">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-badge text-[10px] font-bold ${
                      order.paymentStatus === 'paid'
                        ? 'bg-[#F1F5F9] text-[#BD0000] border border-[#E60000]/30'
                        : 'bg-amber-50 text-amber-900 border border-amber-300'
                    }`}
                  >
                    {order.paymentStatus === 'paid' ? (
                      <CheckCircle2 className="w-3 h-3 text-[#E60000]" />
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
                        : 'bg-[#F1F5F9] text-[#64748B] border border-[#E2E5EB]'
                    }`}
                  >
                    {order.status === 'completed' ? (
                      <CheckCircle2 className="w-3 h-3 text-emerald-700" />
                    ) : (
                      <AlertCircle className="w-3 h-3 text-[#64748B]" />
                    )}
                    {order.status === 'completed' ? 'مكتمل' : 'قيد التجهيز'}
                  </span>
                </td>
                <td className="py-3 px-2 text-[11px] text-[#64748B] text-center whitespace-nowrap">
                  {order.createdAt}
                </td>
                <td className="py-3 px-2 text-center whitespace-nowrap">
                  <button
                    onClick={() => onConfirmWhatsApp && onConfirmWhatsApp(order)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-control bg-[#F1F5F9] text-[#BD0000] text-[11px] font-bold border border-[#E60000]/30 transition cursor-pointer"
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

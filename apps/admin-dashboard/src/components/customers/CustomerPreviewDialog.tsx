import React from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { usePresence } from '@/hooks/use-presence';
import { deliveryRateOf, ordersOfCustomer, type Customer } from '@/lib/customers-store';
import { formatMoney as money } from '@/lib/money';
import { openPage } from '@/lib/notify';
import type { FullOrder } from '@/types';

type Props = {
  /** The customer to show, or null when closed (the last one stays shown while it fades out). */
  customer: Customer | null;
  orders: FullOrder[];
  totalSpent: (c: Customer) => number;
  onClose: () => void;
};

/** Customer preview: orders count, purchases, delivery rate, address and the orders list. */
export const CustomerPreviewDialog: React.FC<Props> = ({ customer, orders, totalSpent, onClose }) => {
  const presence = usePresence(customer);
  if (!presence.mounted) return null;
  const shown = presence.value;
  const list = ordersOfCustomer(shown, orders);
  return (
    <ModalOverlay>
      <div data-state={presence.state} className="motion-backdrop fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 z-[100] backdrop-blur-sm">
        <div role="dialog" aria-modal="true" aria-labelledby="view-customer-title" data-state={presence.state} className="motion-dialog bg-white rounded-surface border border-[#E6E6E6] shadow-2xl max-w-lg w-full overflow-hidden">
          <div className="p-5 border-b border-[#E6E6E6] flex items-center justify-between bg-[#EEEBFF]">
            <div>
              <h3 id="view-customer-title" className="text-base font-bold text-[#333333]">{shown.name}</h3>
              <span className="text-xs text-[#555555]" dir="ltr">{shown.phone}</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="w-8 h-8 rounded-icon bg-white hover:bg-[#EEEBFF] border border-[#E6E6E6] flex items-center justify-center text-[#333333] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="p-5 space-y-3 text-xs">
            <div className="grid grid-cols-3 gap-3 p-3 rounded-container bg-[#EEEBFF] border border-[#E6E6E6] text-center">
              <div>
                <span className="text-[#555555] block">الطلبات</span>
                <span className="font-bold text-[#333333] block mt-0.5">{list.length}</span>
              </div>
              <div>
                <span className="text-[#555555] block">إجمالي المشتريات</span>
                <span className="font-bold text-[#333333] block mt-0.5">{money(totalSpent(shown))}</span>
              </div>
              <div>
                <span className="text-[#555555] block">نسبة الاستلام</span>
                <span className="font-bold text-[#2A06C4] block mt-0.5 inline-flex items-center gap-1 justify-center">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {deliveryRateOf(shown)}%
                </span>
              </div>
            </div>
            <p className="text-[#333333]">
              <span className="text-[#555555]">العنوان: </span>
              {shown.governorate}، {shown.address || 'غير متوفر'}
            </p>
            <div className="rounded-container border border-[#E6E6E6] divide-y divide-[#E6E6E6]">
              {list.length === 0 ? (
                <p className="px-3 py-3 text-center text-[#737373]">لا توجد طلبات لهذا العميل بعد.</p>
              ) : (
                list.map((o) => (
                  <div key={o.id} className="flex items-center justify-between gap-3 px-3 py-2">
                    {/* The order number opens the order (owner, 2026-11-26). */}
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        openPage(`/orders/${o.id}`);
                      }}
                      title={`فتح الطلب ${o.orderNumber}`}
                      className="motion-micro font-bold font-mono text-[#2A06C4] underline underline-offset-2 cursor-pointer"
                    >
                      {o.orderNumber}
                    </button>
                    <span className="text-[#555555]">{o.date}</span>
                    <span className="font-bold text-[#333333]">{money(o.total)}</span>
                    <span className="text-[#555555]">{o.deliveryStatusLabel}</span>
                  </div>
                ))
              )}
            </div>
          </div>
          <div className="p-4 border-t border-[#E6E6E6] bg-[#EEEBFF] flex justify-end">
            <button
              onClick={onClose}
              className="px-4 py-2 bg-white text-[#333333] hover:bg-[#EEEBFF] border border-[#E6E6E6] font-bold rounded-control cursor-pointer"
            >
              إغلاق
            </button>
          </div>
        </div>
      </div>
    </ModalOverlay>
  );
};

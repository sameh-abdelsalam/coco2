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
        <div role="dialog" aria-modal="true" aria-labelledby="view-customer-title" data-state={presence.state} className="motion-dialog bg-white rounded-surface border border-[#C5CED9] shadow-2xl max-w-lg w-full overflow-hidden">
          <div className="p-5 border-b border-[#C5CED9] flex items-center justify-between bg-[#F1F4F7]">
            <div>
              <h3 id="view-customer-title" className="text-base font-bold text-[#17212F]">{shown.name}</h3>
              <span className="text-xs text-[#526174]" dir="ltr">{shown.phone}</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="w-8 h-8 rounded-icon bg-white hover:bg-[#F1F4F7] border border-[#C5CED9] flex items-center justify-center text-[#17212F] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="p-5 space-y-3 text-xs">
            <div className="grid grid-cols-3 gap-3 p-3 rounded-container bg-[#F1F4F7] border border-[#C5CED9] text-center">
              <div>
                <span className="text-[#526174] block">الطلبات</span>
                <span className="font-bold text-[#17212F] block mt-0.5">{list.length}</span>
              </div>
              <div>
                <span className="text-[#526174] block">إجمالي المشتريات</span>
                <span className="font-bold text-[#17212F] block mt-0.5">{money(totalSpent(shown))}</span>
              </div>
              <div>
                <span className="text-[#526174] block">نسبة الاستلام</span>
                <span className="font-bold text-[#007E33] block mt-0.5 inline-flex items-center gap-1 justify-center">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {deliveryRateOf(shown)}%
                </span>
              </div>
            </div>
            <p className="text-[#17212F]">
              <span className="text-[#526174]">العنوان: </span>
              {shown.governorate}، {shown.address || 'غير متوفر'}
            </p>
            <div className="rounded-container border border-[#C5CED9] divide-y divide-[#E1E7EE]">
              {list.length === 0 ? (
                <p className="px-3 py-3 text-center text-[#68778A]">لا توجد طلبات لهذا العميل بعد.</p>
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
                      className="motion-micro font-bold font-mono text-[#007E33] underline underline-offset-2 cursor-pointer"
                    >
                      {o.orderNumber}
                    </button>
                    <span className="text-[#526174]">{o.date}</span>
                    <span className="font-bold text-[#17212F]">{money(o.total)}</span>
                    <span className="text-[#526174]">{o.deliveryStatusLabel}</span>
                  </div>
                ))
              )}
            </div>
          </div>
          <div className="p-4 border-t border-[#C5CED9] bg-[#F1F4F7] flex justify-end">
            <button
              onClick={onClose}
              className="px-4 py-2 bg-white text-[#17212F] hover:bg-[#F1F4F7] border border-[#C5CED9] font-bold rounded-control cursor-pointer"
            >
              إغلاق
            </button>
          </div>
        </div>
      </div>
    </ModalOverlay>
  );
};

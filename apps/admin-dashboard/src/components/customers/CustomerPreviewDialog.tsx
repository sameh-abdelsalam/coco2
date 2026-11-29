import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { usePresence } from '@/hooks/use-presence';
import type { Customer } from '@/lib/customers-store';
import { TierBadge } from '@/components/common/tier-badge';
import { TIER_ADVICE } from '@/lib/customer-tier';
import { AccordionFields, DetailsTable } from '@/components/data-table';
import { useCollection } from '@/lib/collection';
import { ordersStore } from '@/lib/orders-store';
import { fetchOrdersPage } from '@/lib/api/orders-api';
import { formatMoney as money } from '@/lib/money';
import { openPage } from '@/lib/notify';
import type { FullOrder } from '@/types';

/** The newest orders of a phone (main or extra number), read from the server; rows come from the cache. */
function useCustomerOrders(phone: string | undefined): FullOrder[] {
  const [orders] = useCollection(ordersStore);
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => {
    setIds([]);
    if (!phone) return;
    let alive = true;
    fetchOrdersPage(`customer=${encodeURIComponent(phone)}&limit=10`)
      .then((res) => alive && setIds(res.ids))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [phone]);
  return useMemo(() => {
    const byId = new Map(orders.map((o) => [o.id, o]));
    return ids.map((id) => byId.get(id)).filter((o): o is FullOrder => !!o);
  }, [orders, ids]);
}

type Props = {
  /** The customer to show, or null when closed (the last one stays shown while it fades out). */
  customer: Customer | null;
  onClose: () => void;
};

/** Customer preview: the tier and its record (delivered, refused, returned, rates), what is needed before shipping, the address and the last 10 orders with their outcome. */
export const CustomerPreviewDialog: React.FC<Props> = ({ customer, onClose }) => {
  const presence = usePresence(customer);
  const list = useCustomerOrders(presence.value?.phone);
  if (!presence.mounted) return null;
  const shown = presence.value;
  return (
    <ModalOverlay>
      <div data-state={presence.state} className="motion-backdrop fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 z-[100] backdrop-blur-sm">
        <div role="dialog" aria-modal="true" aria-labelledby="view-customer-title" data-state={presence.state} className="motion-dialog bg-white rounded-surface border border-[#C8C8C8] shadow-2xl max-w-lg w-full overflow-hidden">
          <div className="p-5 border-b border-[#C8C8C8] flex items-center justify-between bg-[#EAF7F0]">
            <div>
              <h3 id="view-customer-title" className="text-base font-bold text-[#333333]">{shown.name}</h3>
              <span className="text-xs text-[#555555]" dir="ltr">{shown.phone}</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="w-8 h-8 rounded-icon bg-white hover:bg-[#EAF7F0] border border-[#A8A8A8] flex items-center justify-center text-[#333333] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="p-5 space-y-3 text-xs">
            <div className="grid grid-cols-3 gap-3 p-3 rounded-container bg-[#EAF7F0] border border-[#C8C8C8] text-center">
              <div>
                <span className="text-[#555555] block">الطلبات</span>
                <span className="font-bold text-[#333333] block mt-0.5">{shown.ordersCount ?? 0}</span>
              </div>
              <div>
                <span className="text-[#555555] block">إجمالي المشتريات</span>
                <span className="font-bold text-[#333333] block mt-0.5">{money(shown.totalSpent ?? 0)}</span>
              </div>
              <div>
                <span className="text-[#555555] block">التقييم</span>
                <span className="block mt-0.5"><TierBadge rating={shown.rating} /></span>
              </div>
            </div>
            <AccordionFields
              fields={[
                { label: 'استلم', value: String(shown.rating?.delivered ?? 0) },
                { label: 'رفض', value: String(shown.rating?.refused ?? 0) },
                { label: 'أرجع', value: String(shown.rating?.returned ?? 0) },
                { label: 'نسبة الاستلام', value: shown.rating?.rate == null ? 'عميل جديد' : `${shown.rating.rate}%` },
                { label: 'نسبة الإرجاع', value: `${shown.rating?.returnRate ?? 0}%` },
              ]}
            />
            <p className="text-[#555555] leading-relaxed">{TIER_ADVICE[shown.rating?.tier ?? 'new']} تُحسب النسبة من آخر 10 طلبات منتهية خلال 12 شهرًا، ويُحسب الطلب المرتجع كطلب مستلم.</p>
            <p className="text-[#333333]">
              <span className="text-[#555555]">العنوان: </span>
              {shown.governorate}، {shown.address || 'غير متوفر'}
            </p>
            {list.length === 0 ? (
              <p className="px-3 py-3 text-center text-[#737373] rounded-container border border-[#C8C8C8]">لا توجد طلبات لهذا العميل بعد.</p>
            ) : (
              <DetailsTable
                headers={['آخر 10 طلبات', 'التاريخ', 'المبلغ', 'النتيجة']}
                rows={list.map((o) => [
                    // The order number opens the order (owner, 2026-11-26).
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        openPage(`/orders/${o.id}`);
                      }}
                      title={`فتح الطلب ${o.orderNumber}`}
                      className="motion-micro font-bold font-mono text-[#0B5E3B] underline underline-offset-2 cursor-pointer"
                    >
                      {o.orderNumber}
                    </button>,
                    <span className="text-[#555555]">{o.date}</span>,
                    <span className="text-[#333333]">{money(o.total)}</span>,
                    <span className="text-[#555555]">{o.deliveryStatusLabel}</span>,
                  ])}
              />
            )}
          </div>
          <div className="p-4 border-t border-[#C8C8C8] bg-[#EAF7F0] flex justify-end">
            <button
              onClick={onClose}
              className="px-4 py-2 bg-white text-[#333333] hover:bg-[#EAF7F0] border border-[#A8A8A8] font-bold rounded-control cursor-pointer"
            >
              إغلاق
            </button>
          </div>
        </div>
      </div>
    </ModalOverlay>
  );
};

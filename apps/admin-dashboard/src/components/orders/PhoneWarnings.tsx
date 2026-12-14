import { useEffect, useState } from 'react';
import { lastSeen, remember } from '@/lib/last-seen';
import { AlertTriangle, Ban } from 'lucide-react';
import { fetchOrdersPage } from '@/lib/api/orders-api';
import { useCollection } from '@/lib/collection';
import { blockedText, isCustomerBlocked } from '@/lib/customers-store';
import { useCustomerOfPhone } from '@/components/customers/use-customer-of-phone';
import { ordersStore } from '@/lib/orders-store';
import { isEgyptMobile, normalizePhone } from '@/lib/phone';
import { parseOrderDate } from '@/lib/order-dates';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Warnings under the mobile number on the create-order page: a blocked customer, and orders from the
 * same number in the last day (a likely duplicate), read from the server. The merchant may still
 * save the order.
 */
export function PhoneWarnings({ phone, excludeId }: { phone: string; excludeId?: string }) {
  const [orders] = useCollection(ordersStore);
  const p = normalizePhone(phone);
  const customer = useCustomerOfPhone(phone);
  // The newest orders of this number (main or extra), from the server: the cache may not hold them.
  // A number seen before shows its warning at once while it is read again.
  const [sameNumber, setSameNumber] = useState<{ phone: string; ids: string[] }>(() => ({ phone: p, ids: lastSeen<string[]>(`same-number:${p}`) ?? [] }));
  useEffect(() => {
    if (!isEgyptMobile(p)) return;
    const known = lastSeen<string[]>(`same-number:${p}`);
    if (known) setSameNumber({ phone: p, ids: known });
    let alive = true;
    fetchOrdersPage(`customer=${p}&limit=20`)
      .then((res) => alive && setSameNumber({ phone: p, ids: remember(`same-number:${p}`, res.ids) }))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [p]);
  if (!isEgyptMobile(p)) return null;

  const blocked = customer && isCustomerBlocked(customer) ? blockedText(customer) : '';
  const now = Date.now();
  const ids = new Set(sameNumber.phone === p ? sameNumber.ids : []);
  const recent = orders.filter((o) => {
    if (!ids.has(o.id) || o.id === excludeId || o.deliveryStatus === 'cancelled_before_ship') return false;
    if (normalizePhone(o.customerPhone) !== p && normalizePhone(o.customerAltPhone ?? '') !== p) return false;
    const at = parseOrderDate(o.date)?.getTime();
    return at !== undefined && at <= now && now - at <= DAY_MS;
  });

  if (!blocked && recent.length === 0) return null;
  return (
    <div className="motion-enter space-y-1">
      {blocked && (
        <p className="flex items-center gap-1.5 text-xs text-rose-700">
          <Ban className="w-4 h-4 shrink-0" />
          {blocked}. المتجر يرفض طلباته، ويمكنك إنشاء الطلب من هنا إذا أردت.
        </p>
      )}
      {recent.length > 0 && (
        <p className="flex items-center gap-1.5 text-xs text-amber-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          لهذا الرقم طلب خلال آخر يوم: {recent.map((o) => o.orderNumber).join('، ')}. تأكد أنه ليس طلبًا مكررًا.
        </p>
      )}
    </div>
  );
}

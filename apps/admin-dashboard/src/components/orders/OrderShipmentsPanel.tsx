import { useCallback, useEffect, useRef, useState } from 'react';
import { formatCairoTime } from '@/lib/order-dates';
import { Printer, XCircle } from 'lucide-react';
import { DetailsTable } from '@/components/data-table';
import { ConfirmDialog } from '@/components/data-table';
import { api, errorMessage } from '@/lib/api/client';
import { printCarrierLabel } from '@/lib/api/carriers-api';
import { notify } from '@/lib/notify';
import { useLiveTick } from '@/lib/live-areas';
import { DateLines } from '@/components/common/DateLines';

interface Shipment {
  carrier: string;
  name: string;
  trackingNumber: string;
  status: string;
  attempts: number;
  exceptionReason?: string;
  canCancel: boolean;
  updatedAt: string;
}

/** The canonical shipment statuses in Arabic (carriers.Status on the server). */
const STATUS_LABELS: Record<string, string> = {
  created: 'تم إنشاء الشحنة',
  picked_up: 'استلمها المندوب',
  in_transit: 'في الطريق',
  out_for_delivery: 'خرجت للتوصيل',
  failed_attempt: 'محاولة توصيل لم تتم',
  on_hold: 'متوقفة لدى الشركة',
  delivered: 'تم التوصيل',
  rto: 'في طريق العودة للمتجر',
  returned: 'عادت للمتجر',
  cancelled: 'ملغاة',
  lost_or_damaged: 'مفقودة أو تالفة',
  unknown: 'حالة غير معروفة من الشركة',
};

const when = (s: string) => formatCairoTime(s, { dateStyle: 'short', timeStyle: 'short' });

/**
 * The order's shipments at connected shipping companies (fixes plan step 17): status kept current
 * by the company's pushes and CoCo Orders' own polling, attempts and the company's reason, the company's
 * waybill, and cancel where the company allows it. Hidden when the order has none.
 */
export function OrderShipmentsPanel({ orderId }: { orderId: string }) {
  const [list, setList] = useState<Shipment[]>([]);
  const [cancelling, setCancelling] = useState<Shipment | null>(null);

  // Answers that arrive after the panel closed or moved to another order are dropped.
  const alive = useRef(true);
  const reload = useCallback(
    async (quiet = false) => {
      try {
        const data = (await api<{ data: Shipment[] }>('GET', `/admin/carrier-shipments?orderId=${encodeURIComponent(orderId)}`)).data ?? [];
        if (alive.current) setList(data);
      } catch (e) {
        // A failed read is said, never shown as "no shipments"; a live re-read that fails keeps the list quietly.
        if (alive.current && !quiet) notify.error('تعذّر تحميل شحنات الطلب', { description: errorMessage(e) });
      }
    },
    [orderId],
  );
  useEffect(() => {
    alive.current = true;
    setList([]);
    void reload();
    return () => {
      alive.current = false;
    };
  }, [reload]);
  // A carrier update or a shipping step on any order: this order's shipments are read again, quietly.
  const tick = useLiveTick('orders');
  useEffect(() => {
    if (tick) void reload(true);
  }, [tick, reload]);

  if (list.length === 0) return null;

  const print = (s: Shipment) => printCarrierLabel(s.carrier, s.trackingNumber);

  return (
    <>
      <DetailsTable
        headers={['الشركة', 'رقم الشحنة', 'الحالة لدى الشركة', 'آخر تحديث', 'إجراءات']}
        rows={list.map((s) => [
          s.name || s.carrier,
          <span dir="ltr" className="font-mono">
            {s.trackingNumber}
          </span>,
          <span>
            {STATUS_LABELS[s.status] ?? s.status}
            {s.attempts > 0 && <span className="block text-[11px] text-amber-700">محاولات التوصيل: {s.attempts}</span>}
            {s.exceptionReason && <span className="block text-[11px] text-amber-700">{s.exceptionReason}</span>}
          </span>,
          <DateLines key="when" text={when(s.updatedAt)} />,
          <span className="inline-flex gap-1.5">
            <button
              type="button"
              onClick={() => void print(s)}
              aria-label="طباعة بوليصة الشركة"
              title="طباعة بوليصة الشركة"
              className="motion-micro p-1.5 rounded-icon bg-[var(--c-surface)] text-[var(--c-text)] border border-[var(--c-line-strong)] cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
            </button>
            {s.canCancel && (
              <button
                type="button"
                onClick={() => setCancelling(s)}
                aria-label="إلغاء الشحنة لدى الشركة"
                title="إلغاء الشحنة لدى الشركة"
                className="motion-micro p-1.5 rounded-icon bg-[var(--c-surface)] text-rose-700 border border-rose-300 cursor-pointer"
              >
                <XCircle className="w-3.5 h-3.5" />
              </button>
            )}
          </span>,
        ])}
      />
      <ConfirmDialog
        open={cancelling !== null}
        destructive
        title={`إلغاء الشحنة ${cancelling?.trackingNumber ?? ''}`}
        description="تُلغى الشحنة لدى شركة الشحن. حالة الطلب في CoCo Orders لا تتغير، فغيّرها من خطوات الطلب إن لزم."
        confirmLabel="إلغاء الشحنة"
        doneMessage={false}
        onConfirm={() => {
          const s = cancelling;
          setCancelling(null);
          if (s)
            void api('POST', `/admin/carriers/${s.carrier}/shipments/${encodeURIComponent(s.trackingNumber)}/cancel`).then(
              () => {
                notify.success('تم إلغاء الشحنة لدى الشركة');
                reload();
              },
              (e) => notify.error('تعذّر إلغاء الشحنة', { description: errorMessage(e) }),
            );
        }}
        onCancel={() => setCancelling(null)}
      />
    </>
  );
}

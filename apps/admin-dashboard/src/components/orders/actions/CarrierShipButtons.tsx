import { useState } from 'react';
import { useLastSeen } from '@/lib/last-seen';
import { PackagePlus, Printer } from 'lucide-react';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { ConfirmDialog } from '@/components/data-table';
import { ApiError, api, errorMessage } from '@/lib/api/client';
import { printCarrierLabel } from '@/lib/api/carriers-api';
import { notify } from '@/lib/notify';

interface Connected {
  id: string;
  name: string;
  connections: { environment: string; status: string }[];
}

/**
 * Creates the order's shipment at a shipping company connected with the merchant's own account
 * (fixes plan step 17) and fills the tracking number; then prints the company's own waybill.
 * Shown only for companies with a working connection.
 */
export function CarrierShipButtons({ orderId, tracking, onTracking }: { orderId: string; tracking: string; onTracking: (t: string, carrier: string) => void }) {
  const seen = useLastSeen('carriers', () => api<{ data: Connected[] }>('GET', '/admin/carriers').then((r) => r.data ?? []), { areas: ['carriers'], maxAge: 5 * 60_000 });
  const companies = (seen.data ?? []).filter((c) => c.connections.some((x) => x.environment === 'prod' && x.status === 'ok'));
  const failed = !!seen.error && !seen.data;
  const [busy, setBusy] = useState<string | null>(null);
  const [unsure, setUnsure] = useState<{ company: Connected; tried: string } | null>(null);
  const [made, setMade] = useState<{ id: string; tracking: string } | null>(null);

  // A failed read is said as one: silently hiding the buttons reads as "no company connected".
  if (failed) return <p className="text-[11px] text-rose-700">تعذّر تحميل شركات الشحن المربوطة، فلا يظهر إنشاء الشحنة لدى الشركة. أعد فتح النافذة للمحاولة مرة أخرى.</p>;
  if (companies.length === 0) return null;

  const create = async (c: Connected, checked = false) => {
    setBusy(c.id);
    try {
      const res = await api<{ trackingNumber: string; existing?: boolean }>('POST', `/admin/carriers/${c.id}/shipments`, { orderId, checked });
      onTracking(res.trackingNumber, c.id);
      setMade({ id: c.id, tracking: res.trackingNumber });
      notify.success(res.existing ? `الشحنة موجودة بالفعل في ${c.name}` : `تم إنشاء الشحنة في ${c.name}`, {
        description: `رقم الشحنة ${res.trackingNumber}. أكمل التسليم لحفظه في الطلب.`,
      });
    } catch (e) {
      // The company's answer was lost: a second shipment goes out only after the merchant looked there.
      if (e instanceof ApiError && e.code === 'shipment_unsure') setUnsure({ company: c, tried: e.fields.carrier ?? c.name });
      else notify.error(`تعذّر إنشاء الشحنة في ${c.name}`, { description: errorMessage(e) });
    } finally {
      setBusy(null);
    }
  };

  const print = async (id: string, t: string) => {
    setBusy('label');
    try {
      await printCarrierLabel(id, t);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {companies.map((c) => (
        <button
          key={c.id}
          type="button"
          disabled={!!busy}
          onClick={() => void create(c)}
          className="motion-micro motion-press inline-flex items-center gap-1.5 h-9 px-3 rounded-control text-xs bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] disabled:opacity-60 cursor-pointer"
        >
          {busy === c.id ? <DotsSpinner /> : <PackagePlus className="w-3.5 h-3.5" />}
          إنشاء شحنة في {c.name}
        </button>
      ))}
      {made && made.tracking === tracking && (
        <button
          type="button"
          disabled={!!busy}
          onClick={() => void print(made.id, made.tracking)}
          className="motion-micro motion-press inline-flex items-center gap-1.5 h-9 px-3 rounded-control text-xs bg-[var(--c-surface)] border border-[var(--c-line-strong)] text-[var(--c-text)] cursor-pointer"
        >
          {busy === 'label' ? <DotsSpinner /> : <Printer className="w-3.5 h-3.5" />}
          طباعة بوليصة الشركة
        </button>
      )}
      <ConfirmDialog
        open={unsure !== null}
        title={`تأكد من لوحة ${unsure?.tried ?? 'الشركة'} أولًا`}
        description="لم يصل رد الشركة على المحاولة السابقة، وقد تكون الشحنة أُنشئت عندها. إن وجدت الشحنة هناك فاكتب رقمها هنا يدويًا، وإن لم تجدها فأنشئ شحنة جديدة."
        confirmLabel="لم أجدها، إنشاء شحنة جديدة"
        doneMessage={false}
        onConfirm={() => {
          const c = unsure?.company;
          setUnsure(null);
          if (c) void create(c, true);
        }}
        onCancel={() => setUnsure(null)}
      />
    </div>
  );
}

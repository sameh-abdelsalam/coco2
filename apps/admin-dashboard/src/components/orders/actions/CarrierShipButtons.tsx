import { useEffect, useState } from 'react';
import { PackagePlus, Printer } from 'lucide-react';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { API_URL, api, errorMessage, tokenStore } from '@/lib/api/client';
import { printPdf } from '@/lib/print/frame';
import { notify } from '@/lib/notify';

interface Connected { id: string; name: string; connections: { status: string }[] }

/**
 * Creates the order's shipment at a shipping company connected with the merchant's own account
 * (fixes plan step 17) and fills the tracking number; then prints the company's own waybill.
 * Shown only for companies with a working connection.
 */
export function CarrierShipButtons({ orderId, tracking, onTracking }: { orderId: string; tracking: string; onTracking: (t: string) => void }) {
  const [companies, setCompanies] = useState<Connected[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [made, setMade] = useState<{ id: string; tracking: string } | null>(null);

  useEffect(() => {
    api<{ data: Connected[] }>('GET', '/admin/carriers')
      .then((r) => setCompanies((r.data ?? []).filter((c) => c.connections.some((x) => x.status === 'ok'))))
      .catch(() => setCompanies([]));
  }, []);

  if (companies.length === 0) return null;

  const create = async (c: Connected) => {
    setBusy(c.id);
    try {
      const res = await api<{ trackingNumber: string; existing?: boolean }>('POST', `/admin/carriers/${c.id}/shipments`, { orderId });
      onTracking(res.trackingNumber);
      setMade({ id: c.id, tracking: res.trackingNumber });
      notify.success(res.existing ? `الشحنة موجودة بالفعل في ${c.name}` : `تم إنشاء الشحنة في ${c.name}`, { description: `رقم الشحنة ${res.trackingNumber}. أكمل التسليم لحفظه في الطلب.` });
    } catch (e) {
      notify.error(`تعذّر إنشاء الشحنة في ${c.name}`, { description: errorMessage(e) });
    } finally {
      setBusy(null);
    }
  };

  const print = async (id: string, t: string) => {
    setBusy('label');
    try {
      const res = await fetch(`${API_URL}/admin/carriers/${id}/shipments/${encodeURIComponent(t)}/label`, { headers: { Authorization: `Bearer ${tokenStore.get() ?? ''}` } });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error?.message ?? 'تعذّر جلب البوليصة من الشركة.');
      printPdf(await res.blob());
      notify.success('تم فتح البوليصة للطباعة');
    } catch (e) {
      notify.error('تعذّرت طباعة البوليصة', { description: e instanceof Error ? e.message : errorMessage(e) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {companies.map((c) => (
        <button key={c.id} type="button" disabled={!!busy} onClick={() => void create(c)} className="motion-micro motion-press inline-flex items-center gap-1.5 h-9 px-3 rounded-control text-xs bg-[#0F9D58] text-white hover:bg-[#0B5E3B] disabled:opacity-60 cursor-pointer">
          {busy === c.id ? <DotsSpinner /> : <PackagePlus className="w-3.5 h-3.5" />}
          إنشاء شحنة في {c.name}
        </button>
      ))}
      {made && made.tracking === tracking && (
        <button type="button" disabled={!!busy} onClick={() => void print(made.id, made.tracking)} className="motion-micro motion-press inline-flex items-center gap-1.5 h-9 px-3 rounded-control text-xs bg-white border border-[#A8A8A8] text-[#333333] cursor-pointer">
          {busy === 'label' ? <DotsSpinner /> : <Printer className="w-3.5 h-3.5" />}
          طباعة بوليصة الشركة
        </button>
      )}
    </div>
  );
}

import { API_URL, errorMessage, tokenStore } from '@/lib/api/client';
import { printPdf } from '@/lib/print/frame';
import { notify } from '@/lib/notify';

/** Fetches a shipping company's own waybill for a shipment and prints it through the hidden frame. */
export async function printCarrierLabel(carrier: string, tracking: string): Promise<void> {
  try {
    const res = await fetch(`${API_URL}/admin/carriers/${carrier}/shipments/${encodeURIComponent(tracking)}/label`, {
      headers: { Authorization: `Bearer ${tokenStore.get() ?? ''}` },
    });
    if (!res.ok) throw new Error((await res.json().catch(() => null))?.error?.message ?? 'تعذّر جلب البوليصة من الشركة.');
    printPdf(await res.blob());
    notify.success('تم فتح البوليصة للطباعة');
  } catch (e) {
    notify.error('تعذّرت طباعة البوليصة', { description: e instanceof Error ? e.message : errorMessage(e) });
  }
}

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

/** Sends a company's remittance statement (CSV) and settles the matching shipments. */
export async function importCarrierStatement(carrier: string, file: File): Promise<void> {
  try {
    const res = await fetch(`${API_URL}/admin/carriers/${carrier}/statement`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenStore.get() ?? ''}`, 'Content-Type': 'text/csv' },
      body: await file.text(),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(data?.error?.message ?? 'تعذّر قراءة الكشف.');
    const matched: { status: string }[] = data?.matched ?? [];
    const gaps = matched.filter((m) => m.status === 'discrepancy').length;
    const unknown = (data?.unknown ?? []).length;
    notify.success(`تمت مطابقة ${matched.length} شحنة من الكشف`, {
      description: [gaps ? `${gaps} بفرق في المبلغ تحتاج مراجعتك` : '', unknown ? `${unknown} سطر لا يطابق شحنة في كوكو` : ''].filter(Boolean).join('، ') || 'كل المبالغ مطابقة.',
    });
  } catch (e) {
    notify.error('تعذّر استيراد كشف التحصيل', { description: e instanceof Error ? e.message : errorMessage(e) });
  }
}

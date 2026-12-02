import { API_URL, errorMessage, tokenStore } from '@/lib/api/client';

/** The API answers {"error": "<Arabic text>"} (audit A76: it used to be read as error.message, so the real reason never showed). */
const errorText = (data: unknown): string | undefined => {
  const e = (data as { error?: unknown } | null)?.error;
  return typeof e === 'string' && e ? e : undefined;
};
import { printPdf } from '@/lib/print/frame';
import { notify } from '@/lib/notify';

/** A failed fetch throws a TypeError in English ("Failed to fetch"); the merchant reads Arabic. */
const messageOf = (e: unknown) => (e instanceof TypeError ? 'تعذّر الاتصال بالخادم. تحقق من الإنترنت وحاول مرة أخرى.' : e instanceof Error ? e.message : errorMessage(e));

/** Fetches a shipping company's own waybill for a shipment and prints it through the hidden frame. */
export async function printCarrierLabel(carrier: string, tracking: string): Promise<void> {
  try {
    const res = await fetch(`${API_URL}/admin/carriers/${carrier}/shipments/${encodeURIComponent(tracking)}/label`, {
      headers: { Authorization: `Bearer ${tokenStore.get() ?? ''}` },
    });
    if (!res.ok) throw new Error(errorText(await res.json().catch(() => null)) ?? 'تعذّر جلب البوليصة من الشركة.');
    printPdf(await res.blob());
    notify.success('تم فتح البوليصة للطباعة');
  } catch (e) {
    notify.error('تعذّرت طباعة البوليصة', { description: messageOf(e) });
  }
}

/** One line of a company statement, after the import window matched its columns. */
export interface CarrierStatementLine {
  tracking: string;
  amount: number;
  fees?: number;
  ref: string;
}

/**
 * Sends a company's collection statement and settles the matching shipments (the API reads the
 * CSV `tracking,amount,fees,ref`). Returns the error message, or undefined when it was read.
 */
export async function sendCarrierStatement(carrier: string, lines: CarrierStatementLine[]): Promise<string | undefined> {
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const csv = ['tracking,amount,fees,ref', ...lines.map((l) => [l.tracking, String(l.amount), l.fees === undefined ? '' : String(l.fees), l.ref].map(esc).join(','))].join('\n');
  try {
    const res = await fetch(`${API_URL}/admin/carriers/${carrier}/statement`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenStore.get() ?? ''}`, 'Content-Type': 'text/csv' },
      body: csv,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(errorText(data) ?? 'تعذّر قراءة الكشف.');
    const matched: { status: string }[] = data?.matched ?? [];
    const gaps = matched.filter((m) => m.status === 'discrepancy').length;
    const unknown = (data?.unknown ?? []).length;
    notify.success(`تمت مطابقة ${matched.length} شحنة من الكشف`, {
      description:
        [gaps ? `${gaps} بفرق في المبلغ تحتاج مراجعتك` : '', unknown ? `${unknown} سطر لا يطابق شحنة في CoCo Orders` : ''].filter(Boolean).join('، ') || 'كل المبالغ مطابقة.',
    });
    return undefined;
  } catch (e) {
    const message = messageOf(e);
    notify.error('تعذّر استيراد كشف التحصيل', { description: message });
    return message;
  }
}

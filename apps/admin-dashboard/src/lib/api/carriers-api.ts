import { countWords } from '@/lib/count-words';
import { api, errorMessage } from '@/lib/api/client';
import { printPdf } from '@/lib/print/frame';
import { notify } from '@/lib/notify';

/**
 * A connected shipping company's own waybill and collection statement. Both go through `api`
 * like every other request, so they carry the client and device headers, the idempotency key
 * on the statement write, and the ended-session and stopped-store handling.
 */

/** Fetches a shipping company's own waybill for a shipment and prints it through the hidden frame. */
export async function printCarrierLabel(carrier: string, tracking: string): Promise<void> {
  try {
    const label = await api<Blob>('GET', `/admin/carriers/${encodeURIComponent(carrier)}/shipments/${encodeURIComponent(tracking)}/label`, undefined, { blob: true });
    printPdf(label);
    notify.success('تم فتح البوليصة للطباعة');
  } catch (e) {
    notify.error('تعذّرت طباعة البوليصة', { description: errorMessage(e) });
  }
}

/** One line of a company statement, after the import window matched its columns. */
export interface CarrierStatementLine {
  tracking: string;
  amount: number;
  fees?: number;
  ref: string;
}

interface StatementAnswer {
  matched?: { status: string }[];
  unknown?: unknown[];
}

/**
 * Sends a company's collection statement and settles the matching shipments (the API reads the
 * CSV `tracking,amount,fees,ref`). Returns the error message, or undefined when it was read.
 */
export async function sendCarrierStatement(carrier: string, lines: CarrierStatementLine[]): Promise<string | undefined> {
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const csv = ['tracking,amount,fees,ref', ...lines.map((l) => [l.tracking, String(l.amount), l.fees === undefined ? '' : String(l.fees), l.ref].map(esc).join(','))].join('\n');
  try {
    const data = await api<StatementAnswer>('POST', `/admin/carriers/${encodeURIComponent(carrier)}/statement`, csv, { csv: true });
    const matched = data?.matched ?? [];
    const gaps = matched.filter((m) => m.status === 'discrepancy').length;
    const unknown = (data?.unknown ?? []).length;
    notify.success(`تمت مطابقة ${countWords(matched.length, 'shipment', true)} من الكشف`, {
      description:
        [gaps ? `${gaps} بفرق في المبلغ تحتاج مراجعتك` : '', unknown ? `${unknown} من السطور بلا شحنة مطابقة في CoCo Orders` : ''].filter(Boolean).join('، ') ||
        'كل المبالغ مطابقة.',
    });
    return undefined;
  } catch (e) {
    const message = errorMessage(e);
    notify.error('تعذّر استيراد كشف التحصيل', { description: message });
    return message;
  }
}

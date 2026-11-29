import { API_URL, errorMessage, tokenStore } from '@/lib/api/client';
import { readSheetFile } from '@/lib/sheets/read';
import { autoMap, missingFields, type SheetField } from '@/lib/sheets/match';
import { cleanMoney } from '@/lib/sheets/clean';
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
      body: await statementCsv(file),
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

/** The statement fields and the names companies give their columns (flexible import plan, phase 4). */
const STATEMENT_FIELDS: SheetField[] = [
  { key: 'tracking', label: 'رقم الشحنة', required: true, synonyms: ['رقم التتبع', 'رقم البوليصة', 'awb', 'awb no', 'tracking', 'tracking number', 'barcode', 'bar code', 'shipment', 'waybill', 'كود الشحنة'] },
  { key: 'amount', label: 'المبلغ', required: true, synonyms: ['المبلغ المحصل', 'المحصل', 'التحصيل', 'cod', 'cod amount', 'cod value', 'collected', 'collected amount', 'cash', 'amount'] },
  { key: 'fees', label: 'الرسوم', synonyms: ['رسوم الشحن', 'المصاريف', 'fees', 'fee', 'shipping fees', 'charges', 'deductions'] },
  { key: 'ref', label: 'المرجع', synonyms: ['رقم التوريد', 'رقم الدفعة', 'reference', 'ref', 'payout', 'settlement', 'cash cycle'] },
];

/**
 * Reads any company statement (Excel or CSV, any column names) into the statement CSV the API
 * reads: columns matched by name, amounts cleaned ("1,250 ج.م" -> 1250). A required column that
 * cannot be found is reported by name.
 */
async function statementCsv(file: File): Promise<string> {
  const sheet = await readSheetFile(file);
  const mapping = autoMap(STATEMENT_FIELDS, sheet.headers);
  const missing = missingFields(STATEMENT_FIELDS, mapping);
  if (missing.length) throw new Error(`لم يُعرف عمود: ${missing.map((f) => f.label).join('، ')}. أعمدة الملف: ${sheet.headers.join('، ')}`);
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = sheet.records.map((r) => {
    const money = (k: string) => (mapping[k] ? String(cleanMoney(r[mapping[k]] ?? '') ?? '') : '');
    return [r[mapping.tracking] ?? '', money('amount'), money('fees'), mapping.ref ? r[mapping.ref] ?? '' : ''].map((v) => esc(String(v).trim())).join(',');
  });
  return ['tracking,amount,fees,ref', ...lines].join('\n');
}

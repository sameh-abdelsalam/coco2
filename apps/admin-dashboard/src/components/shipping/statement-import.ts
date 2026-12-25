import type { ImportRow, ImportSpec } from '@/components/common/ImportDialog';
import { cleanMoney } from '@/lib/sheets/clean';
import { formatMoney } from '@/lib/money';
import { sendCarrierStatement, type CarrierStatementLine } from '@/lib/api/carriers-api';

/**
 * Importing a shipping company's collection statement (owner, 2026-11-30: flexible, each merchant
 * sets it once). Any company's Excel, CSV or Google Sheet: columns are matched by name; when one
 * is unknown, or the merchant wants to correct one, the import window asks which column is which,
 * and that choice is saved per company for the whole team (import templates).
 */

const H = { tracking: 'رقم الشحنة', amount: 'المبلغ المحصل', fees: 'الرسوم', ref: 'المرجع' };

export function readStatementRows(records: Record<string, string>[]): ImportRow<CarrierStatementLine>[] {
  const seen = new Set<string>();
  return records.map((r, i) => {
    const tracking = (r[H.tracking] ?? '').trim();
    const amount = cleanMoney(r[H.amount] ?? '');
    const fees = (r[H.fees] ?? '').trim() ? cleanMoney(r[H.fees]) : undefined;
    const line = i + 2;
    const label = tracking || 'بدون رقم شحنة';
    if (!tracking) return { line, label, error: 'رقم الشحنة فارغ' };
    // The same shipment twice in one statement would settle it twice; the second row is refused.
    if (seen.has(tracking)) return { line, label, error: 'رقم الشحنة مكرر في الكشف' };
    seen.add(tracking);
    if (amount === undefined) return { line, label, error: 'المبلغ المحصل غير مفهوم' };
    // A fees cell that is not a number is an error, never silently dropped (the fees would be lost).
    if ((r[H.fees] ?? '').trim() && fees === undefined) return { line, label, error: 'الرسوم غير مفهومة' };
    if (amount < 0) return { line, label, error: 'المبلغ المحصل لا يكون بالسالب' };
    if ((fees ?? 0) < 0) return { line, label, error: 'الرسوم لا تكون بالسالب' };
    // A zero amount with fees is a real net-zero handover; nothing at all settles nothing.
    if (amount + (fees ?? 0) <= 0) return { line, label, error: 'المبلغ والرسوم صفر، فلا شيء يُسوَّى لهذه الشحنة' };
    return { line, label: `${tracking}: ${formatMoney(amount)}`, value: { tracking, amount, fees, ref: (r[H.ref] ?? '').trim() } };
  });
}

/** The import window's spec for one company's statement. */
export const statementImportSpec = (carrier: string, name: string): ImportSpec<CarrierStatementLine> => ({
  title: `استيراد كشف تحصيل ${name}`,
  hint: 'ارفع كشف الشركة كما هو. يتعرف CoCo Orders على عمود رقم الشحنة والمبلغ المحصل، وإن لم يعرف عمودًا يسألك عنه مرة واحدة ويحفظ اختيارك لهذه الشركة. بعدها تُطابق كل شحنة ويُسجَّل المبلغ في حساب الطلب.',
  headers: [H.tracking, H.amount, H.fees, H.ref],
  example: [['AWB123456', '1250', '45', 'دفعة 12']],
  templateName: `statement-${carrier}`,
  noun: 'shipment',
  synonyms: {
    [H.tracking]: ['رقم التتبع', 'رقم البوليصة', 'كود الشحنة', 'awb', 'awb no', 'tracking', 'tracking number', 'barcode', 'bar code', 'shipment', 'waybill'],
    [H.amount]: ['المبلغ', 'المحصل', 'التحصيل', 'cod', 'cod amount', 'cod value', 'collected', 'collected amount', 'cash', 'amount'],
    [H.fees]: ['رسوم الشحن', 'المصاريف', 'fees', 'fee', 'shipping fees', 'charges', 'deductions'],
    [H.ref]: ['رقم التوريد', 'رقم الدفعة', 'reference', 'ref', 'payout', 'settlement', 'cash cycle'],
  },
  read: readStatementRows,
  saveAll: (lines) => sendCarrierStatement(carrier, lines),
});

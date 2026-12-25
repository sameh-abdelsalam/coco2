import { defaultPrepay, type PrepaySettings } from '@/lib/integrations-store';
import { formatMoney } from '@/lib/money';
import type { FieldErrors } from '@/components/common/form';

/**
 * Helpers for a transfer method's advance-payment rules (what the customer pays ahead): filling the
 * defaults, the client-side checks (mirror the server's `PrepaySettings.Validate`), and the plain
 * sentence that tells the merchant what the store's customer sees now.
 */

/** The platform's cap on the transfer waiting time, same as MaxTransferMinutes in the API. */
export const MAX_TRANSFER_MINUTES = 60;

/** A method's saved rules with the defaults filled in, for the settings page. */
export const prepayFromSettings = (p?: PrepaySettings): PrepaySettings => ({ ...defaultPrepay(), ...(p ?? {}) });

/** One message per field, under the same keys the fields show their errors. */
export const validatePrepay = (p: PrepaySettings): FieldErrors => {
  const errs: FieldErrors = {};
  if (p.mode !== 'full') {
    if (p.depositRule === 'fixed' && !(Number(p.depositValue) > 0)) errs.depositValue = 'اكتب مبلغ الدفع الجزئي.';
    if (p.depositRule === 'percent' && !(Number(p.depositPercent) > 0 && Number(p.depositPercent) < 100)) errs.depositValue = 'نسبة الدفع الجزئي تكون أكبر من صفر وأقل من 100.';
  }
  if ((p.depositMinOrder ?? 0) < 0) errs.depositMinOrder = 'المبلغ لا يكون أقل من صفر.';
  if (!(p.timeoutMinutes >= 1 && p.timeoutMinutes <= MAX_TRANSFER_MINUTES)) errs.timeoutMinutes = 'مهلة التحويل من دقيقة إلى 60 دقيقة.';
  // The reminder may come after the waiting time ends: it then starts a new one (owner, 2026-12-04).
  if (p.reminderAuto && !(p.reminderMinutes >= 1)) errs.reminderMinutes = 'التذكير يكون بعد دقيقة على الأقل.';
  return errs;
};

/** The same account twice would show the customer the same number twice. */
export const validateAccounts = (accounts: string[]): FieldErrors => {
  const errs: FieldErrors = {};
  const seen = new Set<string>();
  accounts.forEach((a, i) => {
    const v = a.trim().toLowerCase();
    if (!v) return;
    if (seen.has(v)) errs['account-' + i] = 'هذا الرقم أو العنوان مكرر. احذف التكرار.';
    seen.add(v);
  });
  return errs;
};

/** A zero or negative fee or limit is a typing mistake, not a rule. */
export const validateAmounts = (s: { extraFee?: string; maxOrderValue?: string; prepaidDiscount?: string }): FieldErrors => {
  const errs: FieldErrors = {};
  if (s.prepaidDiscount && !(Number(s.prepaidDiscount) > 0 && Number(s.prepaidDiscount) <= 100)) errs.prepaidDiscount = 'خصم الدفع المقدم يكون أكبر من صفر وحتى 100%.';
  if (s.extraFee && !(Number(s.extraFee) > 0)) errs.extraFee = 'الرسوم تكون أكبر من صفر، أو اتركها فارغة.';
  if (s.maxOrderValue && !(Number(s.maxOrderValue) > 0)) errs.maxOrderValue = 'أقصى قيمة للطلب تكون أكبر من صفر، أو اتركها فارغة.';
  return errs;
};

/** How the deposit is described in a sentence. */
const depositText = (p: PrepaySettings): string => {
  if (p.depositRule === 'fixed') return `${formatMoney(Number(p.depositValue) || 0)} دفعًا جزئيًا`;
  if (p.depositRule === 'percent') return `${p.depositPercent || 0}% من قيمة الطلب دفعًا جزئيًا`;
  return 'مصاريف الشحن دفعًا جزئيًا';
};

/**
 * The lines of the card that explains, from the saved settings, what the store's customer sees now.
 * The first line is the rule, the rest are the extra terms and the note about dashboard orders.
 */
export const prepaySummary = (p: PrepaySettings, extra: { discount?: number; extraFee?: number; maxOrderValue?: number }): string[] => {
  const lines: string[] = [];
  const deposit = depositText(p);
  if (p.mode === 'full') {
    lines.push('يدفع عملاؤك قيمة الطلب كاملةً تحويلًا قبل الشحن.');
  } else if (p.mode === 'deposit') {
    lines.push(`يحوّل عملاؤك ${deposit} قبل الشحن، ويدفعون باقي قيمة الطلب عند الاستلام.`);
  } else {
    const first = p.defaultChoice === 'deposit' ? 'ويظهر لهم الدفع الجزئي أولًا' : 'ويظهر لهم الدفع الكامل أولًا';
    let line = `يختار عملاؤك بين دفع قيمة الطلب كاملةً تحويلًا أو دفع ${deposit} قبل الشحن ودفع الباقي عند الاستلام، ${first}.`;
    if ((p.depositMinOrder ?? 0) > 0) line += ` ولا يظهر خيار الدفع الجزئي إلا للطلبات من ${formatMoney(p.depositMinOrder || 0)} فأكثر.`;
    lines.push(line);
  }
  if (p.depositRule === 'shipping' && p.mode !== 'full')
    lines.push(`مثال: على طلب مصاريف شحنه ${formatMoney(60)}، يحوّل العميل ${formatMoney(60)} دفعًا جزئيًا ويدفع الباقي عند الاستلام.`);
  if (Number(extra.discount) > 0) lines.push(`ويحصل العميل على خصم ${extra.discount}% عند الدفع المقدم.`);
  if (Number(extra.extraFee) > 0) lines.push(`وتُضاف رسوم ${formatMoney(Number(extra.extraFee))} على الطلب عند اختيار هذه الطريقة.`);
  if (Number(extra.maxOrderValue) > 0) lines.push(`ولا تظهر هذه الطريقة للطلبات الأعلى من ${formatMoney(Number(extra.maxOrderValue))}.`);
  lines.push('تُطبَّق هذه القواعد في المتجر. أما الطلبات التي تنشئها من لوحة التحكم فتختار فيها المدفوع مقدمًا بحرية.');
  return lines;
};

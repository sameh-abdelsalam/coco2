import { defaultPrepay, type PrepayOption, type PrepayPlan, type PrepaySettings } from '@/lib/integrations-store';
import type { FieldErrors } from '@/components/common/form';

/**
 * Helpers for the advance-payment rules (what the customer pays ahead and what it gives them): the
 * form's own shape, the client-side checks (mirror the server's `PrepaySettings.Validate`), and the
 * example the page shows.
 */

/** The platform's cap on the transfer waiting time, same as MaxTransferMinutes in the API. */
export const MAX_TRANSFER_MINUTES = 60;

/** The saved rules with the defaults filled in. */
export const prepayFromSettings = (p?: PrepaySettings): PrepaySettings => ({ ...defaultPrepay(), ...(p ?? {}) });

export const numberText = (n?: number) => (n ? String(n) : '');
export const textNumber = (s: string) => (s.trim() === '' ? undefined : Number(s));

/** One choice as its card edits it: amounts stay as typed, so "12." can be written. */
export interface OptionDraft {
  on: boolean;
  reward: 'none' | 'discount' | 'shipping' | 'both';
  by: 'percent' | 'amount';
  percent: string;
  amount: string;
}

export const optionDraft = (o: PrepayOption): OptionDraft => {
  const discount = !!(o.discountPercent || o.discountAmount);
  return {
    on: o.on,
    reward: discount ? (o.freeShipping ? 'both' : 'discount') : o.freeShipping ? 'shipping' : 'none',
    by: o.discountAmount ? 'amount' : 'percent',
    percent: numberText(o.discountPercent),
    amount: numberText(o.discountAmount),
  };
};

const takesOff = (d: OptionDraft) => d.reward === 'discount' || d.reward === 'both';

/** What is sent: only the kind of reward chosen, so a hidden box never counts. */
export const optionOf = (d: OptionDraft): PrepayOption => ({
  on: d.on,
  discountPercent: takesOff(d) && d.by === 'percent' ? textNumber(d.percent) : undefined,
  discountAmount: takesOff(d) && d.by === 'amount' ? textNumber(d.amount) : undefined,
  freeShipping: d.reward === 'shipping' || d.reward === 'both' || undefined,
});

/** The error of a choice's discount box. */
export const validateOption = (plan: PrepayPlan, d: OptionDraft): FieldErrors => {
  if (!takesOff(d)) return {};
  if (d.by === 'percent') return Number(d.percent) > 0 && Number(d.percent) <= 100 ? {} : { [`${plan}Discount`]: 'نسبة الخصم تكون أكبر من صفر وحتى 100.' };
  return Number(d.amount) > 0 ? {} : { [`${plan}Discount`]: 'اكتب مبلغ الخصم.' };
};

/** The error of the deposit's own box. */
export const validateDeposit = (on: boolean, rule: PrepaySettings['depositRule'], value: string, percent: string): FieldErrors => {
  if (!on) return {};
  if (rule === 'fixed') return Number(value) > 0 ? {} : { depositValue: 'اكتب مبلغ العربون.' };
  return Number(percent) > 0 && Number(percent) < 100 ? {} : { depositValue: 'نسبة العربون تكون أكبر من صفر وأقل من 100.' };
};

/** The waiting time and the reminder. */
export const validateWait = (p: Pick<PrepaySettings, 'timeoutMinutes' | 'reminderAuto' | 'reminderMinutes'>): FieldErrors => {
  const errs: FieldErrors = {};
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
    if (seen.has(v)) errs['account-' + i] = 'طريقة التحويل هذه مكررة. احذف التكرار.';
    if (v.length > 80) errs['account-' + i] = 'طريقة التحويل 80 حرفًا على الأكثر.';
    seen.add(v);
  });
  return errs;
};

/** A zero or negative fee or limit is a typing mistake, not a rule. */
export const validateAmounts = (s: { extraFee?: string; maxOrderValue?: string; partMinOrder?: string }): FieldErrors => {
  const errs: FieldErrors = {};
  if (s.extraFee && !(Number(s.extraFee) > 0)) errs.extraFee = 'الرسوم تكون أكبر من صفر، أو اتركها فارغة.';
  if (s.maxOrderValue && !(Number(s.maxOrderValue) > 0)) errs.maxOrderValue = 'أقصى قيمة للطلب تكون أكبر من صفر، أو اتركها فارغة.';
  if (s.partMinOrder && !(Number(s.partMinOrder) > 0)) errs.partMinOrder = 'أقل قيمة للطلب تكون أكبر من صفر، أو اتركها فارغة.';
  return errs;
};

export const PLANS: PrepayPlan[] = ['full', 'shipping', 'deposit'];

/**
 * The example under the customer's eyes: what each offered choice asks now and on delivery for one
 * order. A real order is priced by the server alone (`pricing.Options`); this follows its rules.
 */
export function prepayExample(p: PrepaySettings, products: number, shipping: number, extraFee = 0) {
  return PLANS.filter((plan) => p[plan].on).flatMap((plan) => {
    const o = p[plan];
    const discount = Math.min(o.discountPercent ? Math.round(products * o.discountPercent) / 100 : (o.discountAmount ?? 0), products);
    const freeShipping = !!o.freeShipping && plan !== 'shipping';
    const total = products - discount + (freeShipping ? 0 : shipping) + extraFee;
    const deposit = p.depositRule === 'fixed' ? (p.depositValue ?? 0) : Math.round(total * (p.depositPercent ?? 0)) / 100;
    const now = Math.min(plan === 'full' ? total : plan === 'shipping' ? shipping : deposit, total);
    if (plan !== 'full' && (now <= 0 || now >= total || products < (p.partMinOrder ?? 0))) return [];
    return [{ plan, now, later: total - now, discount, freeShipping }];
  });
}

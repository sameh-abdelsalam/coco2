/**
 * Single source of truth for order payment statuses (labels in Modern Standard Arabic).
 * The server computes an order's status from its money ledger (`internal/orders/ledger.go`);
 * it is never picked by hand.
 */
export const PAYMENT_STATUSES = [
  { id: 'unpaid', label: 'عند الاستلام', badge: 'bg-[var(--c-brand-soft)] text-[var(--c-text)] border border-[var(--c-line)]', solid: 'bg-[var(--c-text-2)]' },
  { id: 'awaiting_transfer', label: 'انتظار التحويل', badge: 'bg-orange-50 text-orange-900 border border-orange-300', solid: 'bg-orange-500' },
  { id: 'awaiting_confirmation', label: 'فحص التحويل', badge: 'bg-amber-50 text-amber-900 border border-amber-300', solid: 'bg-amber-500' },
  { id: 'partially_paid', label: 'مدفوع جزئيًا', badge: 'bg-sky-50 text-sky-900 border border-sky-300', solid: 'bg-sky-600' },
  { id: 'paid', label: 'مدفوع بالكامل', badge: 'bg-[var(--c-brand-soft)] text-[var(--c-brand)] border border-[var(--c-brand)]/30', solid: 'bg-[var(--c-brand)]' },
  { id: 'collected_by_courier', label: 'حصّله المندوب', badge: 'bg-emerald-50 text-emerald-900 border border-emerald-300', solid: 'bg-emerald-600' },
  { id: 'payment_issue', label: 'فشل التحويل', badge: 'bg-rose-50 text-rose-800 border border-rose-300', solid: 'bg-rose-600' },
  { id: 'refunded', label: 'تم رد المبلغ', badge: 'bg-violet-50 text-violet-900 border border-violet-300', solid: 'bg-violet-600' },
] as const;

export type PaymentStatus = (typeof PAYMENT_STATUSES)[number]['id'];

export const getPaymentStatus = (id: string) => PAYMENT_STATUSES.find((s) => s.id === id) ?? PAYMENT_STATUSES[0];

/** Statuses where the order's money has been received. */
export const isPaymentReceived = (id: string) => id === 'paid' || id === 'collected_by_courier';

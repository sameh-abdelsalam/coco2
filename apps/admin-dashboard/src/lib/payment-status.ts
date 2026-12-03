/**
 * Single source of truth for order payment statuses (labels in Modern Standard Arabic).
 * The server computes an order's status from its money ledger (`internal/orders/ledger.go`);
 * it is never picked by hand.
 */
export const PAYMENT_STATUSES = [
  { id: 'unpaid', label: 'عند الاستلام', badge: 'bg-[#F1F2F8] text-[#252943] border border-[#DEE0ED]', solid: 'bg-[#33A4FA]' },
  { id: 'awaiting_transfer', label: 'انتظار التحويل', badge: 'bg-[#F1F2F8] text-[#252943] border border-[#DEE0ED]', solid: 'bg-[#33A4FA]' },
  { id: 'awaiting_confirmation', label: 'فحص التحويل', badge: 'bg-[#F1F2F8] text-[#252943] border border-[#3A4EFB]', solid: 'bg-[#3A4EFB]' },
  { id: 'partially_paid', label: 'مدفوع جزئيًا', badge: 'bg-[#F1F2F8] text-[#252943] border border-[#DEE0ED]', solid: 'bg-[#33A4FA]' },
  { id: 'paid', label: 'مدفوع بالكامل', badge: 'bg-[#F1F2F8] text-[#252943] border border-[#33A4FA]/30', solid: 'bg-[#3A4EFB]' },
  { id: 'collected_by_courier', label: 'حصّله المندوب', badge: 'bg-[#F1F2F8] text-[#252943] border border-[#3A4EFB]', solid: 'bg-[#3A4EFB]' },
  { id: 'payment_issue', label: 'فشل التحويل', badge: 'bg-[#F1F2F8] text-[#252943] border border-[#252943]', solid: 'bg-[#252943]' },
  { id: 'refunded', label: 'تم رد المبلغ', badge: 'bg-[#F1F2F8] text-[#252943] border border-[#DEE0ED]', solid: 'bg-[#33A4FA]' },
] as const;

export type PaymentStatus = (typeof PAYMENT_STATUSES)[number]['id'];

export const getPaymentStatus = (id: string) => PAYMENT_STATUSES.find((s) => s.id === id) ?? PAYMENT_STATUSES[0];

/** Statuses where the order's money has been received. */
export const isPaymentReceived = (id: string) => id === 'paid' || id === 'collected_by_courier';

/**
 * Single source of truth for order payment statuses (labels in Modern Standard Arabic).
 * The server computes an order's status from its money ledger (`internal/orders/ledger.go`);
 * it is never picked by hand.
 */
export const PAYMENT_STATUSES = [
  { id: 'unpaid', label: 'عند الاستلام', badge: 'bg-[#F2F2F2] text-[#000000] border border-[#D4D4D4]', solid: 'bg-[#1ED760]' },
  { id: 'awaiting_transfer', label: 'انتظار التحويل', badge: 'bg-[#F2F2F2] text-[#000000] border border-[#D4D4D4]', solid: 'bg-[#1ED760]' },
  { id: 'awaiting_confirmation', label: 'فحص التحويل', badge: 'bg-[#F2F2F2] text-[#000000] border border-[#1DB954]', solid: 'bg-[#1DB954]' },
  { id: 'partially_paid', label: 'مدفوع جزئيًا', badge: 'bg-[#F2F2F2] text-[#000000] border border-[#D4D4D4]', solid: 'bg-[#1ED760]' },
  { id: 'paid', label: 'مدفوع بالكامل', badge: 'bg-[#F2F2F2] text-[#000000] border border-[#1ED760]/30', solid: 'bg-[#1DB954]' },
  { id: 'collected_by_courier', label: 'حصّله المندوب', badge: 'bg-[#F2F2F2] text-[#000000] border border-[#1DB954]', solid: 'bg-[#1DB954]' },
  { id: 'payment_issue', label: 'فشل التحويل', badge: 'bg-[#F2F2F2] text-[#000000] border border-[#000000]', solid: 'bg-[#000000]' },
  { id: 'refunded', label: 'تم رد المبلغ', badge: 'bg-[#F2F2F2] text-[#000000] border border-[#D4D4D4]', solid: 'bg-[#1ED760]' },
] as const;

export type PaymentStatus = (typeof PAYMENT_STATUSES)[number]['id'];

export const getPaymentStatus = (id: string) => PAYMENT_STATUSES.find((s) => s.id === id) ?? PAYMENT_STATUSES[0];

/** Statuses where the order's money has been received. */
export const isPaymentReceived = (id: string) => id === 'paid' || id === 'collected_by_courier';

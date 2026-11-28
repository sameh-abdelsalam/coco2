/**
 * Single source of truth for order payment statuses (labels in Modern Standard Arabic).
 * The status of an order is computed from its money ledger by `derivePaymentStatus`
 * (src/lib/order-flow/ledger.ts); it is never picked by hand.
 */
export const PAYMENT_STATUSES = [
  { id: 'unpaid', label: 'الدفع عند الاستلام', badge: 'bg-[#F3EEFF] text-[#333333] border border-[#E6E6E6]', solid: 'bg-[#555555]' },
  { id: 'awaiting_transfer', label: 'في انتظار التحويل من المتجر', badge: 'bg-orange-50 text-orange-900 border border-orange-300', solid: 'bg-orange-500' },
  { id: 'awaiting_confirmation', label: 'جارٍ التحقق من تحويل المتجر', badge: 'bg-amber-50 text-amber-900 border border-amber-300', solid: 'bg-amber-500' },
  { id: 'partially_paid', label: 'مدفوع جزئيًا', badge: 'bg-sky-50 text-sky-900 border border-sky-300', solid: 'bg-sky-600' },
  { id: 'paid', label: 'مدفوع بالكامل', badge: 'bg-[#DCFCE7] text-[#15803D] border border-[#16A34A]/30', solid: 'bg-[#16A34A]' },
  { id: 'collected_by_courier', label: 'تم التحصيل عبر المندوب', badge: 'bg-emerald-50 text-emerald-900 border border-emerald-300', solid: 'bg-emerald-600' },
  { id: 'payment_issue', label: 'فشل الدفع من المتجر', badge: 'bg-rose-50 text-rose-800 border border-rose-300', solid: 'bg-rose-600' },
  { id: 'refunded', label: 'تم استرداد المبلغ للعميل', badge: 'bg-violet-50 text-violet-900 border border-violet-300', solid: 'bg-violet-600' },
] as const

export type PaymentStatus = (typeof PAYMENT_STATUSES)[number]['id']

export const getPaymentStatus = (id: string) =>
  PAYMENT_STATUSES.find((s) => s.id === id) ?? PAYMENT_STATUSES[0]

/** Statuses where the order's money has been received. */
export const isPaymentReceived = (id: string) => id === 'paid' || id === 'collected_by_courier'

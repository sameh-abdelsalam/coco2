import { getPaymentStatus } from '@/lib/payment-status'
import { derivePaymentStatus, moneySummary } from '@/lib/order-flow/ledger'
import { STATUS_VIEW_LABELS, orderStatusView } from '@/components/orders/order-statuses'
import type { FullOrder } from '@/types'

/**
 * Derived fields are never set by hand: the shown status and its label follow the stored status
 * (and who set it), and the payment status and amount paid in advance follow the money ledger.
 */
export function withDerived(order: FullOrder): FullOrder {
  const paymentStatus = derivePaymentStatus(order)
  const statusView = orderStatusView(order)
  return {
    ...order,
    statusView,
    deliveryStatusLabel: STATUS_VIEW_LABELS[statusView],
    paymentStatus,
    paymentStatusLabel: getPaymentStatus(paymentStatus).label,
    paidAmount: moneySummary(order).transferred,
  }
}

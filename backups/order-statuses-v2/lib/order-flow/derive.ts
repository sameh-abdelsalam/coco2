import { getPaymentStatus } from '@/lib/payment-status'
import { derivePaymentStatus, moneySummary } from '@/lib/order-flow/ledger'
import { deliveryLabel } from '@/components/orders/order-statuses'
import type { FullOrder } from '@/types'

/**
 * Derived fields are never set by hand: the delivery label follows the status id, and the payment
 * status and amount paid in advance follow the money ledger.
 */
export function withDerived(order: FullOrder): FullOrder {
  const paymentStatus = derivePaymentStatus(order)
  return {
    ...order,
    deliveryStatusLabel: deliveryLabel(order.deliveryStatus),
    paymentStatus,
    paymentStatusLabel: getPaymentStatus(paymentStatus).label,
    paidAmount: moneySummary(order).transferred,
  }
}

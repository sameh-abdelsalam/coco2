import type { PaymentStatus } from '@/lib/payment-status'
import type { FullOrder, MoneyEntry } from '@/types'

/** Labels of the money movements, as shown in the order's money ledger. */
export const MONEY_KIND_LABELS: Record<MoneyEntry['kind'], string> = {
  transfer: 'تحويل من العميل',
  credit: 'رصيد من قطع مرتجعة',
  cod_collected: 'حصّله المندوب',
  refund: 'رد للعميل',
  remittance: 'ورّدته شركة الشحن',
  compensation: 'تعويض من شركة الشحن',
  charge: 'مبلغ محصّل من العميل على مرتجع',
}

const sum = (entries: MoneyEntry[], kind: MoneyEntry['kind']) => entries.filter((e) => e.kind === kind).reduce((s, e) => s + e.amount, 0)

/** Every number the order screens need, computed from the ledger only. */
export function moneySummary(o: FullOrder) {
  const ledger = o.ledger ?? []
  // Credit from returned pieces counts like money paid in advance.
  const transferred = sum(ledger, 'transfer') + sum(ledger, 'credit')
  const collected = sum(ledger, 'cod_collected')
  const refunded = sum(ledger, 'refund')
  const remittedGross = sum(ledger, 'remittance')
  const remittanceFees = ledger.filter((e) => e.kind === 'remittance').reduce((s, e) => s + (e.fee ?? 0), 0)
  const compensation = sum(ledger, 'compensation')
  // Shipping shares and surcharges paid on a return case: not part of the order price, so not in `net`.
  const charges = sum(ledger, 'charge')
  const plan = o.paymentPlan ?? (o.paymentMethod === 'online' ? 'wallet' : 'cod')
  /** What must be transferred before the order is prepared. */
  const prepaidRequired = plan === 'wallet' ? o.total : plan === 'deposit' ? Math.min(o.depositAmount ?? 0, o.total) : 0
  const received = transferred + collected
  return {
    plan,
    transferred,
    collected,
    refunded,
    /** Money from the customer that the store keeps after refunds. */
    net: received - refunded,
    prepaidRequired,
    prepaidMissing: Math.max(prepaidRequired - transferred, 0),
    /** What the courier must collect at the door. */
    dueOnDelivery: Math.max(o.total - transferred - collected, 0),
    /** Collected cash still held by the carrier. */
    heldByCarrier: Math.max(collected - remittedGross, 0),
    remittedNet: remittedGross - remittanceFees,
    remittanceFees,
    compensation,
    charges,
  }
}

/** The payment status that matches the ledger and the transfer the order waits for. */
export function derivePaymentStatus(o: FullOrder): PaymentStatus {
  const m = moneySummary(o)
  if (m.refunded > 0 && m.net <= 0) return 'refunded'
  if (m.refunded > 0) return 'refunded'
  if (m.prepaidMissing > 0 && o.transfer) {
    if (o.transfer.state === 'failed') return 'payment_issue'
    if (o.transfer.state === 'checking') return 'awaiting_confirmation'
    if (o.transfer.state === 'awaiting') return 'awaiting_transfer'
  }
  if (o.total > 0 && m.net >= o.total) return m.heldByCarrier > 0 ? 'collected_by_courier' : 'paid'
  if (m.net > 0) return 'partially_paid'
  return 'unpaid'
}

export const newEntry = (e: Omit<MoneyEntry, 'id' | 'at'>): MoneyEntry => ({
  id: `mn_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
  at: new Date().toISOString(),
  ...e,
})

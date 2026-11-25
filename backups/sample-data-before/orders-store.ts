import { createCollection } from '@/lib/collection'
import { INITIAL_ORDERS_DATA, type LegacyOrder } from '@/lib/orders-data'
import { withDerived } from '@/lib/order-flow/derive'
import { newEntry } from '@/lib/order-flow/ledger'
import { deliveryIdOf } from '@/components/orders/order-statuses'
import type { FullOrder, MoneyEntry } from '@/types'

/**
 * Turns an old sample order into the current shape: the status id comes from its label and the
 * money ledger is rebuilt from the old payment status, so every screen computes the same numbers.
 */
function fromLegacy(o: LegacyOrder): FullOrder {
  const status = deliveryIdOf(o.deliveryStatusLabel) ?? 'new'
  const online = o.paymentMethod === 'online'
  const channel = o.paymentChannel ?? (online ? 'vodafone_cash' : undefined)
  const deadline = new Date(Date.now() + 10 * 60000).toISOString()
  const ledger: MoneyEntry[] = []
  let transfer: FullOrder['transfer']
  let plan: FullOrder['paymentPlan'] = online ? 'wallet' : 'cod'
  switch (o.paymentStatus) {
    case 'paid':
      ledger.push(newEntry({ kind: 'transfer', amount: o.total, channel, by: 'auto' }))
      transfer = { state: 'matched', amount: o.total, channel: channel ?? '', deadline }
      break
    case 'collected_by_courier':
      plan = 'cod'
      ledger.push(newEntry({ kind: 'cod_collected', amount: o.total, channel: o.carrierLabel }))
      break
    case 'partially_paid':
      plan = 'deposit'
      ledger.push(newEntry({ kind: 'transfer', amount: o.paidAmount ?? Math.min(o.shippingFee ?? 100, o.total), channel, by: 'auto' }))
      break
    case 'awaiting_confirmation':
      transfer = { state: 'checking', amount: o.total, channel: channel ?? '', deadline, reference: '' }
      break
    case 'payment_issue':
      transfer = { state: 'failed', amount: o.total, channel: channel ?? '', deadline, failReason: 'لم يصل التحويل في الوقت المحدد' }
      break
  }
  const depositAmount = plan === 'deposit' ? ledger[0]?.amount : undefined
  return withDerived({
    ...o,
    deliveryStatus: status,
    paymentPlan: plan,
    depositAmount,
    transfer: plan === 'cod' ? undefined : transfer,
    ledger,
    // Orders already confirmed or further hold their stock.
    confirmation: status === 'new' ? { state: 'manual', channel: 'manual' } : undefined,
    stockHeld: !['new', 'cancelled_before_ship', 'delivery_refused', 'full_return'].includes(status),
  })
}

/** All orders for this session (sample data plus orders created or edited here). */
export const ordersStore = createCollection<FullOrder>(INITIAL_ORDERS_DATA.map(fromLegacy))

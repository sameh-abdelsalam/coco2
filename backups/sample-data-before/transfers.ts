import { useEffect } from 'react'
import { createCollection } from '@/lib/collection'
import { ordersStore } from '@/lib/orders-store'
import { changeOrder } from '@/lib/order-history'
import { formatMoney } from '@/lib/money'
import { expireTransfers } from '@/lib/order-flow/engine'
import { expireConfirmations, startConfirmation } from '@/lib/order-flow/confirmation'
import { moneySummary, newEntry } from '@/lib/order-flow/ledger'
import { getIntegrationName } from '@/lib/order-flow/payment-options'

/**
 * A "money received" message read from the merchant's phone by the store's phone app
 * (Vodafone Cash, InstaPay...). Until that app and the server exist, these are sample messages.
 */
export interface IncomingTransfer {
  id: string
  channel: string
  amount: number
  reference: string
  from: string
  receivedAt: string
  /** Order it was matched to; a message is used once only. */
  orderId?: string
}

const minutesAgo = (m: number) => new Date(Date.now() - m * 60000).toISOString()

export const incomingTransfersStore = createCollection<IncomingTransfer>([
  { id: 'in1', channel: 'vodafone_cash', amount: 450, reference: 'VF-77120', from: '01012345678', receivedAt: minutesAgo(3) },
  { id: 'in2', channel: 'instapay', amount: 1680, reference: 'IP-55821', from: 'mona@instapay', receivedAt: minutesAgo(25) },
])

/**
 * Matches orders whose customer wrote a transaction number with the messages from the phone:
 * same transaction number and the exact amount. Anything else never matches automatically.
 */
export function autoMatchTransfers() {
  for (const o of ordersStore.getAll()) {
    const t = o.transfer
    if (!t || t.state !== 'checking' || !t.reference) continue
    const missing = moneySummary(o).prepaidMissing
    const msg = incomingTransfersStore.getAll().find((m) => !m.orderId && m.reference === t.reference && m.amount === missing)
    if (!msg) continue
    incomingTransfersStore.update(msg.id, { orderId: o.id })
    changeOrder(
      o.id,
      { ledger: [...(o.ledger ?? []), newEntry({ kind: 'transfer', amount: msg.amount, channel: msg.channel, reference: msg.reference, by: 'auto' })], transfer: { ...t, state: 'matched' } },
      { kind: 'money', text: `تأكد التحويل تلقائيًا: ${formatMoney(msg.amount)} عبر ${getIntegrationName(msg.channel)}، رقم العملية ${msg.reference}` },
    )
    startConfirmation(o.id)
  }
}

/** The customer wrote the transaction number in the store (storefront step; also used for tests). */
export function submitTransferReference(orderId: string, reference: string) {
  const o = ordersStore.get(orderId)
  if (!o?.transfer || o.transfer.state === 'matched') return
  changeOrder(orderId, { transfer: { ...o.transfer, state: 'checking', reference: reference.trim() } }, { kind: 'money', text: `كتب العميل رقم العملية ${reference.trim()}، وجارٍ التحقق` })
  autoMatchTransfers()
}

/** Runs the transfer matching, the transfer waiting time and the confirmation reply time while the dashboard is open (mounted once in the app shell). */
export function useTransferWatcher() {
  useEffect(() => {
    const tick = () => {
      autoMatchTransfers()
      expireTransfers()
      expireConfirmations()
    }
    tick()
    const t = window.setInterval(tick, 15000)
    return () => window.clearInterval(t)
  }, [])
}

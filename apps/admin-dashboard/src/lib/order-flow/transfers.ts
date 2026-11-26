import { useEffect } from 'react'
import { createCollection } from '@/lib/collection'
import { ordersStore } from '@/lib/orders-store'
import { changeOrder } from '@/lib/order-history'
import { formatMoney } from '@/lib/money'
import { expireTransfers } from '@/lib/order-flow/engine'
import { canUseWhatsApp, expireConfirmations, startConfirmation } from '@/lib/order-flow/confirmation'
import { settingsStore } from '@/lib/settings-store'
import { moneySummary, newEntry } from '@/lib/order-flow/ledger'
import { getIntegrationName } from '@/lib/order-flow/payment-options'
import { notify } from '@/lib/notify'
import { isApiMode } from '@/lib/api/client'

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
  // Already matched to sample orders.
  { id: 'in1', channel: 'vodafone_cash', amount: 150, reference: 'VF-55120', from: '01556667788', receivedAt: minutesAgo(450), orderId: 'ord_13' },
  { id: 'in2', channel: 'instapay', amount: 750, reference: 'IP-44821', from: 'ahmed.ali@instapay', receivedAt: minutesAgo(590), orderId: 'ord_14' },
  { id: 'in3', channel: 'vodafone_cash', amount: 80, reference: 'VF-33019', from: '01599988877', receivedAt: minutesAgo(1740), orderId: 'ord_17' },
  // Order 9 waits for IP-90210: this message has the same number but a different amount, so it never matches by itself.
  { id: 'in4', channel: 'instapay', amount: 380, reference: 'IP-90210', from: 'dina.maher@instapay', receivedAt: minutesAgo(8) },
  // Money that arrived without an order yet.
  { id: 'in5', channel: 'vodafone_cash', amount: 450, reference: 'VF-77120', from: '01012345678', receivedAt: minutesAgo(3) },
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
    notify.success('تطابق تحويل من المتجر', { description: `${formatMoney(msg.amount)} - ${o.orderNumber}`, group: 'transfer-matched' })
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

/**
 * Sends the automatic WhatsApp reminder for transfers that have not arrived yet, once per order,
 * after the minutes set in Settings > تأكيد الطلبات. The waiting time itself does not change.
 */
export function autoRemindTransfers(now = Date.now()) {
  const s = settingsStore.get('default')!
  const r = s.confirmation
  if (!r.transferReminderAuto) return
  const timeout = s.orderFlow.transferTimeoutMinutes * 60000
  for (const o of ordersStore.getAll()) {
    const t = o.transfer
    if (!t || t.state !== 'awaiting' || t.remindedAt || !canUseWhatsApp(o)) continue
    if (moneySummary(o).prepaidMissing <= 0) continue
    const startedAt = new Date(t.deadline).getTime() - timeout
    if (now - startedAt < r.transferReminderMinutes * 60000) continue
    changeOrder(o.id, { transfer: { ...t, remindedAt: new Date(now).toISOString() } }, { kind: 'message', text: `أُرسل تذكير تلقائي بالتحويل للعميل عبر واتساب (${formatMoney(moneySummary(o).prepaidMissing)})` })
    notify.info('أُرسل تذكير تلقائي بالتحويل', { description: o.orderNumber, group: 'transfer-reminder' })
  }
}

/** Runs the transfer matching, the transfer waiting time and the confirmation reply time while the dashboard is open (mounted once in the app shell). */
export function useTransferWatcher() {
  useEffect(() => {
    // On the API, koko-worker does this on the server for every store.
    if (isApiMode) return;
    const tick = () => {
      autoMatchTransfers()
      autoRemindTransfers()
      expireTransfers()
      expireConfirmations()
    }
    tick()
    const t = window.setInterval(tick, 15000)
    return () => window.clearInterval(t)
  }, [])
}

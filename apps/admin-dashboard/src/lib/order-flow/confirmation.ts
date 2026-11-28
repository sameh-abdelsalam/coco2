import { settingsStore } from '@/lib/settings-store'
import { isWhatsAppReady } from '@/lib/api/whatsapp-api'
import type { ConfirmationState, FullOrder } from '@/types'

/**
 * Labels of the confirmation states and whether WhatsApp can be used for an order. The server runs
 * the confirmation itself (WhatsApp request, poll, replies, reply time and auto cancel).
 */

export const CONFIRMATION_LABELS: Record<ConfirmationState, string> = {
  manual: 'بانتظار تأكيدك',
  sending: 'جارٍ الإرسال عبر واتساب',
  waiting_reply: 'بانتظار رد العميل على واتساب',
  no_reply: 'لم يرد العميل',
  change_requested: 'العميل طلب تعديلًا',
  declined: 'العميل طلب الإلغاء',
  send_failed: 'تعذّر الإرسال عبر واتساب',
  call_needed: 'يحتاج اتصالًا هاتفيًا',
  confirmed: 'تم التأكيد',
}

/** States where the merchant has to do something. */
export const CONFIRMATION_NEEDS_MERCHANT: ConfirmationState[] = ['manual', 'no_reply', 'change_requested', 'declined', 'send_failed', 'call_needed']

const rules = () => settingsStore.get('default')!.confirmation

/** WhatsApp messages can be sent for this order now. */
export const canUseWhatsApp = (o: FullOrder) => isWhatsAppReady() && rules().whatsappEnabled && o.customerHasWhatsApp !== false

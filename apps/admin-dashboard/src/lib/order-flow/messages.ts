import { formatMoney } from '@/lib/money'
import type { FullOrder } from '@/types'

/**
 * The WhatsApp messages sent to the customer in the store's name: the confirmation request and the
 * answer after each reply. Each is a template the merchant can change in Settings > تأكيد الطلبات;
 * an empty one uses the default. Same defaults and placeholders as the API
 * (services/api/internal/orders/messages.go), which fills and sends them. WhatsApp shows *text*
 * in bold.
 */

export type MessageKey = 'message' | 'replyConfirmed' | 'replyChange' | 'replyCancelled'

export const DEFAULT_MESSAGES: Record<MessageKey, string> = {
  message:
    'مرحبًا *{name}*\nشكرًا لطلبك من *{store}*\n\n*طلب رقم {order}*\n{items}\nالشحن: {shipping}\n*الإجمالي: {total}*\n{payment}\nالعنوان: {address}\n\n*للرد اكتب رقمًا واحدًا:*\n*1*  تأكيد الطلب\n*2*  تعديل الطلب\n*3*  إلغاء الطلب',
  replyConfirmed: 'تم تأكيد طلبك *{order}*\nنجهزه الآن، ونرسل لك رقم الشحنة عند خروجه.\nشكرًا لثقتك في *{store}*',
  replyChange: 'وصلنا طلب التعديل على طلبك *{order}*\nسنتواصل معك قريبًا لتعديل الطلب.',
  replyCancelled: 'تم إلغاء طلبك *{order}* بناءً على طلبك.\nيسعدنا خدمتك في أي وقت.',
}

/** The poll sent right after the request: tapping an option answers like typing its number. */
export const REPLY_POLL = { question: 'اختر ردك على الطلب', options: ['تأكيد الطلب', 'تعديل الطلب', 'إلغاء الطلب'] }

/** What can go into a template, with the label shown on its insert button. */
export const PLACEHOLDERS: { token: string; label: string }[] = [
  { token: '{name}', label: 'اسم العميل' },
  { token: '{store}', label: 'اسم المتجر' },
  { token: '{order}', label: 'رقم الطلب' },
  { token: '{items}', label: 'المنتجات' },
  { token: '{shipping}', label: 'الشحن' },
  { token: '{total}', label: 'الإجمالي' },
  { token: '{payment}', label: 'طريقة الدفع' },
  { token: '{address}', label: 'العنوان' },
]

export const templateOf = (tpl: string | undefined, key: MessageKey) => (tpl?.trim() ? tpl : DEFAULT_MESSAGES[key])

const paymentText = (o: FullOrder) => {
  if (o.paymentPlan === 'wallet') return o.paymentChannel ? `الدفع: تحويل كامل عبر ${o.paymentChannel}` : 'الدفع: تحويل كامل'
  if (o.paymentPlan === 'deposit') return `الدفع: ${formatMoney(o.depositAmount ?? 0)} مقدمًا، والباقي عند الاستلام`
  return 'الدفع عند الاستلام'
}

/** Fills a template with an order's details, as the API does before sending. */
export function renderMessage(tpl: string, storeName: string, o: FullOrder): string {
  const values: Record<string, string> = {
    '{name}': o.customerName,
    '{store}': storeName,
    '{order}': o.orderNumber,
    '{items}': (o.items ?? []).map((i) => `- ${i.name}${i.variant ? ` (${i.variant})` : ''} × ${i.quantity}`).join('\n'),
    '{shipping}': o.shippingFee ? formatMoney(o.shippingFee) : 'مجاني',
    '{total}': formatMoney(o.total),
    '{payment}': paymentText(o),
    '{address}': [o.customerGovernorate, o.customerArea, o.customerAddress].map((x) => x?.trim()).filter(Boolean).join('، '),
  }
  return tpl.replace(/\{(name|store|order|items|shipping|total|payment|address)\}/g, (m) => values[m] ?? m)
}

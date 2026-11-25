import { createCollection } from '@/lib/collection'
import type { OrderItem } from '@/types'

/** Where a cart is now: still abandoned, recovered on its own, or recovered after a WhatsApp message. */
export type CartStatus = 'abandoned' | 'recovered_self' | 'recovered_whatsapp'

export const CART_STATUSES: { id: CartStatus; label: string; color: string; solid: string }[] = [
  { id: 'abandoned', label: 'ما زالت متروكة', color: 'text-amber-600', solid: 'bg-amber-500' },
  { id: 'recovered_whatsapp', label: 'عادت بعد رسالة واتساب', color: 'text-[#007E33]', solid: 'bg-[#00A844]' },
  { id: 'recovered_self', label: 'عادت تلقائيًا', color: 'text-sky-600', solid: 'bg-sky-600' },
]

export interface AbandonedCart {
  id: string
  customerName: string
  phone: string
  items: OrderItem[]
  /** Campaign or channel the visitor came from, when known. */
  source?: string
  /** ISO date-time of the last activity on the cart. */
  lastActivity: string
  status: CartStatus
  /** Order number created when the cart was recovered. */
  orderNumber?: string
}

export const cartValue = (c: AbandonedCart) => c.items.reduce((s, i) => s + i.unitPrice * i.quantity, 0)

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000).toISOString()

const INITIAL_CARTS: AbandonedCart[] = [
  {
    id: 'ac1', customerName: 'أحمد علي', phone: '01023520699', source: 'Meta Ads', lastActivity: hoursAgo(2), status: 'recovered_self', orderNumber: '#ORD-98251',
    items: [{ name: 'نظارة شمسية بولارايزد', variant: 'أسود', quantity: 1, unitPrice: 670 }],
  },
  {
    id: 'ac2', customerName: 'محمد حسن', phone: '01023160657', lastActivity: hoursAgo(28), status: 'abandoned',
    items: [{ name: 'حقيبة ظهر ذكية', variant: 'رمادي', quantity: 1, unitPrice: 300 }],
  },
  {
    id: 'ac3', customerName: 'سامح عبد السلام', phone: '01023160658', source: 'TikTok', lastActivity: hoursAgo(50), status: 'recovered_self', orderNumber: '#ORD-98249',
    items: [{ name: 'قميص قطن أكسفورد', variant: 'أزرق / M', quantity: 1, unitPrice: 270 }],
  },
  {
    id: 'ac4', customerName: 'منة الله سمير', phone: '01112345678', source: 'Google', lastActivity: hoursAgo(75), status: 'recovered_whatsapp', orderNumber: '#ORD-98244',
    items: [
      { name: 'فستان مخمل مطرز', variant: 'أسود / M', quantity: 1, unitPrice: 2150 },
      { name: 'عطر فرنسي رجالي', variant: '50 مل', quantity: 1, unitPrice: 320 },
    ],
  },
  {
    id: 'ac5', customerName: 'يوسف إبراهيم', phone: '01287654321', lastActivity: hoursAgo(130), status: 'abandoned',
    items: [{ name: 'حذاء جلد كاجوال', variant: 'بني / 43', quantity: 2, unitPrice: 330 }],
  },
  {
    id: 'ac6', customerName: 'نورهان طارق', phone: '01098765432', source: 'Meta Ads', lastActivity: hoursAgo(400), status: 'abandoned',
    items: [{ name: 'ساعة يد أوتوماتيك', variant: 'ذهبي', quantity: 1, unitPrice: 390 }],
  },
]

/** Abandoned carts for this session. Replace with API data when the backend is connected. */
export const abandonedCartsStore = createCollection<AbandonedCart>(INITIAL_CARTS)

export interface RecoveryMessage {
  /** Minutes after the last activity. */
  delayMinutes: number
  /** Empty means the default text is used. */
  text: string
}

export interface RecoverySettings {
  id: 'default'
  enabled: boolean
  first: RecoveryMessage
  second: RecoveryMessage
  /** Send a discount code with the second message. */
  sendCoupon: boolean
  couponId?: string
}

/** WhatsApp recovery messages settings (one record). */
export const recoverySettingsStore = createCollection<RecoverySettings>([
  {
    id: 'default',
    enabled: false,
    first: { delayMinutes: 30, text: '' },
    second: { delayMinutes: 1440, text: '' },
    sendCoupon: false,
  },
])

/** No WhatsApp number is connected yet; the recovery switches stay off until one is. */
export const WHATSAPP_CONNECTED = false

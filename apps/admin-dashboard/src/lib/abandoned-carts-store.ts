import { createCollection } from '@/lib/collection'
import type { OrderItem } from '@/types'

/** Where a cart is now: still abandoned, recovered on its own, or recovered after a WhatsApp message. */
export type CartStatus = 'abandoned' | 'recovered_self' | 'recovered_whatsapp'

export const CART_STATUSES: { id: CartStatus; label: string; color: string; solid: string }[] = [
  { id: 'abandoned', label: 'ما زالت متروكة', color: 'text-amber-600', solid: 'bg-amber-500' },
  { id: 'recovered_whatsapp', label: 'عادت بعد رسالة واتساب', color: 'text-[#15803D]', solid: 'bg-[#16A34A]' },
  { id: 'recovered_self', label: 'عادت تلقائيًا', color: 'text-sky-600', solid: 'bg-sky-600' },
]

export interface AbandonedCart {
  id: string
  /** Its number in the unified numbering (CU-1001, PR-1001, ...), given by the API. */
  number?: string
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
  /** How far the customer got in the checkout. */
  step?: CartStep
  /** Follow-up score 0-100 (delivery rate, value, step): higher first. */
  score?: number
  governorate?: string
  /** Campaign details of the visit (utm fields, click ids). */
  attribution?: { campaign?: string; source?: string; content?: string }
  /** Recovery messages sent to this cart. */
  messagesSent?: number
  /** Amount of the order the cart became (piasters, from the API). */
  recoveredTotal?: number
  couponCode?: string
}

export type CartStep = 'cart' | 'details' | 'shipping' | 'payment'

/** Checkout steps in the merchant's words. */
export const CART_STEPS: Record<CartStep, string> = {
  cart: 'في السلة',
  details: 'بيانات العميل',
  shipping: 'الشحن',
  payment: 'الدفع',
}

export const cartValue = (c: AbandonedCart) => c.items.reduce((s, i) => s + i.unitPrice * i.quantity, 0)

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000).toISOString()

const INITIAL_CARTS: AbandonedCart[] = [
  {
    id: 'ac1', customerName: 'أحمد علي', phone: '01023520699', source: 'Meta Ads', lastActivity: hoursAgo(10), status: 'recovered_self', orderNumber: 'OR-10414',
    items: [{ name: 'نظارة شمسية بولارايزد', variant: 'أسود', quantity: 1, unitPrice: 690 }],
  },
  {
    id: 'ac2', customerName: 'محمد حسن', phone: '01023160657', lastActivity: hoursAgo(28), status: 'abandoned',
    items: [{ name: 'حقيبة ظهر ذكية', variant: 'رمادي', quantity: 1, unitPrice: 310 }],
  },
  {
    id: 'ac3', customerName: 'يوسف إبراهيم', phone: '01287654321', source: 'TikTok', lastActivity: hoursAgo(1), status: 'recovered_whatsapp', orderNumber: 'OR-10401',
    items: [{ name: 'حقيبة ظهر ذكية', variant: 'رمادي', quantity: 1, unitPrice: 310 }],
  },
  {
    id: 'ac4', customerName: 'رنا عادل', phone: '01033344455', source: 'Google', lastActivity: hoursAgo(5), status: 'recovered_whatsapp', orderNumber: 'OR-10407',
    items: [
      { name: 'فستان مخمل مطرز', variant: 'كحلي / M', quantity: 1, unitPrice: 2250 },
      { name: 'ساعة يد أوتوماتيك', variant: 'ذهبي', quantity: 1, unitPrice: 390 },
    ],
  },
  {
    id: 'ac5', customerName: 'خالد منصور', phone: '01287650000', lastActivity: hoursAgo(130), status: 'abandoned',
    items: [{ name: 'حذاء جلد كاجوال', variant: 'أسود / 43', quantity: 2, unitPrice: 350 }],
  },
  {
    id: 'ac6', customerName: 'نادين سامي', phone: '01098760000', source: 'Meta Ads', lastActivity: hoursAgo(400), status: 'abandoned',
    items: [{ name: 'عباية كريب سادة', variant: 'رمادي / 54', quantity: 1, unitPrice: 920 }],
  },
  {
    id: 'ac7', customerName: 'زياد فتحي', phone: '01511100022', source: 'Snapchat', lastActivity: hoursAgo(3), status: 'abandoned',
    items: [{ name: 'طقم أطفال قطن', variant: 'أزرق / 4 سنوات', quantity: 2, unitPrice: 260 }],
  },
]

/** Abandoned carts for this session. Replace with API data when the backend is connected. */
export const abandonedCartsStore = createCollection<AbandonedCart>(INITIAL_CARTS)

export interface RecoveryMessage {
  /** Each message can be turned on or off. */
  enabled: boolean
  /** Minutes after the last activity. */
  delayMinutes: number
  /** Empty means the default text is used. */
  text: string
  /** Discount code sent with this message (empty = none). */
  couponId?: string
}

/** Everything the merchant controls about abandoned carts (same shape as the API's RecoverySettings). */
export interface RecoverySettings {
  id: 'default'
  /** WhatsApp messages on or off (carts are registered either way). */
  enabled: boolean
  /** Minutes a cart with a phone stays idle before it counts as abandoned. */
  abandonAfterMinutes: number
  /** Up to three messages, each after the previous one. */
  messages: RecoveryMessage[]
  /** No messages between these hours (store time); they go when the quiet hours end. */
  quietHours: { enabled: boolean; from: number; to: number }
  /** Skip customers whose delivery rate is under minDeliveryRate (%). */
  skipLowRate: boolean
  minDeliveryRate: number
  /** Add "only N left" when a product in the cart is really running out. */
  lowStockLine: boolean
  /** At most this many recovery messages to one phone in 7 days (0 = no limit). */
  weeklyLimit: number
}

export const DEFAULT_RECOVERY: RecoverySettings = {
  id: 'default',
  enabled: false,
  abandonAfterMinutes: 15,
  messages: [
    { enabled: true, delayMinutes: 30, text: '' },
    { enabled: true, delayMinutes: 1440, text: '' },
    { enabled: false, delayMinutes: 2880, text: '' },
  ],
  quietHours: { enabled: true, from: 23, to: 9 },
  skipLowRate: false,
  minDeliveryRate: 50,
  lowStockLine: true,
  weeklyLimit: 3,
}

/** Abandoned carts settings (one record). */
export const recoverySettingsStore = createCollection<RecoverySettings>([DEFAULT_RECOVERY])

/** Abandoned carts on the API (`/admin/carts`); the store front writes them. */
export const remoteCarts = { store: abandonedCartsStore, path: '/carts' }

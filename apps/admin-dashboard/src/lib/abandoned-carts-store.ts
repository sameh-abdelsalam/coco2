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
    id: 'ac1', customerName: 'أحمد علي', phone: '01023520699', source: 'Meta Ads', lastActivity: hoursAgo(10), status: 'recovered_self', orderNumber: '#ORD-10414',
    items: [{ name: 'نظارة شمسية بولارايزد', variant: 'أسود', quantity: 1, unitPrice: 690 }],
  },
  {
    id: 'ac2', customerName: 'محمد حسن', phone: '01023160657', lastActivity: hoursAgo(28), status: 'abandoned',
    items: [{ name: 'حقيبة ظهر ذكية', variant: 'رمادي', quantity: 1, unitPrice: 310 }],
  },
  {
    id: 'ac3', customerName: 'يوسف إبراهيم', phone: '01287654321', source: 'TikTok', lastActivity: hoursAgo(1), status: 'recovered_whatsapp', orderNumber: '#ORD-10401',
    items: [{ name: 'حقيبة ظهر ذكية', variant: 'رمادي', quantity: 1, unitPrice: 310 }],
  },
  {
    id: 'ac4', customerName: 'رنا عادل', phone: '01033344455', source: 'Google', lastActivity: hoursAgo(5), status: 'recovered_whatsapp', orderNumber: '#ORD-10407',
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

/** Abandoned carts on the API (`/admin/carts`); the store front writes them. */
export const remoteCarts = { store: abandonedCartsStore, path: '/carts' }

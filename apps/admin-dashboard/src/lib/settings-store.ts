import { createCollection } from '@/lib/collection'

export interface PixelSetting {
  enabled: boolean
  /** Pixel or measurement ID. */
  id: string
  /** Send events from the server too (more accurate with ad blockers). */
  serverEvents: boolean
  /** Server access token for the platform's conversions API (merchant's own). */
  token?: string
  /** The server holds a saved key (the key itself never comes back to the browser). */
  tokenSaved?: boolean
  /** Meta and TikTok test event code: events go to the platform's test view. */
  testCode?: string
  /** Google only: Ads conversion ID and Tag Manager container. */
  adsConversionId?: string
  gtmId?: string
}

/** When a purchase is reported to the ad platforms. */
export type PurchaseMoment = 'ordered' | 'confirmed' | 'delivered'

export interface GoogleOfflineConversions {
  enabled: boolean
  developerToken: string
  oauthClientId: string
  oauthClientSecret: string
  refreshToken: string
  /** Conversion action names for confirmed and delivered orders. */
  confirmedAction: string
  deliveredAction: string
  /** Set by the server when a secret is saved (the secret itself never comes back). */
  developerTokenSaved?: boolean
  oauthClientSecretSaved?: boolean
  refreshTokenSaved?: boolean
}

/** Store events sent to the platforms; each can be turned off. */
export interface TrackingEventSwitches {
  pageView: boolean
  viewContent: boolean
  addToCart: boolean
  initiateCheckout: boolean
  addPaymentInfo: boolean
}

export type AdPlatform = 'meta' | 'tiktok' | 'google' | 'snapchat'

export interface TrackingEvent {
  id: string
  platform: AdPlatform
  event: string
  orderNumber?: string
  /** ISO date-time. */
  at: string
  ok: boolean
  error?: string
}

export interface StoreSettings {
  id: 'default'
  store: {
    /** The storefront accepts visitors and orders. */
    active: boolean
    name: string
    /** Store address on the platform, chosen once at sign-up and never changed (host/slug, no protocol). */
    link: string
    /** Short "about the store" text. */
    bio: string
    announcementEnabled: boolean
    /** Text of the announcement bar at the top of the store. */
    announcement: string
    /** Store-wide policies shown on every product page unless the product has its own. */
    shippingPolicy: string
    returnPolicy: string
    logo?: string
    phone: string
    whatsapp: string
    email: string
    address: string
    social: { facebook: string; instagram: string; tiktok: string }
    /** Merchant's own domain, optional (for example shop.example.com). */
    customDomain: string
  }
  style: {
    font: 'vodafone'
    corners: 'soft' | 'round' | 'sharp'
    buttonStyle: 'filled' | 'outline'
  }
  tracking: {
    meta: PixelSetting
    tiktok: PixelSetting
    google: PixelSetting
    snapchat: PixelSetting
    googleOffline: GoogleOfflineConversions
    purchaseAt: PurchaseMoment
    /** Send purchases from the platform's server (not only from the browser). */
    serverSide: boolean
    /** Send a separate conversion when an order is genuinely confirmed. */
    confirmedOrders: boolean
    /** Send a separate conversion for orders paid online. */
    onlinePaidOrders: boolean
    /** Send a separate conversion when the customer really receives the order. */
    deliveredOrders?: boolean
    /** Which store events are sent (all on when never saved). */
    events?: TrackingEventSwitches
    /** Ad spend per platform for the current month (EGP). */
    spend: Partial<Record<AdPlatform, number>>
    /** iPhone readiness steps. */
    domainVerified: boolean
    eventsPrioritized: boolean
  }
  confirmation: {
    /** Is the linked number old (real chats for months) or new? Decides the sending limits. */
    numberAge?: 'old' | 'new'
    /** WhatsApp order confirmation is on. */
    whatsappEnabled: boolean
    /** Send the message automatically with every new order (off = send by hand from the order page). */
    autoSend: boolean
    /** The confirmation request template (empty = the default in order-flow/messages.ts). */
    message: string
    /** Answers after the customer's reply (empty = the defaults in order-flow/messages.ts). */
    replyConfirmed?: string
    replyChange?: string
    replyCancelled?: string
    /** Hours to wait for a reply before marking the order as needing action. */
    replyHours: number
    /** Cancel unconfirmed orders automatically after this many hours (0 = never). */
    autoCancelHours: number
    /** Orders at or above this value need a phone call too (EGP, empty = never). */
    callAbove?: number
    /** Confirm automatically for customers with a delivery rate at or above this percent (empty = never). */
    trustedRate?: number
    /** Remind the customer about a missing wallet transfer by WhatsApp automatically (off = by hand from the order page). */
    transferReminderAuto: boolean
    /** Minutes after the order before the automatic reminder is sent (once per order). */
    transferReminderMinutes: number
  }
  /** Rules of the order flow: transfers, deposits, delivery attempts and stock. */
  orderFlow: OrderFlowSettings
  /** Approvals: the owner's PIN and who is using the dashboard now. */
  security: SecuritySettings
}

/** How the deposit amount is set for orders paid with a deposit. */
export type DepositRule = 'shipping' | 'fixed' | 'percent'

export interface OrderFlowSettings {
  /** Minutes a wallet transfer can wait before the payment fails. */
  transferTimeoutMinutes: number
  /** Days after delivery a customer may return or exchange; older cases show a warning (0 = no limit). */
  returnWindowDays: number
  /** Deposits: allowed or not, and how the amount is set. */
  depositEnabled: boolean
  depositRule: DepositRule
  /** Fixed amount (EGP) or percent of the order, depending on the rule. */
  depositValue: number
}

/** Until accounts exist, the dashboard is used by the owner or by an employee (chosen in settings). */
export type AccountRole = 'owner' | 'employee'

/** Sample data only: who uses the dashboard (on the API the signed-in account decides). */
export interface SecuritySettings {
  currentRole: AccountRole
  /** Name written in the activity log for the current account. */
  currentName: string
}

const pixel = (): PixelSetting => ({ enabled: false, id: '', serverEvents: true })

/** Store settings (one record). Replace with API data when the backend is connected. */
export const settingsStore = createCollection<StoreSettings>([
  {
    id: 'default',
    store: {
      active: true,
      name: 'متجر النور للأزياء',
      link: 'kokoorders.online/store/shop-jinhyt',
      bio: '',
      announcementEnabled: false,
      announcement: '',
      shippingPolicy: '',
      returnPolicy: '',
      phone: '',
      whatsapp: '',
      email: '',
      address: '',
      social: { facebook: '', instagram: '', tiktok: '' },
      customDomain: '',
    },
    style: { font: 'vodafone', corners: 'round', buttonStyle: 'filled' },
    tracking: {
      meta: pixel(),
      tiktok: pixel(),
      google: pixel(),
      snapchat: pixel(),
      googleOffline: { enabled: false, developerToken: '', oauthClientId: '', oauthClientSecret: '', refreshToken: '', confirmedAction: '', deliveredAction: '' },
      purchaseAt: 'ordered',
      serverSide: false,
      confirmedOrders: true,
      onlinePaidOrders: true,
      spend: {},
      domainVerified: false,
      eventsPrioritized: false,
    },
    confirmation: { whatsappEnabled: false, autoSend: true, message: '', replyHours: 6, autoCancelHours: 0, transferReminderAuto: true, transferReminderMinutes: 5 },
    orderFlow: { transferTimeoutMinutes: 10, returnWindowDays: 14, depositEnabled: true, depositRule: 'shipping', depositValue: 0 },
    security: { currentRole: 'owner', currentName: 'صاحب المتجر' },
  },
])

const minutesAgo = (m: number) => new Date(Date.now() - m * 60000).toISOString()

/** Recent events sent from the platform's server (sample until the backend exists). */
export const RECENT_TRACKING_EVENTS: TrackingEvent[] = [
  { id: 'ev1', platform: 'meta', event: 'Purchase', orderNumber: 'OR-10423', at: minutesAgo(12), ok: true },
  { id: 'ev2', platform: 'tiktok', event: 'CompletePayment', orderNumber: 'OR-10423', at: minutesAgo(12), ok: true },
  { id: 'ev3', platform: 'meta', event: 'Purchase', orderNumber: 'OR-10424', at: minutesAgo(95), ok: false, error: 'رمز الوصول (Access Token) منتهي الصلاحية. أنشئ رمزًا جديدًا من مدير الأحداث في ميتا والصقه هنا.' },
  { id: 'ev4', platform: 'google', event: 'purchase', orderNumber: 'OR-10426', at: minutesAgo(180), ok: true },
  { id: 'ev5', platform: 'snapchat', event: 'PURCHASE', orderNumber: 'OR-10414', at: minutesAgo(300), ok: false, error: 'معرّف البكسل غير صحيح. انسخه من مدير الإعلانات في سناب شات.' },
]

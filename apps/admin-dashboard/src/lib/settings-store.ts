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
    /** Hours a message handed to the WhatsApp service may wait for its sent result before it counts as failed. */
    sendResultHours?: number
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
  /** Refused orders after which a customer is blocked at checkout (0 = off). */
  autoBlockRefusals: number
  /** Customer tiers (decided on the server, customer_rating): delivered orders before a customer can be trusted. */
  minDeliveredForTrusted?: number
  /** Refusals in the last 30 days that make a customer critical (0 = off). */
  criticalRefusals30d?: number
  /** The rate counts the newest this many finished orders... */
  rateWindowOrders?: number
  /** ...of the last this many months. */
  rateWindowMonths?: number
  /** Stock: the bell warns when a variant's stock reaches this many pieces (0 = off). */
  lowStockAt?: number
}

const pixel = (): PixelSetting => ({ enabled: false, id: '', serverEvents: true })

/** Store settings (one record): empty defaults, filled from the API after sign-in (`loadSettings`). */
export const settingsStore = createCollection<StoreSettings>([
  {
    id: 'default',
    store: {
      active: true,
      name: '',
      link: '',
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
    confirmation: { whatsappEnabled: false, autoSend: true, message: '', replyHours: 6, sendResultHours: 6, autoCancelHours: 0, transferReminderAuto: true, transferReminderMinutes: 5 },
    orderFlow: { transferTimeoutMinutes: 10, returnWindowDays: 14, depositEnabled: true, depositRule: 'shipping', depositValue: 0, autoBlockRefusals: 3, minDeliveredForTrusted: 3, criticalRefusals30d: 2, rateWindowOrders: 10, rateWindowMonths: 12, lowStockAt: 3 },
  },
])


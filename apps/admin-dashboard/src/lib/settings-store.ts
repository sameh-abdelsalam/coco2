import { createCollection } from '@/lib/collection';

export interface PixelSetting {
  enabled: boolean;
  /** Pixel or measurement ID. */
  id: string;
  /** Send events from the server too (more accurate with ad blockers). */
  serverEvents: boolean;
  /** Server access token for the platform's conversions API (merchant's own). */
  token?: string;
  /** The server holds a saved key (the key itself never comes back to the browser). */
  tokenSaved?: boolean;
  /** Meta and TikTok test event code: events go to the platform's test view. */
  testCode?: string;
  /** "meta": the pixel and key came from the official Meta connect, not typed. */
  source?: 'meta';
}

/** When a purchase is reported to the ad platforms. */
export type PurchaseMoment = 'ordered' | 'confirmed' | 'delivered';

/** Store events sent to the platforms; each can be turned off. */
export interface TrackingEventSwitches {
  pageView: boolean;
  viewContent: boolean;
  addToCart: boolean;
  initiateCheckout: boolean;
  addPaymentInfo: boolean;
}

export type AdPlatform = 'meta' | 'tiktok' | 'google' | 'snapchat';

export interface TrackingEvent {
  id: string;
  platform: AdPlatform;
  event: string;
  orderNumber?: string;
  /** ISO date-time. */
  at: string;
  ok: boolean;
  error?: string;
}

export interface StoreSettings {
  id: 'default';
  store: {
    /** The storefront accepts visitors and orders. */
    active: boolean;
    name: string;
    /** Store address on the platform, chosen once at sign-up and never changed (host/slug, no protocol). */
    link: string;
    /** Short "about the store" text. */
    bio: string;
    announcementEnabled: boolean;
    /** Text of the announcement bar at the top of the store. */
    announcement: string;
    /** Store-wide policies shown on every product page unless the product has its own. */
    shippingPolicy: string;
    returnPolicy: string;
    logo?: string;
    phone: string;
    whatsapp: string;
    email: string;
    address: string;
    social: { facebook: string; instagram: string; tiktok: string };
  };
  tracking: {
    meta: PixelSetting;
    tiktok: PixelSetting;
    google: PixelSetting;
    snapchat: PixelSetting;
    purchaseAt: PurchaseMoment;
    /** Send purchases from the platform's server (not only from the browser). */
    serverSide: boolean;
    /** Send a separate conversion when an order is genuinely confirmed. */
    confirmedOrders: boolean;
    /** Send a separate conversion for orders paid online. */
    onlinePaidOrders: boolean;
    /** Send a separate conversion when the customer really receives the order. */
    deliveredOrders?: boolean;
    /** Which store events are sent (all on when never saved). */
    events?: TrackingEventSwitches;
  };
  confirmation: {
    /** Is the linked number old (real chats for months) or new? Decides the sending limits. */
    numberAge?: 'old' | 'new';
    /** WhatsApp order confirmation is on. */
    whatsappEnabled: boolean;
    /** Send the message automatically with every new order (off = send by hand from the order page). */
    autoSend: boolean;
    /** Hours to wait for a reply before marking the order as needing action. */
    replyHours: number;
    /** The hour (0-23) a reply wait of whole days ends at; none: the hour it started. The same for `autoCancelAt`. */
    replyAt?: number;
    /** Hours a message handed to the WhatsApp service may wait for its sent result before it counts as failed. */
    sendResultHours?: number;
    /** Cancel unconfirmed orders automatically after this many hours (0 = never). */
    autoCancelHours: number;
    autoCancelAt?: number;
    /** Orders at or above this value need a phone call too (EGP, empty = 1000, 0 = never). */
    callAbove?: number;
    /** What orders at or above callAbove, and customers rated risky or critical, go through (server `callRule`): the message then a call (default), a call only, or the message only. */
    bigOrders?: CallRule;
    riskyCustomers?: CallRule;
    /** Confirm automatically for customers with a delivery rate at or above this percent (empty = never). */
    trustedRate?: number;
  };
  /** Rules of the order flow: the return window, customer tiers and stock. */
  orderFlow: OrderFlowSettings;
  /** The customer's WhatsApp messages from the official number (orders.WAMessages on the API). */
  waMessages: WAMessages;
  /** The guided setup (components/setup): the steps gone through, and whether it stops opening by itself. */
  setup: { reviewed: string[]; hidden: boolean };
}

export type CallRule = 'whatsapp_call' | 'call' | 'whatsapp';

/** Every WhatsApp message the store sends from its official number, as the merchant chose. */
export interface WAMessages {
  /** Messages turned off (order_confirmed, payment_received, order_cancelled, order_shipped, order_delivered). */
  off?: string[];
  /** Cart and code reminders go as free text inside the customer's 24 hours (default on). */
  freeText?: boolean;
  confirmReminder: { count: number; afterHours: number; at?: number; showDeadline: boolean; discountId?: string };
  /** A code offered in the transfer reminder. */
  paymentDiscountId?: string;
  /** 'cancel' cancels an order whose transfer did not arrive in time; otherwise it waits under «يحتاج إجراء». */
  notPaid?: '' | 'cancel';
  /** The payment page's countdown in minutes (1 to 60); unset means 10. */
  payMinutes?: number;
  /** The store's one quiet hours (store time): no confirm reminder and no cart message; unset = DEFAULT_QUIET. */
  quiet?: QuietHours;
}

export interface QuietHours {
  enabled: boolean;
  from: number;
  to: number;
}

/** What a store that never chose gets (orders.DefaultQuiet on the API): nothing at night. */
export const DEFAULT_QUIET: QuietHours = { enabled: true, from: 23, to: 9 };

export interface OrderFlowSettings {
  /** Days after delivery a customer may return or exchange; older cases show a warning (0 = no limit). */
  returnWindowDays: number;
  /** Refused orders after which a customer is blocked at checkout (0 = off). */
  autoBlockRefusals: number;
  /** Customer tiers (decided on the server, customer_rating): delivered orders before a customer can be trusted. */
  minDeliveredForTrusted?: number;
  /** Refusals in the last 30 days that make a customer critical (0 = off). */
  criticalRefusals30d?: number;
  /** The rate counts the newest this many finished orders... */
  rateWindowOrders?: number;
  /** ...of the last this many months. */
  rateWindowMonths?: number;
  /** The store's rate from which a customer is good (default 70; below it, risky). */
  goodRate?: number;
  /** What the store does with a number the platform rates risky: show it only, treat it as critical, or block it. */
  platformRisky?: 'warn' | 'critical' | 'block';
  /** Stock: the bell warns when a variant's stock reaches this many pieces (0 = off). */
  lowStockAt?: number;
  /** Suspect orders (server default on): hold them, hold the second copy of an order, and for how many hours (default 2). */
  reviewOn?: boolean;
  reviewDuplicates?: boolean;
  reviewFlood?: boolean;
  reviewHours?: number;
}

const pixel = (): PixelSetting => ({ enabled: false, id: '', serverEvents: true });

/** What a store that saved nothing has. */
export const DEFAULT_SETTINGS: StoreSettings = {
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
  tracking: {
    meta: pixel(),
    tiktok: pixel(),
    google: pixel(),
    snapchat: pixel(),
    purchaseAt: 'ordered',
    serverSide: false,
    confirmedOrders: true,
    onlinePaidOrders: true,
  },
  confirmation: { whatsappEnabled: false, autoSend: true, replyHours: 6, sendResultHours: 6, autoCancelHours: 0 },
  orderFlow: { returnWindowDays: 14, autoBlockRefusals: 3, minDeliveredForTrusted: 3, criticalRefusals30d: 2, rateWindowOrders: 10, rateWindowMonths: 12, lowStockAt: 3 },
  waMessages: { confirmReminder: { count: 0, afterHours: 2, showDeadline: true } },
  setup: { reviewed: [], hidden: false },
};

/** Store settings (one record): the defaults, filled from the API after sign-in (`loadSettings`). */
export const settingsStore = createCollection<StoreSettings>([DEFAULT_SETTINGS]);

// Shapes returned by the coco storefront API (/api/v1/storefront/*, docs/04_API_CONTRACTS.md 4.1).
// Amounts are in Egyptian pounds.

export type Availability = 'in_stock' | 'low_stock' | 'sold_out';

export interface ApiStoreInfo {
  name: string;
  slug: string;
  active: boolean;
  bio?: string;
  logo?: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
  address?: string;
  social?: Record<string, string>;
  shippingPolicy?: string;
  returnPolicy?: string;
}

export interface ApiPaymentMethod {
  id: string;
  name: string;
  payOnDelivery: boolean;
  accounts?: string[];
  extraFee?: number;
  maxOrderValue?: number;
  /** Transfer methods only: the ways to pay ahead it offers; the cart prices them (payOptions). */
  choices?: PrepayChoice[];
}

export interface ApiAreaQuote {
  name: string;
  price: number;
}

export interface ApiGovernorateQuote {
  name: string;
  price: number;
  areas?: ApiAreaQuote[];
}

export interface ApiStoreConfig {
  store: ApiStoreInfo;
  payments: ApiPaymentMethod[];
  shipping: {
    method?: string;
    freeShippingFrom?: number;
    codFee?: number;
    governorates: ApiGovernorateQuote[];
  };
  currency: string;
  /** Pixels to load and events to send (ids only, the keys stay on the server). */
  tracking?: ApiTracking;
}

/** The browser side of the store's ad tracking (coco/tracking.ts). */
export interface ApiTracking {
  pixels: { platform: 'meta' | 'tiktok' | 'google' | 'snapchat'; id: string }[];
  /** When the purchase is reported: ordered, confirmed or delivered. */
  purchaseAt: string;
  events: { pageView: boolean; viewContent: boolean; addToCart: boolean; initiateCheckout: boolean; addPaymentInfo: boolean };
}

export interface ApiCategory {
  id: string;
  name: string;
  slug: string;
  description?: string;
  image?: string;
  /** Its published products, and the newest of them. */
  count: number;
  products?: ApiProduct[];
}

export interface ApiVariant {
  id: string;
  name: string;
  price: number;
  compareAtPrice?: number;
  image?: string;
  availability: Availability;
}

export interface ApiStorePage {
  /** What Google shows for the product; empty uses the name and the short description. */
  seoTitle?: string;
  seoDescription?: string;
  subtitle?: string;
  shortDescription?: string;
  keywords?: string[];
  features?: { icon: string; title: string; text: string }[];
  reasons?: string[];
  faq?: { question: string; answer: string }[];
  shippingPolicy?: string;
  returnPolicy?: string;
}

export interface ApiProduct {
  id: string;
  number: string;
  name: string;
  category: string;
  description?: string;
  image?: string;
  images: string[];
  hasVariants: boolean;
  variants: ApiVariant[];
  priceFrom: number;
  available: boolean;
  storePage?: ApiStorePage;
}

export interface ApiProductPage {
  data: ApiProduct[];
  page: number;
  limit: number;
  total: number;
}

/** What the store sends to change a cart; missing fields are kept by the server. */
export interface CartPatch {
  items?: { productId: string; variantId?: string; quantity: number }[];
  governorate?: string;
  area?: string;
  payment?: string;
  plan?: PaymentPlan | '';
  coupon?: string;
  customerName?: string;
  customerPhone?: string;
  /** How far the customer got: cart, details, shipping, payment (the server keeps the furthest). */
  step?: CheckoutStep;
  /** Where the visit came from (coco/attribution.ts). */
  attribution?: Attribution;
}

export type CheckoutStep = 'cart' | 'details' | 'shipping' | 'payment';

/** Where a visit came from: campaign fields, click ids and the platforms' browser ids. */
export interface Attribution {
  source?: string;
  medium?: string;
  campaign?: string;
  content?: string;
  term?: string;
  fbclid?: string;
  ttclid?: string;
  gclid?: string;
  sccid?: string;
  fbp?: string;
  fbc?: string;
  ttp?: string;
  gaClientId?: string;
  landingPage?: string;
  referrer?: string;
}

/** wallet: the whole order; shipping: its shipping price; deposit: a part of it. The rest on delivery. */
export type PrepayChoice = 'wallet' | 'shipping' | 'deposit';
export type PaymentPlan = 'cod' | PrepayChoice;

/** One way to pay ahead, priced for this cart by the server. */
export interface PayOption {
  id: PrepayChoice;
  payNow: number;
  payOnDelivery: number;
  discount?: number;
  freeShipping?: boolean;
}

export interface CartLine {
  productId: string;
  variantId: string;
  name: string;
  variantName?: string;
  image?: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  availability: Availability;
}

export interface CartTotals {
  products: number;
  codeDiscount: number;
  prepaidDiscount: number;
  shipping: number;
  freeShipping: boolean;
  codFee: number;
  extraFee: number;
  total: number;
  payNow: number;
  payOnDelivery: number;
  /** The way to pay ahead the server gave the order. */
  choice?: PrepayChoice;
}

export interface Cart {
  id: string;
  items: CartLine[];
  governorate: string;
  area: string;
  payment: string;
  plan: string;
  coupon: string;
  totals: CartTotals;
  payOptions?: PayOption[];
  /** Field key (products, coupon, governorate, payment, plan) to an Arabic message. */
  problems: Record<string, string>;
  orderNumber?: string;
  /** The customer's details typed so far (a reopened cart fills the checkout form again). */
  customerName?: string;
  customerPhone?: string;
  step?: CheckoutStep;
}

export interface CheckoutInput {
  customerName: string;
  customerPhone: string;
  customerAltPhone?: string;
  governorate: string;
  area?: string;
  address: string;
  notes?: string;
  payment: string;
  plan: PaymentPlan;
  /** 'ask': this page can show the picture check; 'skipped': the buyer did not finish it. */
  check: 'ask' | 'skipped';
}

export interface OrderResult {
  orderNumber: string;
  total: number;
  payNow: number;
  payOnDelivery: number;
  payment: string;
  accounts?: string[];
  transferBy?: string;
  /** The order's pay page, for a transfer. */
  payUrl?: string;
  next: 'confirmation' | 'transfer';
  /** The purchase is not counted for ads now; the server reports it later. */
  purchaseLater?: boolean;
}

export interface TrackedOrder {
  orderNumber: string;
  date: string;
  status: string;
  statusLabel: string;
  items: { name: string; variant?: string; quantity: number; unitPrice: number; image?: string }[];
  total: number;
  payment: string;
  /** The customer's phone, masked unless they searched by it. */
  phone?: string;
  trackingNumber?: string;
  awaitingTransfer: boolean;
  payNow?: number;
  /** What the courier will take at the door, while the order is on its way. */
  payOnDelivery?: number;
  /** The transfer's step: awaiting (transfer and write the numbers), checking, failed, paid. */
  transferState?: 'awaiting' | 'checking' | 'failed' | 'paid';
  /** ISO deadline for the transfer. */
  transferBy?: string;
  /** The order's pay page, only when the customer gave the order's phone. */
  payUrl?: string;
}

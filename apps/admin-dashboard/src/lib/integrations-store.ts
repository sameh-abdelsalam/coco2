import { createCollection } from '@/lib/collection'
import { isApiMode } from '@/lib/api/client'
import { GOVERNORATES } from '@/lib/order-catalog'

export type IntegrationKind = 'payment' | 'shipping'

/** Who pays a refused delivery, a return or an exchange. */
export type CostRule = 'store' | 'customer_full' | 'customer_half' | 'customer_fixed'

export interface CostPolicy {
  rule: CostRule
  /** Amount the customer pays when the rule is customer_fixed (EGP). */
  fixedAmount?: number
}

/** Prices for one governorate or one area. Empty values follow the parent (area -> governorate). */
export interface ShippingPrices {
  /** What the customer pays. */
  price?: number
  /** What the shipping costs you; empty means the same as the price. */
  cost?: number
  /** Price of a refused delivery or a return trip. */
  returnPrice?: number
  /** Price of an exchange (there and back). */
  exchangePrice?: number
}

export interface ShippingArea extends ShippingPrices {
  name: string
}

export interface GovernorateRate extends ShippingPrices {
  /** False hides the governorate from customers for every shipping method. */
  ships: boolean
  areas: ShippingArea[]
}

export interface ShippingPolicies {
  /** Free shipping when the order total reaches this amount (EGP). */
  freeShippingFrom?: number
  /** Fee added when the customer picks cash on delivery (EGP). */
  codFee?: number
  refusal: CostPolicy
  returns: CostPolicy
  exchange: CostPolicy
  /**
   * Who pays a return or an exchange when the fault is the store's (wrong or damaged piece).
   * Each merchant decides (owner, 2026-11-28); not set means the store pays, as before.
   */
  storeFault?: CostPolicy
}

export const defaultPolicies = (): ShippingPolicies => ({
  refusal: { rule: 'customer_full' },
  returns: { rule: 'customer_full' },
  exchange: { rule: 'customer_full' },
  storeFault: { rule: 'store' },
})

/** How the store pays a shipping company; the modes and their rules are in `lib/carrier-billing.ts`. */
export type BillingMode = 'deduct' | 'per_shipment' | 'prepaid' | 'deposit' | 'invoice'

export interface ShippingBilling {
  mode: BillingMode
  /** deduct: how often the company remits the collected cash, less its fees. */
  settlement?: 'daily' | 'weekly' | 'every_days'
  /** deduct with every_days: the number of days. */
  settleDays?: number
  /** per_shipment: how the store pays each shipment. */
  payMethod?: 'wallet' | 'instapay' | 'cash_courier' | 'cash_branch'
  /** per_shipment: paid when the company picks the shipment up, or later. */
  payTiming?: 'at_pickup' | 'later'
  /** deposit: the fixed amount agreed with the company (EGP). */
  depositAmount?: number
  /** prepaid and deposit: what is left (EGP). Changed only by account movements. */
  balance?: number
  /** prepaid and deposit: warn when the balance goes below this amount (EGP). */
  lowBalanceAt?: number
  /** invoice, and per_shipment paid later: what is owed (EGP). Changed only by account movements. */
  owed?: number
}

/** The company's own fees, besides the shipping price of each governorate or area. */
export interface CarrierFees {
  /** Pickup from the store: free, per visit, or per shipment. */
  pickupMode: 'none' | 'per_visit' | 'per_shipment'
  pickupFee?: number
  /** Fee for collecting cash on delivery: a percent of the amount and/or a fixed amount per order. */
  collectionPercent?: number
  collectionFixed?: number
}

export interface IntegrationSettings {
  /** Shipping company: how it is paid, and its own fees. */
  billing?: ShippingBilling
  fees?: CarrierFees
  /** Shipping: the store's default shipping method (only one at a time). */
  isDefault?: boolean
  /** Shipping: cost policies used to calculate refusal, return and exchange fees. */
  policies?: ShippingPolicies
  /** Shipping: prices per governorate name. */
  rates?: Record<string, GovernorateRate>
  /** Wallet or InstaPay numbers / addresses the customer pays to. */
  accounts?: string[]
  /** Discount in percent for customers who pay in advance with this method. */
  prepaidDiscount?: number
  /** Extra fee added to the order for this method (EGP). */
  extraFee?: number
  /** Orders above this value cannot use this method (EGP). */
  maxOrderValue?: number

  /** Own couriers: name and mobile of each courier. */
  couriers?: { name: string; phone: string }[]
  /** Private shipping company that is not linked: its name and contact mobile. */
  companyName?: string
  contactPhone?: string
  /** Merchant's account number with a linked shipping company. */
  accountNumber?: string
  /** Where orders are picked up from. */
  pickupAddress?: string
  /** Usual delivery time, for example 2-4 days. */
  deliveryDays?: string
  /** The courier or company collects cash on delivery. */
  collectsCash?: boolean
}

export interface Integration {
  id: string
  /** Its number in the unified numbering (CU-1001, PR-1001, ...), given by the API. */
  number?: string
  kind: IntegrationKind
  name: string
  /** One line on the store card. */
  summary: string
  /** How it works, shown at the top of the settings page. */
  howItWorks: string
  /** Short initials shown on the app icon tile. */
  mark: string
  /** Tile colors: background and text. */
  tile: string
  /** Official logo in public/, shown instead of the initials when present. */
  logo?: string
  installed: boolean
  /** Visible to customers at checkout (payment) or used for new orders (shipping). */
  enabled: boolean
  settings: IntegrationSettings
}

/** Sample prices for every governorate: price for the customer, cost to the store, return and exchange prices. */
const sampleRates = (extra: number, only?: string[]): Record<string, GovernorateRate> =>
  Object.fromEntries(
    GOVERNORATES.map((g) => [
      g.name,
      {
        ships: !only || only.includes(g.name),
        price: g.shipping + extra,
        cost: g.shipping + extra - 15,
        returnPrice: Math.round((g.shipping + extra) * 0.6),
        exchangePrice: g.shipping + extra + 25,
        areas:
          g.name === 'القاهرة'
            ? [{ name: 'التجمع الخامس', price: g.shipping + extra + 10, cost: g.shipping + extra }, { name: 'مدينة نصر' }, { name: 'حلوان', price: g.shipping + extra + 15, cost: g.shipping + extra + 5 }]
            : g.name === 'الجيزة'
              ? [{ name: '6 أكتوبر', price: g.shipping + extra + 10, cost: g.shipping + extra - 5 }, { name: 'الدقي' }]
              : [],
      },
    ]),
  )

const INITIAL: Integration[] = [
  {
    id: 'cod',
    kind: 'payment',
    name: 'الدفع عند الاستلام',
    summary: 'يدفع العميل نقدًا للمندوب عند استلام الطلب.',
    howItWorks: 'يختار العميل الدفع عند الاستلام، ويحصّل المندوب المبلغ ويحوّله لك مع شركة الشحن.',
    mark: 'نقدًا',
    tile: 'bg-[#EAF7F0] text-[#0B5E3B]',
    installed: true,
    enabled: true,
    settings: {},
  },
  {
    id: 'vodafone_cash',
    kind: 'payment',
    name: 'فودافون كاش',
    summary: 'يحوّل العميل المبلغ إلى محفظتك ويكتب رقم العملية.',
    howItWorks: 'يحوّل العميل المبلغ ويكتب رقم العملية، ويتأكد الدفع تلقائيًا عندما يطابق رقم العملية والمبلغ رسالة التحويل على هاتفك.',
    mark: 'VF',
    tile: 'bg-[#0F9D58] text-white',
    logo: '/icons/payments/vodafone_cash.png',
    installed: true,
    enabled: true,
    settings: { accounts: ['01012345678', '01198765432'], maxOrderValue: 10000 },
  },
  {
    id: 'instapay',
    kind: 'payment',
    name: 'انستا باي',
    summary: 'يحوّل العميل المبلغ عبر انستا باي إلى عنوانك أو رقمك.',
    howItWorks: 'يحوّل العميل المبلغ عبر انستا باي ويكتب رقم العملية، ويتأكد الدفع تلقائيًا عندما يطابق رقم العملية والمبلغ رسالة التحويل على هاتفك.',
    mark: 'IP',
    tile: 'bg-[#4B1E78] text-white',
    logo: '/icons/payments/instapay.png',
    installed: true,
    enabled: true,
    settings: { accounts: ['koko.store@instapay'], prepaidDiscount: 5 },
  },

  // Shipping
  {
    id: 'own_couriers',
    kind: 'shipping',
    name: 'مناديب المتجر',
    summary: 'توصّل طلباتك بمناديبك الخاصين وتتابعهم بنفسك.',
    howItWorks: 'تسند كل طلب إلى أحد مناديبك، فيوصله ويحصّل المبلغ ويسلّمه لك.',
    mark: 'مندوب',
    tile: 'bg-[#EAF7F0] text-[#0B5E3B]',
    installed: true,
    enabled: true,
    settings: {
      couriers: [{ name: 'محمود علي', phone: '01055566677' }, { name: 'أحمد سعيد', phone: '01266677788' }],
      deliveryDays: '1-2',
      collectsCash: true,
      rates: sampleRates(-20, ['القاهرة', 'الجيزة']),
      policies: { refusal: { rule: 'customer_full' }, returns: { rule: 'customer_half' }, exchange: { rule: 'store' } },
    },
  },
  {
    id: 'private_company',
    kind: 'shipping',
    name: 'شركة شحن خاصة',
    summary: 'تتعامل مع شركة شحن غير مربوطة وتسلّمها الطلبات بنفسك.',
    howItWorks: 'تسلّم الطلبات للشركة التي تتعامل معها، وتحدّث حالة كل طلب يدويًا من صفحة الطلبات.',
    mark: 'شركة',
    tile: 'bg-[#EAF7F0] text-[#333333]',
    installed: true,
    enabled: true,
    settings: { companyName: 'سريع للشحن', contactPhone: '01144455566', deliveryDays: '2-4', collectsCash: true, rates: sampleRates(5) },
  },
  {
    id: 'bosta',
    kind: 'shipping',
    name: 'بوسطة',
    summary: 'شركة مربوطة: شحن لكل المحافظات مع تحصيل الدفع عند الاستلام.',
    howItWorks: 'تُرسل طلباتك إلى بوسطة، فيستلمها المندوب من عنوانك ويوصلها ويحصّل المبلغ، وتتحدّث حالة الطلب تلقائيًا.',
    mark: 'BO',
    tile: 'bg-[#E30613] text-white',
    installed: true,
    enabled: true,
    settings: {
      accountNumber: 'BST-204871',
      pickupAddress: 'القاهرة، مدينة نصر، شارع مكرم عبيد، عمارة 12',
      deliveryDays: '2-4',
      collectsCash: true,
      isDefault: true,
      rates: sampleRates(0),
      billing: { mode: 'deduct' },
      fees: { pickupMode: 'none', collectionPercent: 1 },
      policies: { freeShippingFrom: 2500, codFee: 10, refusal: { rule: 'customer_full' }, returns: { rule: 'customer_half' }, exchange: { rule: 'customer_fixed', fixedAmount: 40 } },
    },
  },
  {
    id: 'aramex',
    kind: 'shipping',
    name: 'أرامكس',
    summary: 'شركة مربوطة: شحن سريع داخل مصر وخارجها.',
    howItWorks: 'تُرسل طلباتك إلى أرامكس وتُطبع البوليصة من صفحة الطلبات، ويستلم المندوب الشحنة من عنوانك.',
    mark: 'AX',
    tile: 'bg-[#DC291E] text-white',
    installed: true,
    enabled: true,
    settings: { accountNumber: 'AX-77310', pickupAddress: 'القاهرة، مدينة نصر', deliveryDays: '1-3', collectsCash: true, billing: { mode: 'prepaid', balance: 1200, lowBalanceAt: 1500 }, fees: { pickupMode: 'per_shipment', pickupFee: 5, collectionFixed: 5 }, rates: sampleRates(15), policies: { refusal: { rule: 'customer_full' }, returns: { rule: 'customer_full' }, exchange: { rule: 'customer_half' } } },
  },
  {
    id: 'mylerz',
    kind: 'shipping',
    name: 'مايلرز',
    summary: 'شركة مربوطة: توصيل في نفس اليوم داخل القاهرة والجيزة.',
    howItWorks: 'تُرسل طلباتك إلى مايلرز، فتوصلها في نفس اليوم داخل القاهرة والجيزة، وخلال أيام لباقي المحافظات.',
    mark: 'MY',
    tile: 'bg-[#1F2A44] text-white',
    installed: true,
    enabled: false,
    settings: { accountNumber: 'MY-11902', pickupAddress: 'الجيزة، الدقي', deliveryDays: '1-3', collectsCash: true, billing: { mode: 'invoice', owed: 640 }, fees: { pickupMode: 'per_visit', pickupFee: 30, collectionPercent: 1.5 }, rates: sampleRates(-5, ['القاهرة', 'الجيزة']) },
  },
]

/**
 * What an app starts with on a real store (API mode): no sample couriers, company names or prices.
 * A shipping method with no price list uses the general governorate prices.
 */
const PRODUCTION_DEFAULTS: Record<string, IntegrationSettings> = {
  own_couriers: { couriers: [], deliveryDays: '1-2', collectsCash: true, policies: { refusal: { rule: 'customer_full' }, returns: { rule: 'customer_half' }, exchange: { rule: 'store' } } },
  private_company: { companyName: '', contactPhone: '', deliveryDays: '2-4', collectsCash: true },
}

/** Settings an app starts with (used again when it is uninstalled). */
export const defaultSettingsOf = (id: string): IntegrationSettings =>
  structuredClone((isApiMode ? PRODUCTION_DEFAULTS[id] : undefined) ?? INITIAL.find((a) => a.id === id)?.settings ?? {})

/** Shipping methods that are linked to a company system (status updates come automatically). */
export const LINKED_SHIPPING = ['bosta', 'aramex', 'mylerz']

/**
 * Linked companies are not connected to their systems yet (owner, 2026-11-27): on a real store they
 * show as coming soon and cannot be installed, so nothing pretends to work.
 */
export const isComingSoon = (app: Pick<Integration, 'id'>) => isApiMode && LINKED_SHIPPING.includes(app.id)

/** Payment and shipping apps for this session. Replace with API data when the backend is connected. */
export const integrationsStore = createCollection<Integration>(structuredClone(INITIAL))

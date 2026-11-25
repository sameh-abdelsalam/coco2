import { createCollection } from '@/lib/collection'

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
}

export const defaultPolicies = (): ShippingPolicies => ({
  refusal: { rule: 'customer_full' },
  returns: { rule: 'customer_full' },
  exchange: { rule: 'customer_full' },
})

export interface IntegrationSettings {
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

const INITIAL: Integration[] = [
  {
    id: 'cod',
    kind: 'payment',
    name: 'الدفع عند الاستلام',
    summary: 'يدفع العميل نقدًا للمندوب عند استلام الطلب.',
    howItWorks: 'يختار العميل الدفع عند الاستلام، ويحصّل المندوب المبلغ ويحوّله لك مع شركة الشحن.',
    mark: 'نقدًا',
    tile: 'bg-[#E5F5EB] text-[#007E33]',
    installed: true,
    enabled: true,
    settings: {},
  },
  {
    id: 'vodafone_cash',
    kind: 'payment',
    name: 'فودافون كاش',
    summary: 'يحوّل العميل المبلغ إلى محفظتك ويكتب رقم العملية.',
    howItWorks: 'يحوّل العميل المبلغ ويكتب رقم العملية، ثم تراجع التحويل وتؤكده بنفسك.',
    mark: 'VF',
    tile: 'bg-[#E60000] text-white',
    logo: '/icons/payments/vodafone_cash.png',
    installed: false,
    enabled: true,
    settings: { accounts: [''] },
  },
  {
    id: 'instapay',
    kind: 'payment',
    name: 'انستا باي',
    summary: 'يحوّل العميل المبلغ عبر انستا باي إلى عنوانك أو رقمك.',
    howItWorks: 'يحوّل العميل المبلغ عبر تطبيق انستا باي ويكتب رقم العملية، ثم تراجع التحويل وتؤكده بنفسك.',
    mark: 'IP',
    tile: 'bg-[#4B1E78] text-white',
    logo: '/icons/payments/instapay.png',
    installed: false,
    enabled: true,
    settings: { accounts: [''] },
  },

  // Shipping
  {
    id: 'own_couriers',
    kind: 'shipping',
    name: 'مناديب المتجر',
    summary: 'توصّل طلباتك بمناديبك الخاصين وتتابعهم بنفسك.',
    howItWorks: 'تسند كل طلب إلى أحد مناديبك، فيوصله ويحصّل المبلغ ويسلّمه لك.',
    mark: 'مندوب',
    tile: 'bg-[#E5F5EB] text-[#007E33]',
    installed: true,
    enabled: true,
    settings: { couriers: [{ name: '', phone: '' }], deliveryDays: '1-2', collectsCash: true, isDefault: true },
  },
  {
    id: 'private_company',
    kind: 'shipping',
    name: 'شركة شحن خاصة',
    summary: 'تتعامل مع شركة شحن غير مربوطة وتسلّمها الطلبات بنفسك.',
    howItWorks: 'تسلّم الطلبات للشركة التي تتعامل معها، وتحدّث حالة كل طلب يدويًا من صفحة الطلبات.',
    mark: 'شركة',
    tile: 'bg-[#F1F4F7] text-[#17212F]',
    installed: false,
    enabled: true,
    settings: { companyName: '', contactPhone: '', deliveryDays: '2-4', collectsCash: true },
  },
  {
    id: 'bosta',
    kind: 'shipping',
    name: 'بوسطة',
    summary: 'شركة مربوطة: شحن لكل المحافظات مع تحصيل الدفع عند الاستلام.',
    howItWorks: 'تُرسل طلباتك إلى بوسطة، فيستلمها المندوب من عنوانك ويوصلها ويحصّل المبلغ، وتتحدّث حالة الطلب تلقائيًا.',
    mark: 'BO',
    tile: 'bg-[#E30613] text-white',
    installed: false,
    enabled: true,
    settings: { accountNumber: '', pickupAddress: '', deliveryDays: '2-4', collectsCash: true },
  },
  {
    id: 'aramex',
    kind: 'shipping',
    name: 'أرامكس',
    summary: 'شركة مربوطة: شحن سريع داخل مصر وخارجها.',
    howItWorks: 'تُرسل طلباتك إلى أرامكس وتُطبع البوليصة من صفحة الطلبات، ويستلم المندوب الشحنة من عنوانك.',
    mark: 'AX',
    tile: 'bg-[#DC291E] text-white',
    installed: false,
    enabled: true,
    settings: { accountNumber: '', pickupAddress: '', deliveryDays: '1-3', collectsCash: true },
  },
  {
    id: 'mylerz',
    kind: 'shipping',
    name: 'مايلرز',
    summary: 'شركة مربوطة: توصيل في نفس اليوم داخل القاهرة والجيزة.',
    howItWorks: 'تُرسل طلباتك إلى مايلرز، فتوصلها في نفس اليوم داخل القاهرة والجيزة، وخلال أيام لباقي المحافظات.',
    mark: 'MY',
    tile: 'bg-[#1F2A44] text-white',
    installed: false,
    enabled: true,
    settings: { accountNumber: '', pickupAddress: '', deliveryDays: '1-3', collectsCash: true },
  },
]

/** Settings an app starts with (used again when it is uninstalled). */
export const defaultSettingsOf = (id: string): IntegrationSettings =>
  structuredClone(INITIAL.find((a) => a.id === id)?.settings ?? {})

/** Shipping methods that are linked to a company system (status updates come automatically). */
export const LINKED_SHIPPING = ['bosta', 'aramex', 'mylerz']

/** Payment and shipping apps for this session. Replace with API data when the backend is connected. */
export const integrationsStore = createCollection<Integration>(structuredClone(INITIAL))

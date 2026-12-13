import { createCollection } from '@/lib/collection';

export type IntegrationKind = 'payment' | 'shipping';

/** Who pays a refused delivery, a return or an exchange. */
export type CostRule = 'store' | 'customer_full' | 'customer_half' | 'customer_fixed';

export interface CostPolicy {
  rule: CostRule;
  /** Amount the customer pays when the rule is customer_fixed (EGP). */
  fixedAmount?: number;
}

/** Prices for one governorate or one area. Empty values follow the parent (area -> governorate). */
export interface ShippingPrices {
  /** What the customer pays. */
  price?: number;
  /** What the shipping costs you; empty means the same as the price. */
  cost?: number;
  /** Price of a refused delivery or a return trip. */
  returnPrice?: number;
  /** Price of an exchange (there and back). */
  exchangePrice?: number;
}

export interface ShippingArea extends ShippingPrices {
  name: string;
}

export interface GovernorateRate extends ShippingPrices {
  /** False hides the governorate from customers for every shipping method. */
  ships: boolean;
  areas: ShippingArea[];
}

export interface ShippingPolicies {
  /** Free shipping when the order total reaches this amount (EGP). */
  freeShippingFrom?: number;
  refusal: CostPolicy;
  returns: CostPolicy;
  exchange: CostPolicy;
  /**
   * Who pays a return or an exchange when the fault is the store's (wrong or damaged piece).
   * Each merchant decides (owner, 2026-11-28); not set means the store pays, as before.
   */
  storeFault?: CostPolicy;
}

export const defaultPolicies = (): ShippingPolicies => ({
  refusal: { rule: 'customer_full' },
  returns: { rule: 'customer_full' },
  exchange: { rule: 'customer_full' },
  storeFault: { rule: 'store' },
});

/** How the store pays a shipping company; the modes and their rules are in `lib/carrier-billing.ts`. */
export type BillingMode = 'deduct' | 'per_shipment' | 'prepaid' | 'deposit' | 'invoice';

export interface ShippingBilling {
  mode: BillingMode;
  /** deduct: how often the company remits the collected cash, less its fees. */
  settlement?: 'daily' | 'weekly' | 'every_days';
  /** deduct with every_days: the number of days. */
  settleDays?: number;
  /** per_shipment: how the store pays each shipment. */
  payMethod?: 'wallet' | 'instapay' | 'cash_courier' | 'cash_branch';
  /** per_shipment: paid when the company picks the shipment up, or later. */
  payTiming?: 'at_pickup' | 'later';
  /** deposit: the fixed amount agreed with the company (EGP). */
  depositAmount?: number;
  /** prepaid and deposit: what is left (EGP). Changed only by account movements. */
  balance?: number;
  /** prepaid and deposit: warn when the balance goes below this amount (EGP). */
  lowBalanceAt?: number;
  /** invoice, and per_shipment paid later: what is owed (EGP). Changed only by account movements. */
  owed?: number;
}

/** The company's own fees, besides the shipping price of each governorate or area. */
export interface CarrierFees {
  /** Pickup from the store: free, per visit, or per shipment. */
  pickupMode: 'none' | 'per_visit' | 'per_shipment';
  pickupFee?: number;
  /** Fee for collecting cash on delivery: a percent of the amount and/or a fixed amount per order. */
  collectionPercent?: number;
  collectionFixed?: number;
}

/**
 * A transfer method's rules (Vodafone Cash, InstaPay): what the customer pays ahead, the deposit
 * rule, the waiting time and the reminder. Amounts are in EGP (the API sends EGP). Mirrors the
 * server's `orders.PrepaySettings`.
 */
export interface PrepaySettings {
  /** full (the whole amount ahead) | deposit (a deposit ahead) | choice (the customer picks). */
  mode: 'full' | 'deposit' | 'choice';
  /** shipping (the shipping price) | fixed (depositValue) | percent (depositPercent of the total). */
  depositRule: 'shipping' | 'fixed' | 'percent';
  depositValue?: number;
  depositPercent?: number;
  /** The option shown first in choice mode. */
  defaultChoice?: 'full' | 'deposit';
  /** In choice mode the deposit shows only from this order total (0: always). */
  depositMinOrder?: number;
  /** How long the transfer may take before the order shows a failed transfer. */
  timeoutMinutes: number;
  /** One automatic WhatsApp reminder reminderMinutes after the transfer starts. */
  reminderAuto: boolean;
  reminderMinutes: number;
}

/** A transfer method's rules when it has none saved yet (the earlier store defaults). */
export const defaultPrepay = (): PrepaySettings => ({
  mode: 'choice',
  depositRule: 'shipping',
  defaultChoice: 'full',
  timeoutMinutes: 30,
  reminderAuto: true,
  reminderMinutes: 5,
});

export interface IntegrationSettings {
  /** Shipping company: how it is paid, and its own fees. */
  billing?: ShippingBilling;
  fees?: CarrierFees;
  /** Shipping: cost policies used to calculate refusal, return and exchange fees. */
  policies?: ShippingPolicies;
  /** Shipping: prices per governorate name. */
  rates?: Record<string, GovernorateRate>;
  /** Wallet or InstaPay numbers / addresses the customer pays to. */
  accounts?: string[];
  /** Discount in percent for customers who pay in advance with this method. */
  prepaidDiscount?: number;
  /** Extra fee added to the order for this method (EGP). */
  extraFee?: number;
  /** Orders above this value cannot use this method (EGP). */
  maxOrderValue?: number;
  /** Transfer method (vodafone_cash, instapay): what the customer pays ahead and the transfer rules. */
  prepay?: PrepaySettings;

  /** Own couriers: name and mobile of each courier. */
  couriers?: { name: string; phone: string }[];
  /** Shipping company: its name and contact mobile. */
  companyName?: string;
  contactPhone?: string;
  /** Where orders are picked up from. */
  pickupAddress?: string;
  /** Usual delivery time, for example 2-4 days. */
  deliveryDays?: string;
  /** The courier or company collects cash on delivery. */
  collectsCash?: boolean;
}

export interface Integration {
  id: string;
  /** Its number in the unified numbering (CU-1001, PR-1001, ...), given by the API. */
  number?: string;
  kind: IntegrationKind;
  name: string;
  /** One line on the store card. */
  summary: string;
  /** How it works, shown at the top of the settings page. */
  howItWorks: string;
  /** Short initials shown on the app icon tile. */
  mark: string;
  /** Tile colors: background and text. */
  tile: string;
  /** Official logo in public/, shown instead of the initials when present. */
  logo?: string;
  installed: boolean;
  /** Visible to customers at checkout (payment) or used for new orders (shipping). */
  enabled: boolean;
  settings: IntegrationSettings;
}

const COMPANY_SUMMARY = 'شركة شحن تتعامل معها وتسلّمها الطلبات بنفسك.';
const COMPANY_HOW = 'تسلّم الطلبات للشركة، وتحدّث حالة كل طلب من صفحة الطلبات. أسعارها وسياساتها وحسابها من هذه الصفحة.';

/**
 * The apps the platform offers: names, logos and texts. Whether each is installed, turned on and
 * its settings come only from the store's data on the API (`loadIntegrations`).
 */
const CATALOG: Integration[] = [
  {
    id: 'cod',
    kind: 'payment',
    name: 'الدفع عند الاستلام',
    summary: 'يدفع العميل نقدًا للمندوب عند استلام الطلب.',
    howItWorks: 'يختار العميل الدفع عند الاستلام، ويحصّل المندوب المبلغ ويحوّله لك مع شركة الشحن.',
    mark: 'نقدًا',
    tile: 'bg-[var(--c-brand-soft)] text-[var(--c-brand)]',
    installed: false,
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
    tile: 'bg-[var(--c-brand)] text-[var(--c-on-brand)]',
    logo: '/icons/payments/vodafone_cash.png',
    installed: false,
    enabled: true,
    settings: {},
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
    installed: false,
    enabled: true,
    settings: {},
  },

  // Shipping
  {
    id: 'own_couriers',
    kind: 'shipping',
    name: 'مناديب المتجر',
    summary: 'توصّل طلباتك بمناديبك الخاصين وتتابعهم بنفسك.',
    howItWorks: 'تسند كل طلب إلى أحد مناديبك، فيوصله ويحصّل المبلغ ويسلّمه لك.',
    mark: 'مندوب',
    tile: 'bg-[var(--c-brand-soft)] text-[var(--c-brand)]',
    installed: false,
    enabled: true,
    settings: {},
  },
  {
    id: 'private_company',
    kind: 'shipping',
    name: 'شركة شحن',
    summary: COMPANY_SUMMARY,
    howItWorks: COMPANY_HOW,
    mark: 'شركة',
    tile: 'bg-[var(--c-brand-soft)] text-[var(--c-text)]',
    installed: false,
    enabled: true,
    settings: {},
  },
];

/**
 * What an app starts with when installed: no couriers, company names or prices (the merchant
 * adds them; a governorate without a price is not shipped to).
 */
const PRODUCTION_DEFAULTS: Record<string, IntegrationSettings> = {
  own_couriers: {
    couriers: [],
    deliveryDays: '1-2',
    collectsCash: true,
    policies: { refusal: { rule: 'customer_full' }, returns: { rule: 'customer_half' }, exchange: { rule: 'store' } },
  },
  private_company: { companyName: '', contactPhone: '', deliveryDays: '2-4', collectsCash: true },
};

/** Settings an app starts with (used again when it is uninstalled). */
export const defaultSettingsOf = (id: string): IntegrationSettings => structuredClone(PRODUCTION_DEFAULTS[id] ?? {});

/** The platform's apps with the store's installed state and settings (filled from the API after sign-in). */
export const integrationsStore = createCollection<Integration>(structuredClone(CATALOG));

/**
 * Shipping companies the merchant adds (owner, 2026-11-28): any number of them, each with its own
 * prices, policies and account. The first one keeps the old id `private_company`; the others get
 * `co_<random>` from the API. Linked company cards were removed: a company whose API CoCo Orders
 * connects gets its own plan.
 */
export const isCompany = (id: string) => id === 'private_company' || id.startsWith('co_');

/** A company the catalog does not list (added by the merchant), shown with the company card look. */
export const companyApp = (id: string, name: string): Integration => ({
  ...structuredClone(CATALOG.find((a) => a.id === 'private_company')!),
  id,
  name,
});

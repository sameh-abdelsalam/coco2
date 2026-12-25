import type { CustomerTier, PlatformTier } from '@/lib/customer-tier';
import type { PaymentStatus } from '@/lib/payment-status';
import type { MoneySummary } from '@/lib/order-flow/ledger';
import type { OrderActionId } from '@/lib/order-flow/rules';
export interface Store {
  id: string;
  name: string;
  subdomain: string;
  customDomain?: string;
  currency: string;
  status: 'active' | 'maintenance' | 'suspended';
}

export interface MetricCard {
  title: string;
  value: string;
  change: string;
  isPositive: boolean;
  timeframe: string;
}

export interface LiveOrder {
  id: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  total: number;
  currency: string;
  itemsCount: number;
  status: 'pending' | 'processing' | 'completed' | 'cancelled';
  paymentStatus: 'paid' | 'pending' | 'failed';
  createdAt: string;
  /** The order's real shown status and payment status (home page table). */
  statusLabel?: string;
  statusColor?: string;
  paymentLabel?: string;
}

export interface Product {
  id: string;
  /** Its number in the unified numbering (CU-1001, PR-1001, ...), given by the API. */
  number?: string;
  name: string;
  sku: string;
  price: number;
  stock: number;
  category: string;
  status: 'in_stock' | 'low_stock' | 'out_of_stock';
}

/** Every amount an order's total was made from (`internal/orders` OrderPricing), EGP. */
export interface OrderPricing {
  products: number;
  codeDiscount?: number;
  /** The percent a percent code gave (10 = 10%): an edit counts it on the new products. */
  codePercent?: number;
  /** Discount for paying the whole amount by transfer. */
  prepaidDiscount?: number;
  shipping: number;
  freeShipping?: boolean;
  /** Fee for paying on delivery. */
  codFee?: number;
  /** The payment method's own fee. */
  extraFee?: number;
  /** Owed from an earlier return case. */
  carried?: number;
  total: number;
}

export interface FullOrder {
  id: string;
  orderNumber: string;
  date: string;
  /** How the order was entered: the store, or by hand in the dashboard. */
  channel?: OrderChannel;
  /** Ad source (see `AD_SOURCES` in `lib/order-sources.ts`). */
  source: 'direct' | 'meta' | 'tiktok' | 'whatsapp' | 'google' | 'snapchat';
  sourceLabel: string;
  sourceColor: string;
  customerName: string;
  customerPhone: string;
  customerCity: string;
  customerAltPhone?: string;
  customerGovernorate?: string;
  /** Area inside the governorate, when the shipping method prices areas separately. */
  customerArea?: string;
  customerAddress?: string;
  /** Customer order history: delivered, refused, cancelled or still open. */
  customerDeliveredOrders?: number;
  customerRefusedOrders?: number;
  customerOpenOrders?: number;
  items?: OrderItem[];
  deliverySuccessRate: number; // e.g. 98, 86, 62
  /** The customer's tier decided by the server when the confirmation started (`lib/customer-tier.ts`). */
  customerTier?: CustomerTier;
  /** The platform tier when the confirmation started (platform_rating). */
  customerPlatformTier?: PlatformTier;
  /** A refusal the store marked as the courier's mistake: out of the platform rating. */
  refusalDisputed?: boolean;
  itemsCount: number;
  itemsSummary: string;
  total: number;
  currency: string;
  paymentMethod: 'online' | 'cod';
  paymentStatus: PaymentStatus;
  paymentStatusLabel: string;
  /** The one source of the delivery status; the server derives the label below from it. */
  deliveryStatus: DeliveryStatusId;
  deliveryStatusLabel: string;
  /** The status shown in the list (derived, see `OrderStatusViewId`). */
  statusView?: OrderStatusViewId;
  /** How the customer pays: all on delivery, all by wallet transfer, or a transferred deposit plus the rest on delivery. */
  paymentPlan?: PaymentPlan;
  /** Deposit the customer transfers first (paymentPlan 'deposit'), EGP. */
  depositAmount?: number;
  /** Wallet transfer the order waits for (wallet or deposit plans). */
  transfer?: TransferCheck;
  /** Every amount that moved for this order, oldest first. Payment status is computed from it. */
  ledger?: MoneyEntry[];
  /** Money the customer owed from an earlier return case, added to this order (EGP). */
  previousDue?: number;
  /** Discount code used on the order and the amount it took off the products (EGP). */
  discountCode?: string;
  codeDiscount?: number;
  /** Who confirmed the order: a dashboard user, or the system (WhatsApp reply, trusted customer). */
  confirmedBy?: StatusActor;
  /** Who cancelled the order before shipping: a dashboard user, or the system (customer reply, auto cancel). */
  cancelledBy?: StatusActor;
  /** What was recorded when the shipment was lost or damaged by the carrier. */
  lost?: LostRecord;
  /** How the order is being confirmed with the customer (WhatsApp, phone, trusted customer). */
  confirmation?: ConfirmationCheck;
  /** True while the order's pieces are taken out of the available stock. */
  stockHeld?: boolean;
  /** Shipping method id (a company: private_company or co_...) or "courier:NAME" for a store courier. */
  carrier: string;
  /** How the customer pays (cash, Vodafone Cash, InstaPay...). */
  paymentChannel?: string;
  /** Amount already paid before delivery. */
  paidAmount?: number;
  shippingFee?: number;
  /** What the trip costs the store, known once it is shipped at a set price. */
  shippingCost?: number;
  customerHasWhatsApp?: boolean;
  /** Free-text notes about the order (shown under the products accordion). */
  notes?: string;
  carrierLabel: string;
  trackingNumber: string;
  /** Marketing details captured when the visitor starts an order; old orders have no record. */
  attribution?: OrderAttribution;
  /** Activity log: every status change, carrier assignment and edit, oldest first. */
  history?: OrderEvent[];
  /** Set on an order that was held as suspect (`internal/orders/review.go`). */
  review?: OrderReview;
  /** Warnings computed by the server (`internal/orders/flags.go`); absent when there is none. */
  flags?: OrderFlags;
  /** The order's money, computed by the server from the ledger. */
  moneySummary?: MoneySummary;
  /** How the server made the total (every amount, EGP); absent on orders saved before 2026-12-02. */
  pricing?: OrderPricing;
  /** The steps the server allows now, each with what blocks it. */
  actions?: AvailableAction[];
  /** Money the store still owes the customer (server). */
  refundDue?: number;
  /** Why the order waits for the merchant (server); empty when it does not. */
  needsActionReason?: string;
  /** The problem and what to do, when the order shows «يحتاج إجراء» (server `ActionNeed`). */
  actionNeed?: ActionNeed;
}

/** Some words of a line that open a link: a dashboard path or one of Meta's pages (https). */
export interface ActionLink {
  text: string;
  to: string;
}

/** Why an order waits for the merchant and what to do (`internal/orders/action_need.go`). */
export interface ActionNeed {
  problem: string;
  action: string;
  link?: ActionLink;
  /** A small line under the note (where a setting changes this), with its link. */
  hint?: string;
  hintLink?: ActionLink;
  /** CoCo Orders support's WhatsApp goes next to the action. */
  support?: boolean;
}

/** A step the server allows for an order (`internal/orders/rules.go` AvailableAction). */
export interface AvailableAction {
  id: OrderActionId;
  label: string;
  group: 'delivery' | 'money';
  tone: 'primary' | 'normal' | 'danger';
  blocked: string | null;
  needsPin: boolean;
}

/**
 * Warnings shown under the customer of an order (owner, 2026-11-28): other orders from the same
 * mobile within a day (a likely duplicate), and a blocked customer (any of their numbers).
 */
export interface OrderReview {
  state: 'waiting' | 'released' | 'fake' | 'duplicate';
  kind: 'duplicate' | 'suspect';
  reasons: string[];
  /** The first order (id and number) when this one repeats it. */
  duplicateOf?: string;
  duplicateOfNumber?: string;
  /** The order goes on by itself then; absent waits for the merchant. */
  releaseAt?: string;
}

export interface OrderFlags {
  /** Numbers of the other orders from the same mobile within a day. */
  duplicateOf?: string[];
  /** Why the customer is blocked. */
  blocked?: string;
}

/** One line of an order's activity log. */
export interface OrderEvent {
  /** ISO time of the change; for the creation line, the order's display date. */
  at: string;
  kind: 'created' | 'payment' | 'delivery' | 'carrier' | 'edit' | 'message' | 'label' | 'return' | 'exchange' | 'money' | 'stock' | 'approval';
  text: string;
}

/** Delivery statuses an order can be in (the tabs "all", "needs action" and "waiting for transfer" are computed). */
export type DeliveryStatusId =
  'new' | 'confirmed' | 'processing' | 'shipped' | 'delivered' | 'cancelled_before_ship' | 'delivery_refused' | 'partial_return' | 'full_return' | 'exchanged' | 'lost';

/** How an order was entered. */
export type OrderChannel = 'store' | 'manual';

/** A lost or damaged shipment: who bears the loss and what happens for the customer. */
export interface LostRecord {
  kind: 'lost' | 'damaged';
  /** carrier: a compensation claim; store: a loss; split: the carrier pays `carrierAmount`, the store the rest. */
  bearer: 'carrier' | 'store' | 'split';
  carrierAmount?: number;
  /** Purchase cost of the pieces and the shipping paid for them (EGP). */
  goodsCost: number;
  shippingCost: number;
  /** For a customer who paid in advance: send the order again, or pay them back. */
  resolution?: 'resend' | 'refund';
  resendOrderId?: string;
}

/** A status set by a dashboard user ('manual') or by the system ('auto'). */
export type StatusActor = 'manual' | 'auto';

/**
 * The status shown in tables, tabs and filters. It is computed from `deliveryStatus` (see
 * `orderStatusView`): confirmed and cancelled are split by who did it, and an order with a problem
 * that waits for the merchant shows `action_needed` (server).
 */
export type OrderStatusViewId =
  | 'new'
  | 'under_review'
  | 'awaiting_confirmation'
  | 'action_needed'
  | 'confirmed_manual'
  | 'confirmed_auto'
  | 'cancelled_manual'
  | 'cancelled_auto'
  | 'processing'
  | 'shipped'
  | 'delivered'
  | 'delivery_refused'
  | 'full_return'
  | 'partial_return'
  | 'exchanged'
  | 'lost';

export type PaymentPlan = 'cod' | 'wallet' | 'deposit';

/** A wallet transfer the order waits for, matched by transaction number and amount. */
export interface TransferCheck {
  /** awaiting: not sent yet; checking: the customer wrote the transaction number; matched; failed. */
  state: 'awaiting' | 'checking' | 'matched' | 'failed';
  amount: number;
  /** Payment app id (vodafone_cash, instapay). */
  channel: string;
  /** ISO time after which an unpaid transfer fails. */
  deadline: string;
  /** Transaction number written by the customer or the merchant. */
  reference?: string;
  failReason?: string;
  /** ISO time the automatic WhatsApp reminder was sent (it is sent once). */
  remindedAt?: string;
  /** The number the customer says the money came from; used in matching. */
  senderPhone?: string;
  /** ISO time the transfer started, and the method's rules kept on it when it started. */
  startedAt?: string;
  timeoutMinutes?: number;
  /** Minutes after the start for the automatic reminder (0: no reminder). */
  remindAfter?: number;
}

/**
 * One movement of money for an order.
 * transfer and cod_collected are money from the customer, refund is money back to the customer,
 * remittance is the carrier handing collected cash to the store (amount covered and its fee),
 * compensation is money from the carrier for a lost or damaged shipment, and credit is the value of
 * returned pieces carried over to an exchange order.
 */
export interface MoneyEntry {
  id: string;
  at: string;
  kind: 'transfer' | 'credit' | 'cod_collected' | 'refund' | 'remittance' | 'compensation' | 'charge';
  amount: number;
  fee?: number;
  channel?: string;
  reference?: string;
  /** Who recorded it: "auto" for automatic matching, otherwise the account name. */
  by?: string;
  note?: string;
}

/** Marketing source details that will be recorded for every new storefront order. */
export interface OrderAttribution {
  source?: string;
  medium?: string;
  campaign?: string;
  content?: string;
  term?: string;
  clickId?: string;
  landingPage?: string;
}

export interface OrderItem {
  name: string;
  variant?: string;
  quantity: number;
  unitPrice: number;
  image?: string;
}

/** Where the confirmation of a new order stands. */
export type ConfirmationState =
  'manual' | 'sending' | 'waiting_reply' | 'no_reply' | 'change_requested' | 'declined' | 'send_failed' | 'call_needed' | 'confirm_blocked' | 'confirmed';

export interface ConfirmationCheck {
  state: ConfirmationState;
  /** whatsapp: automatic message; phone: call by the merchant; trusted: customer with a high delivery rate; manual: by hand. */
  channel: 'whatsapp' | 'phone' | 'trusted' | 'manual';
  /** ISO time the message was sent (reply time and auto cancel are counted from it). */
  sentAt?: string;
  /** What the customer wrote when asking for a change. */
  customerNote?: string;
  /** The store did not send the message by itself when the order came (automatic sending off). */
  autoOff?: boolean;
}

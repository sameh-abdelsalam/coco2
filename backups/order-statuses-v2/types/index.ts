import type { PaymentStatus } from '@/lib/payment-status';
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
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  price: number;
  stock: number;
  category: string;
  status: 'in_stock' | 'low_stock' | 'out_of_stock';
}

export interface FullOrder {
  id: string;
  orderNumber: string;
  date: string;
  source: 'direct' | 'meta' | 'tiktok' | 'whatsapp' | 'google' | 'snapchat';
  sourceLabel: string;
  sourceColor: string;
  customerName: string;
  customerPhone: string;
  customerCity: string;
  customerAltPhone?: string;
  customerGovernorate?: string;
  customerAddress?: string;
  /** Customer order history: delivered, refused, cancelled or still open. */
  customerDeliveredOrders?: number;
  customerRefusedOrders?: number;
  customerOpenOrders?: number;
  items?: OrderItem[];
  deliverySuccessRate: number; // e.g. 98, 86, 62
  itemsCount: number;
  itemsSummary: string;
  total: number;
  currency: string;
  paymentMethod: 'online' | 'cod';
  paymentStatus: PaymentStatus;
  paymentStatusLabel: string;
  /** The one source of the delivery status; the label below is derived from it by `changeOrder`. */
  deliveryStatus: DeliveryStatusId;
  deliveryStatusLabel: string;
  /** How the customer pays: all on delivery, all by wallet transfer, or a transferred deposit plus the rest on delivery. */
  paymentPlan?: PaymentPlan;
  /** Deposit the customer transfers first (paymentPlan 'deposit'), EGP. */
  depositAmount?: number;
  /** Wallet transfer the order waits for (wallet or deposit plans). */
  transfer?: TransferCheck;
  /** Every amount that moved for this order, oldest first. Payment status is computed from it. */
  ledger?: MoneyEntry[];
  /** Failed delivery attempts so far. */
  deliveryAttempts?: number;
  /** Postponed orders: the date to try again (empty with postponedIndefinitely). */
  postponedUntil?: string;
  postponedIndefinitely?: boolean;
  /** Status to return to when a postponed order is resumed. */
  resumeStatus?: DeliveryStatusId;
  /** How the order is being confirmed with the customer (WhatsApp, phone, trusted customer). */
  confirmation?: ConfirmationCheck;
  /** True while the order's pieces are taken out of the available stock. */
  stockHeld?: boolean;
  /** Shipping app id (bosta, aramex...) or "courier:NAME" for a store courier. */
  carrier: string;
  /** How the customer pays (cash, Vodafone Cash, InstaPay...). */
  paymentChannel?: string;
  /** Amount already paid before delivery. */
  paidAmount?: number;
  shippingFee?: number;
  customerHasWhatsApp?: boolean;
  /** Free-text notes about the order (shown under the products accordion). */
  notes?: string;
  carrierLabel: string;
  trackingNumber: string;
  /** Marketing details captured when the visitor starts an order; old orders have no record. */
  attribution?: OrderAttribution;
  /** Activity log: every status change, carrier assignment and edit, oldest first. */
  history?: OrderEvent[];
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
  | 'new'
  | 'confirmed'
  | 'processing'
  | 'with_courier'
  | 'delivery_failed'
  | 'postponed'
  | 'delivered'
  | 'cancelled_before_ship'
  | 'delivery_refused'
  | 'partial_return'
  | 'full_return'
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
  kind: 'transfer' | 'credit' | 'cod_collected' | 'refund' | 'remittance' | 'compensation';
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
  | 'manual'
  | 'sending'
  | 'waiting_reply'
  | 'no_reply'
  | 'change_requested'
  | 'declined'
  | 'send_failed'
  | 'call_needed'
  | 'confirmed';

export interface ConfirmationCheck {
  state: ConfirmationState;
  /** whatsapp: automatic message; phone: call by the merchant; trusted: customer with a high delivery rate; manual: by hand. */
  channel: 'whatsapp' | 'phone' | 'trusted' | 'manual';
  /** ISO time the message was sent (reply time and auto cancel are counted from it). */
  sentAt?: string;
  /** What the customer wrote when asking for a change. */
  customerNote?: string;
}

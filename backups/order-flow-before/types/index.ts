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
  deliveryStatus: 'processing' | 'shipped' | 'out_for_delivery' | 'delivered' | 'returned';
  deliveryStatusLabel: string;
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
  kind: 'created' | 'payment' | 'delivery' | 'carrier' | 'edit' | 'message' | 'label' | 'return' | 'exchange';
  text: string;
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

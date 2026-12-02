import type { FullOrder, MoneyEntry } from '@/types';

/** Labels of the money movements, as shown in the order's money ledger. */
export const MONEY_KIND_LABELS: Record<MoneyEntry['kind'], string> = {
  transfer: 'تحويل من العميل',
  credit: 'رصيد من قطع مرتجعة',
  cod_collected: 'حصّله المندوب',
  refund: 'رد للعميل',
  remittance: 'ورّدته شركة الشحن',
  compensation: 'تعويض من شركة الشحن',
  charge: 'مبلغ محصّل من العميل على مرتجع',
};

/** An order's money as the server computed it from the ledger (`internal/orders/ledger.go`). */
export interface MoneySummary {
  plan: 'cod' | 'wallet' | 'deposit';
  transferred: number;
  collected: number;
  refunded: number;
  /** Money from the customer that the store keeps after refunds. */
  net: number;
  /** What must be transferred before the order is prepared. */
  prepaidRequired: number;
  prepaidMissing: number;
  /** What the courier must collect at the door. */
  dueOnDelivery: number;
  /** Collected cash still held by the carrier. */
  heldByCarrier: number;
  remittedNet: number;
  remittanceFees: number;
  compensation: number;
  /** Shipping shares and surcharges paid on a return case (not part of the order price). */
  charges: number;
}

const NO_MONEY: MoneySummary = {
  plan: 'cod',
  transferred: 0,
  collected: 0,
  refunded: 0,
  net: 0,
  prepaidRequired: 0,
  prepaidMissing: 0,
  dueOnDelivery: 0,
  heldByCarrier: 0,
  remittedNet: 0,
  remittanceFees: 0,
  compensation: 0,
  charges: 0,
};

/**
 * Every number the order screens need, from the server's answer (plan PLAN_server_calculations,
 * phase 3): the dashboard never sums the ledger itself.
 */
export const moneySummary = (o: FullOrder): MoneySummary => o.moneySummary ?? NO_MONEY;

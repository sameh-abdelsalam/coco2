import { integrationsStore, type Integration, type ShippingPrices } from '@/lib/integrations-store';
import { servingMethodId } from '@/lib/shipping-coverage';

/**
 * What an order may use, read from the payment and shipping apps the merchant installed:
 * payment methods with their fees and limits, shipping companies with their prices and policies,
 * and the deposit rule from the order-flow settings.
 */

/** Wallets a transfer may come from that are not payment apps of their own. */
const WALLET_NAMES: Record<string, string> = { etisalat_cash: 'اتصالات كاش', orange_money: 'أورانج موني' };

export const getIntegrationName = (id?: string) => integrationsStore.getAll().find((a) => a.id === id)?.name ?? WALLET_NAMES[id ?? ''] ?? id ?? 'غير محدد';

/** Installed and enabled payment methods (cash on delivery first). */
export const activePaymentApps = (all: Integration[] = integrationsStore.getAll()) => all.filter((a) => a.kind === 'payment' && a.installed && a.enabled);

/** Wallet methods the customer can transfer to (every enabled payment app except cash on delivery). */
export const activeWallets = (all?: Integration[]) => activePaymentApps(all).filter((a) => a.id !== 'cod');

/** Installed and enabled shipping methods. */
export const activeShippingApps = (all: Integration[] = integrationsStore.getAll()) => all.filter((a) => a.kind === 'shipping' && a.installed && a.enabled);

/** The enabled shipping method that serves a governorate (one method per governorate, `lib/shipping-coverage.ts`). */
export const servingShippingApp = (governorate: string, all: Integration[] = integrationsStore.getAll()) => all.find((a) => a.id === servingMethodId(all, governorate));

/** Areas a shipping method prices separately inside a governorate. */
export const shippingAreas = (appId: string | undefined, governorate: string) =>
  (integrationsStore.getAll().find((a) => a.id === appId)?.settings.rates?.[governorate]?.areas ?? []).map((a) => a.name.trim()).filter(Boolean);

/**
 * Prices of a shipping method for a governorate, or for an area inside it: an area's own prices
 * win, and its empty prices follow the governorate.
 */
export function ratesFor(appId: string | undefined, governorate: string, area?: string): ShippingPrices | undefined {
  const rate = integrationsStore.getAll().find((a) => a.id === appId)?.settings.rates?.[governorate];
  // A governorate switched off has no prices, as on the server (`integrations.RatesFor`).
  if (!rate?.ships) return undefined;
  const a = area ? rate.areas.find((x) => x.name.trim() === area.trim()) : undefined;
  const pick = (k: keyof ShippingPrices) => a?.[k] ?? rate[k];
  return { price: pick('price'), cost: pick('cost'), returnPrice: pick('returnPrice'), exchangePrice: pick('exchangePrice') };
}

/**
 * What a shipment costs the store with a carrier: its shipping cost for the governorate or area,
 * the pickup fee when it is charged per shipment, and the collection fee on the cash it collects.
 */
export function carrierCharges(appId: string, governorate: string, area: string | undefined, collect: number) {
  const app = integrationsStore.getAll().find((a) => a.id === appId);
  const r = ratesFor(appId, governorate, area);
  const fees = app?.settings.fees;
  const shipping = r?.cost ?? r?.price ?? 0;
  const pickup = fees?.pickupMode === 'per_shipment' ? (fees.pickupFee ?? 0) : 0;
  // In piasters like the server (`integrations.Quote`): the percentage rounded to the piaster, then the fixed fee.
  const percent = Math.round(Math.round(collect * 100) * ((fees?.collectionPercent ?? 0) / 100));
  const collection = collect > 0 ? (percent + Math.round((fees?.collectionFixed ?? 0) * 100)) / 100 : 0;
  return { shipping, pickup, collection, billing: app?.settings.billing?.mode ?? 'deduct' };
}

/**
 * Shipping price for the customer from the chosen shipping method's governorate (or area) price,
 * with its free-shipping threshold and cash-on-delivery fee. There is no fixed fallback price
 * (owner, 2026-11-28): with no price for the governorate, `missing` is true and the merchant writes it.
 */
export function shippingQuote(appId: string | undefined, governorate: string, productsTotal: number, payOnDelivery: boolean, area?: string) {
  const app = integrationsStore.getAll().find((a) => a.id === appId);
  const rate = ratesFor(appId, governorate, area);
  const fromApp = rate?.price !== undefined;
  const free = app?.settings.policies?.freeShippingFrom;
  const isFree = !!free && productsTotal >= free;
  // The cash on delivery fee now lives on the cash on delivery payment app (2026-12-02).
  const codFee = payOnDelivery ? (integrationsStore.getAll().find((a) => a.id === 'cod')?.settings.extraFee ?? 0) : 0;
  return { price: isFree ? 0 : (rate?.price ?? 0), codFee, isFree, fromApp, missing: !!governorate && !fromApp && !isFree, appName: app?.name };
}

/** Ways to pay a customer back: the store's installed wallets, or cash by hand. */
export const refundChannels = () => [...activeWallets().map((w) => w.name), 'نقدًا باليد'];

import { integrationsStore, type Integration, type ShippingPrices } from '@/lib/integrations-store'
import { settingsStore } from '@/lib/settings-store'
import { getShippingPrice } from '@/lib/order-catalog'

/**
 * What an order may use, read from the payment and shipping apps the merchant installed:
 * payment methods with their fees and limits, shipping companies with their prices and policies,
 * and the deposit rule from the order-flow settings.
 */

export const getIntegrationName = (id?: string) => integrationsStore.getAll().find((a) => a.id === id)?.name ?? id ?? 'غير محدد'

/** Installed and enabled payment methods (cash on delivery first). */
export const activePaymentApps = (all: Integration[] = integrationsStore.getAll()) =>
  all.filter((a) => a.kind === 'payment' && a.installed && a.enabled)

/** Wallet methods the customer can transfer to (every enabled payment app except cash on delivery). */
export const activeWallets = (all?: Integration[]) => activePaymentApps(all).filter((a) => a.id !== 'cod')

/** Installed shipping methods, the default one first. */
export const activeShippingApps = (all: Integration[] = integrationsStore.getAll()) =>
  all.filter((a) => a.kind === 'shipping' && a.installed && a.enabled).sort((a, b) => Number(!!b.settings.isDefault) - Number(!!a.settings.isDefault))

export const defaultShippingApp = (all?: Integration[]) => activeShippingApps(all)[0]

/** Areas a shipping method prices separately inside a governorate. */
export const shippingAreas = (appId: string | undefined, governorate: string) =>
  (integrationsStore.getAll().find((a) => a.id === appId)?.settings.rates?.[governorate]?.areas ?? []).map((a) => a.name.trim()).filter(Boolean)

/**
 * Prices of a shipping method for a governorate, or for an area inside it: an area's own prices
 * win, and its empty prices follow the governorate.
 */
export function ratesFor(appId: string | undefined, governorate: string, area?: string): ShippingPrices | undefined {
  const rate = integrationsStore.getAll().find((a) => a.id === appId)?.settings.rates?.[governorate]
  if (!rate) return undefined
  const a = area ? rate.areas.find((x) => x.name.trim() === area.trim()) : undefined
  const pick = (k: keyof ShippingPrices) => a?.[k] ?? rate[k]
  return { price: pick('price'), cost: pick('cost'), returnPrice: pick('returnPrice'), exchangePrice: pick('exchangePrice') }
}

/**
 * What a shipment costs the store with a carrier: its shipping cost for the governorate or area,
 * the pickup fee when it is charged per shipment, and the collection fee on the cash it collects.
 */
export function carrierCharges(appId: string, governorate: string, area: string | undefined, collect: number) {
  const app = integrationsStore.getAll().find((a) => a.id === appId)
  const r = ratesFor(appId, governorate, area)
  const fees = app?.settings.fees
  const shipping = r?.cost ?? r?.price ?? 0
  const pickup = fees?.pickupMode === 'per_shipment' ? fees.pickupFee ?? 0 : 0
  const collection = collect > 0 ? Math.round((collect * (fees?.collectionPercent ?? 0)) / 100 + (fees?.collectionFixed ?? 0)) : 0
  return { shipping, pickup, collection, billing: app?.settings.billing?.mode ?? 'deduct' }
}

/**
 * Shipping price for the customer from the chosen shipping method's governorate (or area) price,
 * with its free-shipping threshold and cash-on-delivery fee. Falls back to the general price list
 * when the method has no price for that governorate.
 */
export function shippingQuote(appId: string | undefined, governorate: string, productsTotal: number, payOnDelivery: boolean, area?: string) {
  const app = integrationsStore.getAll().find((a) => a.id === appId)
  const rate = ratesFor(appId, governorate, area)
  const base = rate?.price ?? (governorate ? getShippingPrice(governorate) : 0)
  const free = app?.settings.policies?.freeShippingFrom
  const isFree = !!free && productsTotal >= free
  const codFee = payOnDelivery ? app?.settings.policies?.codFee ?? 0 : 0
  return { price: isFree ? 0 : base, codFee, isFree, fromApp: rate?.price !== undefined, appName: app?.name }
}

/** Discount and extra fee of a payment method, and whether the order is above its limit. */
export function paymentTerms(appId: string, productsTotal: number) {
  const app = integrationsStore.getAll().find((a) => a.id === appId)
  const discount = Math.round((productsTotal * (app?.settings.prepaidDiscount ?? 0)) / 100)
  const max = app?.settings.maxOrderValue
  return { discount, extraFee: app?.settings.extraFee ?? 0, overLimit: !!max && productsTotal > max, max, accounts: (app?.settings.accounts ?? []).filter(Boolean) }
}

/** Suggested deposit from the order-flow settings (shipping price, a fixed amount, or a percent). */
export function suggestedDeposit(total: number, shipping: number) {
  const f = settingsStore.get('default')!.orderFlow
  const raw = f.depositRule === 'shipping' ? shipping : f.depositRule === 'fixed' ? f.depositValue : Math.round((total * f.depositValue) / 100)
  return Math.min(Math.max(raw, 0), total)
}

const OTHER_REFUND_CHANNELS = ['فودافون كاش', 'اتصالات كاش', 'أورانج موني', 'انستا باي', 'كاش باليد', 'تحويل بنكي']

/** Ways to pay a customer back: the store's installed wallets first, then the usual channels. */
export const refundChannels = () => [...new Set([...activeWallets().map((w) => w.name), ...OTHER_REFUND_CHANNELS])]

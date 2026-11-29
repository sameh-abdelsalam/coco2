import { apiCategories, storeConfig } from './store-data';

/**
 * Short lines about the store for the moving banners, built only from what the store really has:
 * its name, its categories, its installed payment methods, its free-shipping threshold and the
 * governorates it ships to. Never a fixed promise (owner's review F-13, F-14).
 */
export function storeLines(): string[] {
  const cfg = storeConfig();
  const lines: string[] = [];
  if (cfg?.store.name) lines.push(cfg.store.name);
  if (cfg?.store.announcement) lines.push(cfg.store.announcement);
  for (const c of apiCategories().slice(0, 6)) lines.push(`تسوّق ${c.name}`);
  const pays = (cfg?.payments ?? []).map((p) => p.name);
  if (pays.length) lines.push(`طرق الدفع: ${pays.join('، ')}`);
  const free = cfg?.shipping.freeShippingFrom;
  if (free && free > 0) lines.push(`شحن مجاني للطلبات من ${free.toLocaleString('en-US')} ج.م`);
  const govs = cfg?.shipping.governorates.length ?? 0;
  if (govs > 0) lines.push(govs >= 27 ? 'التوصيل لكل المحافظات' : `التوصيل إلى ${govs} محافظة`);
  return lines.length ? lines : ['تسوّق أونلاين'];
}

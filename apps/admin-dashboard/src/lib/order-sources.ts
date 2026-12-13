import type { OrderChannel } from '@/types';

/**
 * Where an order came from, in two separate fields. The channel says how it was entered (the
 * store, or by hand in the dashboard). The ad source says which platform brought the customer:
 * store orders get it automatically from the store's ad tracking, manual orders get it from the
 * dashboard user. The orders table, the order page and ad tracking all read these lists.
 */

export const ORDER_CHANNEL_LABELS: Record<OrderChannel, string> = {
  store: 'المتجر',
  manual: 'يدوي من اللوحة',
};

export type AdSourceId = 'direct' | 'meta' | 'tiktok' | 'google' | 'snapchat' | 'whatsapp';

export const AD_SOURCES: { id: AdSourceId; label: string; color: string }[] = [
  { id: 'direct', label: 'بدون إعلان', color: 'bg-[var(--c-brand-soft)] text-[var(--c-brand)] border-[var(--c-brand)]/30' },
  { id: 'meta', label: 'Meta Ads', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  { id: 'tiktok', label: 'TikTok Ads', color: 'bg-stone-100 text-stone-900 border-stone-300' },
  { id: 'google', label: 'Google Ads', color: 'bg-amber-50 text-amber-800 border-amber-200' },
  { id: 'snapchat', label: 'Snapchat Ads', color: 'bg-yellow-50 text-yellow-800 border-yellow-200' },
  { id: 'whatsapp', label: 'واتساب', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
];

export const adSourceOf = (id: string) => AD_SOURCES.find((s) => s.id === id) ?? AD_SOURCES[0];

/** The order's source fields for an ad source id. */
export const sourceFields = (id: AdSourceId) => {
  const s = adSourceOf(id);
  return { source: s.id, sourceLabel: s.label, sourceColor: s.color };
};

/** "المتجر - Meta Ads": both fields in one line (tooltips, the order page, CSV). */
export const orderSourceText = (o: { channel?: OrderChannel; sourceLabel: string }) => `${ORDER_CHANNEL_LABELS[o.channel ?? 'store']} - ${o.sourceLabel}`;

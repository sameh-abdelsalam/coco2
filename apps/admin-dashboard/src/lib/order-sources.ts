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
  { id: 'direct', label: 'بدون إعلان', color: 'bg-[#F2F2F2] text-[#000000] border-[#D4D4D4]' },
  { id: 'meta', label: 'Meta Ads', color: 'bg-[#F2F2F2] text-[#000000] border-[#D4D4D4]' },
  { id: 'tiktok', label: 'TikTok Ads', color: 'bg-[#F2F2F2] text-[#000000] border-[#D4D4D4]' },
  { id: 'google', label: 'Google Ads', color: 'bg-[#F2F2F2] text-[#000000] border-[#1DB954]' },
  { id: 'snapchat', label: 'Snapchat Ads', color: 'bg-[#F2F2F2] text-[#000000] border-[#D4D4D4]' },
  { id: 'whatsapp', label: 'واتساب', color: 'bg-[#F2F2F2] text-[#000000] border-[#1DB954]' },
];

export const adSourceOf = (id: string) => AD_SOURCES.find((s) => s.id === id) ?? AD_SOURCES[0];

/** The order's source fields for an ad source id. */
export const sourceFields = (id: AdSourceId) => {
  const s = adSourceOf(id);
  return { source: s.id, sourceLabel: s.label, sourceColor: s.color };
};

/** "المتجر - Meta Ads": both fields in one line (tooltips, the order page, CSV). */
export const orderSourceText = (o: { channel?: OrderChannel; sourceLabel: string }) => `${ORDER_CHANNEL_LABELS[o.channel ?? 'store']} - ${o.sourceLabel}`;

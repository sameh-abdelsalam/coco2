import { useEffect, useSyncExternalStore } from 'react';
import { API_URL, api, errorMessage } from '@/lib/api/client';
import type { AdPlatform, TrackingEvent } from '@/lib/settings-store';
import { notify } from '@/lib/notify';
import { useLiveTick } from '@/lib/live-areas';

/**
 * Ad tracking on the API (`/admin/ads/*`, owner, 2026-11-28, A3): the log of events
 * sent from the server, a test event per platform, retrying failed events, performance per
 * campaign, ad spend, short campaign links and the product feed.
 */

export interface AdHealth {
  sent: number;
  pending: number;
  failed: number;
}

export interface AdEvent extends TrackingEvent {
  status: 'pending' | 'sent' | 'failed';
  attempts: number;
  test?: boolean;
}

interface LogState {
  events: AdEvent[];
  health: AdHealth;
  loaded: boolean;
  /** The latest read failed. */
  failed: boolean;
}

let log: LogState = { events: [], health: { sent: 0, pending: 0, failed: 0 }, loaded: false, failed: false };
const listeners = new Set<() => void>();
const setLog = (next: LogState) => {
  log = next;
  listeners.forEach((l) => l());
};

/** The latest events and the last day's health, shared by every card that shows them. */
export function useAdLog(): LogState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => log,
  );
}

/** Keeps the log live: the worker announces every batch it sends. */
export function useLiveAdLog(): void {
  const tick = useLiveTick('ads');
  useEffect(() => {
    if (tick) void loadAdLog(true);
  }, [tick]);
}

let reads = 0;
/** quiet: a background read that fails says nothing and keeps what is shown. */
export async function loadAdLog(quiet = false): Promise<void> {
  const mine = ++reads; // an older read that answers late never replaces a newer one
  try {
    const res = await api<{ data: AdEvent[]; health: AdHealth }>('GET', '/admin/ads/events?limit=50');
    if (mine === reads) setLog({ events: res.data, health: res.health, loaded: true, failed: false });
  } catch (e) {
    if (mine === reads) setLog({ ...log, failed: true });
    if (!quiet) notify.error('تعذّر تحميل سجل الأحداث', { description: errorMessage(e) });
  }
}

/** Sends a test event to one platform; its answer shows in the log as soon as the platform gives it. */
export async function testPlatform(platform: AdPlatform): Promise<void> {
  try {
    const res = await api<{ message: string }>('POST', `/admin/ads/test/${platform}`);
    notify.success(res.message);
  } catch (e) {
    notify.error('تعذّر إرسال الحدث التجريبي', { description: errorMessage(e) });
  }
}

/** Puts the last week's failed events back in the queue (after fixing a key). */
export async function retryFailed(): Promise<void> {
  try {
    const res = await api<{ data: { queued: number } }>('POST', '/admin/ads/events/retry');
    notify.success(`أُعيد ${res.data.queued} حدث إلى قائمة الإرسال`);
  } catch (e) {
    notify.error('تعذّرت إعادة المحاولة', { description: errorMessage(e) });
  }
}

/** One row of the performance table (amounts in pounds). */
export interface CampaignRow {
  platform: string;
  campaign: string;
  orders: number;
  confirmed: number;
  delivered: number;
  refused: number;
  cancelled: number;
  revenue: number;
  deliveredRevenue: number;
  spend: number;
  costPerDelivered: number;
  returnOnSpend: number;
  abandonedCarts: number;
  /** Spend, impressions and clicks read from Meta (official ads connect). */
  spendFromMeta?: boolean;
  impressions?: number;
  clicks?: number;
  /** The ad account is not in EGP and no exchange rate is set. */
  needsRate?: boolean;
}

export async function loadPerformance(from: string, to: string): Promise<CampaignRow[]> {
  const res = await api<{ data: CampaignRow[] }>('GET', `/admin/ads/performance?from=${from}&to=${to}`);
  return res.data;
}

/**
 * The orders of a period by source, counted on the server (amounts in pounds): every order, and the
 * delivered ones with what the store kept after refunds. Empty `from` means from the first order.
 */
export interface SourceRow {
  source: string;
  orders: number;
  revenue: number;
  delivered: number;
  kept: number;
}

export async function loadSources(from = '', to = ''): Promise<SourceRow[]> {
  const res = await api<{ data: SourceRow[] }>('GET', `/admin/ads/sources?from=${from}&to=${to}`);
  return res.data;
}

/** Saves a month's spend for a platform and campaign (0 removes it). */
export async function saveSpend(month: string, platform: string, campaign: string, amount: number): Promise<boolean> {
  try {
    await api('PUT', '/admin/ads/spend', { month, platform, campaign, amount });
    notify.success('تم حفظ الإنفاق');
    return true;
  } catch (e) {
    notify.error('تعذّر حفظ الإنفاق', { description: errorMessage(e) });
    return false;
  }
}

export interface ShortLink {
  id: string;
  code: string;
  name: string;
  url: string;
  platform: string;
  clicks: number;
  lastClickAt?: string;
  createdAt: string;
}

export async function loadLinks(): Promise<ShortLink[]> {
  const res = await api<{ data: ShortLink[] }>('GET', '/admin/ads/links');
  return res.data;
}

export async function createLink(name: string, url: string, platform: string): Promise<{ link?: ShortLink; fields?: Record<string, string> }> {
  try {
    const res = await api<{ data: ShortLink }>('POST', '/admin/ads/links', { name, url, platform });
    notify.success('تم إنشاء الرابط المختصر');
    return { link: res.data };
  } catch (e) {
    notify.error('تعذّر إنشاء الرابط', { description: errorMessage(e) });
    return { fields: (e as { fields?: Record<string, string> }).fields ?? {} };
  }
}

export async function deleteLink(id: string): Promise<boolean> {
  try {
    await api('DELETE', `/admin/ads/links/${id}`);
    notify.success('تم حذف الرابط');
    return true;
  } catch (e) {
    notify.error('تعذّر حذف الرابط', { description: errorMessage(e) });
    return false;
  }
}

/** The API's public address (the dashboard may call it by a relative path). */
const publicApi = () => (API_URL.startsWith('http') ? API_URL : `${window.location.origin}${API_URL || '/api/v1'}`);

export const shortLinkUrl = (code: string) => `${publicApi()}/go/${code}`;

/** The store's link name from its link <slug>.<host> (or an older <host>/store/<slug>). */
export const storeSlug = (storeLink: string) => {
  const link = storeLink.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  return link.includes('/') ? (link.split('/').pop() ?? '') : link.split('.')[0];
};

export const feedUrl = (storeLink: string) => `${publicApi()}/feeds/${storeSlug(storeLink)}.xml`;

// Ad tracking in the store (owner, 2026-11-28). Loads the pixels the merchant
// turned on (ids only; keys stay on the server), and sends every event twice with one event id:
// to the platform's browser pixel, and to the koko API (POST /storefront/events), which sends it
// again from the server so ad blockers and iPhone limits lose nothing. The platforms count it once.
// Any store or theme on the storefront API uses the same three calls: initTracking, track, trackPurchase.

import { koko } from './client';
import { currentAttribution } from './attribution';
import type { ApiTracking } from './types';

type Item = { id: string; name?: string; price: number; quantity: number };
export type TrackEvent = 'PageView' | 'ViewContent' | 'AddToCart' | 'InitiateCheckout' | 'AddPaymentInfo';

interface Payload {
  value?: number;
  items?: Item[];
  cartId?: string;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const w = window as any;
let config: ApiTracking | null = null;

const loaded = (platform: string) => !!config?.pixels.some((p) => p.platform === platform);

function script(src: string) {
  const s = document.createElement('script');
  s.async = true;
  s.src = src;
  document.head.appendChild(s);
}

/** Loads each enabled pixel once, with the platforms' own loader code. */
export function initTracking(tracking: ApiTracking | undefined): void {
  if (!tracking || config) return;
  config = tracking;
  for (const { platform, id } of tracking.pixels) {
    if (platform === 'meta') {
      if (!w.fbq) {
        const n: any = (w.fbq = function (...args: unknown[]) {
          n.callMethod ? n.callMethod(...args) : n.queue.push(args);
        });
        if (!w._fbq) w._fbq = n;
        n.push = n;
        n.loaded = true;
        n.version = '2.0';
        n.queue = [];
        script('https://connect.facebook.net/en_US/fbevents.js');
      }
      w.fbq('init', id);
    } else if (platform === 'tiktok') {
      if (!w.ttq) {
        const q: any[] = [];
        const ttq: any = { _q: q };
        ['page', 'track', 'identify', 'instances', 'debug', 'on', 'off', 'once', 'ready', 'alias', 'group', 'enableCookie', 'disableCookie'].forEach((m) => {
          ttq[m] = (...args: unknown[]) => q.push([m, ...args]);
        });
        w.ttq = ttq;
        w.TiktokAnalyticsObject = 'ttq';
      }
      script(`https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=${encodeURIComponent(id)}&lib=ttq`);
    } else if (platform === 'snapchat') {
      if (!w.snaptr) {
        const a: any = (w.snaptr = function (...args: unknown[]) {
          a.handleRequest ? a.handleRequest(...args) : a.queue.push(args);
        });
        a.queue = [];
        script('https://sc-static.net/scevent.min.js');
      }
      w.snaptr('init', id);
    } else if (platform === 'google') {
      w.dataLayer = w.dataLayer || [];
      if (!w.gtag) {
        w.gtag = function () {
          // gtag reads the arguments object itself.
          // eslint-disable-next-line prefer-rest-params
          w.dataLayer.push(arguments);
        };
        script(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`);
        w.gtag('js', new Date());
      }
      w.gtag('config', id, { send_page_view: false });
    }
  }
}

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

const TIKTOK: Record<string, string> = {
  ViewContent: 'ViewContent',
  AddToCart: 'AddToCart',
  InitiateCheckout: 'InitiateCheckout',
  AddPaymentInfo: 'AddPaymentInfo',
  Purchase: 'CompletePayment',
};
const SNAP: Record<string, string> = {
  PageView: 'PAGE_VIEW',
  ViewContent: 'VIEW_CONTENT',
  AddToCart: 'ADD_CART',
  InitiateCheckout: 'START_CHECKOUT',
  AddPaymentInfo: 'ADD_BILLING',
  Purchase: 'PURCHASE',
};
const GA: Record<string, string> = {
  PageView: 'page_view',
  ViewContent: 'view_item',
  AddToCart: 'add_to_cart',
  InitiateCheckout: 'begin_checkout',
  AddPaymentInfo: 'add_payment_info',
  Purchase: 'purchase',
};

/** Fires the event on every loaded browser pixel with the shared event id. */
function firePixels(name: string, eventId: string, p: Payload, orderNumber?: string) {
  const ids = (p.items || []).map((i) => i.id);
  try {
    if (loaded('meta') && w.fbq) w.fbq('track', name, { value: p.value, currency: 'EGP', content_ids: ids, content_type: 'product' }, { eventID: eventId });
    if (loaded('tiktok') && w.ttq) {
      if (name === 'PageView') w.ttq.page();
      else if (TIKTOK[name])
        w.ttq.track(
          TIKTOK[name],
          { value: p.value, currency: 'EGP', contents: (p.items || []).map((i) => ({ content_id: i.id, quantity: i.quantity, price: i.price })), content_type: 'product' },
          { event_id: eventId },
        );
    }
    if (loaded('snapchat') && w.snaptr && SNAP[name])
      w.snaptr('track', SNAP[name], { price: p.value, currency: 'EGP', item_ids: ids, transaction_id: orderNumber, client_dedup_id: eventId });
    if (loaded('google') && w.gtag && GA[name])
      w.gtag('event', GA[name], {
        value: p.value,
        currency: 'EGP',
        transaction_id: orderNumber,
        event_id: eventId,
        items: (p.items || []).map((i) => ({ item_id: i.id, item_name: i.name, price: i.price, quantity: i.quantity })),
      });
  } catch {
    // A blocked pixel never stops the store; the server still sends the event.
  }
}

/** Sends a store event to the pixels and to the server with one event id. */
export function track(name: TrackEvent, payload: Payload = {}): void {
  if (!config) return;
  const on: Record<TrackEvent, boolean> = {
    PageView: config.events.pageView,
    ViewContent: config.events.viewContent,
    AddToCart: config.events.addToCart,
    InitiateCheckout: config.events.initiateCheckout,
    AddPaymentInfo: config.events.addPaymentInfo,
  };
  if (!on[name]) return;
  const eventId = newId();
  firePixels(name, eventId, payload);
  koko
    .post('/events', { name, eventId, url: window.location.href, cartId: payload.cartId, value: payload.value, items: payload.items, attribution: currentAttribution() })
    .catch(() => undefined);
}

/**
 * The purchase in the browser, only when the merchant reports purchases at the moment of the order.
 * The server reports it from the order itself with the same id ("purchase-<order number>"), at the
 * moment the merchant chose (ordered, confirmed or delivered).
 */
export function trackPurchase(orderNumber: string, value: number, items: Item[] = []): void {
  if (!config || config.purchaseAt !== 'ordered') return;
  firePixels('Purchase', `purchase-${orderNumber}`, { value, items }, orderNumber);
}

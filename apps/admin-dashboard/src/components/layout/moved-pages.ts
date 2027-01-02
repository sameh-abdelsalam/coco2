/** Pages that moved into the settings (owner, 2027-01-02): an old link, a saved notice or a bookmark still lands right. */
const MOVED: Record<string, string> = {
  '/setup': '/',
  '/payments': '/settings/cod',
  '/payments/cod': '/settings/cod',
  '/payments/coco_pay': '/settings/coco-pay',
  '/shipping': '/settings/shipping',
  '/team': '/settings/team',
  '/channels': '/settings/whatsapp',
  '/confirmation': '/settings/whatsapp',
  '/confirmation/quick': '/settings/whatsapp',
  '/confirmation/official': '/settings/whatsapp',
  '/confirmation/settings': '/settings/confirmation',
  '/confirmation/templates': '/settings/templates',
  '/messages/auto-reply': '/settings/comments',
  '/ads/settings': '/settings/events',
  '/ads/platforms': '/settings/platforms',
  '/ads/audiences': '/settings/audiences',
  '/abandoned-carts/settings': '/settings/carts',
  '/suspect-orders/settings': '/settings/calls',
  '/settings/tracking': '/settings/events',
  '/settings/style': '/design',
  '/products?view=settings': '/settings/stock',
  '/customers?view=settings': '/settings/customers',
  '/returns?view=settings': '/settings/policy',
};

/** Where an old address opens now, or nothing when it did not move. */
export function movedTo(pathname: string, search: string) {
  const path = pathname.replace(/(.)\/$/, '$1');
  // «ربط القنوات» held the ad platforms too: a link to one of them goes to the platforms page.
  if ((path === '/channels' || path === '/ads/platforms') && search.includes('platform=')) return `/settings/platforms${search}`;
  const to = MOVED[path + search] ?? MOVED[path];
  return to && to + (search.includes('view=settings') ? '' : search);
}

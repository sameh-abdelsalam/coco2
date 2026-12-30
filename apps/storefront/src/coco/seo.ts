// What search engines and link previews read on every store page (owner, 2026-11-29): the
// description, the canonical address, the Open Graph tags and the structured data (JSON-LD:
// Product with its offer, BreadcrumbList, and the store itself). The browser tab title is set by
// page-title.ts; robots.txt and sitemap.xml come from the API (internal/seo).

import { apiCategories, apiProducts, storeConfig } from './store-data';
import type { StoreView } from './page-title';
import type { ApiProduct } from './types';

const byIdOrSlug = <T extends { id: string; slug?: string }>(list: T[], key: string | null) => (key ? list.find((item) => item.id === key || item.slug === key) : undefined);

function setMeta(attr: 'name' | 'property', key: string, value: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!value) return void el?.remove();
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.content = value;
}

function setCanonical(href: string) {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!el) {
    el = document.createElement('link');
    el.rel = 'canonical';
    document.head.appendChild(el);
  }
  el.href = href;
}

function setJsonLd(data: object[]) {
  document.head.querySelectorAll('script[data-coco-ld]').forEach((s) => s.remove());
  for (const d of data) {
    const s = document.createElement('script');
    s.type = 'application/ld+json';
    s.dataset.cocoLd = '';
    s.textContent = JSON.stringify(d);
    document.head.appendChild(s);
  }
}

/** Plain text of at most n characters, cut at a word. */
function clip(text: string, n = 160): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= n) return t;
  const cut = t.slice(0, n);
  return cut.slice(0, cut.lastIndexOf(' ') > 80 ? cut.lastIndexOf(' ') : n).trim() + '...';
}

const absolute = (src?: string) => (src ? new URL(src, window.location.origin).href : '');

/** The page address without the query (tracking parameters never make a second copy of a page). */
const canonicalHere = () => window.location.origin + window.location.pathname;

function productLd(p: ApiProduct, url: string, store: string) {
  // The price shown is one that can be paid: a sold out variant counts only when all are sold out.
  const open = p.variants.filter((v) => v.price > 0 && v.availability !== 'sold_out');
  const prices = (open.length ? open : p.variants).map((v) => v.price).filter((n) => n > 0);
  const inStock = p.available && open.length > 0;
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: p.name,
    description: clip(p.storePage?.seoDescription || p.storePage?.shortDescription || p.description || p.name, 500),
    image: Array.from(new Set([p.image, ...p.images].filter(Boolean))).map((i) => absolute(i)),
    sku: p.number,
    brand: { '@type': 'Brand', name: store },
    offers: {
      '@type': prices.length > 1 ? 'AggregateOffer' : 'Offer',
      priceCurrency: 'EGP',
      ...(prices.length > 1 ? { lowPrice: Math.min(...prices), highPrice: Math.max(...prices), offerCount: prices.length } : { price: prices[0] ?? p.priceFrom }),
      availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      url,
    },
  };
}

function breadcrumbLd(items: { name: string; url: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, item: it.url })),
  };
}

/** The store's logo is the icon of the browser tab. */
function setIcon(logo: string | undefined) {
  if (!logo) return;
  const link = document.head.querySelector<HTMLLinkElement>('link[rel="icon"]') ?? document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'icon' }));
  link.href = absolute(logo);
}

/** Sets the description, canonical address, link preview and structured data of the open page. */
export function applyPageSeo(view: StoreView, productId: string | null, categoryId: string | null, homeUrl: string) {
  const cfg = storeConfig();
  const store = cfg?.store.name || 'المتجر';
  const url = canonicalHere();
  setIcon(cfg?.store.logo);
  const home = { name: store, url: homeUrl };
  // Only what this store really offers: no cash-on-delivery or every-governorate promise
  // for a store that never turned them on.
  let description = clip(cfg?.store.bio || `تسوق من ${store} واطلب أونلاين.`);
  let image = absolute(cfg?.store.logo);
  let type = 'website';
  const ld: object[] = [];
  // Cart, checkout and order tracking stay out of search results.
  const privatePage = view === 'cart' || view === 'checkout' || view === 'order_success' || view === 'not_found' || view === 'search';

  if (view === 'product_details') {
    const p = byIdOrSlug(apiProducts(), productId);
    if (p) {
      description = clip(p.storePage?.seoDescription || p.storePage?.shortDescription || p.description || description);
      image = absolute(p.image || p.images[0]) || image;
      type = 'product';
      const cat = apiCategories().find((c) => c.name === p.category || c.id === p.category);
      ld.push(productLd(p, url, store));
      ld.push(breadcrumbLd([home, ...(cat ? [{ name: cat.name, url: `${homeUrl.replace(/\/$/, '')}/category/${cat.slug}` }] : []), { name: p.name, url }]));
      if (p.storePage?.seoTitle) document.title = `${p.storePage.seoTitle} | ${store}`;
    }
  } else if (view === 'category_products') {
    const c = byIdOrSlug(apiCategories(), categoryId);
    if (c) {
      description = clip(c.description || `${c.name} من ${store}.`);
      image = absolute(c.image) || image;
      ld.push(breadcrumbLd([home, { name: c.name, url }]));
    }
  } else if (view === 'home') {
    ld.push({
      '@context': 'https://schema.org',
      '@type': 'OnlineStore',
      name: store,
      url: homeUrl,
      ...(image ? { logo: image } : {}),
      ...(cfg?.store.phone ? { telephone: cfg.store.phone } : {}),
      ...(cfg?.store.social ? { sameAs: Object.values(cfg.store.social).filter((s) => /^https?:\/\//.test(s)) } : {}),
    });
  }

  setMeta('name', 'description', description);
  setMeta('name', 'robots', privatePage ? 'noindex, follow' : 'index, follow');
  setMeta('property', 'og:title', document.title);
  setMeta('property', 'og:description', description);
  setMeta('property', 'og:type', type);
  setMeta('property', 'og:url', url);
  setMeta('property', 'og:image', image);
  setMeta('property', 'og:site_name', store);
  setMeta('property', 'og:locale', 'ar_EG');
  setMeta('name', 'twitter:title', document.title);
  setMeta('name', 'twitter:description', description);
  setMeta('name', 'twitter:image', image);
  setCanonical(url);
  setJsonLd(ld);
}

/** A landing page's search data: its own title and description, and its product when it has one. */
export function applyLandingSeo(title: string, description: string, productId: string, preview: boolean) {
  const cfg = storeConfig();
  const store = cfg?.store.name || 'المتجر';
  const url = canonicalHere();
  setIcon(cfg?.store.logo);
  const p = productId ? byIdOrSlug(apiProducts(), productId) : undefined;
  const text = clip(description || p?.storePage?.seoDescription || p?.description || cfg?.store.bio || title);
  document.title = `${title} | ${store}`;
  setMeta('name', 'description', text);
  setMeta('name', 'robots', preview ? 'noindex, nofollow' : 'index, follow');
  setMeta('property', 'og:title', document.title);
  setMeta('property', 'og:description', text);
  setMeta('property', 'og:type', p ? 'product' : 'website');
  setMeta('property', 'og:url', url);
  setMeta('property', 'og:image', absolute(p?.image || p?.images[0] || cfg?.store.logo));
  setMeta('property', 'og:site_name', store);
  setMeta('property', 'og:locale', 'ar_EG');
  setMeta('name', 'twitter:title', document.title);
  setMeta('name', 'twitter:description', text);
  setMeta('name', 'twitter:image', absolute(p?.image || p?.images[0] || cfg?.store.logo));
  setCanonical(url);
  setJsonLd(p ? [productLd(p, url, store)] : []);
}

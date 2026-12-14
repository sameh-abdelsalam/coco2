// Where the visit came from (owner, 2026-11-28): the ad platform's click id,
// the campaign fields of the link and the platforms' browser ids. Read once when the store opens,
// kept for 30 days, and sent with the cart so the order and the abandoned cart know their ad.
// Any store or theme on the storefront API uses this same module.

import { storageKey } from './paths';
import type { Attribution } from './types';

const KEY = storageKey('coco_attribution');
const KEEP_DAYS = 30;

const PARAMS: [keyof Attribution, string][] = [
  ['source', 'utm_source'],
  ['medium', 'utm_medium'],
  ['campaign', 'utm_campaign'],
  ['content', 'utm_content'],
  ['term', 'utm_term'],
  ['fbclid', 'fbclid'],
  ['ttclid', 'ttclid'],
  ['gclid', 'gclid'],
  ['sccid', 'ScCid'],
];

const cookie = (name: string) => {
  const m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
  if (!m) return '';
  try {
    return decodeURIComponent(m[1]);
  } catch {
    // A malformed value set by another script on the domain never stops the store.
    return m[1];
  }
};

/** True when the visit came from an ad or a tagged link (it replaces an earlier source). */
const fromAd = (a: Attribution) => !!(a.source || a.campaign || a.fbclid || a.ttclid || a.gclid || a.sccid);

// When storage refuses the write (private mode), this visit's source lives here instead,
// so it is still sent with the cart as the comment in captureAttribution promises.
let memory: { at: number; value: Attribution } | null = null;

function read(): { at: number; value: Attribution } | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return memory;
    const saved = JSON.parse(raw) as { at: number; value: Attribution };
    if (Date.now() - saved.at > KEEP_DAYS * 86400000) return null;
    return saved;
  } catch {
    return memory;
  }
}

/** Reads the landing address once at start-up; an ad visit replaces the saved one (last ad wins). */
export function captureAttribution(): void {
  const url = new URL(window.location.href);
  const now: Attribution = {};
  for (const [field, param] of PARAMS) {
    const v = url.searchParams.get(param);
    if (v) now[field] = v.slice(0, 300);
  }
  const saved = read();
  if (!fromAd(now) && saved) return;
  if (!fromAd(now) && document.referrer && !document.referrer.startsWith(window.location.origin)) now.referrer = document.referrer.slice(0, 500);
  // Meta's click cookie format when the store opens straight from an ad click.
  if (now.fbclid) now.fbc = `fb.1.${Date.now()}.${now.fbclid}`;
  now.landingPage = (url.origin + url.pathname).slice(0, 500);
  try {
    localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), value: now }));
  } catch {
    // Private mode: the source is still sent with this visit's cart.
    memory = { at: Date.now(), value: now };
  }
}

/** The visit's source with the platforms' current browser ids. */
export function currentAttribution(): Attribution {
  const a: Attribution = { ...(read()?.value || {}) };
  const fbp = cookie('_fbp');
  const fbc = cookie('_fbc');
  const ttp = cookie('_ttp');
  const ga = cookie('_ga');
  if (fbp) a.fbp = fbp;
  if (fbc) a.fbc = fbc;
  if (ttp) a.ttp = ttp;
  // _ga is GA1.1.<client id>; GA4 wants the last two parts.
  if (ga) a.gaClientId = ga.split('.').slice(-2).join('.');
  return a;
}

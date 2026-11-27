// Where the store lives in the address bar.
//
// One build serves every store at <domain>/store/<slug>/ (Vite base "/store/"): the first path
// part after the base is the store's link name. A build with a fixed key (VITE_KOKO_STORE_KEY,
// local work or a store's own domain later) has no link name in the path.

/** Where the build's own files are: "" or "/store". */
const ROOT = import.meta.env.BASE_URL.replace(/\/$/, '');

/** True when the store is chosen by its link name in the path. */
export const bySlug = !import.meta.env.VITE_KOKO_STORE_KEY;

function readSlug(): string {
  if (!bySlug) return '';
  let path = window.location.pathname;
  if (ROOT && path.startsWith(ROOT)) path = path.slice(ROOT.length);
  const first = path.split('/').filter(Boolean)[0] || '';
  return /^[a-z0-9-]+$/i.test(first) ? first.toLowerCase() : '';
}

/** The store's link name, "" when there is none. */
export const storeSlug = readSlug();

/** Address of the store's pages: "/store/sam" or "". */
const BASE = storeSlug ? `${ROOT}/${storeSlug}` : ROOT;

/** A page address inside the store: appPath('/cart') -> "/store/sam/cart". */
export const appPath = (path: string) => (path === '/' ? `${BASE}/` : `${BASE}${path}`);

/** A file from public/, shared by every store: asset('/images/logo.png') -> "/store/images/logo.png". */
export const asset = (path: string) => `${ROOT}${path}`;

/** The current page inside the store, without the base: "/", "/cart", "/product/PR-1001". */
export function routePath(): string {
  let path = window.location.pathname;
  if (BASE && path.startsWith(BASE)) path = path.slice(BASE.length);
  return path.replace(/\/$/, '') || '/';
}

/** Browser storage is shared by every store on the domain, so each store keeps its own keys. */
export const storageKey = (name: string) => (storeSlug ? `${name}:${storeSlug}` : name);

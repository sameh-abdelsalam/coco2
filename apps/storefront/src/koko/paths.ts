// The store may be served under a path (kokoorders.online/<slug>/), set at build time by Vite's
// `base`. Pages, links and public files always go through these helpers.

/** "" when served at the domain root, "/<slug>" under a path. */
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');

/** A page address inside the store: appPath('/cart') -> "/<slug>/cart". */
export const appPath = (path: string) => `${BASE}${path === '/' ? '/' : path}`;

/** A file from public/: asset('/images/logo.png'). */
export const asset = (path: string) => `${BASE}${path}`;

/** The current page inside the store, without the base: "/", "/cart", "/product/PR-1001". */
export function routePath(): string {
  let path = window.location.pathname;
  if (BASE && path.startsWith(BASE)) path = path.slice(BASE.length);
  return path.replace(/\/$/, '') || '/';
}

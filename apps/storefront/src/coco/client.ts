// The one door to the coco storefront API. Every call carries the store's public key
// (X-Store-Key); errors come back as CocoError with the API's Arabic message and field errors.

const BASE_URL = (import.meta.env.VITE_COCO_API_URL || '/api/v1').replace(/\/$/, '');
// A fixed key from the build, or the key found from the store's link name at start-up.
let storeKey = import.meta.env.VITE_COCO_STORE_KEY || '';

/** The address of a live stream (coco/live.ts); EventSource sends no headers, so the public key goes in it. */
export const liveUrl = (path: string, since: string) =>
  `${BASE_URL}/storefront${path}/live?key=${encodeURIComponent(storeKey)}${since ? `&since=${encodeURIComponent(since)}` : ''}`;

/** A first read that index.html started while this code was still downloading; used once. */
function earlyRead(path: string): Promise<Response> | undefined {
  const read = window.cocoReads?.[path];
  if (read) delete window.cocoReads![path];
  return read;
}

export class CocoError extends Error {
  status: number;
  code: string;
  fields: Record<string, string>;

  constructor(status: number, code: string, message: string, fields: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

const NETWORK_ERROR = 'تعذر الاتصال بالمتجر، تحقق من الإنترنت وحاول مرة أخرى.';

/** The server answers 502-504 for a few seconds while it restarts (a deploy), 500 while its database does. */
const RESTARTING = new Set([500, 502, 503, 504]);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function request<T>(method: 'GET' | 'POST' | 'PATCH', path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { 'X-Store-Key': storeKey };
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  // GET and PATCH (a cart patch sends the whole cart) are safe to send again, so a customer who
  // taps «أضف للسلة» during a restart is served a moment later instead of seeing an error
  // (third live review, H-1, 2026-11-30). POST is repeated only after «busy» (C7, db.BusyGuard),
  // which ran nothing; any other failure of a POST could make two orders.
  const tries = 3;
  let res: Response | undefined;
  for (let i = 0; i < tries; i++) {
    if (i > 0) await wait(1500 * i);
    try {
      const early = method === 'GET' ? earlyRead(path) : undefined;
      res = await (early ??
        fetch(`${BASE_URL}/storefront${path}`, {
          method,
          headers,
          body: body === undefined ? undefined : JSON.stringify(body),
          // A hung connection must end as an error the customer can retry, never as a
          // checkout button that spins forever.
          signal: AbortSignal.timeout(30000),
        }));
    } catch {
      if (i === tries - 1 || method === 'POST') throw new CocoError(0, 'network', NETWORK_ERROR);
      continue;
    }
    if (!RESTARTING.has(res.status)) break;
    if (method === 'POST' && (res.status !== 503 || !res.headers.get('Retry-After'))) break;
  }
  if (!res) throw new CocoError(0, 'network', NETWORK_ERROR);

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new CocoError(res.status, data?.code || 'error', data?.error || 'حدث خطأ غير متوقع، حاول مرة أخرى.', data?.fields || {});
  }
  return data as T;
}

export const coco = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, body),
};

export const hasStoreKey = () => storeKey !== '';

/** The store's name and public key from its link name (GET /api/v1/stores/{slug}, no key needed). */
export async function findStore(slug: string, byHost = false): Promise<{ name: string; slug: string; publicKey: string }> {
  // The server already named the store in the page (internal/seo WithStore).
  if (byHost && window.cocoStore) {
    storeKey = window.cocoStore.publicKey;
    return window.cocoStore;
  }
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}/stores/${byHost ? 'by-host/' : ''}${encodeURIComponent(slug)}`, { signal: AbortSignal.timeout(30000) });
  } catch {
    throw new CocoError(0, 'network', NETWORK_ERROR);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new CocoError(res.status, data?.code || 'error', data?.error || 'تعذر فتح المتجر.');
  storeKey = data.publicKey;
  return data;
}

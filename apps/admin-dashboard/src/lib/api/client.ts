/**
 * The one way the dashboard talks to the koko API (services/api).
 *
 * The API is used only when VITE_API_URL is set (for example `/api/v1` behind nginx, or
 * `http://localhost:8080/api/v1` locally). Without it the dashboard keeps running on its sample
 * data, so the screens can still be previewed with no server.
 */

/** Base address of the API, without a trailing slash; empty means sample-data mode. */
export const API_URL = String(import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');

/** True when the dashboard reads and writes through the API. */
export const isApiMode = API_URL !== '';

const TOKEN_KEY = 'koko.token';

/** The signed-in session's token. Kept in localStorage so a reload stays signed in. */
export const tokenStore = {
  get(): string | null {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set(token: string | null) {
    try {
      if (token) localStorage.setItem(TOKEN_KEY, token);
      else localStorage.removeItem(TOKEN_KEY);
    } catch {
      // Private mode or blocked storage: the session lasts until the page closes.
    }
  },
};

/** A refused or failed request, with the API's Arabic message and per-field messages. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: Record<string, string>;
  constructor(status: number, code: string, message: string, fields: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

/** Called when the API answers 401: the session ended, so the app shows the sign-in screen. */
let onUnauthorized: () => void = () => {};
export const setUnauthorizedHandler = (fn: () => void) => {
  onUnauthorized = fn;
};

interface RequestOptions {
  /** The owner's PIN, typed by an employee for a step that needs it. */
  pin?: string;
  signal?: AbortSignal;
}

/**
 * Sends one request. Every write carries a fresh Idempotency-Key, so a retried request (a dropped
 * connection) never runs twice on the server.
 */
export async function api<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown, opts: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET') headers['Idempotency-Key'] = crypto.randomUUID();
  if (opts.pin) headers['X-Owner-Pin'] = opts.pin;

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: opts.signal });
  } catch {
    throw new ApiError(0, 'network', 'تعذّر الاتصال بالخادم. تحقق من الإنترنت وحاول مرة أخرى.');
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && path !== '/auth/login') onUnauthorized();
    const message = typeof data?.error === 'string' ? data.error : 'حدث خطأ غير متوقع. حاول مرة أخرى.';
    throw new ApiError(res.status, String(data?.code ?? 'error'), message, data?.fields ?? {});
  }
  return data as T;
}

/** The message to show for any error thrown by `api`. */
export const errorMessage = (e: unknown) => (e instanceof ApiError ? e.message : 'حدث خطأ غير متوقع. حاول مرة أخرى.');

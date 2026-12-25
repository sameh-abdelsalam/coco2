/**
 * The platform admin panel's only way to the API (/api/v1/platform, services/api internal/platformadmin).
 * The session is the API's HttpOnly cookie for that path alone; no token is kept in the page.
 */
export const BASE = String(import.meta.env.VITE_API_URL || '/api/v1').replace(/\/+$/, '') + '/platform';

export class PlatformError extends Error {
  readonly status: number;
  readonly fields: Record<string, string>;
  constructor(status: number, message: string, fields: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

let onSignedOut: () => void = () => {};
export const setSignedOutHandler = (fn: () => void) => {
  onSignedOut = fn;
};

export async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(BASE + path, {
      method,
      credentials: 'same-origin',
      // X-Coco-Client: another page cannot add it, so the API refuses a forged write (as the store dashboard).
      headers: {
        'X-Coco-Client': 'platform',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        // A write sent again after a dropped answer carries the same key shape as the dashboard's.
        ...(method === 'GET' ? {} : { 'Idempotency-Key': crypto.randomUUID() }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new PlatformError(0, 'تعذر الاتصال بالخادم. تحقق من الاتصال ثم أعد المحاولة.');
  }
  if (res.status === 204) return undefined as T;
  const unreadable = Symbol('unreadable');
  const json = await res.json().catch(() => unreadable);
  // A success whose body is not JSON (a proxy's page) is a failure, never empty data on screen.
  if (res.ok && json === unreadable) throw new PlatformError(0, 'تعذر الاتصال بالخادم. تحقق من الاتصال ثم أعد المحاولة.');
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth/')) onSignedOut();
    const fields = json !== unreadable && json?.fields && typeof json.fields === 'object' && !Array.isArray(json.fields) ? json.fields : {};
    throw new PlatformError(res.status, json !== unreadable && typeof json?.error === 'string' ? json.error : 'حدث خطأ غير متوقع.', fields);
  }
  return json as T;
}

export interface Overview {
  stores: number;
  subscribed: number;
  trials: number;
  suspended: number;
  newThisMonth: number;
  endingIn30: number;
  paidThisMonth: number;
  paidThisYear: number;
  paidTotal: number;
  pending: number;
  price: number;
}

export interface StoreRow {
  id: string;
  name: string;
  slug: string;
  status: 'active' | 'maintenance' | 'suspended' | 'blocked';
  ownerName: string;
  ownerEmail: string;
  createdAt: string;
  paidUntil: string | null;
  subscribed: boolean;
  lastPaidAt: string | null;
  lastAmount: number | null;
  lastMethod: string;
  lastPlan: '' | '3m' | '6m' | '9m';
  /** What the current period is (tenants.period_kind): free trial, paid, or turned on by hand. */
  periodKind: PeriodKind;
}

/** The services the platform can turn off for one store. */

/** Everything about one store, for support (GET /platform/stores/{id}). */
export interface StoreDetails {
  id: string;
  name: string;
  slug: string;
  status: StoreRow['status'];
  state: 'open' | 'paused' | 'closed';
  createdAt: string;
  paidUntil: string | null;
  blockedAt: string | null;
  /** What the current period is (tenants.period_kind): free trial, paid, or turned on by hand. */
  periodKind: PeriodKind;
  domains: string[];
  counts: { orders: number; products: number; customers: number };
  team: { name: string; phone: string; email: string; role: string; active: boolean; createdAt: string; signedInAt: string | null }[];
  devices: { id: string; seenAt: string; banned: boolean }[];
  payments: { id: string; refunded: number; amount: number; plan: string; method: string; status: string; mobile: string; createdAt: string; paidAt: string | null; ref: string }[];
  log: { action: string; detail: string; by: string; at: string }[];
}

export interface PaymentRow {
  id: string;
  storeId: string;
  storeName: string;
  amount: number;
  status: 'manual' | 'paid' | 'pending' | 'abandoned';
  method: string;
  easykashRef: string;
  createdAt: string;
  paidAt: string | null;
}

export type PeriodKind = 'trial' | 'paid' | 'manual';

/** The period's name on every panel screen, running or ended (owner 2026-12-14). */
export const PERIOD_NAME: Record<PeriodKind, { running: string; ended: string }> = {
  trial: { running: 'تجربة مجانية', ended: 'انتهت التجربة المجانية' },
  paid: { running: 'اشتراك مدفوع', ended: 'انتهى الاشتراك المدفوع' },
  manual: { running: 'تفعيل يدوي', ended: 'انتهى التفعيل اليدوي' },
};

export interface Page<T, Tab extends string> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<Tab, number>;
}

const query = (tab: string, q: string, page: number) => `?tab=${tab}&page=${page}&q=${encodeURIComponent(q)}`;

/** Each plan's price in EGP. */
export type PlanPrices = { '3m': number; '6m': number; '9m': number };

export const platformApi = {
  me: () => call<{ email: string }>('GET', '/me'),
  login: (email: string, password: string) => call<{ email: string }>('POST', '/auth/login', { email, password }),
  sendCode: (email: string) => call<{ message: string }>('POST', '/auth/code', { email }),
  setPassword: (email: string, code: string, password: string) => call<{ email: string }>('POST', '/auth/password', { email, code, password }),
  logout: () => call<void>('POST', '/auth/logout'),
  overview: () => call<Overview>('GET', '/overview'),
  stores: (tab: string, q: string, page: number) => call<Page<StoreRow, 'all' | 'paid' | 'trial' | 'unpaid' | 'suspended'>>('GET', '/stores' + query(tab, q, page)),
  store: (id: string) => call<StoreDetails>('GET', `/stores/${id}`),
  refund: (id: string, pid: string, amount: number) => call<{ full: boolean }>('POST', `/stores/${id}/payments/${pid}/refund`, { amount }),
  setStatus: (id: string, status: 'active' | 'suspended') => call<{ status: string }>('POST', `/stores/${id}/status`, { status }),
  block: (id: string) => call<{ status: string }>('POST', `/stores/${id}/block`),
  unblock: (id: string) => call<{ status: string }>('POST', `/stores/${id}/unblock`),
  trial: (id: string, amount: number, unit: 'days' | 'minutes') => call<{ paidUntil: string }>('POST', `/stores/${id}/trial`, { amount, unit }),
  remove: (id: string) => call<unknown>('DELETE', `/stores/${id}`),
  activate: (id: string, plan: '3m' | '6m' | '9m') => call<{ paidUntil: string }>('POST', `/stores/${id}/activate`, { plan }),
  payments: (tab: string, q: string, page: number) => call<Page<PaymentRow, 'all' | 'paid' | 'manual' | 'pending' | 'abandoned'>>('GET', '/payments' + query(tab, q, page)),
  settings: () => call<{ prices: PlanPrices }>('GET', '/settings'),
  saveSettings: (prices: PlanPrices) => call<{ prices: PlanPrices }>('PUT', '/settings', { prices }),
};

export interface DesignRequestRow {
  id: string;
  storeId: string;
  storeName: string;
  storeSlug: string;
  link: string;
  images: string[];
  notes: string;
  status: 'new' | 'in_progress' | 'done' | 'rejected';
  reply: string;
  createdAt: string;
  updatedAt: string;
}

export const designApi = {
  list: (tab: string, q: string, page: number) =>
    call<Page<DesignRequestRow, 'all' | 'new' | 'in_progress' | 'done'>>('GET', '/design-requests' + `?tab=${tab}&page=${page}&q=${encodeURIComponent(q)}`),
  answer: (storeId: string, id: string, status: DesignRequestRow['status'], reply: string) =>
    call<{ status: string }>('POST', `/design-requests/${storeId}/${id}`, { status, reply }),
};

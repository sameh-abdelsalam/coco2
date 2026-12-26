/**
 * The one way the dashboard talks to the CoCo Orders API (services/api). The dashboard always runs on
 * the API; there is no sample-data mode (owner, 2026-11-28). VITE_API_URL may point elsewhere
 * (for example http://localhost:8080/api/v1); by default it is /api/v1 on the same host.
 */

/** Base address of the API, without a trailing slash. */
export const API_URL = String(import.meta.env.VITE_API_URL || '/api/v1').replace(/\/+$/, '');

/**
 * The signed-in session's token, kept only in memory (audit A84: in localStorage any script on the
 * page could read it). A reload stays signed in through the API's HttpOnly session cookie, which
 * scripts cannot read: `restoreSession` asks the API for a fresh token with it.
 */
let memoryToken: string | null = null;
try {
  // A token saved by an older version moves to memory once and leaves the browser's storage.
  memoryToken = localStorage.getItem('coco.token');
  localStorage.removeItem('coco.token');
} catch {
  // Blocked storage: nothing to move.
}

export const tokenStore = {
  get: (): string | null => memoryToken,
  set(token: string | null) {
    memoryToken = token;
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

/** Called when the API answers 402 subscription_ended or 403 store_suspended: the dashboard shows its stop screen. */
let onPaymentRequired: () => void = () => {};
export const setPaymentRequiredHandler = (fn: () => void) => {
  onPaymentRequired = fn;
};

/**
 * This browser's id, kept for good (owner 2026-12-11): a new sign-in ends the account's sign-in on
 * any other device, and a blocked store's devices cannot open a new store.
 */
const DEVICE_KEY = 'coco-device';
function deviceId(): string {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return '';
  }
}

interface RequestOptions {
  /** The authenticator code a team member typed for a protected step. */
  pin?: string;
  signal?: AbortSignal;
  /** A POST that only reads (a price quote): no Idempotency-Key, so the server stores nothing for it. */
  readOnly?: boolean;
  /** The answer is a file, not JSON: it is returned as a Blob. */
  blob?: boolean;
  /** The body is CSV text (a carrier statement), sent as text/csv instead of JSON. */
  csv?: boolean;
}

/**
 * Approval of protected actions (services/api internal/managerauth): a 6-digit code from a
 * manager's authenticator app (X-Manager-Code). A refused request answers `manager_code_required`,
 * and `api` asks through the one approval window (ApprovalPrompt), then sends the request again.
 * With no app linked the server answers `approval_needed` and only the owner may act (no PIN).
 */
export type ApprovalKind = 'code';
export interface ApprovalRequest {
  kind: ApprovalKind;
  /** The server's message after a wrong or used code, shown under the field. */
  error?: string;
}
type Approval = { kind: ApprovalKind; value: string };

const approvalKind: ApprovalKind = 'code';

let approver: ((r: ApprovalRequest) => Promise<string | null>) | null = null;
/** Set by ApprovalPrompt: asks for a PIN or code and resolves with it, or null when cancelled. */
export const setApprover = (fn: typeof approver) => {
  approver = fn;
};

/** The approval shared by the requests of one batch (undefined: no batch running). */
let batchApproval: Approval | null | undefined;
/** The approval window open now, shared by every request that needs the same kind meanwhile. */
let asking: { kind: ApprovalKind; answer: Promise<string | null> } | null = null;

/**
 * Runs several requests (a delete of many records) under one approval: the window is shown at
 * most once, and its PIN or code goes with every request of the batch. The server accepts one
 * code for the same employee and kind of action while the code is valid.
 */
export async function withSharedApproval<T>(run: () => Promise<T>): Promise<T> {
  const outer = batchApproval;
  if (outer === undefined) batchApproval = null;
  try {
    return await run();
  } finally {
    if (outer === undefined) batchApproval = undefined;
  }
}

const APPROVAL_NEEDED: Record<string, ApprovalKind> = { manager_code_required: 'code' };
const APPROVAL_WRONG: Record<string, ApprovalKind> = { manager_code_wrong: 'code', manager_code_reused: 'code' };

/**
 * The keys of new records whose answer never came (the connection dropped): the server may have
 * made them. Pressing save again with the same content sends the same key, so the server answers
 * what it did the first time instead of making a second order (2026-12-26). Only what adds
 * something: an action done again after its opposite must run, not repeat its first answer.
 */
const ADDS = /^\/admin\/(orders|products|customers|categories|returns|damaged|discounts|pages|collections\/remit|design-requests|webhooks|team\/members)$|\/(messages|shipments)$/;
const unanswered = new Map<string, { path: string; key: string; at: number }>();
const UNANSWERED_FOR = 10 * 60_000;
const BUSY_FOR = 3 * 60_000;

async function send<T>(method: string, path: string, body: unknown, approval: Approval | null | undefined, { signal, readOnly, blob, csv }: RequestOptions = {}): Promise<T> {
  // X-Coco-Client: a write signed by the session cookie must carry it (services/api auth/cookie.go).
  const headers: Record<string, string> = { Accept: 'application/json', 'X-Coco-Client': 'dashboard', 'X-Device': deviceId() };
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;
  // Files go as multipart form data; the browser sets that content type with its boundary.
  const isForm = body instanceof FormData;
  if (body !== undefined && !isForm) headers['Content-Type'] = csv ? 'text/csv' : 'application/json';
  // A fresh key on every try: the server keeps refused answers under a key, so a retry with the
  // approval must not reuse the first one. Only an unanswered new record is sent again under its own key.
  const same = method === 'POST' && !readOnly && !isForm && ADDS.test(path) ? `${path} ${JSON.stringify(body)}` : '';
  const before = unanswered.get(same);
  const key = before && Date.now() - before.at < UNANSWERED_FOR ? before.key : crypto.randomUUID();
  if (method !== 'GET' && !readOnly) headers['Idempotency-Key'] = key;
  const noAnswer = () => {
    if (same) unanswered.set(same, { path, key, at: before?.key === key ? before.at : Date.now() });
    return new ApiError(0, 'network', 'تعذّر الاتصال بالخادم. تحقق من الإنترنت وحاول مرة أخرى.');
  };
  if (approval) headers['X-Manager-Code'] = approval.value;

  let res: Response;
  try {
    for (const began = Date.now(); ;) {
      res = await fetch(`${API_URL}${path}`, { method, headers, body: body === undefined ? undefined : isForm || csv ? (body as BodyInit) : JSON.stringify(body), signal });
      // A full database (C7, db.BusyGuard) ran nothing: wait as told and send again. The user is never told the platform is busy (owner, 2026-12-26).
      const wait = Number(res.headers.get('Retry-After'));
      if (res.status !== 503 || !(wait > 0) || Date.now() - began > BUSY_FOR) break;
      // The server asks for 5 seconds; never wait longer than half a minute on its word, and a
      // cancelled read stops waiting at once instead of after the wait.
      await new Promise<void>((resolve) => {
        const t = setTimeout(resolve, Math.min(wait, 30) * 1000);
        signal?.addEventListener(
          'abort',
          () => {
            clearTimeout(t);
            resolve();
          },
          { once: true },
        );
      });
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    }
  } catch (e) {
    // Cancelled on purpose (the screen left or a newer read started): stays an AbortError, never «no connection».
    if (signal?.aborted) throw e;
    throw noAnswer();
  }
  if (blob && res.ok) return (await res.blob()) as T;
  const unreadable = Symbol('unreadable');
  const parsed = res.status === 204 ? null : await res.json().catch(() => unreadable);
  const data = parsed === unreadable ? null : parsed;
  // A success whose body is not JSON (a proxy's page, a cut connection) is a failure: read as null
  // it became an empty list or a zero on screen (`res.data ?? []`).
  if (res.ok && parsed === unreadable) throw noAnswer();
  // These say nothing about the first try: sent before the key is looked at, or still running.
  const unsure = res.status >= 500 || [401, 402, 408, 429].includes(res.status) || data?.code === 'in_progress';
  if (!unsure) unanswered.delete(same);
  else if (before || res.status === 502 || res.status === 504 || data?.code === 'in_progress') noAnswer();
  // Deleted or cancelled: making it again is a new one.
  if (res.ok && (method === 'DELETE' || path.endsWith('/cancel'))) for (const [k, u] of unanswered) if (path.startsWith(`${u.path}/`)) unanswered.delete(k);
  if (!res.ok) {
    const code = String(data?.code ?? 'error');
    // Only an ended session signs out.
    if (res.status === 401 && code === 'unauthorized' && path !== '/auth/login') onUnauthorized();
    if (res.status === 402 || code === 'store_suspended') onPaymentRequired();
    const message = typeof data?.error === 'string' ? data.error : 'حدث خطأ غير متوقع. حاول مرة أخرى.';
    throw new ApiError(res.status, code, message, data?.fields && typeof data.fields === 'object' && !Array.isArray(data.fields) ? data.fields : {});
  }
  return data as T;
}

/**
 * Sends one request. Every write carries an Idempotency-Key, so a retried request (a dropped
 * connection) never runs twice on the server. A protected action asks for approval when the
 * server needs it, and asks again after a wrong code until it is right or cancelled.
 */
export async function api<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown, opts: RequestOptions = {}): Promise<T> {
  let approval: Approval | null | undefined = opts.pin ? { kind: approvalKind, value: opts.pin } : batchApproval;
  for (;;) {
    try {
      const data = await send<T>(method, path, body, approval, opts);
      if (approval && batchApproval === null) batchApproval = approval;
      return data;
    } catch (e) {
      if (!(e instanceof ApiError) || !approver) throw e;
      const needed = APPROVAL_NEEDED[e.code];
      const wrong = approval ? APPROVAL_WRONG[e.code] : undefined;
      const kind = needed ?? wrong;
      if (!kind) throw e;
      if (batchApproval) batchApproval = null;
      // Requests of one batch that hit the gate together share one window; a new window would cancel the open one.
      const ask = asking?.kind === kind ? asking.answer : approver({ kind, error: wrong ? e.message : undefined });
      if (!asking || asking.answer !== ask) asking = { kind, answer: ask };
      const value = await ask.finally(() => {
        if (asking?.answer === ask) asking = null;
      });
      if (!value) throw new ApiError(e.status, 'approval_cancelled', 'أُلغي الإجراء لأنه لم تتم الموافقة عليه.');
      approval = { kind, value };
    }
  }
}

/** The message to show for any error thrown by `api`. */
/** The store is stopped (subscription ended or stopped by the platform): the stop screen says it, no error toast. */
export const storeStopped = (e: unknown) => e instanceof ApiError && (e.status === 402 || e.code === 'store_suspended');

/** For the live stream, which reads no answer body: a refused stream may mean the store was stopped. */
export const checkStopped = () => onPaymentRequired();

/**
 * For the live stream: a refused stream (401) means this sign-in ended. The page opens again and
 * reads the session cookie: a newer sign-in in another tab of this browser keeps it signed in; a sign-in
 * on another device shows the sign-in screen. Never /auth/logout here: it would clear the cookie the
 * newer tab shares.
 */
export const sessionEnded = () => window.location.reload();

export const errorMessage = (e: unknown) => (e instanceof ApiError ? e.message : 'حدث خطأ غير متوقع. حاول مرة أخرى.');

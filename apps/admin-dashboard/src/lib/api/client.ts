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
  /** The approval an employee typed for a protected step: the owner's PIN, or a manager's code once a manager is linked. */
  pin?: string;
  signal?: AbortSignal;
}

/**
 * Approval of protected actions (services/api internal/managerauth). With no linked manager the
 * owner's PIN approves (X-Owner-Pin); once a manager links an authenticator app, a 6-digit code
 * from it does (X-Manager-Code). The server says which: a refused request answers `pin_required`
 * or `manager_code_required`, and `api` asks through the one approval window (ApprovalPrompt),
 * then sends the request again.
 */
export type ApprovalKind = 'pin' | 'code';
export interface ApprovalRequest {
  kind: ApprovalKind;
  /** The server's message after a wrong or used code or PIN, shown under the field. */
  error?: string;
}
type Approval = { kind: ApprovalKind; value: string };

let approvalKind: ApprovalKind = 'pin';
/** What approves protected actions now, as last told by the server. */
export const currentApprovalKind = () => approvalKind;
export const setApprovalKind = (k: ApprovalKind) => {
  approvalKind = k;
};

let approver: ((r: ApprovalRequest) => Promise<string | null>) | null = null;
/** Set by ApprovalPrompt: asks for a PIN or code and resolves with it, or null when cancelled. */
export const setApprover = (fn: typeof approver) => {
  approver = fn;
};

/** The approval shared by the requests of one batch (undefined: no batch running). */
let batchApproval: Approval | null | undefined;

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

const APPROVAL_NEEDED: Record<string, ApprovalKind> = { pin_required: 'pin', manager_code_required: 'code' };
const APPROVAL_WRONG: Record<string, ApprovalKind> = { pin_wrong: 'pin', manager_code_wrong: 'code', manager_code_reused: 'code' };

async function send<T>(method: string, path: string, body: unknown, approval: Approval | null | undefined, signal?: AbortSignal): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  // A fresh key on every try: the server keeps refused answers under a key, so a retry with the
  // approval must not reuse the first one.
  if (method !== 'GET') headers['Idempotency-Key'] = crypto.randomUUID();
  if (approval) headers[approval.kind === 'code' ? 'X-Manager-Code' : 'X-Owner-Pin'] = approval.value;

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal });
  } catch {
    throw new ApiError(0, 'network', 'تعذّر الاتصال بالخادم. تحقق من الإنترنت وحاول مرة أخرى.');
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const code = String(data?.code ?? 'error');
    // Only an ended session signs out; a wrong PIN also answers 401.
    if (res.status === 401 && code === 'unauthorized' && path !== '/auth/login') onUnauthorized();
    const message = typeof data?.error === 'string' ? data.error : 'حدث خطأ غير متوقع. حاول مرة أخرى.';
    throw new ApiError(res.status, code, message, data?.fields ?? {});
  }
  return data as T;
}

/**
 * Sends one request. Every write carries a fresh Idempotency-Key, so a retried request (a dropped
 * connection) never runs twice on the server. A protected action asks for approval when the
 * server needs it, and asks again after a wrong PIN or code until it is right or cancelled.
 */
export async function api<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown, opts: RequestOptions = {}): Promise<T> {
  let approval: Approval | null | undefined = opts.pin ? { kind: approvalKind, value: opts.pin } : batchApproval;
  for (;;) {
    try {
      const data = await send<T>(method, path, body, approval, opts.signal);
      if (approval && batchApproval === null) batchApproval = approval;
      return data;
    } catch (e) {
      if (!(e instanceof ApiError) || !approver) throw e;
      const needed = APPROVAL_NEEDED[e.code];
      const wrong = approval ? APPROVAL_WRONG[e.code] : undefined;
      const kind = needed ?? wrong;
      if (!kind) throw e;
      approvalKind = kind;
      if (batchApproval) batchApproval = null;
      const value = await approver({ kind, error: wrong ? e.message : undefined });
      if (!value) throw new ApiError(e.status, 'approval_cancelled', 'أُلغي الإجراء لأنه لم تتم الموافقة عليه.');
      approval = { kind, value };
    }
  }
}

/** The message to show for any error thrown by `api`. */
export const errorMessage = (e: unknown) => (e instanceof ApiError ? e.message : 'حدث خطأ غير متوقع. حاول مرة أخرى.');

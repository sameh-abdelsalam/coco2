import { useSyncExternalStore } from 'react';
import { forgetSeen } from '@/lib/last-seen';
import { api, ApiError, setPaymentRequiredHandler, setUnauthorizedHandler, tokenStore } from '@/lib/api/client';
import { normalizePhone } from '@/lib/phone';

/** The signed-in user, as the API returns it. */
export interface SessionUser {
  id: string;
  tenantId: string;
  name: string;
  phone: string;
  email: string;
  role: 'owner' | 'employee';
  /** What this team member may do (auth.Permissions on the API); the owner has every key. */
  permissions?: string[];
  /** When the free week or the paid period ends, and whether the store never paid (owner 2026-12-11). */
  subscription?: { paidUntil: string | null; trial: boolean; suspended?: boolean };
}

/** signedOut: show the sign-in screen; checking: a saved token is being verified; signedIn: ready. */
type SessionState = { status: 'signedOut' } | { status: 'checking' } | { status: 'signedIn'; user: SessionUser };

// A session may live in the HttpOnly cookie, which this page cannot see, so the start always checks.
let state: SessionState = { status: 'checking' };
const listeners = new Set<() => void>();
const setState = (next: SessionState) => {
  state = next;
  listeners.forEach((l) => l());
};

/**
 * Opens the dashboard's home page as a fresh page: the address goes back to the start and nothing
 * the previous account loaded stays in memory. The session cookie signs the new account back in.
 */
const NOTICE_KEY = 'coco-notice';
const openFreshHome = (notice?: string) => {
  try {
    if (notice) sessionStorage.setItem(NOTICE_KEY, notice);
  } catch {
    /* blocked storage: the fresh page still opens, only the notice is lost */
  }
  window.location.replace(import.meta.env.BASE_URL);
};

// The dashboard's other tabs follow a sign-out or a new sign-in: each holds its own token in memory,
// so without this a tab left open keeps showing, and renewing, the account that signed out.
const otherTabs = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('coco-session');
if (otherTabs)
  otherTabs.onmessage = () => {
    tokenStore.set(null);
    forgetSeen();
    openFreshHome();
  };

/** The confirmation left by the step that opened the page fresh (sign-out, new store), once. */
export function takeNotice(): string | null {
  try {
    const notice = sessionStorage.getItem(NOTICE_KEY);
    sessionStorage.removeItem(NOTICE_KEY);
    return notice;
  } catch {
    return null;
  }
}

/** Current session; re-renders when it changes. */
export const useSession = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );

export const currentUser = () => (state.status === 'signedIn' ? state.user : undefined);

/** Ends the session (sign out, or the API said the token is no longer valid). */
export function signOut() {
  const hadSession = state.status !== 'signedOut';
  tokenStore.set(null);
  forgetSeen();
  setState({ status: 'signedOut' });
  // The API clears its session cookie, so a reload does not sign back in.
  if (hadSession) void api('POST', '/auth/logout').catch(() => undefined);
}

setUnauthorizedHandler(signOut);

async function readMe() {
  const res = await api<{ user: SessionUser; permissions?: string[]; subscription?: SessionUser['subscription'] }>('GET', '/auth/me');
  setState({ status: 'signedIn', user: { ...res.user, permissions: res.permissions ?? [], subscription: res.subscription } });
}

/**
 * Reads the subscription again (a 402 from the API, a payment confirmed live): the banner and the
 * lock screen follow at once, so a payment reopens the dashboard without a reload.
 */
export async function refreshSubscription() {
  if (state.status === 'signedIn') await readMe().catch(() => undefined);
}

// Once the session already shows the end, more 402s (every page read while locked) read nothing again.
setPaymentRequiredHandler(() => {
  const sub = state.status === 'signedIn' ? state.user.subscription : undefined;
  const known = sub && (sub.suspended || !sub.paidUntil || new Date(sub.paidUntil).getTime() <= Date.now());
  if (!known) void refreshSubscription();
});

/**
 * The user's own sign-out: the API clears the session cookie first, then the dashboard opens fresh
 * on its home page with the sign-in screen.
 */
export async function logOut(notice = 'تم تسجيل الخروج') {
  tokenStore.set(null);
  await api('POST', '/auth/logout').catch(() => undefined);
  forgetSeen(); // the kept answers leave with the account, also from the tab's storage
  otherTabs?.postMessage('changed');
  openFreshHome(notice);
}

/**
 * Signs in with the mobile number and password; throws ApiError with the API's message when refused. Every
 * sign-in opens the dashboard fresh on its home page (owner, 2026-12-01), never on the page open
 * before: the session cookie signs the user in again on the fresh page.
 */
export async function signIn(phone: string, password: string) {
  await api('POST', '/auth/login', { phone: normalizePhone(phone), password });
  forgetSeen();
  otherTabs?.postMessage('changed');
  openFreshHome();
}

/**
 * Whether the signed-in member may do something (team permissions, owner 2026-11-26). The owner may
 * do everything. The API checks every request too: hiding a page or button is only for clarity.
 */
export function can(permission: string): boolean {
  const u = currentUser();
  if (!u) return false;
  return u.role === 'owner' || (u.permissions ?? []).includes(permission);
}

/** What a new store owner types on the sign-up page. */
export interface SignupDetails {
  storeName: string;
  storeSlug: string;
  name: string;
  phone: string;
  email: string;
  password: string;
}

/** Checks the details and sends a 6-digit code on WhatsApp (sending again replaces the old code). */
export const startSignup = (d: SignupDetails) => api<{ message: string; expiresIn: number }>('POST', '/auth/signup/start', d);

/** The right code creates the store and its owner and signs them in; a new store always opens on its home page. */
export async function verifySignup(phone: string, code: string) {
  const res = await api<{ token: string; user: SessionUser }>('POST', '/auth/signup/verify', { phone: normalizePhone(phone), code: code.trim() });
  tokenStore.set(res.token);
  forgetSeen();
  otherTabs?.postMessage('changed');
  openFreshHome('تم إنشاء متجرك');
}

/** On start, checks a saved token once; an expired one shows the sign-in screen. */
export async function restoreSession() {
  if (state.status !== 'checking') return;
  try {
    // No token in memory after a reload: the session cookie gets a fresh one.
    if (!tokenStore.get()) {
      const fresh = await api<{ token: string }>('POST', '/auth/refresh');
      tokenStore.set(fresh.token);
    }
    await readMe();
    void refreshToken();
  } catch (e) {
    // Only an ended session (401) signs out on the API. A network drop or a server restart shows
    // the sign-in screen but keeps the session cookie, so a reload signs back in: calling
    // /auth/logout here cleared the cookie and ended a valid session.
    if (e instanceof ApiError && e.status === 401) signOut();
    else {
      tokenStore.set(null);
      setState({ status: 'signedOut' });
    }
  }
}

/**
 * The dashboard stays signed in until the user signs out (owner, 2026-11-30): the token is renewed
 * on every start and every few hours while the dashboard is open, so it never runs out in use.
 * A failed renewal keeps the current token; only a 401 (account removed) signs out, in `api`.
 */
async function refreshToken() {
  if (!tokenStore.get()) return;
  try {
    const res = await api<{ token: string }>('POST', '/auth/refresh');
    if (res.token && state.status === 'signedIn') tokenStore.set(res.token);
  } catch {
    /* offline or a server restart: try again on the next round */
  }
}

const REFRESH_EVERY_MS = 6 * 60 * 60 * 1000;
if (typeof window !== 'undefined') {
  window.setInterval(() => {
    if (state.status === 'signedIn') void refreshToken();
  }, REFRESH_EVERY_MS);
}

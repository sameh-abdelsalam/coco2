import { useSyncExternalStore } from 'react';
import { api, setUnauthorizedHandler, tokenStore } from '@/lib/api/client';

/** The signed-in user, as the API returns it. */
export interface SessionUser {
  id: string;
  tenantId: string;
  name: string;
  email: string;
  role: 'owner' | 'employee';
  /** What this team member may do (auth.Permissions on the API); the owner has every key. */
  permissions?: string[];
}

/** signedOut: show the sign-in screen; checking: a saved token is being verified; signedIn: ready. */
type SessionState = { status: 'signedOut' } | { status: 'checking' } | { status: 'signedIn'; user: SessionUser };

// A session may live in the HttpOnly cookie, which this page cannot see, so the start always checks.
let state: SessionState = { status: 'checking' };
/** The last user signed in on this page, so another account never opens on their page or data. */
let lastUserId: string | undefined;
const listeners = new Set<() => void>();
const setState = (next: SessionState) => {
  state = next;
  if (next.status === 'signedIn') lastUserId = next.user.id;
  listeners.forEach((l) => l());
};

/**
 * Opens the dashboard's home page as a fresh page: the address goes back to the start and nothing
 * the previous account loaded stays in memory. The session cookie signs the new account back in.
 */
const NOTICE_KEY = 'koko-notice';
const openFreshHome = (notice?: string) => {
  if (notice) sessionStorage.setItem(NOTICE_KEY, notice);
  window.location.replace(import.meta.env.BASE_URL);
};

/** The confirmation left by the step that opened the page fresh (sign-out, new store), once. */
export function takeNotice(): string | null {
  const notice = sessionStorage.getItem(NOTICE_KEY);
  sessionStorage.removeItem(NOTICE_KEY);
  return notice;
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
  setState({ status: 'signedOut' });
  // The API clears its session cookie, so a reload does not sign back in.
  if (hadSession) void api('POST', '/auth/logout').catch(() => undefined);
}

setUnauthorizedHandler(signOut);

/**
 * The user's own sign-out: the API clears the session cookie first, then the dashboard opens fresh
 * on its home page, so the next sign-in (the same account or another) starts there, never on the
 * page left open. A session that only expired keeps its page (signOut), so signing back in returns
 * to it.
 */
export async function logOut() {
  tokenStore.set(null);
  await api('POST', '/auth/logout').catch(() => undefined);
  openFreshHome('تم تسجيل الخروج');
}

/** Signs in with email and password; throws ApiError with the API's message when refused. */
export async function signIn(email: string, password: string) {
  const res = await api<{ token: string; user: SessionUser }>('POST', '/auth/login', { email: email.trim(), password });
  tokenStore.set(res.token);
  // Another account after an expired session: start fresh on the home page.
  if (lastUserId && lastUserId !== res.user.id) return openFreshHome();
  const me = await api<{ permissions?: string[] }>('GET', '/auth/me').catch(() => ({ permissions: [] as string[] }));
  setState({ status: 'signedIn', user: { ...res.user, permissions: me.permissions ?? [] } });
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
  email: string;
  password: string;
}

/** Checks the details and emails a 6-digit code (sending again replaces the old code). */
export const startSignup = (d: SignupDetails) => api<{ message: string; expiresIn: number }>('POST', '/auth/signup/start', d);

/** The right code creates the store and its owner and signs them in; a new store always opens on its home page. */
export async function verifySignup(email: string, code: string) {
  const res = await api<{ token: string; user: SessionUser }>('POST', '/auth/signup/verify', { email: email.trim(), code: code.trim() });
  tokenStore.set(res.token);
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
    const res = await api<{ user: SessionUser; permissions?: string[] }>('GET', '/auth/me');
    setState({ status: 'signedIn', user: { ...res.user, permissions: res.permissions ?? [] } });
    void refreshToken();
  } catch {
    signOut();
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

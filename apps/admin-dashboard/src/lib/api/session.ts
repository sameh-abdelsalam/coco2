import { useSyncExternalStore } from 'react';
import { api, isApiMode, setUnauthorizedHandler, tokenStore } from '@/lib/api/client';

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

let state: SessionState = !isApiMode ? { status: 'signedOut' } : tokenStore.get() ? { status: 'checking' } : { status: 'signedOut' };
const listeners = new Set<() => void>();
const setState = (next: SessionState) => {
  state = next;
  listeners.forEach((l) => l());
};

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
  tokenStore.set(null);
  setState({ status: 'signedOut' });
}

setUnauthorizedHandler(signOut);

/** Signs in with email and password; throws ApiError with the API's message when refused. */
export async function signIn(email: string, password: string) {
  const res = await api<{ token: string; user: SessionUser }>('POST', '/auth/login', { email: email.trim(), password });
  tokenStore.set(res.token);
  const me = await api<{ permissions?: string[] }>('GET', '/auth/me').catch(() => ({ permissions: [] as string[] }));
  setState({ status: 'signedIn', user: { ...res.user, permissions: me.permissions ?? [] } });
}

/**
 * Whether the signed-in member may do something (team permissions, owner 2026-11-26). The owner may
 * do everything; sample data has no accounts, so everything is allowed. The API checks every
 * request too: hiding a page or button is only for clarity.
 */
export function can(permission: string): boolean {
  if (!isApiMode) return true;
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

/** The right code creates the store and its owner and signs them in. */
export async function verifySignup(email: string, code: string) {
  const res = await api<{ token: string; user: SessionUser }>('POST', '/auth/signup/verify', { email: email.trim(), code: code.trim() });
  tokenStore.set(res.token);
  setState({ status: 'signedIn', user: res.user });
}

/** On start, checks a saved token once; an expired one shows the sign-in screen. */
export async function restoreSession() {
  if (state.status !== 'checking') return;
  try {
    const res = await api<{ user: SessionUser; permissions?: string[] }>('GET', '/auth/me');
    setState({ status: 'signedIn', user: { ...res.user, permissions: res.permissions ?? [] } });
  } catch {
    signOut();
  }
}

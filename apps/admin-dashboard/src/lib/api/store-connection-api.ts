import { api, API_URL, ApiError } from '@/lib/api/client';

/**
 * Store connection (services/api internal/storekeys, storefront plan S1): the keys any store uses
 * to reach CoCo Orders, and the web addresses allowed to use the public key from a browser. Owner only.
 */

export interface StoreKey {
  id: string;
  kind: 'public' | 'secret';
  name: string;
  /** The whole public key, or the start of a secret key. */
  display: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface StoreConnection {
  publicKey: StoreKey;
  secretKeys: StoreKey[];
  origins: string[];
}

export const loadStoreConnection = () => api<StoreConnection>('GET', '/admin/store-connection');

/** Stops the current public key at once and returns a new one. */
export const rotatePublicKey = () => api<{ publicKey: StoreKey }>('POST', '/admin/store-connection/public-key/rotate');

/** A new secret key; `secret` is the whole key, returned only this once. */
export const createSecretKey = (name: string) => api<{ key: StoreKey; secret: string }>('POST', '/admin/store-connection/secret-keys', { name });

export const revokeSecretKey = (id: string) => api<null>('DELETE', `/admin/store-connection/secret-keys/${id}`);

/** Replaces the allowed addresses; the server returns them cleaned (mystore.com, localhost:3000). */
export const saveOrigins = (origins: string[]) => api<{ origins: string[] }>('PUT', '/admin/store-connection/origins', { origins });

/**
 * Calls the storefront door with a key, exactly as a store would, and returns the store it opens.
 * Sent without the dashboard session on purpose: only the key must make it work.
 */
export async function testStoreKey(key: string): Promise<{ store: { name: string; slug: string }; keyKind: 'public' | 'secret' }> {
  const res = await fetch(`${API_URL}/storefront/ping`, { headers: { 'X-Store-Key': key } });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, String(data?.code ?? 'error'), typeof data?.error === 'string' ? data.error : 'تعذّر الاتصال بالمتجر.', {});
  return data;
}

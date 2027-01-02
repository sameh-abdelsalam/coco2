import { useRead } from '@/lib/last-seen';
import { ApiError, api } from '@/lib/api/client';

export interface CarrierField {
  key: string;
  label: string;
  secret: boolean;
  help?: string;
}
export interface Carrier {
  id: string;
  name: string;
  capabilities: { cancel: boolean; cancelNote?: string; webhooks: boolean; labels: boolean; credentialField: CarrierField[] | null };
  /** Whether the company has a separate test account (Aramex, Mylerz). */
  testEnv: boolean;
  connections: { environment: 'test' | 'prod'; status: 'ok' | 'reconnect_required' }[];
}

/**
 * The companies CoCo Orders links by API, with the store's own links. They change only from this dashboard, except a
 * link the company itself ends: read again after a while. A member without access gets an empty list; any other failure
 * is an error, never "no companies".
 */
export const useCarriers = () =>
  useRead(
    'carriers',
    () =>
      api<{ data: Carrier[] }>('GET', '/admin/carriers')
        .then((r) => r.data ?? [])
        .catch((e) => (e instanceof ApiError && e.status === 403 ? [] : Promise.reject(e))),
    { areas: ['carriers'], maxAge: 5 * 60_000 },
  );

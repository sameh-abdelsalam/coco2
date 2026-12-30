import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, api, errorMessage } from '@/lib/api/client';
import { isFresh, lastSeen, remember, rememberAt } from '@/lib/last-seen';
import { notify } from '@/lib/notify';
import { areasVersion, useLiveTick } from '@/lib/live-areas';

/**
 * The store's own domain (`/admin/domain`, owner only, custom domains 2026-11-28). The server checks
 * the DNS record, issues the certificate and renews it by itself; the dashboard shows where it is.
 */

export type DomainStatus = 'pending' | 'issuing' | 'ready' | 'active' | 'failed';

export interface DnsRecord {
  type: 'CNAME' | 'A' | 'TXT';
  name: string;
  value: string;
}

export interface StoreDomain {
  domain: string;
  status: DomainStatus;
  message?: string;
  withWww: boolean;
  checkedAt?: string;
  nextCheckAt: string;
  certExpiresAt?: string;
  dns: DnsRecord[];
  /** TXT records that make the certificate while the previous website still works. */
  verify?: DnsRecord[];
}

const DOMAIN_KEY = 'store-domain';

/** The domain, read again when the server's checks change it. */
export function useStoreDomain() {
  // The domain read before shows at once and is read again (owner, 2026-12-03: no loading on navigation).
  const [domain, setDomainState] = useState<StoreDomain | null | undefined>(() => lastSeen<StoreDomain | null>(DOMAIN_KEY));
  // Bumped by every save and every read: a read that started before a newer one (or before a save)
  // must not put its older answer back on screen.
  const version = useRef(0);
  const loaded = useRef(lastSeen(DOMAIN_KEY) !== undefined);
  const setDomain = useCallback((d: StoreDomain | null) => {
    version.current++;
    loaded.current = true;
    setDomainState(remember(DOMAIN_KEY, d));
  }, []);
  const reload = useCallback(async () => {
    const mine = ++version.current;
    const at = areasVersion(['domain']);
    try {
      const res = await api<{ data: StoreDomain | null }>('GET', '/admin/domain');
      if (mine !== version.current) return;
      loaded.current = true;
      setDomainState(rememberAt(DOMAIN_KEY, res.data, at));
    } catch (e) {
      // A failed later read keeps the last answer on screen.
      if (mine !== version.current || loaded.current) return;
      // A failed first read showed «غير مضاف» as if no domain was ever added; it is said instead
      // (a team member without access to the domain gets 403 and simply sees none).
      if (!(e instanceof ApiError && e.status === 403)) notify.error('تعذّر تحميل نطاق المتجر', { description: errorMessage(e) });
      setDomainState(null);
    }
  }, []);
  // Opened again with no domain.changed since: what is on screen is the server's, no read.
  useEffect(() => {
    if (!isFresh(DOMAIN_KEY, ['domain'])) void reload();
  }, [reload]);
  // The worker's DNS and certificate checks announce domain.changed: the state follows them live.
  const tick = useLiveTick('domain');
  useEffect(() => {
    if (tick) void reload();
  }, [tick, reload]);
  return { domain, setDomain, reload };
}

/*
 * The address customers use (without https): the store's own domain once it works, otherwise the
 * CoCo Orders link. The CoCo Orders link itself stays the store's id (feeds, slug) and moves to the domain by 301.
 */
/** The store's address without the scheme (the saved link carries https://; callers add it once). */
export const storeAddress = (link: string, domain?: StoreDomain | null) => (domain?.status === 'active' ? domain.domain : link.replace(/^https?:\/\//, ''));

/** Saves the domain; returns the saved one, or the error for the field. */
export async function saveStoreDomain(domain: string, withWww: boolean): Promise<{ data?: StoreDomain; error?: string }> {
  try {
    const res = await api<{ data: StoreDomain }>('PUT', '/admin/domain', { domain, withWww });
    return { data: res.data };
  } catch (e) {
    return { error: e instanceof ApiError && e.fields.domain ? e.fields.domain : errorMessage(e) };
  }
}

/** Disconnects the domain from the store. */
export async function removeStoreDomain(): Promise<string | undefined> {
  try {
    await api('DELETE', '/admin/domain');
    return undefined;
  } catch (e) {
    return errorMessage(e);
  }
}

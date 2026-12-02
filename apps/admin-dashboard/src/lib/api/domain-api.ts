import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, api, errorMessage } from '@/lib/api/client';
import { notify } from '@/lib/notify';

/**
 * The store's own domain (`/admin/domain`, owner only, custom domains 2026-11-28). The server checks
 * the DNS record, issues the certificate and renews it by itself; the dashboard shows where it is.
 */

export type DomainStatus = 'pending' | 'issuing' | 'active' | 'failed';

export interface DnsRecord {
  type: 'CNAME' | 'A';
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
}

/** The domain, read again every 20 seconds until it works. */
export function useStoreDomain() {
  const [domain, setDomainState] = useState<StoreDomain | null | undefined>(undefined);
  // Bumped by every save and every read: a read that started before a newer one (or before a save)
  // must not put its older answer back on screen.
  const version = useRef(0);
  const loaded = useRef(false);
  const setDomain = useCallback((d: StoreDomain | null) => {
    version.current++;
    loaded.current = true;
    setDomainState(d);
  }, []);
  const reload = useCallback(async () => {
    const mine = ++version.current;
    try {
      const res = await api<{ data: StoreDomain | null }>('GET', '/admin/domain');
      if (mine !== version.current) return;
      loaded.current = true;
      setDomainState(res.data);
    } catch (e) {
      // A failed later read keeps the last answer on screen.
      if (mine !== version.current || loaded.current) return;
      // A failed first read showed «غير مضاف» as if no domain was ever added; it is said instead
      // (a team member without access to the domain gets 403 and simply sees none).
      if (!(e instanceof ApiError && e.status === 403)) notify.error('تعذّر تحميل نطاق المتجر', { description: errorMessage(e) });
      setDomainState(null);
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  useEffect(() => {
    if (!domain || domain.status === 'active') return;
    const t = window.setInterval(() => void reload(), 20_000);
    return () => window.clearInterval(t);
  }, [domain, reload]);
  return { domain, setDomain, reload };
}

/**
 * The address customers use (without https): the store's own domain once it works, otherwise the
 * koko link. The koko link itself stays the store's id (feeds, slug) and moves to the domain by 301.
 */
export const storeAddress = (link: string, domain?: StoreDomain | null) => (domain?.status === 'active' ? domain.domain : link);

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

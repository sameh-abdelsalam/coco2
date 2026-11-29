import { useCallback, useEffect, useState } from 'react';
import { ApiError, api, errorMessage } from '@/lib/api/client';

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
  const [domain, setDomain] = useState<StoreDomain | null | undefined>(undefined);
  const reload = useCallback(async () => {
    try {
      const res = await api<{ data: StoreDomain | null }>('GET', '/admin/domain');
      setDomain(res.data);
    } catch {
      setDomain((d) => (d === undefined ? null : d));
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

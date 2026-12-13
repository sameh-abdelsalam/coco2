import { api } from '@/lib/api/client';

/** An address of the store's previous website and the page it opens now (`/admin/old-links`, owner 2026-12-13). */
export interface OldLink {
  id: string;
  from: string;
  to: string;
  createdAt: string;
}

export const fetchOldLinks = (search: string, page: number) => api<{ data: OldLink[]; total: number }>('GET', `/admin/old-links?page=${page}&search=${encodeURIComponent(search)}`);

/** The most links one request takes (services/api internal/oldlinks). */
const BATCH = 500;

/** Saves the links; an old address saved before moves to its new page. */
export async function saveOldLinks(links: { from: string; to: string }[]) {
  for (let i = 0; i < links.length; i += BATCH) await api('PUT', '/admin/old-links', { links: links.slice(i, i + BATCH) });
}

export const deleteOldLink = (id: string) => api('DELETE', `/admin/old-links/${id}`);

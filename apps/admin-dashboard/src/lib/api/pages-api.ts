import { api } from '@/lib/api/client';

/** A landing page as the API returns it (`/admin/pages`, owner 2026-12-08). */
export interface LandingPage {
  id: string;
  slug: string;
  title: string;
  description: string;
  productId: string;
  body: string;
  style: string;
  published: boolean;
  hasLive: boolean;
  hasDraft: boolean;
  draftBody?: string;
  draftStyle?: string;
  /** What a draft over a live page will change besides its template; customers see the fields above until it is published. */
  draftDetails?: Pick<LandingInput, 'slug' | 'title' | 'description' | 'productId'>;
  hasPrevious: boolean;
  updatedAt: string;
  url: string;
  previewUrl?: string;
}

export interface LandingInput {
  slug: string;
  title: string;
  description: string;
  productId: string;
  body: string;
  style: string;
}

export const fetchLandingPages = async () => (await api<{ data: LandingPage[] }>('GET', '/admin/pages')).data;
export const fetchLandingPage = async (id: string) => (await api<{ data: LandingPage }>('GET', `/admin/pages/${id}`)).data;
export const saveLandingPage = async (id: string | undefined, input: LandingInput) =>
  (await api<{ data: LandingPage }>(id ? 'PUT' : 'POST', id ? `/admin/pages/${id}` : '/admin/pages', input)).data;
export type PageAction = 'publish' | 'discard' | 'rollback' | 'hide' | 'show';
export const pageAction = (id: string, action: PageAction) => api('POST', `/admin/pages/${id}/${action}`);
export const deleteLandingPage = (id: string) => api('DELETE', `/admin/pages/${id}`);
export const renewPagePreview = async (id: string) => (await api<{ previewUrl: string }>('POST', `/admin/pages/${id}/preview`)).previewUrl;

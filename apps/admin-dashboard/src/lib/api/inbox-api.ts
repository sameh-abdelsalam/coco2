import { api } from '@/lib/api/client';
import { createSignal } from '@/lib/signal';

/**
 * The unified inbox (docs/15): WhatsApp, Messenger and Instagram chats of the store, and the
 * channels that bring them. Chats need the inbox.reply permission; channels are the owner's.
 */

export type ChannelKind = 'whatsapp' | 'messenger' | 'instagram';

export interface MetaChannel {
  id: string;
  kind: ChannelKind;
  name: string;
  status: 'connected' | 'needs_reconnect';
  connectedAt: string;
  /** A WhatsApp number that sends the order confirmations. */
  confirmations: boolean;
}

export interface Conversation {
  id: string;
  kind: ChannelKind;
  channelName: string;
  contactName: string;
  phone: string;
  lastText: string;
  lastAt: string;
  unread: number;
  /** Meta allows a free reply only within 24 hours of the customer's last message. */
  canReply: boolean;
  /** Past 24 hours on Messenger or Instagram: a person's reply still reaches the customer for 7 days. */
  humanAgent?: boolean;
}

export interface ConversationsPage {
  data: Conversation[];
  total: number;
  pageSize: number;
}

export interface ChatMessage {
  id: string;
  direction: 'in' | 'out';
  kind: string;
  text: string;
  status: 'received' | 'queued' | 'sent' | 'delivered' | 'read' | 'failed';
  error?: string;
  createdAt: string;
}

/** A message arrived, was sent, failed or was read: open chat screens read again (live events inbox.*). */
export const inboxChanged = createSignal();
/** The chat the last change was about; empty means any chat may have changed (after a reconnect). */
export const lastInboxChange = { conversationId: '' };
/** Tells the chat screens what changed. */
export const announceInboxChange = (conversationId = '') => {
  lastInboxChange.conversationId = conversationId;
  inboxChanged.emit();
};

export const fetchChannels = () => api<{ data: MetaChannel[] }>('GET', '/admin/meta/channels').then((r) => r.data);
export const removeChannel = (id: string) => api<void>('DELETE', `/admin/meta/channels/${id}`);
/** The Facebook address that asks the merchant to choose pages and accounts (pages) or a WhatsApp number. */
export const fetchConnectUrl = (kind: 'pages' | 'whatsapp' | 'ads') => api<{ url: string }>('GET', `/admin/meta/connect-url?kind=${kind}`).then((r) => r.url);

export const fetchConversations = (page: number) => api<ConversationsPage>('GET', `/admin/conversations?page=${page}`);
export const fetchThread = (id: string) => api<{ data: ChatMessage[] }>('GET', `/admin/conversations/${id}/messages`).then((r) => r.data);
export const sendReply = (id: string, text: string) => api<ChatMessage>('POST', `/admin/conversations/${id}/messages`, { text });
export const markRead = (id: string) => api<void>('POST', `/admin/conversations/${id}/read`);

/** Finishes a connect with what Facebook handed back to /messages/channels (only for this store). */
export const finishConnect = (code: string, state: string) => api<void>('POST', '/admin/meta/connect', { code, state });

/** The store's official Meta ads connect (plan A1): ad account and pixel chosen from Meta's lists. */
export interface AdsLink {
  connected: boolean;
  status?: 'connected' | 'needs_reconnect';
  adAccountId?: string;
  adAccountName?: string;
  pixelId?: string;
  accounts: { id: string; name: string; currency: string; account_status: number }[];
  pixels: { id: string; name: string }[];
  /** The chosen account's currency; spend in another currency needs `fxRate` (EGP per unit). */
  currency?: string;
  fxRate?: number;
  /** When spend was last read from Meta. */
  spendSyncedAt?: string;
  /** The platform can connect ads (its server keys are set). */
  ready: boolean;
}

export const fetchAdsLink = () => api<AdsLink>('GET', '/admin/meta/ads');
export const chooseAds = (adAccountId: string, pixelId: string) => api<void>('PUT', '/admin/meta/ads', { adAccountId, pixelId });
export const setAdsRate = (fxRate: number) => api<void>('PUT', '/admin/meta/ads/rate', { fxRate });
export const removeAdsLink = () => api<void>('DELETE', '/admin/meta/ads');

/** The Meta catalog the store's product feed fills (plan K1); Meta reads the feed every hour. */
export interface MetaCatalogLink {
  catalogId?: string;
  catalogName?: string;
  catalogs: { id: string; name: string }[];
  feedUrl?: string;
}
export const fetchCatalogLink = () => api<MetaCatalogLink>('GET', '/admin/meta/catalog');
/** An empty id makes a new catalog named after the store. */
export const chooseCatalog = (catalogId: string) => api<void>('PUT', '/admin/meta/catalog', { catalogId });
export const unlinkCatalog = () => api<void>('DELETE', '/admin/meta/catalog');

/** Automatic answers to Facebook and Instagram post comments (plan M1): settings only. */
export interface CommentRule {
  enabled: boolean;
  /** Comma or new line separated; empty answers every comment. */
  words: string;
  publicText: string;
  privateText: string;
}

export const fetchCommentRule = () => api<CommentRule>('GET', '/admin/meta/comment-reply');
export const saveCommentRule = (rule: CommentRule) => api<CommentRule>('PUT', '/admin/meta/comment-reply', rule);

/** A recent post of a connected page or Instagram account, with its own comment answer if set. */
export interface ChannelPost {
  id: string;
  text: string;
  picture?: string;
  link?: string;
  at: string;
  rule?: CommentRule;
}

export const fetchChannelPosts = async (channelId: string) => (await api<{ data: ChannelPost[] }>('GET', `/admin/meta/channels/${channelId}/posts`)).data;
export const savePostRule = (channelId: string, postId: string, rule: CommentRule) =>
  api<void>('PUT', `/admin/meta/channels/${channelId}/posts/${encodeURIComponent(postId)}/reply`, rule);
export const removePostRule = (channelId: string, postId: string) => api<void>('DELETE', `/admin/meta/channels/${channelId}/posts/${encodeURIComponent(postId)}/reply`);

/** Customer lists pushed to the connected Meta ad account (plan A6). */
export type AudienceKind = 'buyers' | 'refusers' | 'carts';
export interface MetaAudience {
  kind: AudienceKind;
  enabled: boolean;
  audienceId?: string;
  lookalikeId?: string;
  people: number;
  syncedAt?: string;
  error?: string;
}

export const fetchAudiences = async () => (await api<{ data: MetaAudience[] }>('GET', '/admin/meta/audiences')).data;
export const setAudience = (kind: AudienceKind, enabled: boolean) => api<void>('PUT', `/admin/meta/audiences/${kind}`, { enabled });

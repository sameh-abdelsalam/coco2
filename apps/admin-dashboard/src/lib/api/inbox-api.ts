import { api } from '@/lib/api/client';
import { createSignal } from '@/lib/signal';

/**
 * The unified inbox (docs/17): WhatsApp, Messenger and Instagram chats of the store, and the
 * channels that bring them. Chats need the inbox.reply permission; channels are the owner's.
 */

export type ChannelKind = 'whatsapp' | 'messenger' | 'instagram';

export interface MetaChannel {
  id: string;
  kind: ChannelKind;
  name: string;
  status: 'connected' | 'needs_reconnect';
  connectedAt: string;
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
  status: 'received' | 'queued' | 'sent' | 'failed';
  error?: string;
  createdAt: string;
}

/** A message arrived, was sent or failed: open chat screens read again (live event inbox.message). */
export const inboxChanged = createSignal();

export const fetchChannels = () => api<{ data: MetaChannel[] }>('GET', '/admin/meta/channels').then((r) => r.data);
export const removeChannel = (id: string) => api<void>('DELETE', `/admin/meta/channels/${id}`);
/** The Facebook address that asks the merchant to choose pages and accounts (pages) or a WhatsApp number. */
export const fetchConnectUrl = (kind: 'pages' | 'whatsapp') => api<{ url: string }>('GET', `/admin/meta/connect-url?kind=${kind}`).then((r) => r.url);

export const fetchConversations = (page: number) => api<ConversationsPage>('GET', `/admin/conversations?page=${page}`);
export const fetchThread = (id: string) => api<{ data: ChatMessage[] }>('GET', `/admin/conversations/${id}/messages`).then((r) => r.data);
export const sendReply = (id: string, text: string) => api<ChatMessage>('POST', `/admin/conversations/${id}/messages`, { text });
export const markRead = (id: string) => api<void>('POST', `/admin/conversations/${id}/read`);

/** What Facebook's return to /messages/channels?meta=<result> means. */
export const CONNECT_RESULT: Record<string, { ok: boolean; text: string }> = {
  connected: { ok: true, text: 'تم ربط القنوات بنجاح.' },
  empty: { ok: false, text: 'لم يتم اختيار أي صفحة أو رقم. أعد المحاولة واختر القناة المطلوبة.' },
  taken: { ok: false, text: 'هذه القناة مربوطة بمتجر آخر على المنصة.' },
  cancelled: { ok: false, text: 'تم إلغاء الربط قبل اكتماله.' },
  failed: { ok: false, text: 'تعذّر إكمال الربط. حاول مرة أخرى.' },
};

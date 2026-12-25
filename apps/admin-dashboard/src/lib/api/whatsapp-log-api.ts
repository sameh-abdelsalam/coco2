import { api } from '@/lib/api/client';

/**
 * The WhatsApp message log (owner, 2026-11-30): every message the store sent or tried to send,
 * read page by page from `GET /admin/whatsapp/messages`.
 */

export type WaLogStatus = 'waiting' | 'sent' | 'failed';
export type WaLogTab = 'all' | WaLogStatus;

export interface WaLogMessage {
  id: string;
  /** One of WA_KIND_LABEL. */
  kind: string;
  status: WaLogStatus;
  phone: string;
  text: string;
  error?: string;
  orderId?: string;
  orderNumber?: string;
  customer?: string;
  createdAt: string;
  doneAt?: string;
}

export interface WaLogPage {
  data: WaLogMessage[];
  total: number;
  counts: Record<WaLogTab, number>;
  pageSize: number;
}

export const WA_KIND_LABEL: Record<string, string> = {
  confirmation: 'تأكيد طلب',
  confirm_reminder: 'تذكير بالتأكيد',
  payment_link: 'تأكيد مع دفع مقدم',
  transfer_reminder: 'تذكير بالتحويل',
  payment_received: 'وصول المبلغ',
  reply: 'الرد على العميل',
  shipped: 'شحن الطلب',
  delivered: 'تسليم الطلب',
  cart_recovery: 'استرجاع سلة متروكة',
};

export const WA_STATUS: Record<WaLogStatus, { label: string; cls: string }> = {
  waiting: { label: 'في انتظار الإرسال', cls: 'text-amber-700' },
  sent: { label: 'أُرسلت', cls: 'text-[var(--c-brand)]' },
  failed: { label: 'لم تُرسل', cls: 'text-rose-700' },
};

export const fetchWaLog = (tab: WaLogTab, page: number) => api<WaLogPage>('GET', `/admin/whatsapp/messages?page=${page}${tab === 'all' ? '' : `&status=${tab}`}`);

/** "30/11/2026 2:05 PM" with English digits, 12 hours (owner, 2026-12-13); empty for no date. */
export const formatWaTime = (iso?: string) => {
  if (!iso || Number.isNaN(new Date(iso).getTime())) return '';
  return new Date(iso)
    .toLocaleString('en-GB', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: 'numeric', minute: '2-digit', hour12: true })
    .replace(',', '')
    .replace(/am|pm/, (p) => p.toUpperCase());
};

/** Shows a stored international number (2010...) as the local one (010...); anything else as it is. */
export const localPhone = (p: string) => (/^20\d{10}$/.test(p) ? `0${p.slice(2)}` : p);

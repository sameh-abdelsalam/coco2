import { API_URL, tokenStore } from '@/lib/api/client';
import { refreshOrder } from '@/lib/api/orders-api';
import { loadAllData, refreshSideData } from '@/lib/api/sync';
import { ordersChanged, ordersStore } from '@/lib/orders-store';
import { notify, openPage } from '@/lib/notify';
import { announceInboxChange } from '@/lib/api/inbox-api';

/**
 * The live stream (GET /api/v1/events): new orders and changes made anywhere (another employee,
 * a matched transfer, a WhatsApp reply) appear without a reload. Read with fetch because
 * EventSource cannot send the Authorization header. Reconnects by itself; after a reconnect the
 * orders are loaded again, since events sent while offline are not replayed.
 */

interface LiveOrder {
  orderId: string;
  orderNumber: string;
  customerName?: string;
}

function apply(event: string, data: LiveOrder) {
  // A chat message arrived or changed: only the chat screens read again.
  if (event.startsWith('inbox.')) return announceInboxChange((data as unknown as { conversationId?: string }).conversationId);
  // An open orders list reads its page again: the change may move orders between tabs and pages.
  ordersChanged.emit();
  if (event === 'order.deleted') return ordersStore.remove([data.orderId]);
  const isNew = !ordersStore.get(data.orderId);
  void refreshOrder(data.orderId);
  // A change made elsewhere may also have moved stock, customers, returns or collections.
  refreshSideData(true);
  if (event === 'order.created' && isNew)
    notify.info('طلب جديد', {
      description: `${data.orderNumber}${data.customerName ? ` - ${data.customerName}` : ''}`,
      group: 'new-order',
      action: { label: 'فتح الطلب', onClick: () => openPage(`/orders/${data.orderId}`) },
    });
}

/** Starts the stream; the returned function stops it (sign out). */
export function startLiveStream(): () => void {
  const controller = new AbortController();
  let delay = 1000;

  const connect = async (reconnecting: boolean) => {
    while (!controller.signal.aborted) {
      try {
        const res = await fetch(`${API_URL}/events`, { headers: { Authorization: `Bearer ${tokenStore.get() ?? ''}` }, signal: controller.signal });
        // Signed out or member stopped: the other requests sign the user out; no retry.
        if (res.status === 401) return;
        // Store suspended: ask again once a minute, so a renewed store gets live orders back without a reload.
        if (res.status === 403) delay = 60000;
        if (!res.ok || !res.body) throw new Error(String(res.status));
        if (reconnecting) {
          await loadAllData();
          announceInboxChange(); // messages that came while offline
        }
        delay = 1000;
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = '';
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += value;
          const parts = buffer.split('\n\n');
          buffer = parts.pop() ?? '';
          for (const part of parts) {
            const line = part.split('\n').find((l) => l.startsWith('data: '));
            if (!line) continue; // a ping
            try {
              const msg = JSON.parse(line.slice(6)) as { event: string; data: LiveOrder };
              apply(msg.event, msg.data);
            } catch {
              // A malformed event is skipped; the next one still applies.
            }
          }
        }
      } catch {
        if (controller.signal.aborted) return;
      }
      reconnecting = true;
      await new Promise((r) => setTimeout(r, delay));
      delay = Math.min(delay * 2, 30000);
    }
  };
  void connect(false);
  return () => controller.abort();
}

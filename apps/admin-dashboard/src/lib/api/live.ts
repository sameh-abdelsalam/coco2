import { API_URL, tokenStore } from '@/lib/api/client';
import { refreshOrder } from '@/lib/api/orders-api';
import { loadAllData, refreshSideData } from '@/lib/api/sync';
import { ordersChanged, ordersStore } from '@/lib/orders-store';
import { announceInboxChange } from '@/lib/api/inbox-api';
import { noticesChanged, showNotice, type Notice } from '@/lib/notices';

/**
 * The live stream (GET /api/v1/events): new orders and changes made anywhere (another employee,
 * a matched transfer, a WhatsApp reply) appear without a reload. Read with fetch because
 * EventSource cannot send the Authorization header. Reconnects by itself and sends the id of the last
 * event it got (Last-Event-ID), so the server replays only what was missed; when the server no longer
 * holds that (`reset`, after a long absence) the data is read again.
 */

interface LiveOrder {
  orderId: string;
  orderNumber: string;
  customerName?: string;
}

/** Reads everything again: after a gap the stream cannot fill. */
async function readAgain() {
  await loadAllData();
  announceInboxChange(); // messages that came meanwhile
  noticesChanged.emit(); // and notifications
}

function apply(event: string, data: LiveOrder) {
  if (event === 'hello') return; // where the stream stands; nothing changed
  if (event === 'reset') return void readAgain();
  // One source for what the merchant is told: the server's notifications (bell and toast together).
  if (event === 'notification.created') return showNotice(data as unknown as Notice);
  // A chat message arrived or changed: only the chat screens read again.
  if (event.startsWith('inbox.')) return announceInboxChange((data as unknown as { conversationId?: string }).conversationId);
  // Area events ("<area>.changed") are followed by the pages in the next step (PLAN_realtime L3).
  if (!event.startsWith('order.')) return;
  // An open orders list reads its page again: the change may move orders between tabs and pages.
  ordersChanged.emit();
  if (event === 'order.deleted') return ordersStore.remove([data.orderId]);
  void refreshOrder(data.orderId);
  // A change made elsewhere may also have moved stock, customers, returns or collections.
  refreshSideData(true);
}

/** Starts the stream; the returned function stops it (sign out). */
export function startLiveStream(): () => void {
  const controller = new AbortController();
  let delay = 1000;
  // The id of the last event received; empty until the stream sends one.
  let lastId = '';
  // A random part, so dashboards cut at the same moment (a deploy) do not all come back at once.
  const jitter = (ms: number) => ms / 2 + Math.random() * ms;

  const connect = async (reconnecting: boolean) => {
    while (!controller.signal.aborted) {
      try {
        const headers: Record<string, string> = { Authorization: `Bearer ${tokenStore.get() ?? ''}` };
        if (lastId) headers['Last-Event-ID'] = lastId;
        const res = await fetch(`${API_URL}/events`, { headers, signal: controller.signal });
        // Signed out or member stopped: the other requests sign the user out; no retry.
        if (res.status === 401) return;
        // Store suspended: ask again once a minute, so a renewed store gets live orders back without a reload.
        if (res.status === 403) delay = 60000;
        // Too many streams or a full server: come back when the server says.
        const retry = Number(res.headers.get('Retry-After'));
        if ((res.status === 429 || res.status === 503) && retry > 0) delay = retry * 1000;
        if (!res.ok || !res.body) throw new Error(String(res.status));
        // Without an id the server cannot replay what was missed.
        if (reconnecting && !lastId) await readAgain();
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
            const lines = part.split('\n');
            const line = lines.find((l) => l.startsWith('data: '));
            if (!line) continue; // a ping
            const id = lines.find((l) => l.startsWith('id: '));
            if (id) lastId = id.slice(4);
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
      await new Promise((r) => setTimeout(r, jitter(delay)));
      delay = Math.min(delay * 2, 30000);
    }
  };
  void connect(false);
  return () => controller.abort();
}

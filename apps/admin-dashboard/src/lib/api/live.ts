import { refreshOrder } from '@/lib/api/orders-api';
import { loadAllData, refreshSideData } from '@/lib/api/sync';
import { runStream, type StreamHooks } from '@/lib/api/live-stream';
import { followStores } from '@/lib/api/live-stores';
import { announceAll, announceArea, areaOfEvent, LIVE_GATHER_MS } from '@/lib/live-areas';
import { ordersChanged, ordersStore } from '@/lib/orders-store';
import { noticesChanged, showNotice, type Notice } from '@/lib/notices';

/**
 * The live view of the dashboard: changes made anywhere (another member, the worker, a webhook)
 * appear without a reload (PLAN_realtime). One browser holds one stream, whatever the number of
 * tabs: the tab holding the lock reads it and passes every event to the others. When no tab has
 * been in view for a minute the stream closes, and it reopens from the last event when one is.
 */

interface LiveOrder {
  orderId: string;
  orderNumber: string;
  customerName?: string;
}

/** Reads everything again: after a gap the stream cannot fill. */
async function readAgain() {
  await loadAllData();
  announceAll();
  noticesChanged.emit(); // and notifications
}

function apply(event: string, data: unknown) {
  if (event === 'hello') return; // where the stream stands; nothing changed
  // A failed read leaves the screens as they were; the next event or reconnect reads again.
  if (event === 'reset') return void readAgain().catch(() => undefined);
  if (event === 'poll') {
    // The stream is down: the open pages check for changes themselves.
    announceAll();
    ordersChanged.emit();
    return noticesChanged.emit();
  }
  // The record the event names, so a screen of one record reads only when it is that one.
  const named = data as { id?: string; orderId?: string } | null;
  announceArea(areaOfEvent(event), named?.orderId ?? named?.id ?? '');
  // One source for what the merchant is told: the server's notifications (bell and the pages' tabs).
  if (event === 'notification.created') return showNotice(data as Notice);
  // Notifications marked read on another tab or device: the bell and counters read again.
  if (event === 'notifications.changed') return noticesChanged.emit();
  // A chat message arrived or changed: the chats list (area conversations) and that chat's thread.
  if (event.startsWith('inbox.')) {
    const id = (data as { conversationId?: string } | null)?.conversationId;
    return id ? announceArea(`thread:${id}`) : undefined;
  }
  if (!event.startsWith('order.')) return;
  const order = data as LiveOrder | null;
  if (!order?.orderId) return; // a malformed event must not break the stream reader
  // The screens of this one order (its shipments panel) read again; others stay.
  announceArea(`order:${order.orderId}`);
  // An open orders list reads its page again: the change may move orders between tabs and pages.
  ordersChanged.emit();
  if (event === 'order.deleted') return ordersStore.remove([order.orderId]);
  refreshHeld(order.orderId);
  // A change made elsewhere may also have moved stock, customers, returns or collections.
  refreshSideData(true);
}

const held = new Set<string>();
let heldTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Reads again, once per burst, only the orders this tab holds: the open list reads its own page
 * (ordersChanged), so a catch-up of 500 events never becomes 500 reads.
 */
function refreshHeld(id: string) {
  if (!ordersStore.get(id)) return;
  held.add(id);
  heldTimer ??= setTimeout(() => {
    heldTimer = undefined;
    const ids = [...held];
    held.clear();
    ids.forEach((i) => void refreshOrder(i));
  }, LIVE_GATHER_MS);
}

/** No tab in view for this long closes the stream. */
const IDLE_MS = 60_000;
/** Failed connections in a row before the open pages check for changes themselves. */
const DOWN_POLL_AFTER = 3;

interface Message {
  type: 'event' | 'visible';
  id?: string;
  event?: string;
  data?: unknown;
}

/** Starts the live view; the returned function stops it (sign out). */
export function startLiveStream(): () => void {
  const stop = new AbortController();
  const unfollow = followStores();
  let lastId = '';
  let lastVisible = Date.now();
  const waiting = new Set<() => void>();
  const inView = () => Date.now() - lastVisible < IDLE_MS;
  const sawVisible = () => {
    lastVisible = Date.now();
    waiting.forEach((w) => w());
    waiting.clear();
  };

  const bc = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('coco-live');
  const receive = (m: Message) => {
    if (m.type === 'visible') return sawVisible();
    if (m.id) lastId = m.id;
    if (m.event) apply(m.event, m.data);
  };
  if (bc) bc.onmessage = (e: MessageEvent<Message>) => receive(e.data);
  const send = (m: Message) => {
    receive(m);
    bc?.postMessage(m);
  };

  // A tab in view says so now and every 20 seconds; the tab holding the stream keeps it open meanwhile.
  const beat = () => document.visibilityState === 'visible' && send({ type: 'visible' });
  beat();
  document.addEventListener('visibilitychange', beat);
  const beating = setInterval(beat, 20_000);

  const hooks: StreamHooks = {
    lastId: () => lastId,
    onEvent: (id, event, data) => send({ type: 'event', id, event, data }),
    wanted: (signal) =>
      inView()
        ? Promise.resolve()
        : new Promise((resolve, reject) => {
            waiting.add(resolve);
            signal.addEventListener('abort', () => reject(signal.reason), { once: true });
          }),
    onIdle: (close) => {
      const t = setInterval(() => !inView() && close(), 15_000);
      return () => clearInterval(t);
    },
    onGap: () => send({ type: 'event', event: 'reset' }),
    onDown: (failures) => {
      if (failures >= DOWN_POLL_AFTER && inView()) send({ type: 'event', event: 'poll' });
    },
  };

  // One stream per browser: the tab that holds the lock reads it; when it closes, another takes over
  // from the last id every tab saw.
  const run = () => runStream(stop.signal, hooks);
  if (navigator.locks) navigator.locks.request('coco-live', { signal: stop.signal }, run).catch(() => undefined);
  else void run();

  return () => {
    stop.abort();
    unfollow();
    clearInterval(beating);
    document.removeEventListener('visibilitychange', beat);
    bc?.close();
  };
}

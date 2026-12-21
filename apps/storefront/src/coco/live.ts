// The open page follows the store live (owner, 2026-12-21): one quiet connection says "changed" and
// the page reads its own address again. Nothing is asked for while nothing changes, and a hidden
// page holds no connection.

import { liveUrl } from './client';

/** After a refusal (a full server) the page tries again this much later. */
const RETRY_MS = 30_000;

/**
 * Calls onChange when what `path` shows changed ('' is the store's catalog and settings,
 * '/orders/OR-1' one order). While the connection is not open it looks every fallbackMs instead.
 * Returns the stop function.
 */
export function follow(path: string, onChange: () => void, fallbackMs: number): () => void {
  let stream: EventSource | null = null;
  let since = '';
  let retry: ReturnType<typeof setTimeout> | undefined;

  const close = () => {
    clearTimeout(retry);
    stream?.close();
    stream = null;
  };
  const open = () => {
    close();
    if (document.visibilityState !== 'visible' || typeof EventSource === 'undefined') return;
    const s = new EventSource(liveUrl(path, since));
    stream = s;
    s.onmessage = (e) => {
      since = e.lastEventId || since;
      // An order may have moved between the page's read and this connection: "hello" reads it once.
      if (path || JSON.parse(e.data).event !== 'hello') onChange();
    };
    // A dropped connection comes back by itself; a refused one is closed for good by the browser.
    s.onerror = () => {
      if (s.readyState === EventSource.CLOSED) retry = setTimeout(open, RETRY_MS * (1 + Math.random()));
    };
  };
  const onVisible = () => {
    const missed = document.visibilityState === 'visible' && !since;
    open();
    if (missed) onChange(); // never connected: nothing can say what was missed
  };

  open();
  document.addEventListener('visibilitychange', onVisible);
  const net = setInterval(() => {
    if (document.visibilityState === 'visible' && stream?.readyState !== 1) onChange();
  }, fallbackMs);
  return () => {
    close();
    clearInterval(net);
    document.removeEventListener('visibilitychange', onVisible);
  };
}

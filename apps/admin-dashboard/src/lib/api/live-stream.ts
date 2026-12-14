import { API_URL, checkStopped, sessionEnded, tokenStore } from '@/lib/api/client';

/**
 * One connection to the live stream (GET /api/v1/events), kept open until `stop`: read with fetch
 * because EventSource cannot send the Authorization header. It sends the id of the last event
 * (Last-Event-ID) so the server replays only what was missed, waits while no tab is in view, and
 * comes back with a random delay so dashboards cut at the same moment (a deploy) are spread out.
 */
export interface StreamHooks {
  /** The id of the last event any tab of this browser got. */
  lastId: () => string;
  onEvent: (id: string, event: string, data: unknown) => void;
  /** Resolves when the stream should be open (a tab of this browser in view); rejects on stop. */
  wanted: (stop: AbortSignal) => Promise<void>;
  /** Watches for no tab in view; calls close then. Returns the function that stops watching. */
  onIdle: (close: () => void) => () => void;
  /** A reconnect the server cannot fill: no event id was ever received. */
  onGap: () => void;
  /** After every failed or ended connection, with how many in a row. */
  onDown: (failures: number) => void;
}

const jitter = (ms: number) => ms / 2 + Math.random() * ms;

const sleep = (ms: number, stop: AbortSignal) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms);
    stop.addEventListener('abort', () => (clearTimeout(t), resolve()), { once: true });
  });

/** Reads server-sent events from body until it ends. */
async function read(body: NonNullable<Response['body']>, onEvent: StreamHooks['onEvent']) {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += value;
    const parts = buffer.split('\n\n');
    buffer = parts.pop() ?? '';
    for (const part of parts) {
      const lines = part.split('\n');
      const data = lines.find((l) => l.startsWith('data: '));
      if (!data) continue; // a ping
      const id = lines.find((l) => l.startsWith('id: '))?.slice(4) ?? '';
      try {
        const msg = JSON.parse(data.slice(6)) as { event: string; data?: unknown };
        onEvent(id, msg.event, msg.data);
      } catch {
        // A malformed event is skipped, but its id still counts as seen: without that, every
        // reconnect replays the same unreadable event forever.
        if (id) onEvent(id, '', undefined);
      }
    }
  }
}

/** Keeps the stream open until stop; returns when signed out (401) or stopped. */
export async function runStream(stop: AbortSignal, h: StreamHooks): Promise<void> {
  let delay = 1000;
  let failures = 0;
  let reconnecting = false;
  while (!stop.aborted) {
    try {
      await h.wanted(stop);
    } catch {
      return;
    }
    const conn = new AbortController();
    const onStop = () => conn.abort();
    stop.addEventListener('abort', onStop);
    let idle = false;
    let openedAt = 0;
    // What the server asked for (Retry-After): the random part comes on top, never taken off it.
    let atLeast = 0;
    const offIdle = h.onIdle(() => {
      idle = true;
      conn.abort();
    });
    try {
      const headers: Record<string, string> = { Authorization: `Bearer ${tokenStore.get() ?? ''}` };
      const last = h.lastId();
      if (last) headers['Last-Event-ID'] = last;
      const res = await fetch(`${API_URL}/events`, { headers, signal: conn.signal });
      // Signed out or member stopped: the other requests sign the user out; no retry.
      if (res.status === 401) return sessionEnded();
      // Store suspended: ask again in a minute, so a renewed store gets its live view back without a reload.
      if (res.status === 403 || res.status === 402) {
        delay = 60000;
        checkStopped();
      }
      // Too many streams or a full server: come back when the server says.
      const retry = Number(res.headers.get('Retry-After'));
      if ((res.status === 429 || res.status === 503) && retry > 0) atLeast = retry * 1000;
      if (!res.ok || !res.body) throw new Error(String(res.status));
      openedAt = Date.now();
      if (reconnecting && !h.lastId()) h.onGap();
      await read(res.body, h.onEvent);
    } catch {
      // A cut, a refused stream or a pause: handled below.
    } finally {
      offIdle();
      stop.removeEventListener('abort', onStop);
    }
    if (stop.aborted) return;
    reconnecting = true;
    // Paused because no tab is in view: wait for one, then resume from the last id at once.
    if (idle) continue;
    // Only a connection that stayed up a while proves the stream is healthy: one that opens
    // and closes at once (a proxy or a restarting API) is a failure like any other, so the
    // backoff grows and the pages start checking themselves instead of reconnecting forever.
    if (openedAt && Date.now() - openedAt >= 10_000) {
      failures = 0;
      delay = 1000;
    }
    h.onDown(++failures);
    await sleep(atLeast + jitter(delay), stop);
    delay = Math.min(delay * 2, 30000);
  }
}

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Node has no browser: a page that can be hidden, and a connection the test opens and closes.
const page = { visibilityState: 'visible', onChange: () => {}, addEventListener: (_: string, f: () => void) => (page.onChange = f), removeEventListener: () => {} };
class FakeStream {
  static CLOSED = 2;
  static all: FakeStream[] = [];
  readyState = 1;
  onmessage: ((e: { data: string; lastEventId: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public url: string) {
    FakeStream.all.push(this);
  }
  close() {
    this.readyState = 2;
  }
  say(event: string, id: string) {
    this.onmessage?.({ data: JSON.stringify({ event }), lastEventId: id });
  }
}
vi.stubGlobal('window', {});
vi.stubGlobal('document', page);
vi.stubGlobal('EventSource', FakeStream);

const { follow } = await import('../coco/live');
const latest = () => FakeStream.all[FakeStream.all.length - 1];

describe('a page that follows the store live', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeStream.all = [];
    page.visibilityState = 'visible';
  });
  afterEach(() => vi.useRealTimers());

  it('reads again only on a change, never while the connection is quiet', () => {
    const read = vi.fn();
    const stop = follow('', read, 1000);
    latest().say('hello', '5-0');
    vi.advanceTimersByTime(60_000);
    expect(read).not.toHaveBeenCalled();
    latest().say('changed', '6-0');
    expect(read).toHaveBeenCalledTimes(1);
    stop();
    expect(latest().readyState).toBe(2);
  });

  it('holds no connection while hidden, and asks for what it missed when it is back', () => {
    const stop = follow('', vi.fn(), 1000);
    latest().say('hello', '5-0');
    page.visibilityState = 'hidden';
    page.onChange();
    expect(latest().readyState).toBe(2);
    page.visibilityState = 'visible';
    page.onChange();
    expect(FakeStream.all).toHaveLength(2);
    expect(latest().url).toContain('since=5-0');
    stop();
  });

  it('looks by itself and tries again when the server refuses the connection', () => {
    const read = vi.fn();
    const stop = follow('/orders/OR-1', read, 1000);
    latest().close();
    latest().onerror?.();
    vi.advanceTimersByTime(3000);
    expect(read).toHaveBeenCalledTimes(3);
    vi.advanceTimersByTime(60_000);
    expect(FakeStream.all.length).toBeGreaterThan(1);
    stop();
  });
});

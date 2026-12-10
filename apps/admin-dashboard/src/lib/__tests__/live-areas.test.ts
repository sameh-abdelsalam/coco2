import { afterEach, expect, it, vi } from 'vitest';
import { announceAll, announceArea, areaOfEvent, followAreas, LIVE_GATHER_MS } from '@/lib/live-areas';

afterEach(() => vi.useRealTimers());

it('names the area of every live event', () => {
  expect(areaOfEvent('products.changed')).toBe('products');
  expect(areaOfEvent('order.updated')).toBe('orders');
  expect(areaOfEvent('inbox.message')).toBe('conversations');
  expect(areaOfEvent('notification.created')).toBe('notifications');
});

it('reads once for a burst, only for the followed areas, and stops when left', () => {
  vi.useFakeTimers();
  const read = vi.fn();
  const stop = followAreas(['products', 'meta'], read);
  for (let i = 0; i < 500; i++) announceArea('products'); // a bulk step
  announceArea('customers'); // not followed
  vi.advanceTimersByTime(LIVE_GATHER_MS);
  expect(read).toHaveBeenCalledTimes(1);
  announceArea('meta');
  vi.advanceTimersByTime(LIVE_GATHER_MS);
  expect(read).toHaveBeenCalledTimes(2);
  announceAll(); // the stream was down: every page checks
  vi.advanceTimersByTime(LIVE_GATHER_MS);
  expect(read).toHaveBeenCalledTimes(3);
  stop();
  announceArea('products');
  vi.advanceTimersByTime(LIVE_GATHER_MS);
  expect(read).toHaveBeenCalledTimes(3);
});

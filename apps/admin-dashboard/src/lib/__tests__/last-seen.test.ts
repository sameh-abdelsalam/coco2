// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { isFresh, remember, rememberAt, useLastSeen } from '@/lib/last-seen';
import { announceAll, announceArea, areasVersion, lastIdOf } from '@/lib/live-areas';

it('keeps an answer fresh until one of its areas changes', () => {
  rememberAt('k-fresh', 1, areasVersion(['carts']));
  expect(isFresh('k-fresh', ['carts'])).toBe(true);
  announceArea('orders'); // another area
  expect(isFresh('k-fresh', ['carts'])).toBe(true);
  announceArea('carts', 'c1');
  expect(lastIdOf('carts')).toBe('c1');
  expect(isFresh('k-fresh', ['carts'])).toBe(false);
});

it('counts everything old after a stream gap, and never fresh without areas or past its age', () => {
  rememberAt('k-gap', 1, areasVersion(['team']));
  announceAll();
  expect(isFresh('k-gap', ['team'])).toBe(false);
  remember('k-hand', 1);
  expect(isFresh('k-hand', ['team'])).toBe(false);
  rememberAt('k-none', 1, areasVersion([]));
  expect(isFresh('k-none', [])).toBe(false);
  rememberAt('k-age', 1, areasVersion(['meta']));
  expect(isFresh('k-age', ['meta'], 60_000)).toBe(true);
  expect(isFresh('k-age', ['meta'], -1)).toBe(false);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('reads again when maxAge passes while the screen stays open', async () => {
  vi.useFakeTimers();
  let reads = 0;
  const load = vi.fn(async () => ++reads);
  const { result } = renderHook(() => useLastSeen('k-aged', load, { areas: ['meta'], maxAge: 60_000 }));
  await act(async () => undefined);
  expect(result.current.data).toBe(1);
  await act(async () => vi.advanceTimersByTime(59_000));
  expect(load).toHaveBeenCalledTimes(1);
  await act(async () => vi.advanceTimersByTime(2_000));
  expect(load).toHaveBeenCalledTimes(2);
  expect(result.current.data).toBe(2);
});

it("never leaves another key's answer on screen when the new key fails", async () => {
  const load = vi.fn(async (key: string) => (key === 'k-bad' ? Promise.reject(new Error('x')) : key));
  const { result, rerender } = renderHook(({ k }) => useLastSeen(k, () => load(k)), { initialProps: { k: 'k-good' } });
  await act(async () => undefined);
  expect(result.current.data).toBe('k-good');
  rerender({ k: 'k-bad' });
  await act(async () => undefined);
  expect(result.current.data).toBeNull();
  expect(result.current.error).not.toBe('');
});

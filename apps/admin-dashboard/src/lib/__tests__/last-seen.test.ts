import { expect, it } from 'vitest';
import { isFresh, remember, rememberAt } from '@/lib/last-seen';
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

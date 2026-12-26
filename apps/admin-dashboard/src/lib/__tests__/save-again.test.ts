import { afterEach, expect, it, vi } from 'vitest';
import { api } from '@/lib/api/client';

// A save whose answer was lost may have been done: the same save again carries the same key, so the
// server never makes a second order.
afterEach(() => vi.unstubAllGlobals());

it('sends a lost save again under its own key, and a new save under a new one', async () => {
  const keys: string[] = [];
  const answers: (() => Promise<Response>)[] = [];
  vi.stubGlobal('fetch', (_: string, init: RequestInit) => {
    keys.push((init.headers as Record<string, string>)['Idempotency-Key']);
    return answers.shift()!();
  });
  const lost = () => Promise.reject(new TypeError('Failed to fetch'));
  const status =
    (code: number, body: unknown = {}) =>
    () =>
      Promise.resolve(new Response(JSON.stringify(body), { status: code }));
  const save = (name: string) => api('POST', '/admin/orders', { name }).catch(() => undefined);

  answers.push(lost, status(504), status(409, { code: 'in_progress' }), status(201), status(201));
  for (let i = 0; i < 5; i++) await save('a');
  expect(new Set(keys.slice(0, 4)).size).toBe(1); // until it is answered
  expect(keys[4]).not.toBe(keys[0]); // answered: the next one is a new order

  // On (lost), off (done), on again: the last one must run, not repeat the first answer.
  keys.length = 0;
  answers.push(lost, status(200), status(200));
  await save('on');
  await save('off');
  await save('on');
  expect(new Set(keys).size).toBe(3);
});

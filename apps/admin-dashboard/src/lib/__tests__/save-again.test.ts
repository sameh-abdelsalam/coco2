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
  const save = (name: string, path = '/admin/orders') => api('POST', path, { name }).catch(() => undefined);

  answers.push(lost, status(504), status(500), status(409, { code: 'in_progress' }), status(201), status(201));
  for (let i = 0; i < 6; i++) await save('a');
  expect(new Set(keys.slice(0, 5)).size).toBe(1); // until it is answered
  expect(keys[5]).not.toBe(keys[0]); // answered: the next one is a new order

  // A file of orders: the next line's answer does not forget the lost one.
  keys.length = 0;
  answers.push(lost, status(201), status(201));
  await save('line 1');
  await save('line 2');
  await save('line 1');
  expect(keys[2]).toBe(keys[0]);

  // Deleted, then made again: a new one.
  keys.length = 0;
  answers.push(lost, status(200), status(201));
  await save('b');
  await api('DELETE', '/admin/orders/1');
  await save('b');
  expect(keys[2]).not.toBe(keys[0]);

  // Show (lost), hide, show again: the last one must run, not repeat the first answer.
  keys.length = 0;
  answers.push(lost, status(200), status(200));
  await save('', '/admin/pages/1/show');
  await save('', '/admin/pages/1/hide');
  await save('', '/admin/pages/1/show');
  expect(new Set(keys).size).toBe(3);
});

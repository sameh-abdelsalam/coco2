import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { coco } from '../coco/client';

const answer = (status: number, body: unknown, headers = {}) => new Response(JSON.stringify(body), { status, headers });
const busy = () => answer(503, { code: 'busy' }, { 'Retry-After': '5' });
const send = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', send.mockReset());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const settle = async <T>(p: Promise<T>) => {
  const done = p.then(
    (value) => ({ value }),
    (error) => ({ error }),
  );
  await vi.advanceTimersByTimeAsync(10 * 60_000);
  return done;
};

test('a buyer in a rush waits and gets the order, never a «busy» message', async () => {
  for (let i = 0; i < 12; i++) send.mockResolvedValueOnce(busy());
  send.mockResolvedValueOnce(answer(201, { orderNumber: 'OR-1' }));
  expect(await settle(coco.post('/carts/1/checkout', {}))).toEqual({ value: { orderNumber: 'OR-1' } });
});

test('an order whose answer was lost is sent again (a cart makes one order)', async () => {
  send
    .mockRejectedValueOnce(new TypeError('cut'))
    .mockResolvedValueOnce(answer(502, null))
    .mockResolvedValueOnce(answer(201, { orderNumber: 'OR-1' }));
  expect(await settle(coco.post('/carts/1/checkout', {}))).toEqual({ value: { orderNumber: 'OR-1' } });
});

test('another new record is never sent twice after a lost answer', async () => {
  send.mockRejectedValue(new TypeError('cut'));
  expect(await settle(coco.post('/newsletter', {}))).toMatchObject({ error: { code: 'network' } });
  expect(send).toHaveBeenCalledTimes(1);
});

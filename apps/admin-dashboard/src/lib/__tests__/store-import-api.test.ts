import { beforeEach, expect, it, vi } from 'vitest';

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('@/lib/api/client', () => {
  class ApiError extends Error {
    code: string;
    constructor(_: number, code: string, message: string) {
      super(message);
      this.code = code;
    }
  }
  return { api, ApiError };
});

import { ApiError } from '@/lib/api/client';
import { readStore } from '@/lib/api/store-import-api';

const product = (name: string) => ({ name, link: `https://old.test/${name}`, pictures: [], variants: [{ price: 1, stock: 1 }] });
const answer = (names: string[], todo: string[] = [], missed = 0) => ({
  data: { platform: 'pages', label: 'X', url: 'https://old.test', currency: 'EGP', products: names.map(product), todo, missed },
});
const go = () => readStore('old.test', () => {}, new AbortController().signal);

beforeEach(() => void api.mockReset());

it('reads every part, once, and follows the parts it is told of', async () => {
  api
    .mockResolvedValueOnce(answer(['a'], ['2']))
    .mockResolvedValueOnce(answer(['a', 'b'], ['3']))
    .mockResolvedValueOnce(answer([], ['4']))
    .mockResolvedValueOnce(answer(['c']));
  const got = await go();
  expect(got.products.map((p) => p.name)).toEqual(['a', 'b', 'c']);
  expect(got.missed).toBe(0);
  expect(api.mock.calls.map((c) => c[2].task)).toEqual([undefined, '2', '3', '4']);
});

it('ends when a website answers every page with the same products', async () => {
  api.mockResolvedValue(answer(['a'], ['again']));
  expect((await go()).products).toHaveLength(1);
  expect(api).toHaveBeenCalledTimes(2);
});

it('tries a failed part again, then goes on and says something is missing', async () => {
  api
    .mockResolvedValueOnce(answer([], ['1', '2', '3']))
    .mockRejectedValueOnce(new ApiError(422, 'store_unreadable', 'slow'))
    .mockResolvedValueOnce(answer(['a']))
    .mockRejectedValueOnce(new ApiError(422, 'store_unreadable', 'slow'))
    .mockRejectedValueOnce(new ApiError(422, 'store_unreadable', 'slow'))
    .mockResolvedValueOnce(answer(['c'], [], 2));
  const got = await go();
  expect(got.products.map((p) => p.name)).toEqual(['a', 'c']);
  expect(got.missed).toBe(3); // a part that failed twice, and two products inside a read part
});

it('keeps what was read when the website starts refusing, and asks it nothing more', async () => {
  api.mockResolvedValueOnce(answer(['a'], ['1', '2', '3'])).mockRejectedValueOnce(new ApiError(422, 'store_blocked', 'no'));
  const got = await go();
  expect(got.products).toHaveLength(1);
  expect(got.missed).toBe(3);
  expect(api).toHaveBeenCalledTimes(2);
});

it('a store that does not open at all is an error', async () => {
  api.mockRejectedValueOnce(new ApiError(422, 'store_blocked', 'no'));
  await expect(go()).rejects.toThrow('no');
});

import { beforeEach, expect, it, vi } from 'vitest';

const get = vi.hoisted(() => vi.fn());
vi.mock('../coco/client', () => ({
  coco: { get },
  liveUrl: () => '',
  CocoError: class extends Error {},
}));

const TOTAL = 250;
const product = (n: number) => ({ id: `p${n}` });

beforeEach(() => {
  vi.resetModules();
  get.mockReset().mockImplementation(async (path: string) => {
    if (path === '/config') return { store: { name: 's' } };
    if (path === '/categories') return { data: [] };
    const one = /^\/products\/(.+)$/.exec(path);
    if (one) return { id: one[1] };
    const n = Number(/page=(\d+)/.exec(path)![1]);
    const data = Array.from({ length: Math.min(100, TOTAL - (n - 1) * 100) }, (_, i) => product((n - 1) * 100 + i));
    return { data, page: n, limit: 100, total: TOTAL };
  });
});

it('opens a home page with the first products and adds the rest behind it', async () => {
  const { loadStoreData, apiProducts } = await import('../coco/store-data');
  await loadStoreData('/');
  expect(apiProducts()).toHaveLength(100);
  await vi.waitFor(() => expect(apiProducts()).toHaveLength(TOTAL));
});

it('opens a product from the end of the catalog at once', async () => {
  const { loadStoreData, apiProducts } = await import('../coco/store-data');
  await loadStoreData('/product/p240');
  expect(apiProducts().some((p) => p.id === 'p240')).toBe(true);
  await vi.waitFor(() => expect(apiProducts()).toHaveLength(TOTAL));
});

it('reads every product for a page that lists them, and on a refresh', async () => {
  const { loadStoreData, apiProducts } = await import('../coco/store-data');
  await loadStoreData('/category/c1');
  expect(apiProducts()).toHaveLength(TOTAL);
  await loadStoreData();
  expect(apiProducts()).toHaveLength(TOTAL);
});

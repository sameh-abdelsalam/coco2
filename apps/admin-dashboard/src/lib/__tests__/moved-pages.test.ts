import { expect, it } from 'vitest';
import { movedTo } from '@/components/layout/moved-pages';

it('sends an old address to its settings page, and leaves the rest', () => {
  expect(movedTo('/payments/', '')).toBe('/settings/cod');
  expect(movedTo('/shipping', '?q=SH-1001')).toBe('/settings/shipping?q=SH-1001');
  expect(movedTo('/channels', '?platform=tiktok')).toBe('/settings/platforms?platform=tiktok');
  expect(movedTo('/products', '?view=settings')).toBe('/settings/stock');
  for (const [path, search] of [
    ['/products', ''],
    ['/shipping/new', ''],
    ['/settings/store', ''],
    ['/customers', '?view=newsletter'],
  ])
    expect(movedTo(path, search), path).toBeUndefined();
});

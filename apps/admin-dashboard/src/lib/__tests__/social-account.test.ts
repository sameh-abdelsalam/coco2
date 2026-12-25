import { expect, it } from 'vitest';
import { isSocialAccount } from '@/lib/social-account';

it('takes a name or an address on the same platform only', () => {
  for (const v of ['', '@yourstore', 'your.store', 'facebook.com/yourstore', 'https://www.facebook.com/yourstore?x=1', 'm.facebook.com/a'])
    expect(isSocialAccount('facebook', v), v).toBe(true);
  for (const v of ['javascript:alert(1)', 'https://evil.com/facebook.com/x', 'https://facebook.com', 'my store', 'instagram.com/x'])
    expect(isSocialAccount('facebook', v), v).toBe(false);
  expect(isSocialAccount('tiktok', 'https://www.tiktok.com/@yourstore')).toBe(true);
});

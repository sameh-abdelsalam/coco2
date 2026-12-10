import { expect, it } from 'vitest';
import { isAppFailure } from '@/lib/unexpected-error';

const origin = 'https://dashboard.cocoorders.com';

it('tells only the dashboard own failures', () => {
  expect(isAppFailure({ message: 'ResizeObserver loop completed with undelivered notifications.', filename: `${origin}/x` }, origin)).toBe(false);
  expect(isAppFailure({ message: 'Script error.' }, origin)).toBe(false);
  expect(isAppFailure({ message: 'boom', filename: 'chrome-extension://abc/content.js' }, origin)).toBe(false);
  expect(isAppFailure({ reason: Object.assign(new Error('aborted'), { name: 'AbortError' }) }, origin)).toBe(false);
  expect(isAppFailure({ message: 'x is undefined', filename: `${origin}/assets/index.js` }, origin)).toBe(true);
  expect(isAppFailure({ reason: new Error('failed') }, origin)).toBe(true);
});

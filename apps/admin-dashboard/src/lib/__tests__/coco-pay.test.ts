import { describe, expect, it } from 'vitest';
import { phoneBlock, shownAccounts, startSteps } from '@/lib/coco-pay';
import { deviceProblems, type PayDevice } from '@/lib/api/pay-gateway-api';
import type { Integration } from '@/lib/integrations-store';

const now = Date.parse('2026-12-04T12:00:00Z');
const dev = (p: Partial<PayDevice>): PayDevice => ({
  id: 'd',
  name: 'p',
  createdAt: '2026-12-04T10:00:00Z',
  lastSeenAt: '2026-12-04T11:50:00Z',
  appVersion: '1',
  sms: true,
  senders: 2,
  waiting: 0,
  ...p,
});
const app = (installed: boolean, enabled: boolean, settings: Integration['settings'] = {}) =>
  ({ id: 'coco_pay', kind: 'payment', installed, enabled, settings }) as unknown as Integration;

describe('CoCo Pay', () => {
  it('marks each start step from the store itself', () => {
    const done = (a: Integration, devices: PayDevice[], confirmed = false) =>
      startSteps(a, devices, confirmed)
        .filter((s) => s.done)
        .map((s) => s.id);
    expect(done(app(false, false), [])).toEqual([]);
    expect(done(app(true, true, { accounts: [' '] }), [])).toEqual(['install']); // on without a way to transfer is not on for customers
    expect(done(app(true, false, { accounts: ['01012345678'] }), [dev({ senders: 0 })])).toEqual(['install', 'phone']);
    expect(done(app(true, true, { accounts: ['01012345678'] }), [dev({})], true)).toEqual(['install', 'phone', 'app', 'accounts', 'trial']);
  });

  it('shows the customer only the ways that are not hidden', () => {
    expect(shownAccounts({ accounts: ['01012345678', 'name@bank', ''], hiddenAccounts: ['name@bank'] })).toEqual(['01012345678']);
  });

  it('names the one thing that stops the confirming, and nothing while one phone works', () => {
    const silent = { lastSeenAt: '2026-12-04T10:30:00Z' };
    expect(phoneBlock([dev({})], now)).toBeUndefined();
    expect(phoneBlock([dev({ sms: false }), dev({ id: 'e' })], now)).toBeUndefined();
    expect(phoneBlock([], now)).toContain('اربط هاتفًا');
    expect(phoneBlock([dev(silent)], now)).toContain('ساعة');
    expect(phoneBlock([dev({ senders: 0 })], now)).toContain('لم تُختر جهات الرسائل');
    expect(phoneBlock([dev({ sms: false })], now)).toMatch(/صلاحية.*واسمح بها\.$/);
    // Linked a minute ago, nothing set up: both steps at once, and never «link a phone».
    expect(phoneBlock([dev({ sms: false, senders: 0 })], now)).toMatch(/صلاحية.*ثم اختر جهات الرسائل/);
    // The phone that was set up went silent: a second one left half set up does not hide it.
    expect(phoneBlock([dev({ id: 'e', sms: false, senders: 0 }), dev(silent)], now)).toContain('ساعة');
    // None was set up: the nearest to ready speaks.
    expect(phoneBlock([dev({ sms: false, senders: 0 }), dev({ id: 'e', senders: 0 })], now)).toContain('لم تُختر جهات الرسائل');
  });

  it('names what each phone needs', () => {
    expect(deviceProblems(dev({}))).toEqual([]);
    expect(deviceProblems(dev({ sms: false, senders: 0, waiting: 3 }))).toHaveLength(2);
    expect(deviceProblems(dev({ senders: 0 }))).toHaveLength(1);
  });
});

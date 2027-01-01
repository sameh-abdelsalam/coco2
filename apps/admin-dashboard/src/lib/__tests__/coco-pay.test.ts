import { describe, expect, it } from 'vitest';
import { phoneBlock, showsMethods, startSteps } from '@/lib/coco-pay';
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
const ch = (id: string, installed: boolean, enabled: boolean) => ({ id, kind: 'payment', installed, enabled, settings: {} }) as unknown as Integration;

describe('CoCo Pay', () => {
  it('marks each start step from the store itself', () => {
    const wallet = (enabled: boolean, accounts: string[]) => ({ ...ch('vodafone_cash', true, enabled), settings: { accounts } });
    const done = (channels: Integration[], devices: PayDevice[], confirmed = false) =>
      startSteps(channels, devices, confirmed)
        .filter((s) => s.done)
        .map((s) => s.id);
    expect(done([wallet(true, [' '])], [])).toEqual([]); // on without a number is not on for customers
    expect(done([wallet(false, ['01012345678'])], [dev({ senders: 0 })])).toEqual(['phone', 'accounts']);
    expect(done([wallet(true, ['01012345678'])], [dev({})])).not.toContain('trial');
    expect(done([wallet(true, ['01012345678'])], [dev({})], true)).toEqual(['phone', 'app', 'accounts', 'on', 'trial']);
  });

  it('shows the methods only once a phone is linked, or while one is on', () => {
    const off = [ch('vodafone_cash', true, false), ch('instapay', true, false)];
    expect(showsMethods(off, [])).toBe(false);
    expect(showsMethods(off, [dev({ senders: 0 })])).toBe(true);
    expect(showsMethods([ch('vodafone_cash', true, true)], [])).toBe(true);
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

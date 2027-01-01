import { describe, expect, it } from 'vitest';
import { phoneReady, phoneWarnings, showsMethods, startSteps } from '@/lib/coco-pay';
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
  battery: true,
  senders: 2,
  waiting: 0,
  ...p,
});
const ch = (id: string, installed: boolean, enabled: boolean) => ({ id, kind: 'payment', installed, enabled, settings: {} }) as unknown as Integration;

describe('CoCo Pay', () => {
  it('is ready with one phone that reads, has senders and was seen within the hour', () => {
    expect(phoneReady([], now)).toBe(false);
    expect(phoneReady([dev({ senders: 0 })], now)).toBe(false);
    expect(phoneReady([dev({ sms: false })], now)).toBe(false);
    expect(phoneReady([dev({ lastSeenAt: '2026-12-04T10:30:00Z' })], now)).toBe(false);
    expect(phoneReady([dev({})], now)).toBe(true);
    expect(phoneReady([dev({ sms: false }), dev({ id: 'e' })], now)).toBe(true);
  });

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

  it('says what stops the confirming, and nothing while one phone works', () => {
    expect(phoneWarnings([dev({})], now)).toEqual([]);
    expect(phoneWarnings([], now)[0]).toContain('لا يوجد هاتف');
    expect(phoneWarnings([dev({ lastSeenAt: '2026-12-04T10:30:00Z' })], now)[0]).toContain('ساعة');
    expect(phoneWarnings([dev({ sms: false })], now)[0]).toContain('صلاحية');
    expect(phoneWarnings([dev({ sms: false }), dev({ id: 'e' })], now)).toEqual([]);
  });

  it('names what each phone needs', () => {
    expect(deviceProblems(dev({}))).toEqual([]);
    expect(deviceProblems(dev({ sms: false, battery: false, senders: 0, waiting: 3 }))).toHaveLength(3);
    expect(deviceProblems(dev({ senders: 0 }))).toHaveLength(1);
  });
});

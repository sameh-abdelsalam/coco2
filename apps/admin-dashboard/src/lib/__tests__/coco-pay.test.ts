import { describe, expect, it } from 'vitest';
import { phoneReady, phoneWarnings, showsMethods, startSteps } from '@/lib/coco-pay';
import type { PayDevice } from '@/lib/api/pay-gateway-api';
import type { Integration } from '@/lib/integrations-store';

const now = Date.parse('2026-12-04T12:00:00Z');
const dev = (p: Partial<PayDevice>): PayDevice => ({
  id: 'd',
  name: 'p',
  userName: 'u',
  lastSeenAt: '2026-12-04T11:50:00Z',
  revoked: false,
  setupAt: '2026-12-04T10:00:00Z',
  ...p,
});
const ch = (id: string, installed: boolean, enabled: boolean) => ({ id, kind: 'payment', installed, enabled, settings: {} }) as unknown as Integration;

describe('CoCo Pay', () => {
  it('needs a linked phone with its setup finished', () => {
    expect(phoneReady([], now)).toBe(false);
    expect(phoneReady([dev({ setupAt: null })], now)).toBe(false);
    expect(phoneReady([dev({ revoked: true })], now)).toBe(false);
    expect(phoneReady([dev({})], now)).toBe(true);
  });

  it('is not ready when the only phone cannot read transfers', () => {
    expect(phoneReady([dev({ health: { permissions: { sms: false } } })], now)).toBe(false);
    expect(phoneReady([dev({ health: { serviceRunning: false } })], now)).toBe(false);
    expect(phoneReady([dev({ lastSeenAt: '2026-12-04T10:30:00Z' })], now)).toBe(false);
    expect(phoneReady([dev({ health: { serviceRunning: false } }), dev({ id: 'e' })], now)).toBe(true);
  });

  it('marks each start step from the store itself', () => {
    const wallet = (enabled: boolean, accounts: string[]) => ({ ...ch('vodafone_cash', true, enabled), settings: { accounts } });
    const done = (channels: Integration[], devices: PayDevice[]) =>
      startSteps(channels, devices)
        .filter((s) => s.done)
        .map((s) => s.id);
    expect(done([wallet(true, [' '])], [])).toEqual([]); // on without a number is not on for customers
    expect(done([wallet(false, ['01012345678'])], [dev({ setupAt: null })])).toEqual(['phone', 'accounts']);
    expect(done([wallet(false, [])], [dev({ revoked: true, confirmed: true })])).toEqual([]);
    expect(done([wallet(true, ['01012345678'])], [dev({ confirmed: true })])).toEqual(['phone', 'app', 'accounts', 'on', 'trial']);
    // A message the phone read that paid no order is not a trial.
    expect(done([wallet(true, ['01012345678'])], [dev({ health: { lastReceiptAt: '2026-12-04T11:00:00Z' } })])).not.toContain('trial');
  });

  it('shows the methods only once a phone is linked, or while one is on', () => {
    const off = [ch('vodafone_cash', true, false), ch('instapay', true, false)];
    expect(showsMethods(off, [])).toBe(false);
    expect(showsMethods(off, [dev({ revoked: true })])).toBe(false);
    expect(showsMethods(off, [dev({ setupAt: null })])).toBe(true);
    expect(showsMethods([ch('vodafone_cash', true, true)], [])).toBe(true);
  });

  it('warns about a silent phone, a closed permission and a stopped reader', () => {
    expect(phoneWarnings([dev({})], now)).toEqual([]);
    expect(phoneWarnings([], now)).toHaveLength(1);
    expect(phoneWarnings([dev({ lastSeenAt: '2026-12-04T10:30:00Z' })], now)).toHaveLength(1);
    expect(phoneWarnings([dev({ health: { permissions: { sms: false }, serviceRunning: false } })], now)).toHaveLength(2);
    // A second working phone confirms transfers, so the broken one alone raises no warning.
    expect(phoneWarnings([dev({ health: { permissions: { sms: false }, serviceRunning: false } }), dev({ id: 'e' })], now)).toEqual([]);
  });
});

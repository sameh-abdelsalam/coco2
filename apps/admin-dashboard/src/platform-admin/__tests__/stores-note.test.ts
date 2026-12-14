import { describe, expect, it } from 'vitest';
import { shortStoreName } from '../cells';
import { storeState, subscribeNote } from '../StoresPage';

describe('subscribeNote', () => {
  it('never promises a blocked or stopped store returns by activating a plan', () => {
    expect(subscribeNote('blocked')).toContain('يبقى المتجر محظورًا');
    expect(subscribeNote('suspended')).toContain('يبقى المتجر متوقفًا');
    expect(subscribeNote('active')).toContain('يعود المتجر للعمل فورًا');
  });
});

describe('storeState', () => {
  const now = Date.parse('2026-12-14T12:00:00Z');
  const state = (status: 'active' | 'suspended' | 'blocked', subscribed: boolean, paidUntil: string | null) => storeState({ status, subscribed, paidUntil }, now);
  it('tells a platform stop from an end: ended for 3 days after the subscription ends, then closed', () => {
    expect(state('active', true, '2027-01-01T00:00:00Z')).toBe('يعمل');
    expect(state('active', false, '2026-12-13T12:00:00Z')).toBe('منتهي');
    expect(state('active', false, '2026-12-11T12:00:00Z')).toBe('مغلق');
    expect(state('active', false, null)).toBe('منتهي');
    expect(state('suspended', true, '2027-01-01T00:00:00Z')).toBe('متوقف');
    expect(state('suspended', false, '2026-12-01T00:00:00Z')).toBe('متوقف');
    expect(state('blocked', true, '2027-01-01T00:00:00Z')).toBe('محظور');
  });
});

describe('shortStoreName', () => {
  it('keeps the first two words, with no dots', () => {
    expect(shortStoreName(' متجر  الهدى للملابس الجاهزة ')).toBe('متجر الهدى');
    expect(shortStoreName('كوكو')).toBe('كوكو');
  });
});

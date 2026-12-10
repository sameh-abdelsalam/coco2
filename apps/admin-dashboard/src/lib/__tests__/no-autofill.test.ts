// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { blockAutofill } from '../no-autofill';

describe('no autofill inside the dashboard', () => {
  it('turns autofill off, keeps SMS codes, and stops saved passwords', () => {
    const make = (type: string, auto?: string) => {
      const el = document.createElement('input');
      el.type = type;
      if (auto) el.setAttribute('autocomplete', auto);
      blockAutofill(el);
      return el.getAttribute('autocomplete');
    };
    expect(make('email', 'email')).toBe('off');
    expect(make('text')).toBe('off');
    expect(make('password', 'current-password')).toBe('new-password');
    expect(make('text', 'one-time-code')).toBe('one-time-code');
  });
});

import { expect, it } from 'vitest';
import { followSaved } from '@/lib/follow-saved';

it('keeps what the merchant changed and follows the rest', () => {
  const was = { s: { name: 'a', rates: { cairo: { price: 50 }, giza: { price: 60 } }, list: [1] } };
  const now = { s: { name: 'a', rates: { cairo: { price: 55 }, giza: { price: 60 } }, list: [1, 2] } };
  const draft = { s: { name: 'b', rates: { cairo: { price: 50 }, giza: { price: 70 } }, list: [1] } };
  expect(followSaved(draft, was, now)).toEqual({ s: { name: 'b', rates: { cairo: { price: 55 }, giza: { price: 70 } }, list: [1, 2] } });
});

it('an untouched draft follows whatever the order of its keys, and a cleared value stays cleared', () => {
  const now = { a: 2, b: 2 };
  expect(followSaved({ b: 1, a: 1 }, { a: 1, b: 1 }, now)).toBe(now);
  expect(followSaved<{ a?: number; b: number }>({ a: undefined, b: 1 }, { a: 1, b: 1 }, now)).toEqual({ a: undefined, b: 2 });
});

import { describe, expect, it } from 'vitest';
import { damagedUnitCost } from '@/components/damaged/CreateDamagedPage';

describe('damagedUnitCost', () => {
  it('uses the typed cost, else the purchase price, else zero (which the form refuses)', () => {
    expect(damagedUnitCost(80, 100)).toBe(80);
    expect(damagedUnitCost(undefined, 100)).toBe(100);
    expect(damagedUnitCost(undefined, undefined)).toBe(0);
    expect(damagedUnitCost(0, 100)).toBe(0);
  });
});

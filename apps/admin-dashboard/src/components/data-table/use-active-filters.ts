import { useMemo } from 'react';

export interface FilterDescriptor {
  key: string;
  value: unknown;
  /** The value the page starts with. A filter equal to its default is not "active". */
  defaultValue: unknown;
  isDefault?: (value: unknown) => boolean;
}

const isBlank = (v: unknown) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

/** Values as filters hold them: primitives, arrays and plain objects compare by content. */
const same = (a: unknown, b: unknown): boolean => {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => same(v, b[i]));
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const ka = Object.keys(a as object);
    const kb = Object.keys(b as object);
    return ka.length === kb.length && ka.every((k) => same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
  }
  return false;
};

/**
 * Detects user-applied filters. Defaults (for example the "today" period or the
 * default sort) never count. Empty strings are treated as equal to an empty default.
 */
export function useActiveFilters(filters: FilterDescriptor[]) {
  return useMemo(() => {
    const activeKeys = filters
      .filter((f) => {
        if (f.isDefault) return !f.isDefault(f.value);
        if (isBlank(f.value) && isBlank(f.defaultValue)) return false;
        return !same(f.value, f.defaultValue);
      })
      .map((f) => f.key);
    return { activeKeys, activeCount: activeKeys.length, hasActive: activeKeys.length > 0 };
  }, [filters]);
}

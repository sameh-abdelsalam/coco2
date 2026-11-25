import { useMemo } from 'react';

export interface FilterDescriptor {
  key: string;
  value: unknown;
  /** The value the page starts with. A filter equal to its default is not "active". */
  defaultValue: unknown;
  isDefault?: (value: unknown) => boolean;
}

const isBlank = (v: unknown) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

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
        return f.value !== f.defaultValue;
      })
      .map((f) => f.key);
    return { activeKeys, activeCount: activeKeys.length, hasActive: activeKeys.length > 0 };
  }, [filters]);
}

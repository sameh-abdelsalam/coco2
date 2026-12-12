import { describe, expect, it } from 'vitest';
import { escapeCell } from '@/components/data-table/export-csv';

describe('escapeCell', () => {
  it('never lets typed text run as an Excel formula', () => {
    expect(escapeCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(escapeCell('+201')).toBe("'+201");
    expect(escapeCell('@cmd')).toBe("'@cmd");
    expect(escapeCell('  =cmd')).toBe("'  =cmd");
    expect(escapeCell('\t+cmd')).toBe("'\t+cmd");
  });
  it('keeps numbers and ordinary text as they are', () => {
    expect(escapeCell(-50)).toBe('-50');
    expect(escapeCell('01012345678')).toBe('01012345678');
    expect(escapeCell('أحمد, القاهرة')).toBe('"أحمد, القاهرة"');
  });
});

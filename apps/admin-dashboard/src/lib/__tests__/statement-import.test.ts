import { describe, expect, it } from 'vitest';
import { readStatementRows } from '@/components/collections/statement-import';

const row = (tracking: string, amount: string, fees = '') => ({
  'رقم الشحنة': tracking,
  'المبلغ المحصل': amount,
  الرسوم: fees,
  المرجع: '',
});

describe('readStatementRows', () => {
  it('reads a normal statement row', () => {
    expect(readStatementRows([row('AWB1', '1250', '45')])[0].value).toEqual({ tracking: 'AWB1', amount: 1250, fees: 45, ref: '' });
  });

  it('refuses the same shipment twice in one statement', () => {
    const rows = readStatementRows([row('AWB1', '500'), row('AWB1', '500')]);
    expect(rows[0].error).toBeUndefined();
    expect(rows[1].error).toContain('مكرر');
  });

  it('refuses negative amounts and fees', () => {
    expect(readStatementRows([row('AWB1', '-500')])[0].error).toContain('بالسالب');
    expect(readStatementRows([row('AWB1', '500', '-45')])[0].error).toContain('بالسالب');
  });

  it('refuses a row that settles nothing, but allows net-zero fees', () => {
    expect(readStatementRows([row('AWB1', '0', '0')])[0].error).toBeTruthy();
    expect(readStatementRows([row('AWB1', '0', '60')])[0].error).toBeUndefined();
  });
});

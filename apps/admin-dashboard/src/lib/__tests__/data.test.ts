import { describe, expect, it } from 'vitest';
import { cellNumber, csvRecords, latinDigits, parseCsv } from '@/lib/csv';
import { formatOrderDate, parseOrderDate } from '@/lib/order-dates';
import { formatTwoPartName } from '@/lib/names';
import { isPaymentReceived } from '@/lib/payment-status';

describe('csv import', () => {
  it('reads Arabic digits as English ones', () => expect(latinDigits('٠١٢٣٤٥٦٧٨٩')).toBe('0123456789'));
  it('handles quotes, doubled quotes and commas inside cells', () =>
    expect(parseCsv('a,b\n"x, y","he said ""hi"""\n')).toEqual([
      ['a', 'b'],
      ['x, y', 'he said "hi"'],
    ]));
  it('detects semicolon and tab files and drops empty lines', () => {
    expect(parseCsv('a;b\n1;2\n\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
    expect(parseCsv('a\tb\r\n1\t2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });
  it('strips the byte order mark and fills missing cells', () => expect(csvRecords('﻿name,price\nshirt').records).toEqual([{ name: 'shirt', price: '' }]));
  it('reads money cells', () => {
    expect(cellNumber('1,250 ج.م')).toBe(1250);
    expect(cellNumber('99.5 EGP')).toBe(99.5);
    expect(cellNumber('99,5')).toBe(99.5);
    expect(cellNumber('٩٩٫٥')).toBe(99.5);
    expect(cellNumber('1,250,50')).toBe(1250.5);
    expect(cellNumber('')).toBeNaN();
    expect(cellNumber('abc')).toBeNaN();
    expect(cellNumber('0x10')).toBeNaN();
    expect(cellNumber('1e3')).toBeNaN();
  });
  it('counts separators outside quotes only', () =>
    expect(parseCsv('"a,b,c";d\n1;2')).toEqual([
      ['a,b,c', 'd'],
      ['1', '2'],
    ]));
  it('keeps repeated headers as their own columns', () =>
    expect(csvRecords('الهاتف,الهاتف\n010,011')).toEqual({ headers: ['الهاتف', 'الهاتف (2)'], records: [{ الهاتف: '010', 'الهاتف (2)': '011' }] }));
});

describe('order dates on the Cairo clock', () => {
  it('round-trips a winter and a summer moment', () => {
    for (const text of ['2026/01/15 09:05', '2026/07/15 23:59']) expect(formatOrderDate(parseOrderDate(text)!)).toBe(text);
  });
  it('is Cairo time, not the device time', () => expect(parseOrderDate('2026/01/15 02:00')!.toISOString()).toBe('2026-01-15T00:00:00.000Z'));
  it('rejects text that is not a date', () => expect(parseOrderDate('yesterday')).toBeUndefined());
  it('rejects a day or time that does not exist', () => {
    expect(parseOrderDate('2026/13/40 10:00')).toBeUndefined();
    expect(parseOrderDate('2026/02/31 10:00')).toBeUndefined();
    expect(parseOrderDate('2026/12/10 25:00')).toBeUndefined();
  });
});

describe('names and payment', () => {
  it('keeps compound names whole', () => {
    expect(formatTwoPartName('محمد عبد الرحمن أحمد علي')).toBe('محمد علي');
    expect(formatTwoPartName('عبد الله محمد')).toBe('عبد الله محمد');
    expect(formatTwoPartName('')).toBe('');
  });
  it('only paid and courier-collected count as received', () => {
    expect(isPaymentReceived('paid')).toBe(true);
    expect(isPaymentReceived('collected_by_courier')).toBe(true);
    expect(isPaymentReceived('pending')).toBe(false);
  });
});

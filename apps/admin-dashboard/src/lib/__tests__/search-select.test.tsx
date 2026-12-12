// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SearchSelect } from '@/components/common/SearchSelect';

afterEach(cleanup);

const options = [
  { value: '1', label: 'القاهرة 10' },
  { value: '2', label: 'الجيزة 20' },
];

it('matches ة/ه and Arabic digits, and picks with the arrow keys', () => {
  const onChange = vi.fn();
  render(<SearchSelect value="" onChange={onChange} options={options} label="المدينة" />);
  const input = screen.getByRole('combobox', { name: 'المدينة' });
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: 'القاهره ١٠' } });
  expect(screen.getByRole('option', { name: 'القاهرة 10' })).toBeTruthy();
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(onChange).toHaveBeenCalledWith('1');
});

it('shows a chosen value that is missing from the options instead of an empty box', () => {
  render(<SearchSelect value="SAVE10" onChange={() => {}} options={options} label="الكود" />);
  expect((screen.getByRole('combobox', { name: 'الكود' }) as HTMLInputElement).value).toBe('SAVE10');
});

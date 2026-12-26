// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { StatusChanger } from '@/components/data-table/status-changer';

afterEach(cleanup);

it.each([
  ['bg-[var(--c-brand)]', 'text-[var(--c-on-brand)]'],
  ['bg-[var(--c-text)]', 'text-[var(--c-surface)]'],
  ['bg-rose-600', 'text-white'],
])('a choice filled with %s keeps its name readable in both looks', (solid, text) => {
  render(<StatusChanger title="شركة الشحن" options={[{ id: 'a', label: 'شركة', solid }]} value="a" onChange={() => {}} />);
  expect(screen.getByRole('radio').classList.contains(text)).toBe(true);
});

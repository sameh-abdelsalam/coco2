// @vitest-environment jsdom
import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DataTable } from '@/components/data-table/data-table';

afterEach(cleanup);

const table = (rows: string[], plain = false) => (
  <DataTable plain={plain}>
    <thead>
      <tr>
        <th>
          <input type="checkbox" aria-label="تحديد الكل" />
        </th>
        {['الصورة', 'المنتج', 'السعر', 'إجراءات'].map((h) => (
          <th key={h}>{h}</th>
        ))}
      </tr>
    </thead>
    <tbody>
      {rows.map((r) => (
        <tr key={r}>
          <td>x</td>
          <td>img</td>
          <td>{r}</td>
          <td>{r} price</td>
          <td>
            <button>edit</button>
          </td>
        </tr>
      ))}
      <tr>
        <td colSpan={5}>details</td>
      </tr>
    </tbody>
  </DataTable>
);

it('writes on every cell its title and its place in the phone card, on rows added later too', async () => {
  const { rerender } = render(table(['A']));
  const places = () => [...screen.getByText('A').closest('tr')!.cells].map((c) => c.dataset.cell);
  expect(places()).toEqual(['pick', 'picture', 'head', 'field', 'actions']);
  expect(screen.getByText('A price').dataset.label).toBe('السعر');
  expect(screen.getByText('A price').hasAttribute('data-wide')).toBe(true); // alone on its line
  expect(screen.getByText('edit').closest('td')!.hasAttribute('data-wide')).toBe(true); // words: a line of its own
  expect(screen.getByText('details').dataset.cell).toBeUndefined();
  rerender(table(['A', 'B']));
  await waitFor(() => expect(screen.getByText('B price').dataset.label).toBe('السعر'));
});

it('takes the title from the column marked with data-title', () => {
  render(
    <DataTable>
      <thead>
        <tr>
          <th>الوقت</th>
          <th data-title>النوع</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>8 AM</td>
          <td>تأكيد</td>
        </tr>
      </tbody>
    </DataTable>,
  );
  expect(screen.getByText('تأكيد').dataset.cell).toBe('head');
  expect(screen.getByText('8 AM').dataset.cell).toBe('field');
});

it('on a phone a held card is chosen, then a tap chooses another and opens nothing', () => {
  vi.useFakeTimers();
  const open = vi.fn();
  const List = () => {
    const [on, setOn] = useState<string[]>([]);
    return (
      <DataTable chosen={on.length}>
        <thead>
          <tr>
            <th>
              <input type="checkbox" readOnly checked={false} />
            </th>
            <th>الاسم</th>
          </tr>
        </thead>
        <tbody>
          {['A', 'B'].map((r) => (
            <tr key={r}>
              <td>
                <input type="checkbox" aria-label={r} checked={on.includes(r)} onChange={() => setOn(on.includes(r) ? on.filter((x) => x !== r) : [...on, r])} />
              </td>
              <td>
                <button onClick={open}>open {r}</button>
              </td>
            </tr>
          ))}
        </tbody>
      </DataTable>
    );
  };
  render(<List />);
  const chosen = () => ['A', 'B'].filter((r) => (screen.getByLabelText(r) as HTMLInputElement).checked);
  const hold = (r: string, ms: number) => {
    const b = screen.getByText(`open ${r}`);
    fireEvent.pointerDown(b, { button: 0 });
    act(() => void vi.advanceTimersByTime(ms));
    fireEvent.pointerUp(b);
    fireEvent.click(b);
  };
  hold('A', 600); // a computer: nothing is held
  expect(chosen()).toEqual([]);
  expect(open).toHaveBeenCalledTimes(1);
  vi.stubGlobal('innerWidth', 375);
  hold('A', 100);
  expect(open).toHaveBeenCalledTimes(2);
  hold('A', 600);
  expect(chosen()).toEqual(['A']);
  hold('B', 100);
  expect(chosen()).toEqual(['A', 'B']);
  hold('A', 100);
  hold('B', 100);
  expect(chosen()).toEqual([]);
  expect(open).toHaveBeenCalledTimes(2);
  hold('B', 100);
  expect(open).toHaveBeenCalledTimes(3);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

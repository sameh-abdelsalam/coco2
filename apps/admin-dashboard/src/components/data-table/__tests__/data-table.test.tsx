// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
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

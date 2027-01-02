// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it } from 'vitest';
import { useActivePage } from '@/hooks/use-active-page';

const at = (path: string) =>
  renderHook(() => useActivePage(), {
    wrapper: ({ children }) => <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>,
  }).result.current;

it('decodes record ids and never treats new as one', () => {
  expect(at('/orders/a%20b')).toMatchObject({ activePage: 'orders/details', detailsId: 'a b' });
  expect(at('/orders/new/edit').activePage).toBe('home');
  expect(at('/shipping/new').activePage).toBe('shipping/new');
});

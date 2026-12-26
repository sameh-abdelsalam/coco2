// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { MemoryRouter, useNavigate, type NavigateFunction } from 'react-router-dom';
import { afterEach, expect, it } from 'vitest';
import { STEP_MOVE, usePageKey } from '@/hooks/use-page-key';

afterEach(cleanup);

it('a new address opens the page fresh, a tab of the same page keeps it', () => {
  let key = '';
  let go!: NavigateFunction;
  const Probe = () => {
    go = useNavigate();
    key = usePageKey('orders').key;
    return null;
  };
  render(
    <MemoryRouter initialEntries={['/orders?tab=action_needed']}>
      <Probe />
    </MemoryRouter>,
  );
  const first = key;
  act(() => void go('/orders?tab=action_needed&notices=1', { state: { tab: true } }));
  expect(key).toBe(first);
  act(() => void go('/orders?tab=new', STEP_MOVE));
  expect(key).toBe(first);
  // The sidebar counter again: the list must open on what it asks for.
  act(() => void go('/orders?tab=action_needed'));
  const second = key;
  expect(second).not.toBe(first);
  act(() => void go('/orders?tab=action_needed'));
  expect(key).toBe(second);
});

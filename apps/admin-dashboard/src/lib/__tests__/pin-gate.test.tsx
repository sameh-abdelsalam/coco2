// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('@/lib/api/session', () => ({ currentUser: () => ({ name: 'عضو', role: 'member' }) }));
vi.mock('@/lib/api/manager-auth-api', () => ({ loadManagerAuthStatus: () => Promise.resolve({ enabled: true }) }));

import { usePinGate } from '@/components/common/PinGate';

afterEach(cleanup);

it('runs a protected action once even on a double press', async () => {
  const run = vi.fn();
  const { result, rerender } = renderHook(() => usePinGate());
  await act(async () => result.current.guard(true, 'رد المبلغ', run));
  rerender();
  render(<>{result.current.dialog}</>);
  fireEvent.change(screen.getByLabelText(/كود الموافقة/), { target: { value: '123456' } });
  fireEvent.change(screen.getByLabelText(/السبب/), { target: { value: 'طلب العميل' } });
  const approve = screen.getByRole('button', { name: 'موافقة' });
  fireEvent.click(approve);
  fireEvent.click(approve);
  expect(run).toHaveBeenCalledOnce();
  expect(run.mock.calls[0][0]).toMatchObject({ pin: '123456', reason: 'طلب العميل' });
});

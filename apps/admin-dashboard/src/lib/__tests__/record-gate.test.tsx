// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { RecordGate } from '@/components/common/RecordGate';
import { ApiError } from '@/lib/api/client';

afterEach(cleanup);

it('shows loading, then a retryable failure instead of a missing record', async () => {
  const load = vi.fn().mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce(undefined);
  render(
    <RecordGate id="o1" has={() => false} load={load}>
      <p>الطلب</p>
    </RecordGate>,
  );
  expect(screen.getByText(/جارٍ تحميل السجل/)).toBeTruthy();
  expect(await screen.findByText(/تعذّر تحميل السجل/)).toBeTruthy();
  expect(screen.queryByText('الطلب')).toBeNull();
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'إعادة المحاولة' })));
  expect(await screen.findByText('الطلب')).toBeTruthy();
  expect(load).toHaveBeenCalledTimes(2);
});

it('lets the page show its own not-found card on a 404', async () => {
  render(
    <RecordGate id="o2" has={() => false} load={() => Promise.reject(new ApiError(404, 'not_found', 'غير موجود'))}>
      <p>غير موجود</p>
    </RecordGate>,
  );
  expect(await screen.findByText('غير موجود')).toBeTruthy();
});

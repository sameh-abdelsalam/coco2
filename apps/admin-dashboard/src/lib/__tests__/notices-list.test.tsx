// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { NoticesList } from '@/components/common/NoticesList';

afterEach(cleanup);

it('a failed load says so with a retry instead of an empty list', () => {
  const onRetry = vi.fn();
  render(<NoticesList list={[]} unread={0} page="" onChanged={() => {}} empty="لا توجد إشعارات" failed onRetry={onRetry} />);
  expect(screen.getByText(/تعذّر تحميل الإشعارات/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'إعادة المحاولة' }));
  expect(onRetry).toHaveBeenCalledOnce();
});

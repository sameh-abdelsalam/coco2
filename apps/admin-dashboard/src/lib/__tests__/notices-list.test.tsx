// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const markNoticesRead = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock('@/lib/notices', async (real) => ({ ...(await real<typeof import('@/lib/notices')>()), markNoticesRead }));

import { NoticesList } from '@/components/common/NoticesList';

afterEach(cleanup);

it('a failed load says so with a retry instead of an empty list', () => {
  const onRetry = vi.fn();
  render(<NoticesList list={[]} unread={0} group="" onChanged={() => {}} empty="لا توجد إشعارات" failed onRetry={onRetry} />);
  expect(screen.getByText(/تعذّر تحميل الإشعارات/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'إعادة المحاولة' }));
  expect(onRetry).toHaveBeenCalledOnce();
});

it('one notification is marked read without opening it', async () => {
  const onChanged = vi.fn();
  const n = { id: 7, kind: 'channel', title: 'انقطع الربط', link: '/settings/whatsapp', createdAt: '2026-12-26T10:00:00Z' };
  render(<NoticesList list={[n]} unread={1} group="errors" onChanged={onChanged} empty="" />);
  const before = window.location.pathname;
  fireEvent.click(screen.getByRole('button', { name: /تعليم كمقروء: انقطع الربط/ }));
  await waitFor(() => expect(onChanged).toHaveBeenCalledOnce());
  expect(onChanged).toHaveBeenCalledWith([7]);
  expect(markNoticesRead).toHaveBeenCalledWith([7], 'errors');
  expect(window.location.pathname).toBe(before);
});

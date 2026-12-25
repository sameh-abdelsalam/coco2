// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

const { uploadImage } = vi.hoisted(() => ({ uploadImage: vi.fn((f: File) => Promise.resolve(`https://img/${f.name}`)) }));
vi.mock('@/lib/api/uploads-api', () => ({ uploadImage }));
vi.mock('@/lib/notify', () => ({ notify: { warning: vi.fn(), error: vi.fn() } }));

import { useImageUpload } from '@/hooks/use-image-upload';

it('a refused file never takes the place of a good one, and each address arrives as it is ready', async () => {
  const file = (name: string, type: string) => new File(['x'], name, { type });
  const { result } = renderHook(() => useImageUpload());
  const each: string[] = [];
  let urls: string[] = [];
  await act(async () => {
    urls = await result.current.upload([file('a.txt', 'text/plain'), file('b.png', 'image/png'), file('c.png', 'image/png')], 1, (u) => each.push(u));
  });
  expect(urls).toEqual(['https://img/b.png']);
  expect(each).toEqual(urls);
  expect(result.current.uploading).toBe(0);
});

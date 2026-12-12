// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { notify } from '@/lib/notify';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('copying a secret', () => {
  it('never shows the copied text in the notification', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
    const success = vi.spyOn(notify, 'success').mockImplementation(() => 't');
    const { result } = renderHook(() => useCopyToClipboard());
    await act(async () => result.current.copy('sk_live_secret_value'));
    expect(success).toHaveBeenCalledWith('تم النسخ', { duration: 2000, group: 'copy' });
    expect(JSON.stringify(success.mock.calls)).not.toContain('sk_live_secret_value');
    expect(result.current.isCopied()).toBe(true);
  });

  it('shows no check mark when the browser refuses the copy', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } });
    vi.spyOn(notify, 'error').mockImplementation(() => 't');
    const { result } = renderHook(() => useCopyToClipboard());
    await act(async () => result.current.copy('x'));
    expect(result.current.isCopied()).toBe(false);
  });
});

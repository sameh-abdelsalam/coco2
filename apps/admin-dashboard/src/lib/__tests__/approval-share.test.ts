import { afterEach, expect, it, vi } from 'vitest';
import { api, setApprover } from '@/lib/api/client';

afterEach(() => {
  vi.unstubAllGlobals();
  setApprover(null);
});

// Requests that hit the manager code together share one window, so none of them is cancelled.
it('asks once for requests that need the code at the same time', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: RequestInit) => {
      const code = (init.headers as Record<string, string>)['X-Manager-Code'];
      if (code === '123456') return new Response(null, { status: 204 });
      return new Response(JSON.stringify({ code: 'manager_code_required', error: 'كود المدير مطلوب' }), { status: 403 });
    }),
  );
  let asked = 0;
  setApprover(async () => {
    asked++;
    await new Promise((r) => setTimeout(r, 10));
    return '123456';
  });
  await Promise.all(['a', 'b', 'c'].map((id) => api('DELETE', `/admin/products/${id}`)));
  expect(asked).toBe(1);
});

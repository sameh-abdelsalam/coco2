// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('@/lib/sheets/read', () => ({
  readSheetFile: () => Promise.resolve({ headers: ['الاسم', 'الهاتف'], records: [{ الاسم: 'أحمد', الهاتف: '01012345678' }] }),
  readGoogleSheet: () => Promise.reject(new Error('unused')),
}));
vi.mock('@/lib/api/client', () => ({
  api: () => Promise.reject(new Error('no saved mapping')),
  errorMessage: (e: unknown) => (e instanceof Error ? e.message : 'خطأ'),
}));

import { ImportDialog, type ImportSpec } from '@/components/common/ImportDialog';

afterEach(cleanup);

it('saves imported rows once even on a double press', async () => {
  let finish!: (v: undefined) => void;
  const save = vi.fn(() => new Promise<undefined>((r) => (finish = r)));
  const spec: ImportSpec<string> = {
    title: 'استيراد العملاء',
    hint: 'اختر ملفًا',
    headers: ['الاسم', 'الهاتف'],
    example: [],
    templateName: 'customers-test',
    read: (records) => records.map((r, i) => ({ line: i + 2, label: r['الاسم'], value: r['الاسم'] })),
    save,
    noun: 'عميل',
  };
  const { container } = render(<ImportDialog spec={spec} open onClose={() => {}} />);
  const input = container.querySelector('input[type="file"]') as HTMLInputElement;
  await act(async () => fireEvent.change(input, { target: { files: [new File(['x'], 'a.csv')] } }));
  const button = await screen.findByRole('button', { name: /حفظ 1 عميل/ });
  fireEvent.click(button);
  fireEvent.click(button);
  expect(save).toHaveBeenCalledOnce();
  await act(async () => finish(undefined));
});

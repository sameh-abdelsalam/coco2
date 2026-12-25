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
    noun: 'customer',
  };
  render(<ImportDialog spec={spec} open onClose={() => {}} />);
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  await act(async () => fireEvent.change(input, { target: { files: [new File(['x'], 'a.csv')] } }));
  const button = await screen.findByRole('button', { name: /حفظ عميل واحد/ });
  fireEvent.click(button);
  fireEvent.click(button);
  expect(save).toHaveBeenCalledOnce();
  await act(async () => finish(undefined));
});

const own: ImportSpec<string> = {
  title: 'استيراد المنتجات',
  hint: 'املأ الملف',
  headers: ['الاسم', 'الهاتف'],
  example: [],
  templateName: 'own-test',
  ownTemplate: () => Promise.resolve(),
  read: (records) => records.map((r, i) => ({ line: i + 2, label: r['الاسم'], value: r['الاسم'] })),
  save: () => Promise.resolve(undefined),
  noun: 'product',
};
const choose = () => act(async () => void fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [new File(['x'], 'a.xlsx')] } }));

it('its own file goes straight to the review, and a row can be left out', async () => {
  const save = vi.fn(() => Promise.resolve(undefined));
  render(<ImportDialog spec={{ ...own, save }} open onClose={() => {}} />);
  await choose();
  const box = await screen.findByRole('checkbox', { name: 'حفظ أحمد' });
  expect(screen.queryByText('تعديل ربط الأعمدة')).toBeNull();
  fireEvent.click(box);
  expect((screen.getByRole('button', { name: /^حفظ 0/ }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(box);
  await act(async () => void fireEvent.click(screen.getByRole('button', { name: /حفظ منتج واحد/ })));
  expect(save).toHaveBeenCalledWith('أحمد');
});

it('refuses a file that is not its own, without asking about columns', async () => {
  render(<ImportDialog spec={{ ...own, headers: ['الاسم', 'الهاتف', 'التصنيف'] }} open onClose={() => {}} />);
  await choose();
  expect(screen.queryByText('متابعة')).toBeNull();
  expect(screen.getByText('رفع الملف بعد تعبئته')).toBeTruthy();
});

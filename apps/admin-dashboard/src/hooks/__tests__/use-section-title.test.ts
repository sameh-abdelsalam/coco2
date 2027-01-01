// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import { headerLines, useHeaderLines, useSectionTitle } from '@/hooks/use-section-title';

const page = { title: 'إدارة المرتجعات', description: 'وصف الصفحة' };

it('a title that already names the open tab is not repeated', () => {
  expect(headerLines(page, { name: 'المرتجعات' })).toEqual(page);
});

it('the header follows what is open inside the page, and returns to the page when it closes', () => {
  const header = renderHook(() => useHeaderLines(page));
  const tab = renderHook(({ name, about }: { name: string; about?: string }) => useSectionTitle(name, about), {
    initialProps: { name: 'الإعدادات', about: 'وصف القسم' } as { name: string; about?: string },
  });
  header.rerender();
  expect(header.result.current).toEqual({ title: 'إدارة المرتجعات: الإعدادات', description: 'وصف القسم' });
  tab.rerender({ name: 'التقارير' });
  header.rerender();
  expect(header.result.current).toEqual({ title: 'إدارة المرتجعات: التقارير', description: 'وصف الصفحة' });
  tab.unmount();
  header.rerender();
  expect(header.result.current).toEqual(page);
});

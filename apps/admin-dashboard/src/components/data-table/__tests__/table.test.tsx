// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useRowSelection } from '@/components/data-table/use-row-selection';
import { ConfirmDialog } from '@/components/data-table/dialogs';
import { notify } from '@/lib/notify';
import { FloatingActionBar } from '@/components/data-table/floating-action-bar';
import { BottomBarsHost } from '@/components/layout/BottomBars';
import { Download, Trash2 } from 'lucide-react';
import { useActiveFilters } from '@/components/data-table/use-active-filters';
import { TablePagination } from '@/components/common/table-pagination';

afterEach(cleanup);

describe('row selection for bulk actions', () => {
  const rows = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
  const getId = (r: { id: string }) => r.id;
  const setup = () =>
    renderHook((p: { page: typeof rows; all: typeof rows }) => useRowSelection({ pageRows: p.page, availableRows: p.all, getId }), {
      initialProps: { page: rows.slice(0, 2), all: rows },
    });

  it('select all covers the current page only, and toggles back', () => {
    const { result } = setup();
    act(() => result.current.togglePage());
    expect([...result.current.selectedIds]).toEqual(['a', 'b']);
    expect(result.current.headerState).toBe('checked');
    act(() => result.current.toggle('a'));
    expect(result.current.headerState).toBe('indeterminate');
    act(() => result.current.togglePage());
    act(() => result.current.togglePage());
    expect(result.current.count).toBe(0);
  });

  it('a row hidden by a filter can never be acted on', () => {
    const { result, rerender } = setup();
    act(() => result.current.togglePage());
    rerender({ page: [rows[1]], all: [rows[1], rows[2]] });
    expect([...result.current.selectedIds]).toEqual(['b']);
    expect(result.current.selectedRows).toEqual([rows[1]]);
  });

  it('ids containing a separator survive pruning, and unavailable ids cannot be added', () => {
    const pipe = [{ id: 'a|b' }, { id: 'c' }];
    const { result, rerender } = renderHook((p: { all: typeof pipe }) => useRowSelection({ pageRows: pipe, availableRows: p.all, getId }), { initialProps: { all: pipe } });
    act(() => result.current.toggle('a|b'));
    act(() => result.current.toggle('hidden'));
    expect(result.current.count).toBe(1);
    rerender({ all: pipe });
    expect([...result.current.selectedIds]).toEqual(['a|b']);
  });

  it('changing page adds nothing', () => {
    const { result, rerender } = setup();
    act(() => result.current.toggle('a'));
    rerender({ page: rows.slice(2), all: rows });
    expect(result.current.count).toBe(1);
    expect(result.current.headerState).toBe('unchecked');
  });
});

describe('delete confirms first', () => {
  it('runs only on confirm and says it was deleted', async () => {
    const success = vi.spyOn(notify, 'success').mockImplementation(() => undefined as never);
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<ConfirmDialog open title="حذف المنتج" description="لا يمكن التراجع" confirmLabel="حذف المنتج" destructive onConfirm={onConfirm} onCancel={onCancel} />);
    fireEvent.click(screen.getByText('إلغاء'));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledOnce();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'حذف المنتج' })));
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(success).toHaveBeenCalledWith('تم حذف المنتج');
    success.mockRestore();
  });
  it('a double press runs an async confirm once and the done message waits for it', async () => {
    const success = vi.spyOn(notify, 'success').mockImplementation(() => undefined as never);
    let finish!: () => void;
    const onConfirm = vi.fn(() => new Promise<void>((r) => (finish = r)));
    render(<ConfirmDialog open title="حذف المنتج" description="لا يمكن التراجع" confirmLabel="حذف المنتج" destructive onConfirm={onConfirm} onCancel={() => {}} />);
    const button = screen.getByRole('button', { name: 'حذف المنتج' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(success).not.toHaveBeenCalled();
    await act(async () => finish());
    expect(success).toHaveBeenCalledWith('تم حذف المنتج');
    success.mockRestore();
  });
  it('renders nothing when closed', () => {
    const { container } = render(<ConfirmDialog open={false} title="t" description="d" confirmLabel="تأكيد" onConfirm={() => {}} onCancel={() => {}} />);
    expect(container.innerHTML).toBe('');
  });
});


describe('floating action bar', () => {
  it('runs one action at a time', async () => {
    let finish!: () => void;
    const del = vi.fn(() => new Promise<void>((r) => (finish = r)));
    const exp = vi.fn();
    render(
      <>
        <BottomBarsHost />
        <FloatingActionBar
          selectedCount={2}
          onClearSelection={() => {}}
          selectionActions={[
            { id: 'del', label: 'حذف المحدد', icon: Trash2, onRun: del },
            { id: 'exp', label: 'تصدير المحدد', icon: Download, onRun: exp },
          ]}
          activeFilterCount={0}
          onClearFilters={() => {}}
          filterActions={[]}
        />
      </>,
    );
    const delButton = await screen.findByRole('button', { name: 'حذف المحدد' });
    fireEvent.click(delButton);
    fireEvent.click(delButton);
    fireEvent.click(screen.getByRole('button', { name: 'تصدير المحدد' }));
    expect(del).toHaveBeenCalledOnce();
    expect(exp).not.toHaveBeenCalled();
    await act(async () => finish());
  });
});


describe('active filters and pagination', () => {
  it('array and object defaults compare by content', () => {
    const { result } = renderHook(() =>
      useActiveFilters([
        { key: 'tags', value: ['a'], defaultValue: ['a'] },
        { key: 'range', value: { from: 1 }, defaultValue: { from: 1 } },
        { key: 'q', value: 'x', defaultValue: '' },
      ]),
    );
    expect(result.current.activeKeys).toEqual(['q']);
  });

  it('previous at the first page is not focusable and the current page does not refetch', () => {
    const onPage = vi.fn();
    render(<TablePagination page={1} totalPages={3} onPage={onPage} shown={30} total={90} noun="طلب" />);
    const prev = screen.getByLabelText(/السابق|Previous/i);
    expect(prev.getAttribute('aria-disabled')).toBe('true');
    expect(prev.getAttribute('tabindex')).toBe('-1');
    fireEvent.click(screen.getByLabelText('الصفحة 1'));
    expect(onPage).not.toHaveBeenCalled();
  });
});

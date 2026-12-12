// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useRowSelection } from '@/components/data-table/use-row-selection';
import { ConfirmDialog } from '@/components/data-table/dialogs';
import { notify } from '@/lib/notify';
import { FloatingActionBar } from '@/components/data-table/floating-action-bar';
import { BottomBarsHost } from '@/components/layout/BottomBars';
import { Download, Trash2 } from 'lucide-react';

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

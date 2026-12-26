// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { notify, useToasts } from '@/lib/notify';
import { createSignal } from '@/lib/signal';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('notify', () => {
  it('a merged group toast drops the old description and action', () => {
    const { result } = renderHook(() => useToasts());
    act(() => {
      notify.error('فشل التحويل', { group: 'g1', description: 'السبب الأول', action: { label: 'فتح', onClick: () => {} } });
      notify.error('فشل التحويل', { group: 'g1' });
    });
    const toast = result.current.find((t) => t.group === 'g1');
    expect(toast?.count).toBe(2);
    expect(toast?.description).toBeUndefined();
    expect(toast?.action).toBeUndefined();
    act(() => notify.close(toast!.id));
  });

  it('an update after closing started keeps the toast', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useToasts());
    let id = '';
    act(() => {
      id = notify.loading('جارٍ الحفظ');
      notify.close(id);
      notify.update(id, 'success', 'تم الحفظ');
    });
    act(() => vi.advanceTimersByTime(500));
    expect(result.current.some((t) => t.id === id && t.title === 'تم الحفظ' && !t.closing)).toBe(true);
    act(() => notify.close(id));
  });
});

describe('an error shown under its field', () => {
  it('is not repeated in a floating message, even when the pressed button was disabled meanwhile', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useToasts());
    document.body.innerHTML = '<form><p data-field-error>كلمة المرور غير صحيحة</p><button>دخول</button></form>';
    const [error, button] = [document.querySelector('p')!, document.querySelector('button')!];
    Object.defineProperty(error, 'offsetParent', { value: document.body });
    button.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    button.disabled = true;
    act(() => {
      notify.error('تعذّر تسجيل الدخول');
      vi.advanceTimersByTime(1);
    });
    expect(result.current.some((t) => t.title === 'تعذّر تسجيل الدخول')).toBe(false);
    document.body.innerHTML = '';
  });
});

describe('signal', () => {
  it('one throwing listener does not stop the others', () => {
    const signal = createSignal();
    const heard = vi.fn();
    signal.subscribe(() => {
      throw new Error('broken');
    });
    signal.subscribe(heard);
    signal.emit();
    expect(heard).toHaveBeenCalledOnce();
  });
});

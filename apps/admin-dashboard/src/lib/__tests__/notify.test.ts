// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FORM_ERRORS_EVENT, notify, useToasts } from '@/lib/notify';
import { createSignal } from '@/lib/signal';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  cleanup();
  act(() => void vi.runAllTimers()); // every message ends, so none is left for the next test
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

describe('one message at a time', () => {
  it('the same words again make no second message', () => {
    const { result } = renderHook(() => useToasts());
    act(() => {
      notify.error('تعذّر الحفظ', { description: 'السبب' });
      notify.error('تعذّر الحفظ', { description: 'السبب' });
    });
    const same = result.current.filter((t) => t.title === 'تعذّر الحفظ');
    expect(same.map((t) => t.count)).toEqual([1]);
    act(() => notify.close(same[0].id));
  });

  it('a message waiting behind another keeps its time', () => {
    const { result } = renderHook(() => useToasts());
    act(() => {
      notify.error('الأول');
      notify.error('الثاني');
    });
    act(() => vi.advanceTimersByTime(8500));
    expect(result.current.map((t) => t.title)).toEqual(['الأول']);
    act(() => vi.advanceTimersByTime(8500));
    expect(result.current).toEqual([]);
  });
});

describe('an error shown under its field', () => {
  it('is not repeated in a floating message, even when the pressed button was disabled meanwhile', () => {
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

  it('is not repeated when the form shows it in another place than the pressed button', () => {
    const { result } = renderHook(() => useToasts());
    document.body.innerHTML = '<section><p data-field-error>الاسم مطلوب</p></section>';
    Object.defineProperty(document.querySelector('p')!, 'offsetParent', { value: document.body });
    act(() => {
      window.dispatchEvent(new Event(FORM_ERRORS_EVENT));
      notify.error('تعذّر الحفظ');
      notify.warning('انقطع الاتصال', { always: true });
      vi.advanceTimersByTime(1);
    });
    expect(result.current.map((t) => t.title)).toEqual(['انقطع الاتصال']);
    act(() => notify.close(result.current[0].id));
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

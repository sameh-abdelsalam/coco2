// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { decimalDigits, Field, FieldError, FormActions, integerDigits, reshowFieldErrors } from '@/components/common/form';
import { useSectionSaves, type Scope } from '@/lib/section-save';

afterEach(cleanup);

describe('typed numbers', () => {
  it('keeps digits only, Arabic ones converted', () => {
    expect(integerDigits('١٢a3')).toBe('123');
    expect(decimalDigits('١٢.٥')).toBe('12.5');
    expect(decimalDigits('١٢٫٥')).toBe('12.5');
    expect(decimalDigits('12,5')).toBe('12.5');
    expect(decimalDigits('1,250')).toBe('1250');
  });
});

describe('FieldError and Field', () => {
  it('shows nothing without a message, one line per break', () => {
    const { container } = render(<FieldError />);
    expect(container.innerHTML).toBe('');
    render(<FieldError message={'a\nb'} />);
    expect(screen.getByRole('alert').children).toHaveLength(2);
  });
  it('hides the error once edited and shows it again on the next failed save', () => {
    render(
      <Field label="الاسم" error="اكتب الاسم">
        <input aria-label="name" />
      </Field>,
    );
    expect(screen.getByText('اكتب الاسم')).toBeTruthy();
    fireEvent.input(screen.getByLabelText('name'), { target: { value: 'x' } });
    expect(screen.queryByText('اكتب الاسم')).toBeNull();
    act(() => reshowFieldErrors());
    expect(screen.getByText('اكتب الاسم')).toBeTruthy();
  });
});

describe('FormActions', () => {
  it('says unsaved edits, and blocks buttons while saving', () => {
    const onSave = vi.fn();
    const { rerender } = render(<FormActions saveLabel="حفظ" onSave={onSave} onCancel={() => {}} dirty />);
    expect(screen.getByRole('status').textContent).toBe('تعديلات لم تُحفظ بعد');
    fireEvent.click(screen.getByText('حفظ'));
    expect(onSave).toHaveBeenCalledOnce();
    rerender(<FormActions saveLabel="حفظ" onSave={onSave} onCancel={() => {}} dirty saving />);
    expect(screen.queryByText('تعديلات لم تُحفظ بعد')).toBeNull();
    screen.getAllByRole('button').forEach((b) => expect((b as HTMLButtonElement).disabled).toBe(true));
  });
});

describe('each container saves only its own fields', () => {
  type S = { name: string; phone: string };
  const nameOnly: Scope<S> = (from, onto) => ({ ...onto, name: from.name });

  const setup = (send: (p: S) => Promise<string | undefined>) =>
    renderHook(() => {
      const [saved, setSaved] = useState<S>({ name: 'a', phone: '1' });
      const [draft, setDraft] = useState<S>({ name: 'b', phone: '2' });
      // The page keeps the server answer as the new saved copy, as the real settings pages do.
      const section = useSectionSaves({
        saved,
        draft,
        setDraft,
        send: async (payload) => {
          const error = await send(payload);
          if (!error) setSaved(payload);
          return error;
        },
      });
      return { draft, s: section('name', nameOnly) };
    });

  it('sends the saved settings with this container changed, nothing else', async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    const { result } = setup(send);
    expect(result.current.s.dirty).toBe(true);
    await act(async () => result.current.s.onSave());
    expect(send.mock.calls[0][0]).toEqual({ name: 'b', phone: '1' });
    expect(result.current.s.note).toBe('تم الحفظ.');
  });
  it('a second press while saving sends nothing; an error shows no saved note', async () => {
    let finish!: (e?: string) => void;
    const send = vi.fn(() => new Promise<string | undefined>((r) => (finish = r)));
    const { result } = setup(send);
    act(() => result.current.s.onSave());
    act(() => result.current.s.onSave());
    expect(send).toHaveBeenCalledOnce();
    expect(result.current.s.saving).toBe(true);
    await act(async () => finish('خطأ'));
    expect(result.current.s.saving).toBe(false);
    expect(result.current.s.note).toBeUndefined();
  });
  it('undo puts back only this container', () => {
    const { result } = setup(vi.fn());
    act(() => result.current.s.onCancel());
    expect(result.current.draft).toEqual({ name: 'a', phone: '2' });
  });
});

describe('field accessibility and save guard', () => {
  it('links hint and error to the control', () => {
    render(
      <Field label="الهاتف" hint="11 رقمًا" error="رقم غير صحيح">
        <input aria-label="phone" />
      </Field>,
    );
    const input = screen.getByLabelText('phone');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    const described = input.getAttribute('aria-describedby')?.split(' ') ?? [];
    expect(described.map((id) => document.getElementById(id)?.textContent)).toEqual(['11 رقمًا', 'رقم غير صحيح']);
  });

  it('a double press saves once', () => {
    const onSave = vi.fn();
    render(<FormActions saveLabel="حفظ" onSave={onSave} />);
    const button = screen.getByRole('button', { name: /حفظ/ });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(onSave).toHaveBeenCalledOnce();
  });
});
